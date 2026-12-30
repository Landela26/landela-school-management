<?php

namespace App\Http\Controllers;

use App\Http\Requests\LoginRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;

class AuthController extends Controller
{
    /**
     * Connexion de l'utilisateur.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        // Pas de session : la requête ne vient pas d'une origine autorisée.
        if (!$request->hasSession()) {
            return response()->json([
                'success' => false,
                'message' => 'La connexion n’est possible que depuis l’application LANDELA.',
            ], 403);
        }

        if (!Auth::attempt($request->validated())) {
            return response()->json([
                'success' => false,
                'message' => 'Email ou mot de passe incorrect.',
            ], 401);
        }

        /** @var \App\Models\Utilisateur $user */
        $user = Auth::user();

        if (!$user->actif) {
            Auth::guard('web')->logout();

            return response()->json([
                'success' => false,
                'message' => 'Ce compte est désactivé. Contactez l’administrateur.',
            ], 403);
        }

        $request->session()->regenerate();

        $user->update([
            'derniere_connexion' => now(),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Connexion réussie.',
            'data' => [
                'user' => [
                    'id_utilisateur' => $user->id_utilisateur,
                    'username' => $user->username,
                    'email' => $user->email,
                    'role' => $user->role,
                ],
            ],
        ], 200);
    }

    /**
     * Retourne l'utilisateur actuellement connecté.
     */
    public function me(Request $request): JsonResponse
    {
        /** @var \App\Models\Utilisateur|null $user */
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Utilisateur non authentifié.',
            ], 401);
        }

        return response()->json([
            'success' => true,
            'message' => 'Informations de l’utilisateur récupérées avec succès.',
            'data' => [
                'id_utilisateur' => $user->id_utilisateur,
                'username' => $user->username,
                'email' => $user->email,
                'role' => $user->role,
                'actif' => $user->actif,
            ],
        ]);
    }

    /**
     * Déconnexion.
     */
    public function logout(Request $request): JsonResponse
    {
        if ($request->hasSession()) {
            Auth::guard('web')->logout();

            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json([
            'success' => true,
            'message' => 'Déconnexion réussie.',
        ]);
    }
}
