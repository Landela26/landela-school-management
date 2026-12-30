<?php

namespace Tests\Feature;

use App\Models\Classe;
use App\Models\Eleve;
use App\Models\Utilisateur;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * F03, F04, F07 — Contrôles à l'ajout et à la modification d'un élève.
 */
class StudentFormTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(Carbon::parse('2026-10-05 09:00:00', config('app.timezone')));
        $this->actingAs(Utilisateur::factory()->create(['role' => 'admin']));
    }

    private function payload(array $attributes = []): array
    {
        return [
            'nom' => 'Mukendi',
            'postnom' => 'Ilunga',
            'prenom' => 'Grâce',
            'sexe' => 'F',
            'dateNaissance' => '2015-03-12',
            'adresse' => 'Kinshasa',
            ...$attributes,
        ];
    }

    public function test_a_student_can_be_added_to_a_class(): void
    {
        $classe = Classe::factory()->create(['nom_classe' => '6ème A']);

        $this->postJson('/api/students', $this->payload(['classe_id' => $classe->id_classe]))
            ->assertCreated()
            ->assertJsonPath('data.classe_id', $classe->id_classe)
            ->assertJsonPath('data.date_naissance', '2015-03-12');
    }

    public function test_the_same_student_cannot_be_added_twice(): void
    {
        $classe = Classe::factory()->create(['nom_classe' => '6ème A']);
        $this->postJson('/api/students', $this->payload(['classe_id' => $classe->id_classe]))->assertCreated();

        $this->postJson('/api/students', $this->payload(['nom' => ' MUKENDI ', 'prenom' => 'Grace']))
            ->assertUnprocessable()
            ->assertJsonPath('errors.nom.0', 'Mukendi Ilunga Grâce existe déjà, en 6ème A, avec la même date de naissance.');

        $this->assertDatabaseCount('eleves', 1);
    }

    public function test_a_namesake_born_another_day_is_accepted(): void
    {
        $this->postJson('/api/students', $this->payload())->assertCreated();

        $this->postJson('/api/students', $this->payload(['dateNaissance' => '2015-03-13']))->assertCreated();
    }

    public function test_the_child_must_be_between_four_and_one_hundred_years_old(): void
    {
        foreach (['2022-10-06', '1925-10-05', '2027-01-01', 'il y a 10 ans', '-10 years'] as $date) {
            $this->postJson('/api/students', $this->payload(['dateNaissance' => $date]))
                ->assertUnprocessable()
                ->assertJsonValidationErrors('dateNaissance');
        }

        // 4 ans aujourd'hui, et 100 ans.
        $this->postJson('/api/students', $this->payload(['dateNaissance' => '2022-10-05']))->assertCreated();
        $this->postJson('/api/students', $this->payload(['dateNaissance' => '1925-10-06']))->assertCreated();
    }

    public function test_a_deleted_class_cannot_be_chosen(): void
    {
        $classe = Classe::factory()->create();
        $classe->delete();

        $this->postJson('/api/students', $this->payload(['classe_id' => $classe->id_classe]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('classe_id');
    }

    public function test_only_an_administrator_can_add_or_modify_a_student(): void
    {
        $eleve = Eleve::factory()->create();
        $enseignant = new Utilisateur();
        $enseignant->role = 'enseignant';
        $this->actingAs($enseignant);

        $this->postJson('/api/students', $this->payload())->assertForbidden();
        $this->putJson('/api/students/' . $eleve->id_eleve, $this->payload())->assertForbidden();
        $this->postJson('/api/classes', [])->assertForbidden();
        $this->deleteJson('/api/classes/1')->assertForbidden();

        $this->assertDatabaseCount('eleves', 1);
    }
}
