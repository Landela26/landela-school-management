<?php

namespace App\Support;

use Illuminate\Support\Str;

class Texte
{
    /** Texte comparable : sans accents, majuscules ni espaces en trop (même règle que le front). */
    public static function normaliser(?string $texte): string
    {
        return Str::lower(Str::squish(Str::transliterate((string) $texte)));
    }
}
