<?php

namespace App\Http\Controllers;

use App\Exceptions\AttendanceAlreadyRecordedException;
use App\Http\Requests\IndexAttendanceRequest;
use App\Http\Requests\StoreAttendanceRequest;
use App\Http\Requests\StoreNfcScanRequest;
use App\Http\Requests\AssignNfcCardRequest;
use App\Models\CarteNfc;
use App\Exceptions\NfcAssignmentException;
use App\Services\AttendanceService;
use App\Services\NfcAssignmentService;
use Illuminate\Http\JsonResponse;

class AttendanceController extends Controller
{
    public function __construct(
        private readonly AttendanceService $attendanceService,
        private readonly NfcAssignmentService $nfcAssignmentService
    ) {}

    public function assignerCarteNfc(AssignNfcCardRequest $request): JsonResponse
    {
        if ($response = $this->authorizeAdministrator($request)) {
            return $response;
        }

        try {
            $result = $this->nfcAssignmentService->assign(
                $request->integer('student_id'),
                $request->string('nfc_uid')->toString()
            );
        } catch (NfcAssignmentException $exception) {
            return response()->json([
                'success' => false,
                'message' => $exception->getMessage(),
            ], $exception->status());
        }

        return response()->json([
            'success' => true,
            'message' => $result['replaced']
                ? 'Carte NFC remplacée avec succès.'
                : ($result['status'] === 200
                    ? 'Cette carte NFC est déjà attribuée à cet élève.'
                    : 'Carte NFC attribuée avec succès.'),
            'data' => [
                'student_id' => $result['attribution']->id_eleve,
                'nfc_uid' => $result['attribution']->carte->uid,
                'replaced' => $result['replaced'],
                'attribution' => $result['attribution'],
            ],
        ], $result['status']);
    }

    private function authorizeAdministrator(AssignNfcCardRequest $request): ?JsonResponse
    {
        if (in_array($request->user()?->role, ['admin', 'super_admin'], true)) {
            return null;
        }

        return response()->json([
            'success' => false,
            'message' => 'Accès réservé aux administrateurs.',
        ], 403);
    }

    public function historique(IndexAttendanceRequest $request): JsonResponse
    {
        $resultat = $this->attendanceService->historique($request->validated());

        return response()->json([
            'success' => true,
            'message' => empty($resultat['data'])
                ? 'Aucun pointage ne correspond aux critères sélectionnés.'
                : 'Historique des présences récupéré avec succès.',
            'data' => $resultat['data'],
            'pagination' => $resultat['pagination'],
        ]);
    }

    public function listerCartesNfc(): JsonResponse
    {
        $cartes = $this->attendanceService->listerCartesNfc();

        return response()->json([
            'success' => true,
            'message' => 'Liste des cartes NFC récupérée avec succès.',
            'data' => $cartes,
        ]);
    }

    public function verifierCarteNfc(string $uid): JsonResponse
    {
        $verifiee = $this->attendanceService->verifierCarteNfc(CarteNfc::normaliserUid($uid));

        return response()->json([
            'success' => true,
            'message' => 'Vérification de la carte NFC effectuée.',
            'data' => $verifiee,
        ]);
    }

    public function enregistrerPointageManuel(StoreAttendanceRequest $request): JsonResponse
    {
        try {
            $presence = $this->attendanceService->enregistrerPointageManuel(
                $request->integer('student_id'),
                $request->string('status')->toString(),
                $request->input('remarque'),
                $request->input('heure')
            );
        } catch (AttendanceAlreadyRecordedException $exception) {
            return response()->json([
                'success' => false,
                'message' => $exception->getMessage(),
            ], 409);
        }

        return response()->json([
            'success' => true,
            'message' => 'Présence enregistrée avec succès.',
            'data' => $presence->load('attribution'),
        ], 201);
    }

    public function scannerBadgeNfc(StoreNfcScanRequest $request): JsonResponse
    {
        //verify the NFC card and record attendance
        if (!$this->attendanceService->verifierCarteNfc($request->string('uid')->toString())) {
            return response()->json([
                'success' => false,
                'message' => 'Carte NFC invalide ou inactive.',
            ], 404);
        }
        try {
            // Une carte passée vaut « présent maintenant » : le serveur en déduit
            // l'heure et le retard, rien de tout cela ne vient du lecteur.
            $presence = $this->attendanceService->scannerBadgeNfc(
                $request->string('uid')->toString(),
                'present',
                $request->input('remarque')
            );
        } catch (AttendanceAlreadyRecordedException $exception) {
            return response()->json([
                'success' => false,
                'message' => $exception->getMessage(),
            ], 409);
        }

        return response()->json([
            'success' => true,
            'message' => 'Pointage NFC enregistré avec succès.',
            'data' => $presence->load('attribution'),
        ], 201);
    }
}
