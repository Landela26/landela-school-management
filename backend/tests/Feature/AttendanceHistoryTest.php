<?php

namespace Tests\Feature;

use App\Models\AttributionCarte;
use App\Models\Classe;
use App\Models\Eleve;
use App\Models\Presence;
use App\Models\Utilisateur;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * F09 — Historique et retards : filtres, pages, historique d'un élève.
 */
class AttendanceHistoryTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(Utilisateur::factory()->create());
    }

    private function presence(?Eleve $eleve, string $jour, array $attributes = []): Presence
    {
        return Presence::factory()->create([
            'id_eleve' => $eleve?->id_eleve,
            'id_attribution' => null,
            'date_heure' => $jour . ' 07:45:00',
            'statut_presence' => 'present',
            ...$attributes,
        ]);
    }

    public function test_the_history_can_be_filtered_by_student(): void
    {
        [$grace, $joel] = Eleve::factory()->count(2)->create();
        $this->presence($grace, '2026-10-05');
        $this->presence($grace, '2026-10-06', ['statut_presence' => 'retard']);
        $this->presence($joel, '2026-10-06');

        $this->getJson('/api/attendances?id_eleve=' . $grace->id_eleve)
            ->assertOk()
            ->assertJsonPath('pagination.total', 2)
            ->assertJsonPath('data.0.date', '2026-10-06')
            ->assertJsonPath('data.1.date', '2026-10-05');

        $this->getJson('/api/attendances?statut=retard&id_eleve=' . $grace->id_eleve)
            ->assertJsonPath('pagination.total', 1);

        $this->getJson('/api/attendances?id_eleve=abc')->assertUnprocessable()->assertJsonValidationErrors('id_eleve');
    }

    public function test_old_records_linked_only_by_the_card_belong_to_the_student(): void
    {
        $eleve = Eleve::factory()->create();
        $attribution = AttributionCarte::factory()->create(['id_eleve' => $eleve->id_eleve]);
        $this->presence(null, '2026-09-01', ['id_attribution' => $attribution->id]);

        $this->getJson('/api/attendances?id_eleve=' . $eleve->id_eleve)
            ->assertJsonPath('pagination.total', 1)
            ->assertJsonPath('data.0.id_eleve', $eleve->id_eleve)
            ->assertJsonPath('data.0.classe_id', $eleve->classe_id);
    }

    public function test_the_class_filter_keeps_the_records_of_deleted_students(): void
    {
        $classe = Classe::factory()->create(['nom_classe' => '6ème A']);
        $parti = Eleve::factory()->create(['classe_id' => $classe->id_classe]);
        $purge = Eleve::factory()->create(['classe_id' => $classe->id_classe]);
        $this->presence($parti, '2026-10-05', ['classe_snapshot' => '6ème A']);
        $this->presence($purge, '2026-10-05', ['classe_snapshot' => '6ème A']);
        $parti->delete();
        $purge->forceDelete();

        $this->getJson('/api/attendances?classe=' . urlencode('6ème A'))->assertJsonPath('pagination.total', 2);
    }

    public function test_a_page_beyond_the_last_one_returns_the_last_page(): void
    {
        $eleve = Eleve::factory()->create();
        foreach (['2026-10-05', '2026-10-06', '2026-10-07'] as $jour) {
            $this->presence($eleve, $jour);
        }

        $this->getJson('/api/attendances?per_page=2&page=9')
            ->assertOk()
            ->assertJsonPath('pagination.page_courante', 2)
            ->assertJsonPath('data.0.date', '2026-10-05');
    }
}
