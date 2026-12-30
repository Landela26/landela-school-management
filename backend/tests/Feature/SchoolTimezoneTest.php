<?php

namespace Tests\Feature;

use App\Models\Eleve;
use App\Models\Utilisateur;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * F10 — L'heure limite s'applique à l'heure de l'école (Kinshasa, UTC+1),
 * quel que soit le fuseau du serveur.
 */
class SchoolTimezoneTest extends TestCase
{
    use RefreshDatabase;

    private function pointerMaintenant(string $instantUtc): array
    {
        // Même instant, exprimé dans le fuseau de l'application (Carbon lit ensuite
        // les dates sans fuseau dans celui de l'heure figée).
        $this->travelTo(Carbon::parse($instantUtc, 'UTC')->setTimezone(config('app.timezone')));

        return $this->actingAs(Utilisateur::factory()->create())
            ->postJson('/api/attendances', [
                'student_id' => Eleve::factory()->create()->id_eleve,
                'status' => 'present',
            ])
            ->assertCreated()
            ->json('data');
    }

    public function test_an_arrival_after_the_threshold_in_school_time_is_late(): void
    {
        $presence = $this->pointerMaintenant('2026-10-05 07:30:00'); // 08:30 à l'école

        $this->assertSame('retard', $presence['statut_presence']);
    }

    public function test_an_arrival_just_before_the_threshold_is_on_time(): void
    {
        $presence = $this->pointerMaintenant('2026-10-05 06:59:59'); // 07:59:59 à l'école

        $this->assertSame('present', $presence['statut_presence']);
    }

    public function test_the_history_shows_school_date_and_time(): void
    {
        $this->pointerMaintenant('2026-10-05 23:30:00'); // le 6 à 00:30 à l'école

        $this->getJson('/api/attendances?date=2026-10-06')
            ->assertOk()
            ->assertJsonPath('data.0.date', '2026-10-06')
            ->assertJsonPath('data.0.heure', '00:30:00')
            ->assertJsonPath('data.0.date_heure', '2026-10-06T00:30:00+01:00');
    }

    public function test_a_birth_date_is_returned_as_a_plain_date(): void
    {
        $eleve = Eleve::factory()->create(['date_naissance' => '2012-05-10']);

        $this->actingAs(Utilisateur::factory()->create())
            ->getJson('/api/students/' . $eleve->id_eleve)
            ->assertOk()
            ->assertJsonPath('data.date_naissance', '2012-05-10');
    }

    public function test_an_absurd_deletion_delay_is_rejected(): void
    {
        $this->actingAs(Utilisateur::factory()->create())
            ->putJson('/api/settings', ['student_deletion_delay_days' => 100000])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('student_deletion_delay_days');
    }
}
