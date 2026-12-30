<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\AttendanceController;
use App\Http\Controllers\ClasseController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\EleveController;
use App\Http\Controllers\PersonnelController;
use App\Http\Controllers\SettingsController;
use App\Http\Middleware\EnsureAccountIsActive;
use App\Http\Middleware\EnsureAdministrator;
use App\Http\Middleware\RestrictTerminalKey;
use App\Http\Middleware\ThrottleLogin;
use Illuminate\Support\Facades\Route;

Route::post('/auth/login', [AuthController::class, 'login'])->middleware(ThrottleLogin::class);

// La clé d’un terminal de pointage n’ouvre que les routes listées dans RestrictTerminalKey.
Route::middleware(['auth:sanctum', EnsureAccountIsActive::class, RestrictTerminalKey::class])->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::get('/settings', [SettingsController::class, 'show']);
    Route::put('/settings', [SettingsController::class, 'update']);

    //dashboard route
    Route::get('/dashboard', [DashboardController::class, 'index']);

    //eleve route
    Route::get('/students', [EleveController::class, 'index']);
    Route::post('/students', [EleveController::class, 'store'])->middleware(EnsureAdministrator::class);
    Route::get('/students/deleted', [EleveController::class, 'deleted']);
    Route::delete('/students/{id}', [EleveController::class, 'destroy']);
    Route::post('/students/{id}/restore', [EleveController::class, 'restore']);
    Route::put('/students/{id}', [EleveController::class, 'update'])->middleware(EnsureAdministrator::class);
    Route::get('/students/{id}', [EleveController::class, 'show']);

    //attendance routes
    Route::get('/attendances', [AttendanceController::class, 'historique']);
    Route::post('/attendances', [AttendanceController::class, 'enregistrerPointageManuel']);
    Route::get('/nfc/cards', [AttendanceController::class, 'listerCartesNfc'])->name('nfc.cards');
    Route::get('/nfc/cards/{uid}/verify', [AttendanceController::class, 'verifierCarteNfc']);
    Route::post('/nfc/assign', [AttendanceController::class, 'assignerCarteNfc']);
    Route::post('/nfc/scan', [AttendanceController::class, 'scannerBadgeNfc'])->name('nfc.scan');

    //classe route
    Route::post('/classes', [ClasseController::class, 'store'])->middleware(EnsureAdministrator::class);
    Route::get('/classes', [ClasseController::class, 'index']);
    Route::get('/classes/{id}', [ClasseController::class, 'show']);
    Route::put('/classes/{id}', [ClasseController::class, 'update'])->middleware(EnsureAdministrator::class);
    Route::delete('/classes/{id}', [ClasseController::class, 'destroy'])->middleware(EnsureAdministrator::class);

    //personnel route
    Route::get('/personnels', [PersonnelController::class, 'index']);
    Route::post('/personnels', [PersonnelController::class, 'store']);
    Route::get('/personnels/{id}', [PersonnelController::class, 'show']);
    Route::put('/personnels/{id}', [PersonnelController::class, 'update']);
    Route::delete('/personnels/{id}', [PersonnelController::class, 'destroy']);
});
