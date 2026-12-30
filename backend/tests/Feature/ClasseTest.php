<?php

namespace Tests\Feature;

use App\Models\Classe;
use App\Models\Eleve;
use App\Models\Personnel;
use App\Models\Utilisateur;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * F14 — Classes : créer, modifier, supprimer.
 */
class ClasseTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(Utilisateur::factory()->create());
    }

    private function payload(array $attributes = []): array
    {
        return [
            'code_classe' => '6A-2025',
            'nom_classe' => '6ème A',
            'niveau' => '6ème',
            'annee_scolaire' => '2025-2026',
            'id_enseignant' => Personnel::factory()->create(['estEnseignant' => true])->id_personnel,
            ...$attributes,
        ];
    }

    private function classe(array $attributes = []): Classe
    {
        return Classe::factory()->create([
            'code_classe' => '6A-2025',
            'nom_classe' => '6ème A',
            'annee_scolaire' => '2025-2026',
            ...$attributes,
        ]);
    }

    public function test_a_class_can_be_created_modified_and_deleted(): void
    {
        $id = $this->postJson('/api/classes', $this->payload())->assertCreated()->json('data.id_classe');

        $this->putJson('/api/classes/' . $id, $this->payload(['nom_classe' => '6ème B']))
            ->assertOk()
            ->assertJsonPath('data.nom_classe', '6ème B');

        $this->deleteJson('/api/classes/' . $id)->assertOk();
        $this->assertSoftDeleted('classes', ['id_classe' => $id]);
    }

    public function test_a_code_already_used_is_rejected_whatever_its_case(): void
    {
        $this->classe();

        $this->postJson('/api/classes', $this->payload(['code_classe' => ' 6a-2025 ', 'nom_classe' => 'Autre']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('code_classe');
    }

    public function test_the_same_name_in_the_same_year_is_rejected_whatever_its_accents(): void
    {
        $this->classe();

        $this->postJson('/api/classes', $this->payload(['code_classe' => 'NEUF', 'nom_classe' => '6EME  a']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('nom_classe');
    }

    public function test_the_same_name_is_allowed_in_another_year(): void
    {
        $this->classe();

        $this->postJson('/api/classes', $this->payload(['code_classe' => '6A-2026', 'annee_scolaire' => '2026-2027']))
            ->assertCreated();
    }

    public function test_a_class_cannot_take_the_code_or_name_of_another_one(): void
    {
        $this->classe();
        $autre = $this->classe(['code_classe' => '5A', 'nom_classe' => '5ème A']);

        $this->putJson('/api/classes/' . $autre->id_classe, ['code_classe' => '6A-2025'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('code_classe');

        $this->putJson('/api/classes/' . $autre->id_classe, ['nom_classe' => '6ème A'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('nom_classe');
    }

    public function test_a_class_can_be_saved_again_without_changes(): void
    {
        $classe = $this->classe();

        $this->putJson('/api/classes/' . $classe->id_classe, [
            'code_classe' => '6A-2025',
            'nom_classe' => '6ème A',
            'annee_scolaire' => '2025-2026',
        ])->assertOk();
    }

    public function test_the_code_of_a_deleted_class_can_be_used_again(): void
    {
        $this->classe()->delete();

        $this->postJson('/api/classes', $this->payload())->assertCreated();
    }

    public function test_the_two_years_must_follow_each_other(): void
    {
        $this->postJson('/api/classes', $this->payload(['annee_scolaire' => '2026-2020']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('annee_scolaire');
    }

    public function test_a_class_with_students_cannot_be_deleted(): void
    {
        $classe = $this->classe();
        Eleve::factory()->count(2)->create(['classe_id' => $classe->id_classe]);

        $this->deleteJson('/api/classes/' . $classe->id_classe)
            ->assertConflict()
            ->assertJsonPath('success', false)
            ->assertJsonPath('message', 'Cette classe a encore 2 élève(s). Changez-les de classe avant de la supprimer.');

        $this->assertNotSoftDeleted('classes', ['id_classe' => $classe->id_classe]);
    }

    public function test_a_student_in_the_trash_does_not_block_and_leaves_the_deleted_class(): void
    {
        $classe = $this->classe();
        $eleve = Eleve::factory()->create(['classe_id' => $classe->id_classe]);
        $eleve->delete();

        $this->deleteJson('/api/classes/' . $classe->id_classe)->assertOk();

        $this->assertNull(Eleve::withTrashed()->find($eleve->id_eleve)->classe_id);
    }
}
