<?php

namespace App\Services;

use App\Models\Classe;
use App\Models\Eleve;
use App\Models\Presence;
use Illuminate\Support\Collection;

class DashboardService
{
    /**
     * Retourne toutes les données nécessaires au tableau de bord.
     */
    public function obtenirTableauDeBord(): array
    {
        // Élèves de l'école (corbeille exclue), et le statut du jour de ceux qui sont pointés.
        $eleves = Eleve::query()->get(['id_eleve', 'classe_id', 'statut']);
        $statuts = $this->statutsDuJour($eleves);

        return [
            'indicateurs_generaux' => $this->obtenirIndicateursGeneraux($eleves, $statuts),
            'pointage_du_jour' => $this->obtenirPointageDuJour($statuts),
            'pointage_par_classe' => $this->obtenirPointageParClasse($eleves, $statuts),
        ];
    }

    /**
     * Statut du jour par élève : [id_eleve => statut]. Les anciens pointages ne
     * sont liés à l'élève que par sa carte.
     */
    private function statutsDuJour(Collection $eleves): Collection
    {
        return Presence::query()
            ->with('attribution')
            ->whereDate('date_heure', now()->toDateString())
            ->orderBy('date_heure')
            ->get()
            // Collection simple : ses clés sont les élèves, même un jour sans pointage.
            ->toBase()
            ->mapWithKeys(fn(Presence $presence): array => [
                ($presence->id_eleve ?? $presence->attribution?->id_eleve) => $presence->statut_presence,
            ])
            ->only($eleves->pluck('id_eleve'));
    }

    /**
     * Retourne les indicateurs généraux.
     */
    private function obtenirIndicateursGeneraux(Collection $eleves, Collection $statuts): array
    {
        $actifs = $eleves->where('statut', 'actif');

        // Un élève en retard est bien venu : il compte dans l'assiduité, comme à l'écran.
        $venus = $statuts->only($actifs->pluck('id_eleve'))
            ->filter(fn(string $statut): bool => $statut !== 'absent')
            ->count();

        return [
            'total_eleves' => $eleves->count(),
            'eleves_actifs' => $actifs->count(),
            'taux_assiduite' => $actifs->isEmpty() ? 0 : (int) round($venus / $actifs->count() * 100),
        ];
    }

    /**
     * Retourne les statistiques de présence du jour.
     */
    private function obtenirPointageDuJour(Collection $statuts): array
    {
        $compte = $statuts->countBy();

        return [
            'presents' => $compte->get('present', 0),
            'retards' => $compte->get('retard', 0),
            'absents' => $compte->get('absent', 0),
        ];
    }

    /**
     * Retourne les statistiques de pointage par classe.
     */
    private function obtenirPointageParClasse(Collection $eleves, Collection $statuts): array
    {
        $actifsParClasse = $eleves->where('statut', 'actif')->groupBy('classe_id');

        return Classe::query()
            ->where('statut', 'active')
            ->orderBy('nom_classe')
            ->get()
            ->map(function (Classe $classe) use ($actifsParClasse, $statuts): array {
                $eleves = $actifsParClasse->get($classe->id_classe, collect());

                return [
                    'id_classe' => $classe->id_classe,
                    'nom_classe' => $classe->nom_classe,
                    'total_eleves' => $eleves->count(),
                    'eleves_pointes' => $statuts->only($eleves->pluck('id_eleve'))->count(),
                ];
            })
            ->values()
            ->all();
    }
}
