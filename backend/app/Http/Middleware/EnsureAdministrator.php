<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Réserve une route aux rôles admin et super_admin. */
class EnsureAdministrator
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user()?->estAdministrateur()) {
            return $next($request);
        }

        return response()->json([
            'success' => false,
            'message' => 'Accès réservé aux administrateurs.',
        ], 403);
    }
}
