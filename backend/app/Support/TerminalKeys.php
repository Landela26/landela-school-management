<?php

declare(strict_types=1);

namespace App\Support;

use App\Http\Middleware\RestrictTerminalKey;
use App\Models\Utilisateur;
use Illuminate\Support\Collection;
use Laravel\Sanctum\PersonalAccessToken;

/** Les clés des terminaux de pointage : des jetons Sanctum nommés `terminal:<nom>`. */
final class TerminalKeys
{
    private const PREFIX = 'terminal:';

    public static function create(Utilisateur $compte, string $nom): string
    {
        return $compte->createToken(self::PREFIX . $nom, [RestrictTerminalKey::ABILITY])->plainTextToken;
    }

    /**
     * Clés de ce terminal, sans tenir compte de la casse (comme MySQL, à la
     * différence de SQLite).
     *
     * @return Collection<int, PersonalAccessToken>
     */
    public static function for(string $nom): Collection
    {
        $recherche = mb_strtolower(self::PREFIX . $nom);

        return self::all()->filter(
            fn (PersonalAccessToken $cle): bool => mb_strtolower($cle->name) === $recherche
        );
    }

    /** @return list<string> */
    public static function names(): array
    {
        return self::all()
            ->map(fn (PersonalAccessToken $cle): string => substr($cle->name, strlen(self::PREFIX)))
            ->values()
            ->all();
    }

    /** @return Collection<int, PersonalAccessToken> */
    private static function all(): Collection
    {
        return PersonalAccessToken::query()
            ->where('name', 'like', self::PREFIX . '%')
            ->orderBy('name')
            ->get()
            ->toBase();
    }
}
