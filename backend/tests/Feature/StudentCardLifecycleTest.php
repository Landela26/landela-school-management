<?php

namespace Tests\Feature;

use App\Models\Eleve;
use App\Models\Utilisateur;
use App\Services\SchoolSettingsService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * F12, F13 — Que devient la carte d'un élève supprimé, restauré ou purgé.
 */
class StudentCardLifecycleTest extends TestCase
{
    use RefreshDatabase;

    private const UID = '04A1B2C3D4E5';

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(Carbon::parse('2026-10-05 07:30:00', config('app.timezone')));
        $this->actingAs(Utilisateur::factory()->create(['role' => 'admin']));
        app(SchoolSettingsService::class)->updateSettings(['student_deletion_delay_days' => 5]);
    }

    private function eleveAvecCarte(array $attributes = []): Eleve
    {
        $eleve = Eleve::factory()->create($attributes);
        $this->attribuer($eleve)->assertSuccessful();

        return $eleve;
    }

    private function attribuer(Eleve $eleve)
    {
        return $this->postJson('/api/nfc/assign', ['student_id' => $eleve->id_eleve, 'nfc_uid' => self::UID]);
    }

    private function scanner()
    {
        return $this->postJson('/api/nfc/scan', ['uid' => self::UID, 'status' => 'present']);
    }

    private function supprimerDepuis(Eleve $eleve, int $jours): void
    {
        $this->deleteJson('/api/students/' . $eleve->id_eleve)->assertOk();
        $eleve->refresh()->forceFill(['deleted_at' => now()->subDays($jours)])->saveQuietly();
    }

    public function test_the_card_of_a_deleted_student_cannot_record_attendance(): void
    {
        $eleve = $this->eleveAvecCarte();
        $this->deleteJson('/api/students/' . $eleve->id_eleve)->assertOk();

        $this->scanner()->assertNotFound();
        $this->assertDatabaseCount('presences', 0);
    }

    public function test_a_restored_student_gets_the_card_back(): void
    {
        $eleve = $this->eleveAvecCarte();
        $this->deleteJson('/api/students/' . $eleve->id_eleve)->assertOk();

        $this->postJson('/api/students/' . $eleve->id_eleve . '/restore')->assertOk();

        $this->scanner()->assertCreated()->assertJsonPath('data.id_eleve', $eleve->id_eleve);
    }

    public function test_the_card_of_a_deleted_student_can_be_given_to_another_one(): void
    {
        $ancien = $this->eleveAvecCarte();
        $this->deleteJson('/api/students/' . $ancien->id_eleve)->assertOk();
        $nouveau = Eleve::factory()->create();

        $this->attribuer($nouveau)->assertCreated();

        $this->assertDatabaseHas('attribution_cartes', [
            'id_eleve' => $ancien->id_eleve,
            'statut' => 'inactif',
            'motif_fin' => 'Carte reprise à un élève supprimé',
        ]);
        $this->scanner()->assertCreated()->assertJsonPath('data.id_eleve', $nouveau->id_eleve);

        // L'ancien élève revient, mais sans la carte.
        $this->postJson('/api/students/' . $ancien->id_eleve . '/restore')->assertOk();
        $this->attribuer($ancien)->assertConflict();
    }

    public function test_the_purge_frees_the_card_and_removes_the_photo(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('eleves/photo.jpg', 'x');
        $eleve = $this->eleveAvecCarte(['photo' => 'eleves/photo.jpg']);
        $this->supprimerDepuis($eleve, 6);

        Artisan::call('students:purge-expired');

        $this->assertDatabaseMissing('eleves', ['id_eleve' => $eleve->id_eleve]);
        $this->assertDatabaseHas('attribution_cartes', [
            'statut' => 'inactif',
            'motif_fin' => 'Élève supprimé définitivement',
        ]);
        $this->assertDatabaseMissing('attribution_cartes', ['statut' => 'actif']);
        Storage::disk('public')->assertMissing('eleves/photo.jpg');
    }

    public function test_a_student_added_again_cannot_be_restored_twice(): void
    {
        $identite = ['nom' => 'Mukendi', 'postnom' => 'Ilunga', 'prenom' => 'Grâce', 'date_naissance' => '2015-03-12'];
        $ancien = Eleve::factory()->create($identite);
        $this->deleteJson('/api/students/' . $ancien->id_eleve)->assertOk();
        Eleve::factory()->create([...$identite, 'prenom' => 'grace']);

        $this->postJson('/api/students/' . $ancien->id_eleve . '/restore')
            ->assertConflict()
            ->assertJsonPath('message', 'Un élève avec le même nom et la même date de naissance a été ajouté depuis.');

        $this->assertSoftDeleted('eleves', ['id_eleve' => $ancien->id_eleve]);
    }
}
