<?php

namespace App\Services;

use App\Models\Eleve;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class EleveService
{
    public function __construct(private readonly NfcAssignmentService $nfcAssignmentService) {}

    /**
     * Créer un nouvel élève.
     */
    public function creer(array $donnees): Eleve
    {
        return DB::transaction(function () use ($donnees) {
            $photo = null;

            if (
                isset($donnees['photo']) &&
                $donnees['photo'] instanceof UploadedFile
            ) {
                $photo = $this->stockerPhoto($donnees['photo']);
            }

            $eleve = Eleve::create([
                'matricule' => $donnees['matricule'] ?? null,
                'classe_id' => $donnees['classe_id'] ?? null,
                'nom' => $donnees['nom'],
                'postnom' => $donnees['postnom'],
                'prenom' => $donnees['prenom'],
                'sexe' => $donnees['sexe'],
                'date_naissance' => $donnees['dateNaissance'],
                'adresse' => $donnees['adresse'],
                'photo' => $photo,
                'statut' => 'actif',
                'date_creation' => now(),
            ]);

            if (!empty($donnees['nfc_uid'])) {
                $this->nfcAssignmentService->assign(
                    $eleve->id_eleve,
                    $donnees['nfc_uid']
                );
            }

            return $eleve->load(['attributionsCartes.carte']);
        });
    }

    /**
     * Stocker la photo de l'élève.
     */
    private function stockerPhoto(UploadedFile $photo): string
    {
        return $photo->store('eleves', 'public');
    }


    /**
     * modifier un élève existant.
     * 
     */
    public function modifier(Eleve $eleve, array $donnees): Eleve
    {
        $anciennePhoto = $eleve->photo;

        DB::transaction(function () use ($eleve, $donnees): void {
            if (
                isset($donnees['photo']) &&
                $donnees['photo'] instanceof UploadedFile
            ) {
                $photo = $this->stockerPhoto($donnees['photo']);
                $eleve->photo = $photo;
            }

            $eleve->nom = $donnees['nom'] ?? $eleve->nom;
            $eleve->postnom = $donnees['postnom'] ?? $eleve->postnom;
            $eleve->prenom = $donnees['prenom'] ?? $eleve->prenom;
            $eleve->sexe = $donnees['sexe'] ?? $eleve->sexe;
            $eleve->date_naissance = $donnees['dateNaissance'] ?? $eleve->date_naissance;
            $eleve->adresse = $donnees['adresse'] ?? $eleve->adresse;
            $eleve->matricule = $donnees['matricule'] ?? $eleve->matricule;
            if (array_key_exists('classe_id', $donnees)) {
                $eleve->classe_id = $donnees['classe_id'];
            }

            $eleve->save();
        });

        // La photo remplacée n'est plus affichée nulle part.
        if ($anciennePhoto && $anciennePhoto !== $eleve->photo) {
            Storage::disk('public')->delete($anciennePhoto);
        }

        // La classe chargée avant la modification n'est peut-être plus la bonne.
        return $eleve->load(['classe', 'attributionsCartes.carte']);
    }
}
