<?php

namespace Tests\Feature;

use App\Models\Classe;
use App\Models\Eleve;
use App\Models\Utilisateur;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * F04, F07 — Modifier un élève : mêmes contrôles qu'à l'ajout.
 */
class StudentUpdateTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(Carbon::parse('2026-10-05 09:00:00', config('app.timezone')));
        $this->actingAs(Utilisateur::factory()->create(['role' => 'admin']));
    }

    private function eleve(array $attributes = []): Eleve
    {
        return Eleve::factory()->create([
            'nom' => 'Mukendi',
            'postnom' => 'Ilunga',
            'prenom' => 'Grâce',
            'date_naissance' => '2015-03-12',
            ...$attributes,
        ]);
    }

    private function payload(Eleve $eleve, array $attributes = []): array
    {
        return [
            'nom' => $eleve->nom,
            'postnom' => $eleve->postnom,
            'prenom' => $eleve->prenom,
            'sexe' => $eleve->sexe,
            'dateNaissance' => $eleve->date_naissance->toDateString(),
            'adresse' => $eleve->adresse,
            ...$attributes,
        ];
    }

    public function test_changing_the_class_returns_the_new_class(): void
    {
        [$ancienne, $nouvelle] = Classe::factory()->count(2)->create();
        $eleve = $this->eleve(['classe_id' => $ancienne->id_classe]);

        $this->putJson('/api/students/' . $eleve->id_eleve, $this->payload($eleve, ['classe_id' => $nouvelle->id_classe]))
            ->assertOk()
            ->assertJsonPath('data.classe_id', $nouvelle->id_classe)
            ->assertJsonPath('data.classe.id_classe', $nouvelle->id_classe);
    }

    public function test_a_student_cannot_take_the_identity_of_another_one(): void
    {
        $this->eleve();
        $autre = $this->eleve(['prenom' => 'Joël']);

        $this->putJson('/api/students/' . $autre->id_eleve, $this->payload($autre, ['prenom' => 'GRACE']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('nom');
    }

    public function test_existing_namesakes_can_still_be_modified(): void
    {
        $this->eleve();
        $doublonAncien = $this->eleve();

        $this->putJson('/api/students/' . $doublonAncien->id_eleve, $this->payload($doublonAncien, ['adresse' => 'Gombe']))
            ->assertOk()
            ->assertJsonPath('data.adresse', 'Gombe');
    }

    public function test_the_age_and_class_are_checked_like_when_adding(): void
    {
        $eleve = $this->eleve();
        $supprimee = Classe::factory()->create();
        $supprimee->delete();

        $this->putJson('/api/students/' . $eleve->id_eleve, $this->payload($eleve, ['dateNaissance' => '2025-01-01']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('dateNaissance');

        $this->putJson('/api/students/' . $eleve->id_eleve, $this->payload($eleve, ['classe_id' => $supprimee->id_classe]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('classe_id');
    }

    public function test_a_replaced_photo_is_removed_from_the_disk(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('eleves/ancienne.jpg', 'x');
        $eleve = $this->eleve(['photo' => 'eleves/ancienne.jpg']);

        $nouvelle = $this->post('/api/students/' . $eleve->id_eleve, [
            ...$this->payload($eleve),
            '_method' => 'PUT',
            'photo' => UploadedFile::fake()->create('neuve.jpg', 100, 'image/jpeg'),
        ], ['Accept' => 'application/json'])->assertOk()->json('data.photo');

        Storage::disk('public')->assertExists($nouvelle);
        Storage::disk('public')->assertMissing('eleves/ancienne.jpg');
    }
}
