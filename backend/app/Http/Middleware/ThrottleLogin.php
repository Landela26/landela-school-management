<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Limite les essais de connexion. La tentative est comptée AVANT la vérification
 * du mot de passe (des requêtes simultanées ne passent donc pas toutes), puis
 * retirée du compte si la connexion réussit.
 */
class ThrottleLogin
{
    /** Essais ratés autorisés par minute pour un même e-mail et une même adresse IP. */
    private const ATTEMPTS_PER_ACCOUNT = 5;

    /** Essais ratés autorisés par minute pour une adresse IP, tous comptes confondus. */
    private const ATTEMPTS_PER_IP = 20;

    private const DECAY_SECONDS = 60;

    public function handle(Request $request, Closure $next): Response
    {
        $email = $request->input('email');
        $ipKey = 'login:' . $request->ip();
        // MySQL confond casse, accents et caractères pleine chasse : la clé aussi.
        $account = is_string($email) ? Str::transliterate(Str::lower($email)) : '';
        $accountKey = 'login:' . $account . '|' . $request->ip();

        if (
            RateLimiter::hit($accountKey, self::DECAY_SECONDS) > self::ATTEMPTS_PER_ACCOUNT ||
            RateLimiter::hit($ipKey, self::DECAY_SECONDS) > self::ATTEMPTS_PER_IP
        ) {
            return response()->json([
                'success' => false,
                'message' => 'Trop de tentatives. Patientez une minute, puis réessayez.',
            ], 429, ['Retry-After' => self::DECAY_SECONDS]);
        }

        $response = $next($request);

        if ($response->isSuccessful()) {
            RateLimiter::clear($accountKey);
            RateLimiter::decrement($ipKey, self::DECAY_SECONDS);
        }

        return $response;
    }
}
