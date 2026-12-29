<?php

namespace App\Http\Requests\Concerns;

use App\Models\Classe;
use App\Support\Texte;
use Illuminate\Validation\Validator;

/** Règles communes à la création et à la modification d'une classe. */
trait ValidatesClasse
{
    private function verifierLesAnnees(Validator $validator): void
    {
        $annee = $this->input('annee_scolaire');

        if (!is_string($annee) || $validator->errors()->has('annee_scolaire')) {
            return;
        }

        [$debut, $fin] = array_map('intval', explode('-', $annee));

        if ($fin !== $debut + 1) {
            $validator->errors()->add('annee_scolaire', 'Indiquez deux années qui se suivent (ex. 2025-2026).');
        }
    }

    /** Refuse un code déjà pris, ou le même nom la même année. Les classes supprimées sont ignorées. */
    private function verifierLesDoublons(Validator $validator, ?Classe $existante = null): void
    {
        if ($validator->errors()->isNotEmpty()) {
            return;
        }

        $autres = Classe::query()
            ->when($existante, fn($requete) => $requete->whereKeyNot($existante->id_classe))
            ->get(['code_classe', 'nom_classe', 'annee_scolaire']);

        $pareil = fn(?string $a, ?string $b): bool => Texte::normaliser($a) === Texte::normaliser($b);

        if (
            $this->has('code_classe') &&
            $autres->contains(fn(Classe $c) => $pareil($c->code_classe, $this->input('code_classe')))
        ) {
            $validator->errors()->add('code_classe', 'Ce code est déjà utilisé par une autre classe.');
        }

        if (!$this->hasAny(['nom_classe', 'annee_scolaire'])) {
            return;
        }

        $nom = $this->input('nom_classe', $existante?->nom_classe);
        $annee = $this->input('annee_scolaire', $existante?->annee_scolaire);

        if ($autres->contains(fn(Classe $c) => $pareil($c->nom_classe, $nom) && $c->annee_scolaire === $annee)) {
            $validator->errors()->add('nom_classe', 'Une autre classe porte déjà ce nom pour cette année scolaire.');
        }
    }
}
