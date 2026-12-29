<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\AttendanceController;
use App\Http\Controllers\ClasseController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\EleveController;
use App\Http\Controllers\PersonnelController;
use App\Http\Controllers\SettingsController;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;

Route::middleware([StartSession::class])->group(function () {

    Route::post('/auth/login', [AuthController::class, 'login']);

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::get('/settings', [SettingsController::class, 'show']);
        Route::put('/settings', [SettingsController::class, 'update']);
    });

    //dashboard route
    Route::middleware('auth:sanctum')->get('/dashboard', [DashboardController::class, 'index']);

    //eleve route
    Route::middleware('auth:sanctum')->get("/students", [EleveController::class, 'index']);
    Route::middleware('auth:sanctum')->post("/students", [EleveController::class, 'store']);
    Route::middleware('auth:sanctum')->get("/students/deleted", [EleveController::class, 'deleted']);
    Route::middleware('auth:sanctum')->delete("/students/{id}", [EleveController::class, 'destroy']);
    Route::middleware('auth:sanctum')->post("/students/{id}/restore", [EleveController::class, 'restore']);
    Route::middleware('auth:sanctum')->put("/students/{id}", [EleveController::class, 'update']);
    Route::middleware('auth:sanctum')->get("/students/{id}", [EleveController::class, 'show']);

    //attendance routes
    Route::middleware('auth:sanctum')->get('/attendances', [AttendanceController::class, 'historique']);
    Route::middleware('auth:sanctum')->post('/attendances', [AttendanceController::class, 'enregistrerPointageManuel']);
    Route::middleware('auth:sanctum')->get('/nfc/cards', [AttendanceController::class, 'listerCartesNfc']);
    Route::middleware('auth:sanctum')->get('/nfc/cards/{uid}/verify', [AttendanceController::class, 'verifierCarteNfc']);
    Route::middleware('auth:sanctum')->post('/nfc/assign', [AttendanceController::class, 'assignerCarteNfc']);
    Route::middleware('auth:sanctum')->post('/nfc/scan', [AttendanceController::class, 'scannerBadgeNfc']);

    //classe route
    Route::middleware('auth:sanctum')->post('/classes', [ClasseController::class, 'store']);
    Route::middleware('auth:sanctum')->get('/classes', [ClasseController::class, 'index']);
    Route::middleware('auth:sanctum')->get('/classes/{id}', [ClasseController::class, 'show']);
    Route::middleware('auth:sanctum')->put('/classes/{id}', [ClasseController::class, 'update']);
    Route::middleware('auth:sanctum')->delete('/classes/{id}', [ClasseController::class, 'destroy']);


    //personnel route
    Route::middleware('auth:sanctum')->get('/personnels', [PersonnelController::class, 'index']);
    Route::middleware('auth:sanctum')->post('/personnels', [PersonnelController::class, 'store']);
    Route::middleware('auth:sanctum')->get('/personnels/{id}', [PersonnelController::class, 'show']);
    Route::middleware('auth:sanctum')->put('/personnels/{id}', [PersonnelController::class, 'update']);
    Route::middleware('auth:sanctum')->delete('/personnels/{id}', [PersonnelController::class, 'destroy']);
});
