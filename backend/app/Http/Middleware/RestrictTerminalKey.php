<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Limite la clé d'un terminal de pointage aux routes du pointage. Les sessions
 * du front et les jetons sans restriction (capacité `*`) passent partout. Tout
 * le reste est refusé par défaut, y compris les routes ajoutées plus tard.
 */
class RestrictTerminalKey
{
    public const ABILITY = 'nfc:scan';

    /** Noms des routes ouvertes à la clé d'un terminal. */
    private const ROUTES = ['nfc.cards', 'nfc.scan'];

    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->user()?->currentAccessToken();

        // Aucun jeton : rien à restreindre. Une session porte un jeton
        // éphémère de Sanctum, qui accorde toutes les capacités.
        if (
            $token === null ||
            $token->can('*') ||
            ($token->can(self::ABILITY) && $request->routeIs(...self::ROUTES))
        ) {
            return $next($request);
        }

        return response()->json([
            'success' => false,
            'message' => 'Cette clé d’accès est limitée au pointage.',
        ], 403);
    }
}
