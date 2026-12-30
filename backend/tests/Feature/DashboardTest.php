<?php

namespace Tests\Feature;

use App\Models\Classe;
use App\Models\Eleve;
use App\Models\Presence;
use App\Models\Utilisateur;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * F02 — Totaux envoyés par /dashboard.
 */
class DashboardTest extends TestCase
{
    use RefreshDatabase;

    private Classe $classe;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(Carbon::parse('2026-10-05 10:00:00', config('app.timezone')));
        $this->actingAs(Utilisateur::factory()->create());
        $this->classe = Classe::factory()->create(['nom_classe' => '6ème A']);
    }

    private function eleve(?string $statutDuJour = null, array $attributes = []): Eleve
    {
        $eleve = Eleve::factory()->create(['classe_id' => $this->classe->id_classe, 'statut' => 'actif', ...$attributes]);

        if ($statutDuJour) {
            // Comme un pointage manuel d'un élève sans carte.
            Presence::factory()->create([
                'id_eleve' => $eleve->id_eleve,
                'id_attribution' => null,
                'date_heure' => now(),
                'statut_presence' => $statutDuJour,
            ]);
        }

        return $eleve;
    }

    private function tableauDeBord(): array
    {
        return $this->getJson('/api/dashboard')->assertOk()->json('data');
    }

    public function test_class_totals_follow_the_students_of_the_class(): void
    {
        $this->eleve('present');
        $this->eleve('retard');
        $this->eleve();

        $this->assertSame(
            [['id_classe' => $this->classe->id_classe, 'nom_classe' => '6ème A', 'total_eleves' => 3, 'eleves_pointes' => 2]],
            $this->tableauDeBord()['pointage_par_classe']
        );
    }

    public function test_the_day_totals_and_rate_count_late_students_as_present(): void
    {
        $this->eleve('present');
        $this->eleve('retard');
        $this->eleve('absent');
        $this->eleve();

        $data = $this->tableauDeBord();

        $this->assertSame(['presents' => 1, 'retards' => 1, 'absents' => 1], $data['pointage_du_jour']);
        $this->assertSame(['total_eleves' => 4, 'eleves_actifs' => 4, 'taux_assiduite' => 50], $data['indicateurs_generaux']);
    }

    public function test_a_day_without_any_attendance_shows_zeros(): void
    {
        $this->eleve();

        $data = $this->tableauDeBord();

        $this->assertSame(['presents' => 0, 'retards' => 0, 'absents' => 0], $data['pointage_du_jour']);
        $this->assertSame(0, $data['indicateurs_generaux']['taux_assiduite']);
        $this->assertSame(0, $data['pointage_par_classe'][0]['eleves_pointes']);
    }

    public function test_deleted_students_and_other_days_are_not_counted(): void
    {
        $this->eleve('present')->delete();
        $hier = $this->eleve();
        Presence::factory()->create(['id_eleve' => $hier->id_eleve, 'id_attribution' => null, 'date_heure' => now()->subDay()]);

        $data = $this->tableauDeBord();

        $this->assertSame(['presents' => 0, 'retards' => 0, 'absents' => 0], $data['pointage_du_jour']);
        $this->assertSame(1, $data['indicateurs_generaux']['total_eleves']);
        $this->assertSame(0, $data['pointage_par_classe'][0]['eleves_pointes']);
    }
}
