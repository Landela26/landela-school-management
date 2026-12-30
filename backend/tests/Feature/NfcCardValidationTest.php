<?php

namespace Tests\Feature;

use App\Models\AttributionCarte;
use App\Models\CarteNfc;
use App\Models\Eleve;
use App\Models\Personnel;
use App\Models\Utilisateur;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * F15 — Numéro de carte invalide, carte déjà utilisée.
 */
class NfcCardValidationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(Utilisateur::factory()->create(['role' => 'admin']));
    }

    private function attribuer(string $uid, ?Eleve $eleve = null)
    {
        $eleve ??= Eleve::factory()->create();

        return $this->postJson('/api/nfc/assign', ['student_id' => $eleve->id_eleve, 'nfc_uid' => $uid]);
    }

    public function test_a_mistyped_number_is_refused_instead_of_being_shortened(): void
    {
        foreach (['04A1B2C3é', '04A1B2C3#D4E5', '04A1B2C3Z1', '04A1B2C3D', '04A1B2'] as $uid) {
            $this->attribuer($uid)->assertUnprocessable()->assertJsonValidationErrors('nfc_uid');
        }

        $this->assertDatabaseCount('cartes_nfc', 0);
    }

    public function test_the_usual_separators_are_accepted(): void
    {
        $this->attribuer(' 04:a1-b2 c3.d4 ')
            ->assertCreated()
            ->assertJsonPath('data.nfc_uid', '04A1B2C3D4');
    }

    public function test_the_reader_may_send_the_number_with_separators(): void
    {
        $eleve = Eleve::factory()->create();
        $this->attribuer('04A1B2C3D4E5', $eleve)->assertCreated();

        $this->getJson('/api/nfc/cards/04:a1:b2:c3:d4:e5/verify')->assertOk()->assertJsonPath('data', true);

        $this->postJson('/api/nfc/scan', ['uid' => '04:a1:b2:c3:d4:e5', 'status' => 'present'])
            ->assertCreated()
            ->assertJsonPath('data.id_eleve', $eleve->id_eleve);
    }

    public function test_a_staff_card_cannot_be_given_to_a_student(): void
    {
        AttributionCarte::factory()->create([
            'id_carte' => CarteNfc::factory()->create(['uid' => '04A1B2C3D4E5']),
            'id_eleve' => null,
            'id_personnel' => Personnel::factory()->create()->id_personnel,
        ]);

        $this->attribuer('04A1B2C3D4E5')
            ->assertConflict()
            ->assertJsonPath('message', 'Cette carte NFC est déjà attribuée à un membre du personnel.');
    }

    public function test_no_student_is_created_when_the_card_is_taken(): void
    {
        $this->attribuer('04A1B2C3D4E5')->assertCreated();

        $this->postJson('/api/students', [
            'nom' => 'Mukendi',
            'postnom' => 'Ilunga',
            'prenom' => 'Grâce',
            'sexe' => 'F',
            'dateNaissance' => '2015-03-12',
            'adresse' => 'Kinshasa',
            'nfc_uid' => '04A1B2C3D4E5',
        ])->assertConflict();

        $this->assertDatabaseMissing('eleves', ['nom' => 'Mukendi']);
    }
}
