<?php

namespace App\Services;

use App\Exceptions\AttendanceAlreadyRecordedException;
use App\Models\AttributionCarte;
use App\Models\CarteNfc;
use App\Models\Eleve;
use App\Models\Presence;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class AttendanceService
{
    public function __construct(private readonly SchoolSettingsService $settingsService) {}
    public function historique(array $filtres): array
    {
        $requete = Presence::query()
            ->with(['eleve.classe', 'attribution.eleve.classe'])
            ->select([
                'id_presence',
                'id_eleve',
                'id_attribution',
                'date_heure',
                'statut_presence',
                'nom_eleve_snapshot',
                'classe_snapshot',
                'source_pointage',
                'remarque',
            ]);

        if (!empty($filtres['date'])) {
            $requete->whereDate('date_heure', $filtres['date']);
        }

        if (isset($filtres['class_id']) || isset($filtres['classe'])) {
            $this->filtrerParClasse($requete, $filtres);
        }

        if (!empty($filtres['id_eleve'])) {
            $this->filtrerParEleve($requete, (int) $filtres['id_eleve']);
        }

        if (!empty($filtres['statut'])) {
            $requete->where('statut_presence', $filtres['statut']);
        }

        $parPage = min(max((int) ($filtres['per_page'] ?? 20), 1), 100);
        $page = max((int) ($filtres['page'] ?? 1), 1);
        $total = (clone $requete)->count();

        if ($total === 0) {
            return [
                'data' => [],
                'pagination' => [
                    'page_courante' => 1,
                    'derniere_page' => 1,
                    'par_page' => $parPage,
                    'total' => 0,
                    'de' => null,
                    'a' => null,
                ],
            ];
        }

        // Une page au-delà de la dernière renvoie la dernière, comme la liste des élèves.
        $page = min($page, (int) ceil($total / $parPage));

        $presences = $requete
            ->orderByDesc('date_heure')
            ->orderByDesc('id_presence')
            ->paginate($parPage, ['*'], 'page', $page);

        $donnees = collect($presences->items())
            ->map(function (Presence $presence): array {
                $eleve = $presence->eleve ?? $presence->attribution?->eleve;
                // Les anciens pointages ne sont liés à l'élève que par sa carte.
                $idEleve = $presence->id_eleve ?? $eleve?->id_eleve;

                return [
                    'id_presence' => $presence->id_presence,
                    'id_eleve' => $idEleve,
                    'nom_eleve_snapshot' => $presence->nom_eleve_snapshot,
                    'classe_snapshot' => $presence->classe_snapshot,
                    'statut_presence' => $presence->statut_presence,
                    'date_heure' => $presence->date_heure?->toIso8601String(),
                    'source_pointage' => $presence->source_pointage,
                    'id' => $presence->id_presence,
                    'eleve_id' => $idEleve,
                    'eleve' => $presence->nom_eleve_snapshot,
                    'date' => $presence->date_heure?->toDateString(),
                    'heure' => $presence->date_heure?->format('H:i:s'),
                    'statut' => $presence->statut_presence,
                    'classe_id' => $eleve?->classe_id,
                    'classe' => $presence->classe_snapshot,
                    'source' => $presence->source_pointage,
                    'remarque' => $presence->remarque,
                ];
            })
            ->all();

        return [
            'data' => $donnees,
            'pagination' => [
                'page_courante' => $presences->currentPage(),
                'derniere_page' => $presences->lastPage(),
                'par_page' => $presences->perPage(),
                'total' => $presences->total(),
                'de' => $presences->firstItem(),
                'a' => $presences->lastItem(),
            ],
        ];
    }

    /** Élèves de la classe, corbeille comprise : son historique reste complet. */
    private function filtrerParClasse(Builder $requete, array $filtres): void
    {
        $dansLaClasse = function (Builder $eleve) use ($filtres): void {
            $eleve->withTrashed();

            if (isset($filtres['class_id'])) {
                $eleve->where('classe_id', $filtres['class_id']);
            } else {
                $eleve->whereHas('classe', fn(Builder $classe) => $classe->where('nom_classe', $filtres['classe']));
            }
        };

        $requete->where(function (Builder $sousRequete) use ($filtres, $dansLaClasse) {
            $sousRequete
                ->whereHas('eleve', $dansLaClasse)
                ->orWhereHas('attribution.eleve', $dansLaClasse);

            if (!isset($filtres['class_id'])) {
                // Élève purgé : il ne reste que la classe notée le jour du pointage.
                $sousRequete->orWhere(fn(Builder $purge) => $purge
                    ->whereNull('id_eleve')
                    ->where('classe_snapshot', $filtres['classe'])
                    ->whereDoesntHave('attribution.eleve', fn(Builder $eleve) => $eleve->withTrashed()));
            }
        });
    }

    private function filtrerParEleve(Builder $requete, int $idEleve): void
    {
        $requete->where(fn(Builder $sousRequete) => $sousRequete
            ->where('id_eleve', $idEleve)
            ->orWhere(fn(Builder $ancien) => $ancien
                ->whereNull('id_eleve')
                ->whereHas('attribution', fn(Builder $attribution) => $attribution->where('id_eleve', $idEleve))));
    }

    public function listerCartesNfc(): array
    {
        return CarteNfc::query()
            ->select(['id', 'uid', 'numero_carte', 'statut'])
            ->orderBy('id')
            ->get()
            ->map(fn(CarteNfc $carte): array => [
                'id' => $carte->id,
                'uid' => $carte->uid,
                'numero' => $carte->numero_carte,
                'statut' => $carte->statut,
            ])
            ->all();
    }

    public function verifierCarteNfc(string $uid): bool
    {
        return CarteNfc::query()
            ->where('uid', $uid)
            ->where('statut', 'actif')
            ->whereHas('attributions', function (Builder $requete) {
                $requete
                    ->where('statut', 'actif')
                    ->whereNotNull('id_eleve')
                    ->whereHas('eleve', function (Builder $eleve) {
                        $eleve->where('statut', 'actif');
                    });
            })
            ->exists();
    }

    public function enregistrerPointageManuel(int $studentId, string $status, ?string $remark = null, ?string $heure = null): Presence
    {
        $eleve = Eleve::with('classe')->findOrFail($studentId);
        $attribution = $eleve->attributionsCartes()
            ->where('statut', 'actif')
            ->latest('date_attribution')
            ->first();

        return $this->pointage($eleve, $status, 'manuel', $attribution, $remark, $heure);
    }

    public function scannerBadgeNfc(string $uid, string $status, ?string $remark = null, ?string $heure = null): ?Presence
    {
        $carte = CarteNfc::where('uid', $uid)->first();



        $attribution = AttributionCarte::with('eleve.classe')
            ->where('id_carte', $carte->id)
            ->where('statut', 'actif')
            ->whereNotNull('id_eleve')
            ->latest('date_attribution')
            ->first();

        if (!$attribution?->eleve) {
            abort(404, 'Ce badge NFC n’est associé à aucun élève actif.');
        }

        return $this->pointage($attribution->eleve, $status, 'nfc', $attribution, $remark, $heure);
    }

    private function pointage(
        Eleve $eleve,
        string $status,
        string $source,
        ?AttributionCarte $attribution,
        ?string $remark,
        ?string $heure = null
    ): Presence {
        $dateHeure = $heure ? Carbon::parse($heure)->setTimezone(config('app.timezone')) : now();

        return DB::transaction(function () use ($eleve, $status, $source, $attribution, $remark, $dateHeure): Presence {
            // Verrou sur l'élève : deux demandes simultanées (lecteur et saisie) ne créent qu'un pointage.
            Eleve::query()->whereKey($eleve->id_eleve)->lockForUpdate()->first();

            return $this->enregistrer($eleve, $status, $source, $attribution, $remark, $dateHeure);
        });
    }

    private function enregistrer(
        Eleve $eleve,
        string $status,
        string $source,
        ?AttributionCarte $attribution,
        ?string $remark,
        Carbon $dateHeure
    ): Presence {
        $alreadyRecorded = Presence::query()
            ->whereDate('date_heure', $dateHeure->toDateString())
            ->where(function (Builder $query) use ($eleve) {
                $query->where('id_eleve', $eleve->id_eleve)
                    ->orWhereHas('attribution', function (Builder $attributionQuery) use ($eleve) {
                        $attributionQuery->where('id_eleve', $eleve->id_eleve);
                    });
            })
            ->exists();

        if ($alreadyRecorded) {
            throw new AttendanceAlreadyRecordedException(
                'Cet élève a déjà été pointé aujourd’hui.'
            );
        }

        $statut = $this->classifyStatus($status, $dateHeure);
        $nom = trim(implode(' ', array_filter([
            $eleve->nom,
            $eleve->postnom,
            $eleve->prenom,
        ])));
        $classe = $eleve->classe?->nom_classe ?? 'Sans classe';

        return Presence::create([
            'id_attribution' => $attribution?->id,
            'id_eleve' => $eleve->id_eleve,
            'date_heure' => $dateHeure,
            'statut_presence' => $statut,
            'nom_eleve_snapshot' => $nom,
            'classe_snapshot' => $classe,
            'source_pointage' => $source,
            'snapshot' => [
                'nom_eleve' => $nom,
                'classe' => $classe,
            ],
            'remarque' => $remark,
        ]);
    }

    private function classifyStatus(string $status, Carbon $dateHeure): string
    {
        if ($status !== 'present') {
            return $status;
        }

        $lateAfter = Carbon::createFromFormat(
            'H:i',
            $this->settingsService->getSettings()['late_after'],
            $dateHeure->getTimezone()
        )->setDate(
            $dateHeure->year,
            $dateHeure->month,
            $dateHeure->day
        );

        return $dateHeure->greaterThanOrEqualTo($lateAfter) ? 'retard' : 'present';
    }
}
