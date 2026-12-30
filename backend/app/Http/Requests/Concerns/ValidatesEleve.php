<?php

namespace App\Http\Requests\Concerns;

use App\Models\Eleve;
use App\Support\Texte;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/** Règles communes à l'ajout et à la modification d'un élève. */
trait ValidatesEleve
{
    private function regleClasse(): array
    {
        return ['sometimes', 'nullable', 'integer', Rule::exists('classes', 'id_classe')->whereNull('deleted_at')];
    }

    private function reglesDateNaissance(): array
    {
        return [
            'required',
            'date_format:Y-m-d',
            'before_or_equal:' . now()->subYears(Eleve::AGE_MINIMUM)->toDateString(),
            'after:' . now()->subYears(Eleve::AGE_MAXIMUM + 1)->toDateString(),
        ];
    }

    private function messagesDateNaissance(): array
    {
        return [
            'dateNaissance.required' => 'La date de naissance est obligatoire.',
            'dateNaissance.date_format' => 'La date de naissance doit être une date au format AAAA-MM-JJ.',
            'dateNaissance.before_or_equal' => 'L’élève doit avoir au moins ' . Eleve::AGE_MINIMUM . ' ans.',
            'dateNaissance.after' => 'Date de naissance invalide : plus de ' . Eleve::AGE_MAXIMUM . ' ans.',
        ];
    }

    /**
     * Refuse un élève ayant le même nom, postnom, prénom et la même date de naissance.
     * À la modification, on ne vérifie que si l'identité change.
     */
    private function verifierLeDoublon(Validator $validator, ?Eleve $existant = null): void
    {
        if ($validator->errors()->isNotEmpty()) {
            return;
        }

        $cle = fn(?string $nom, ?string $postnom, ?string $prenom): string => implode(
            '|',
            array_map(Texte::normaliser(...), [$nom, $postnom, $prenom])
        );

        $identite = $cle($this->input('nom'), $this->input('postnom'), $this->input('prenom'));
        $date = $this->input('dateNaissance');

        if (
            $existant &&
            $identite === $cle($existant->nom, $existant->postnom, $existant->prenom) &&
            $date === $existant->date_naissance?->toDateString()
        ) {
            return;
        }

        $doublon = Eleve::with('classe')
            ->whereDate('date_naissance', $date)
            ->when($existant, fn($requete) => $requete->whereKeyNot($existant->id_eleve))
            ->get()
            ->first(fn(Eleve $eleve) => $cle($eleve->nom, $eleve->postnom, $eleve->prenom) === $identite);

        if (!$doublon) {
            return;
        }

        $nom = implode(' ', array_filter([$doublon->nom, $doublon->postnom, $doublon->prenom]));
        $classe = $doublon->classe ? ", en {$doublon->classe->nom_classe}" : '';

        $validator->errors()->add('nom', "{$nom} existe déjà{$classe}, avec la même date de naissance.");
    }
}
