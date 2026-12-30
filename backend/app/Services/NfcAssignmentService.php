<?php

namespace App\Services;

use App\Exceptions\NfcAssignmentException;
use App\Models\AttributionCarte;
use App\Models\CarteNfc;
use App\Models\Eleve;
use Illuminate\Support\Facades\DB;

class NfcAssignmentService
{
    public function assign(int $studentId, string $uid): array
    {
        return DB::transaction(function () use ($studentId, $uid): array {
            $eleve = Eleve::query()->where('id_eleve', $studentId)->whereNull('deleted_at')->lockForUpdate()->first();

            if (!$eleve) {
                throw new NfcAssignmentException(
                    'L’élève sélectionné n’existe pas ou a été supprimé.',
                    404
                );
            }

            $activeAssignments = AttributionCarte::query()
                ->where('id_eleve', $studentId)
                ->where('statut', 'actif')
                ->lockForUpdate()
                ->get();

            $currentCardIds = $activeAssignments
                ->pluck('id_carte')
                ->unique()
                ->all();

            $card = CarteNfc::query()->where('uid', $uid)->lockForUpdate()->first();

            if ($card) {
                $this->reprendreAuxElevesSupprimes($card, $studentId);
            } else {
                $card = CarteNfc::create([
                    'uid' => $uid,
                    'numero_carte' => 'NFC-' . $uid,
                    'statut' => 'actif',
                    'date_creation' => now(),
                ]);
            }

            if ($card->statut !== 'actif') {
                $card->statut = 'actif';
                $card->save();
            }

            $currentAssignmentForCard = $activeAssignments->first(
                fn (AttributionCarte $assignment): bool => $assignment->id_carte === $card->id
            );

            if ($currentAssignmentForCard) {
                $attribution = $currentAssignmentForCard->load(['carte', 'eleve']);

                return [
                    'status' => 200,
                    'replaced' => false,
                    'attribution' => $attribution,
                ];
            }

            foreach ($activeAssignments as $oldAssignment) {
                $oldAssignment->cloturer('Remplacement de carte NFC');
            }

            $attribution = AttributionCarte::create([
                'id_carte' => $card->id,
                'id_eleve' => $studentId,
                'id_personnel' => null,
                'date_attribution' => now(),
                'statut' => 'actif',
                'date_fin' => null,
                'motif_fin' => null,
            ]);

            $attribution->load(['carte', 'eleve']);

            return [
                'status' => $currentCardIds === [] ? 201 : 200,
                'replaced' => $currentCardIds !== [],
                'attribution' => $attribution,
            ];
        });
    }

    /**
     * Libère une carte détenue par un élève de la corbeille. Refuse si son
     * détenteur est encore dans l'école.
     */
    private function reprendreAuxElevesSupprimes(CarteNfc $card, int $studentId): void
    {
        $tenueParLePersonnel = AttributionCarte::query()
            ->where('id_carte', $card->id)
            ->where('statut', 'actif')
            ->whereNotNull('id_personnel')
            ->exists();

        if ($tenueParLePersonnel) {
            throw new NfcAssignmentException(
                'Cette carte NFC est déjà attribuée à un membre du personnel.',
                409
            );
        }

        $detenteurs = AttributionCarte::query()
            ->where('id_carte', $card->id)
            ->where('statut', 'actif')
            ->whereNotNull('id_eleve')
            ->where('id_eleve', '!=', $studentId)
            ->lockForUpdate()
            ->get();

        if (Eleve::query()->whereIn('id_eleve', $detenteurs->pluck('id_eleve'))->exists()) {
            throw new NfcAssignmentException(
                'Cette carte NFC est déjà attribuée à un autre élève.',
                409
            );
        }

        $detenteurs->each->cloturer('Carte reprise à un élève supprimé');
    }
}
