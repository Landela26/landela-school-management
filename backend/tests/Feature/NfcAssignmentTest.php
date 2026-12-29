<?php

namespace Tests\Feature;

use App\Models\AttributionCarte;
use App\Models\CarteNfc;
use App\Models\Eleve;
use App\Models\Utilisateur;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class NfcAssignmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_administrator_can_assign_a_card_to_a_student(): void
    {
        $eleve = Eleve::factory()->create();
        $admin = Utilisateur::factory()->create(['role' => 'admin']);

        $this->actingAs($admin)
            ->postJson('/api/nfc/assign', [
                'student_id' => $eleve->id_eleve,
                'nfc_uid' => '04a1-b2c3-d4e5',
            ])
            ->assertCreated()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.student_id', $eleve->id_eleve)
            ->assertJsonPath('data.nfc_uid', '04A1B2C3D4E5')
            ->assertJsonPath('data.replaced', false);

        $this->assertDatabaseHas('cartes_nfc', [
            'uid' => '04A1B2C3D4E5',
            'statut' => 'actif',
        ]);
        $this->assertDatabaseHas('attribution_cartes', [
            'id_eleve' => $eleve->id_eleve,
            'statut' => 'actif',
        ]);
    }

    public function test_reassigning_the_same_card_is_idempotent(): void
    {
        $eleve = Eleve::factory()->create();
        $admin = Utilisateur::factory()->create(['role' => 'admin']);
        $carte = CarteNfc::factory()->create(['uid' => '04A1B2C3D4E5']);
        AttributionCarte::factory()->create([
            'id_carte' => $carte->id,
            'id_eleve' => $eleve->id_eleve,
        ]);

        $this->actingAs($admin)
            ->postJson('/api/nfc/assign', [
                'student_id' => $eleve->id_eleve,
                'nfc_uid' => '04A1B2C3D4E5',
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.replaced', false);

        $this->assertDatabaseCount('attribution_cartes', 1);
    }

    public function test_card_assigned_to_another_student_is_rejected(): void
    {
        $eleve1 = Eleve::factory()->create();
        $eleve2 = Eleve::factory()->create();
        $admin = Utilisateur::factory()->create(['role' => 'admin']);
        $carte = CarteNfc::factory()->create(['uid' => '04A1B2C3D4E5']);
        AttributionCarte::factory()->create([
            'id_carte' => $carte->id,
            'id_eleve' => $eleve1->id_eleve,
        ]);

        $this->actingAs($admin)
            ->postJson('/api/nfc/assign', [
                'student_id' => $eleve2->id_eleve,
                'nfc_uid' => '04A1B2C3D4E5',
            ])
            ->assertConflict()
            ->assertJsonPath('success', false)
            ->assertJsonPath('message', 'Cette carte NFC est déjà attribuée à un autre élève.');
    }

    public function test_replacing_a_card_deactivates_the_old_assignment(): void
    {
        $eleve = Eleve::factory()->create();
        $admin = Utilisateur::factory()->create(['role' => 'super_admin']);
        $oldCard = CarteNfc::factory()->create(['uid' => '04A1B2C3D4E5']);
        $oldAssignment = AttributionCarte::factory()->create([
            'id_carte' => $oldCard->id,
            'id_eleve' => $eleve->id_eleve,
        ]);

        $this->actingAs($admin)
            ->postJson('/api/nfc/assign', [
                'student_id' => $eleve->id_eleve,
                'nfc_uid' => '04F6A7B8C9D0',
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.replaced', true)
            ->assertJsonPath('data.nfc_uid', '04F6A7B8C9D0');

        $this->assertDatabaseHas('attribution_cartes', [
            'id' => $oldAssignment->id,
            'statut' => 'inactif',
            'motif_fin' => 'Remplacement de carte NFC',
        ]);
        $this->assertDatabaseHas('attribution_cartes', [
            'id_eleve' => $eleve->id_eleve,
            'statut' => 'actif',
        ]);

        $this->actingAs($admin)
            ->getJson('/api/nfc/cards/' . $oldCard->uid . '/verify')
            ->assertOk()
            ->assertJsonPath('data', false);
    }

    public function test_unknown_student_and_invalid_uid_return_explicit_errors(): void
    {
        $admin = Utilisateur::factory()->create(['role' => 'admin']);

        $this->actingAs($admin)
            ->postJson('/api/nfc/assign', [
                'student_id' => 999999,
                'nfc_uid' => '04A1B2C3D4E5',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('student_id');

        $this->actingAs($admin)
            ->postJson('/api/nfc/assign', [
                'student_id' => Eleve::factory()->create()->id_eleve,
                'nfc_uid' => 'NOT-HEX',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('nfc_uid');
    }

    public function test_uid_longer_than_the_database_column_is_rejected(): void
    {
        $admin = Utilisateur::factory()->create(['role' => 'admin']);
        $tooLong = str_repeat('A', 37);

        $this->actingAs($admin)
            ->postJson('/api/nfc/assign', [
                'student_id' => Eleve::factory()->create()->id_eleve,
                'nfc_uid' => $tooLong,
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('nfc_uid');

        $this->actingAs($admin)
            ->postJson('/api/students', [
                'nom' => 'Test',
                'postnom' => 'NFC',
                'prenom' => 'Long',
                'sexe' => 'F',
                'dateNaissance' => '2012-05-10',
                'adresse' => 'Kinshasa',
                'nfc_uid' => $tooLong,
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('nfc_uid');

        $this->assertDatabaseCount('cartes_nfc', 0);
    }

    public function test_assignment_requires_authentication_and_administrator_role(): void
    {
        $eleve = Eleve::factory()->create();

        $this->postJson('/api/nfc/assign', [
            'student_id' => $eleve->id_eleve,
            'nfc_uid' => '04A1B2C3D4E5',
        ])
            ->assertUnauthorized();

        $nonAdministrator = new Utilisateur();
        $nonAdministrator->role = 'teacher';

        $this->actingAs($nonAdministrator)
            ->postJson('/api/nfc/assign', [
                'student_id' => $eleve->id_eleve,
                'nfc_uid' => '04A1B2C3D4E5',
            ])
            ->assertForbidden()
            ->assertJsonPath('success', false);
    }

    public function test_student_creation_can_assign_an_nfc_card(): void
    {
        $admin = Utilisateur::factory()->create(['role' => 'admin']);

        $this->actingAs($admin)
            ->postJson('/api/students', [
                'matricule' => 'ELV-NFC-001',
                'nom' => 'Test',
                'postnom' => 'NFC',
                'prenom' => 'Carte',
                'sexe' => 'M',
                'dateNaissance' => '2012-05-10',
                'adresse' => 'Kinshasa',
                'nfc_uid' => '04A1-B2C3-D4E5',
            ])
            ->assertCreated()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.attributions_cartes.0.carte.uid', '04A1B2C3D4E5');

        $eleve = Eleve::where('matricule', 'ELV-NFC-001')->firstOrFail();
        $this->assertDatabaseHas('attribution_cartes', [
            'id_eleve' => $eleve->id_eleve,
            'statut' => 'actif',
        ]);
    }
}
