<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/** Refuse un compte désactivé, même avec une session ou un jeton déjà ouverts. */
class EnsureAccountIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user()?->actif !== false) {
            return $next($request);
        }

        if ($request->hasSession()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
        }

        return response()->json([
            'success' => false,
            'message' => 'Ce compte est désactivé. Contactez l’administrateur.',
        ], 401);
    }
}
