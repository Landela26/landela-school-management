<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreEleveRequest;
use App\Http\Requests\UpdateEleveRequest;
use App\Exceptions\NfcAssignmentException;
use App\Models\Eleve;
use App\Services\EleveService;
use App\Services\SchoolSettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class EleveController extends Controller
{
    public function __construct(
        private readonly EleveService $eleveService,
        private readonly SchoolSettingsService $settingsService
    ) {}


    /**
     * Liste des élèves avec pagination et filtres.
     *
     * Filtres disponibles :
     * - nom
     * - postnom
     * - prenom
     * - matricule
     * - sexe
     * - date de naissance
     * - adresse
     * - statut
     * - classe_id
     */
    public function index(Request $request): JsonResponse
    {
        $query = Eleve::with(['classe', 'attributionsCartes.carte']);

        /*
         * Nettoyage des paramètres de recherche.
         *
         * trim() permet notamment d'éviter qu'une valeur composée
         * uniquement d'espaces soit considérée comme une recherche.
         */
        $recherche = trim((string) $request->input('search', $request->input('nom', '')));
        $postnom = trim((string) $request->input('postnom', ''));
        $prenom = trim((string) $request->input('prenom', ''));
        $matricule = trim((string) $request->input('matricule', ''));
        $sexe = trim((string) $request->input('sexe', ''));
        $dateNaissance = trim((string) $request->input('dateNaissance', ''));
        $adresse = trim((string) $request->input('adresse', ''));
        $statut = trim((string) $request->input('statut', ''));

        /*
         * Filtres textuels.
         */
        if ($recherche !== '') {
            $termes = preg_split('/\s+/', $recherche, -1, PREG_SPLIT_NO_EMPTY);

            $query->where(function ($requete) use ($termes) {
                foreach ($termes as $terme) {
                    $requete->where(function ($sousRequete) use ($terme) {
                        $valeur = "%{$terme}%";

                        $sousRequete
                            ->where('nom', 'like', $valeur)
                            ->orWhere('postnom', 'like', $valeur)
                            ->orWhere('prenom', 'like', $valeur)
                            ->orWhere('matricule', 'like', $valeur);
                    });
                }
            });
        }

        if ($postnom !== '') {
            $query->where('postnom', 'like', "%{$postnom}%");
        }

        if ($prenom !== '') {
            $query->where('prenom', 'like', "%{$prenom}%");
        }

        if ($matricule !== '') {
            $query->where('matricule', 'like', "%{$matricule}%");
        }

        /*
         * Filtres exacts.
         */
        if ($sexe !== '') {
            $query->where('sexe', $sexe);
        }

        if ($dateNaissance !== '') {
            $query->whereDate('date_naissance', $dateNaissance);
        }

        if ($adresse !== '') {
            $query->where('adresse', 'like', "%{$adresse}%");
        }

        if ($statut !== '') {
            $query->where('statut', $statut);
        }

        if ($request->filled('classe_id')) {
            $query->where('classe_id', $request->integer('classe_id'));
        }

        /*
         * Nombre d'éléments par page.
         *
         * Valeur par défaut : 20
         * Minimum : 1
         * Maximum : 100
         */
        $parPage = min(
            max((int) $request->input('per_page', 20), 1),
            100
        );

        /*
         * Numéro de page demandé.
         */
        $pageDemandee = max(
            (int) $request->input('page', 1),
            1
        );

        /*
         * Calcul du nombre total de résultats.
         */
        $total = (clone $query)->count();

        /*
         * Aucun résultat.
         */
        if ($total === 0) {
            return response()->json([
                'success' => true,
                'message' => 'Aucun élève ne correspond aux critères de recherche.',
                'data' => [],
                'pagination' => [
                    'page_courante' => 1,
                    'derniere_page' => 1,
                    'par_page' => $parPage,
                    'total' => 0,
                    'de' => null,
                    'a' => null,
                ],
            ]);
        }

        /*
         * Calcul de la dernière page.
         */
        $dernierePage = (int) ceil($total / $parPage);

        /*
         * Si la page demandée dépasse la dernière page,
         * on utilise automatiquement la dernière page disponible.
         *
         * Exemple :
         * page demandée = 4
         * dernière page = 2
         * page utilisée = 2
         */
        $pageCourante = min(
            $pageDemandee,
            $dernierePage
        );

        /*
         * Récupération des élèves.
         */
        $eleves = $query
            ->orderByDesc('id_eleve')
            ->paginate(
                $parPage,
                ['*'],
                'page',
                $pageCourante
            );

        return response()->json([
            'success' => true,
            'message' => 'Liste des élèves récupérée avec succès.',
            'data' => $eleves->items(),
            'pagination' => [
                'page_courante' => $eleves->currentPage(),
                'derniere_page' => $eleves->lastPage(),
                'par_page' => $eleves->perPage(),
                'total' => $eleves->total(),
                'de' => $eleves->firstItem(),
                'a' => $eleves->lastItem(),
            ],
        ]);
    }

    /**
     * Créer un nouvel élève.
     */
    public function store(StoreEleveRequest $request): JsonResponse
    {
        try {
            $eleve = $this->eleveService->creer(
                $request->validated()
            );
        } catch (NfcAssignmentException $exception) {
            return response()->json([
                'success' => false,
                'message' => $exception->getMessage(),
            ], $exception->status());
        }

        return response()->json([
            'success' => true,
            'message' => 'Élève créé avec succès.',
            'data' => $eleve,
        ], 201);
    }

    /**
     * Modifier un élève existant.
     */
    public function update(UpdateEleveRequest $request, $id): JsonResponse
    {

        $eleve = Eleve::with(['classe', 'attributionsCartes.carte'])->find($id);
        if (!$eleve) {
            return response()->json([
                'success' => false,
                'message' => 'Élève non trouvé.',
            ], 404);
        }
        $eleve_updated = $this->eleveService->modifier(
            $eleve,
            $request->validated()
        );
        return response()->json([
            'success' => true,
            'message' => 'Élève modifié avec succès.',
            'data' => $eleve_updated,
        ], 200);
    }
    public function show(string $id): JsonResponse
    {
        $eleve = Eleve::with(['classe', 'attributionsCartes.carte'])->find($id);
        if (!$eleve) {
            return response()->json([
                'success' => false,
                'message' => 'Élève non trouvé.',
            ], 404);
        }
        return response()->json([
            'success' => true,
            'message' => 'Élève récupéré avec succès.',
            'data' => $eleve,
        ], 200);
    }

    public function deleted(Request $request): JsonResponse
    {
        if ($response = $this->authorizeAdministrator($request)) {
            return $response;
        }

        $gracePeriodDays = $this->settingsService->getSettings()['student_deletion_delay_days'];
        $cutoff = now()->subDays($gracePeriodDays);
        $query = Eleve::onlyTrashed()
            ->with('classe')
            ->where('deleted_at', '>', $cutoff);

        $perPage = min(max((int) $request->input('per_page', 20), 1), 100);
        $total = (clone $query)->count();
        $lastPage = max((int) ceil($total / $perPage), 1);
        $page = min(max((int) $request->input('page', 1), 1), $lastPage);
        $eleves = $query
            ->orderByDesc('deleted_at')
            ->paginate($perPage, ['*'], 'page', $page);

        return response()->json([
            'success' => true,
            'message' => $eleves->isEmpty()
                ? 'Aucun élève supprimé ne peut être réintégré.'
                : 'Liste des élèves supprimés récupérée avec succès.',
            'data' => $eleves->items(),
            'pagination' => [
                'page_courante' => $eleves->currentPage(),
                'derniere_page' => $eleves->lastPage(),
                'par_page' => $eleves->perPage(),
                'total' => $eleves->total(),
                'de' => $eleves->firstItem(),
                'a' => $eleves->lastItem(),
            ],
        ]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        if ($response = $this->authorizeAdministrator($request)) {
            return $response;
        }

        $eleve = Eleve::find($id);
        if (!$eleve) {
            return response()->json([
                'success' => false,
                'message' => 'Élève non trouvé ou déjà supprimé.',
            ], 404);
        }

        $eleve->delete();

        return response()->json([
            'success' => true,
            'message' => 'Élève supprimé avec succès.',
            'data' => $eleve,
        ]);
    }

    public function restore(Request $request, string $id): JsonResponse
    {
        if ($response = $this->authorizeAdministrator($request)) {
            return $response;
        }

        $eleve = Eleve::withTrashed()->find($id);
        if (!$eleve) {
            return response()->json([
                'success' => false,
                'message' => 'Élève non trouvé.',
            ], 404);
        }

        if (!$eleve->trashed()) {
            return response()->json([
                'success' => false,
                'message' => 'Cet élève est déjà actif.',
            ], 409);
        }

        $gracePeriodDays = $this->settingsService->getSettings()['student_deletion_delay_days'];
        if (!$eleve->deleted_at->copy()->addDays($gracePeriodDays)->isFuture()) {
            return response()->json([
                'success' => false,
                'message' => 'La période de réintégration de cet élève est expirée.',
            ], 410);
        }

        if (
            $eleve->matricule !== null &&
            Eleve::query()
                ->where('matricule', $eleve->matricule)
                ->where('id_eleve', '!=', $eleve->id_eleve)
                ->exists()
        ) {
            return response()->json([
                'success' => false,
                'message' => 'Un autre élève utilise déjà ce matricule.',
            ], 409);
        }

        $homonyme = Eleve::homonyme(
            $eleve->nom,
            $eleve->postnom,
            $eleve->prenom,
            $eleve->date_naissance->toDateString()
        );
        if ($homonyme) {
            return response()->json([
                'success' => false,
                'message' => 'Un élève avec le même nom et la même date de naissance a été ajouté depuis.',
            ], 409);
        }

        $eleve->restore();
        $eleve->load('classe');

        return response()->json([
            'success' => true,
            'message' => 'Élève réintégré avec succès.',
            'data' => $eleve,
        ]);
    }

    private function authorizeAdministrator(Request $request): ?JsonResponse
    {
        if (in_array($request->user()?->role, ['admin', 'super_admin'], true)) {
            return null;
        }

        return response()->json([
            'success' => false,
            'message' => 'Accès réservé aux administrateurs.',
        ], 403);
    }
}
