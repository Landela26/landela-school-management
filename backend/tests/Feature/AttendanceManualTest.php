<?php

namespace Tests\Feature;

use App\Models\Eleve;
use App\Models\Utilisateur;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * F08 — Pointage manuel : aujourd'hui seulement, une fois par jour.
 */
class AttendanceManualTest extends TestCase
{
    use RefreshDatabase;

    private Eleve $eleve;

    protected function setUp(): void
    {
        parent::setUp();

        // Lundi 5 octobre 2026, 07:50 à l'école.
        $this->travelTo(Carbon::parse('2026-10-05 07:50:00', config('app.timezone')));
        $this->actingAs(Utilisateur::factory()->create());
        $this->eleve = Eleve::factory()->create();
    }

    /** Ce que l'écran de pointage envoie, plus d'éventuels champs. */
    private function pointer(array $attributes = [])
    {
        return $this->postJson('/api/attendances', [
            'id_eleve' => $this->eleve->id_eleve,
            'statut' => 'present',
            'date' => '2026-10-05',
            ...$attributes,
        ]);
    }

    public function test_the_screen_records_present_and_absent(): void
    {
        $this->pointer()->assertCreated()->assertJsonPath('data.statut_presence', 'present');

        $this->eleve = Eleve::factory()->create();
        $this->pointer(['statut' => 'absent'])->assertCreated()->assertJsonPath('data.statut_presence', 'absent');
    }

    public function test_a_student_is_recorded_only_once_a_day(): void
    {
        $this->pointer()->assertCreated();

        $this->pointer(['statut' => 'absent'])
            ->assertConflict()
            ->assertJsonPath('message', 'Cet élève a déjà été pointé aujourd’hui.');

        $this->travel(1)->days();
        $this->pointer(['date' => '2026-10-06'])->assertCreated();
    }

    public function test_a_past_or_future_date_is_rejected(): void
    {
        foreach (['2026-10-02', '2026-10-06'] as $date) {
            $this->pointer(['date' => $date])
                ->assertUnprocessable()
                ->assertJsonPath('errors.date.0', 'Le pointage se fait uniquement pour la date du jour.');
        }

        $this->pointer(['heure' => '2026-10-02 07:45:00'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('heure');

        $this->assertDatabaseCount('presences', 0);
    }

    public function test_a_time_later_than_now_or_unreadable_is_rejected(): void
    {
        foreach (['2026-10-05 15:00:00', 'ce matin vers huit heures'] as $heure) {
            $this->pointer(['heure' => $heure])->assertUnprocessable()->assertJsonValidationErrors('heure');
        }
    }

    public function test_a_time_sent_with_another_timezone_is_converted(): void
    {
        $this->pointer(['heure' => '2026-10-05T06:45:00+00:00'])->assertCreated();

        $this->assertDatabaseHas('presences', ['date_heure' => '2026-10-05 07:45:00']);
    }

    public function test_a_deleted_student_cannot_be_recorded(): void
    {
        $this->eleve->delete();

        $this->pointer()
            ->assertUnprocessable()
            ->assertJsonPath('errors.student_id.0', 'L’élève sélectionné n’existe pas ou a été supprimé.');
    }
}
