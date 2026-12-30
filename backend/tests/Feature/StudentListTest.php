<?php

namespace Tests\Feature;

use App\Models\Classe;
use App\Models\Eleve;
use App\Models\Utilisateur;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * F05 — Liste, recherche et fiche des élèves.
 */
class StudentListTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(Utilisateur::factory()->create(['role' => 'admin']));
    }

    public function test_the_list_can_be_filtered_by_class(): void
    {
        [$sixieme, $cinquieme] = Classe::factory()->count(2)->create();
        $attendu = Eleve::factory()->create(['classe_id' => $sixieme->id_classe]);
        Eleve::factory()->create(['classe_id' => $cinquieme->id_classe]);
        Eleve::factory()->create();

        $this->getJson('/api/students?classe_id=' . $sixieme->id_classe)
            ->assertOk()
            ->assertJsonPath('pagination.total', 1)
            ->assertJsonPath('data.0.id_eleve', $attendu->id_eleve);
    }

    public function test_the_class_filter_combines_with_the_search(): void
    {
        $classe = Classe::factory()->create();
        Eleve::factory()->create(['nom' => 'Kabeya', 'classe_id' => $classe->id_classe]);
        Eleve::factory()->create(['nom' => 'Mukendi', 'classe_id' => $classe->id_classe]);
        Eleve::factory()->create(['nom' => 'Kabeya']);

        $this->getJson('/api/students?search=Kabeya&classe_id=' . $classe->id_classe)
            ->assertOk()
            ->assertJsonPath('pagination.total', 1);
    }

    public function test_the_photo_of_a_new_student_is_stored_where_it_is_served(): void
    {
        Storage::fake('public');

        $photo = $this->post('/api/students', [
            'nom' => 'Mukendi',
            'postnom' => 'Ilunga',
            'prenom' => 'Grâce',
            'sexe' => 'F',
            'dateNaissance' => '2015-03-12',
            'adresse' => 'Kinshasa',
            'photo' => UploadedFile::fake()->create('grace.jpg', 100, 'image/jpeg'),
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.photo');

        $this->assertStringStartsWith('eleves/', $photo);
        Storage::disk('public')->assertExists($photo);
    }
}
