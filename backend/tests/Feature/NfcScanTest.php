<?php

namespace Tests\Feature;

use App\Models\AttributionCarte;
use App\Models\CarteNfc;
use App\Models\Eleve;
use App\Models\Utilisateur;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * F08 — Pointage par carte : heure et statut calculés par le serveur.
 */
class NfcScanTest extends TestCase
{
    use RefreshDatabase;

    private const UID = '04A1B2C3D4E5';

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(Utilisateur::factory()->create());
        AttributionCarte::factory()->create([
            'id_carte' => CarteNfc::factory()->create(['uid' => self::UID]),
            'id_eleve' => Eleve::factory()->create(),
        ]);
    }

    private function a(string $heure): void
    {
        $this->travelTo(Carbon::parse('2026-10-05 ' . $heure, config('app.timezone')));
    }

    public function test_the_card_alone_is_enough(): void
    {
        $this->a('07:50:00');

        $this->postJson('/api/nfc/scan', ['uid' => self::UID])
            ->assertCreated()
            ->assertJsonPath('data.statut_presence', 'present')
            ->assertJsonPath('data.source_pointage', 'nfc');
    }

    public function test_the_server_ignores_the_status_sent_by_the_reader(): void
    {
        $this->a('07:50:00');

        $this->postJson('/api/nfc/scan', ['uid' => self::UID, 'status' => 'absent'])
            ->assertCreated()
            ->assertJsonPath('data.statut_presence', 'present');
    }

    public function test_the_server_ignores_the_time_sent_by_the_reader(): void
    {
        $this->a('09:00:00');

        $this->postJson('/api/nfc/scan', ['uid' => self::UID, 'status' => 'present', 'heure' => '2026-10-02 07:00:00'])
            ->assertCreated()
            ->assertJsonPath('data.statut_presence', 'retard');

        $this->assertDatabaseHas('presences', ['date_heure' => '2026-10-05 09:00:00']);
    }

    public function test_an_unknown_or_disabled_card_is_refused(): void
    {
        $this->a('07:50:00');
        CarteNfc::factory()->create(['uid' => '04FFFFFFFF', 'statut' => 'inactif']);

        foreach (['04EEEEEEEE', '04FFFFFFFF'] as $uid) {
            $this->postJson('/api/nfc/scan', ['uid' => $uid])
                ->assertNotFound()
                ->assertJsonPath('message', 'Carte NFC invalide ou inactive.');
        }

        $this->assertDatabaseCount('presences', 0);
    }

    public function test_a_second_scan_the_same_day_is_refused(): void
    {
        $this->a('07:50:00');
        $this->postJson('/api/nfc/scan', ['uid' => self::UID])->assertCreated();

        $this->a('12:00:00');
        $this->postJson('/api/nfc/scan', ['uid' => self::UID])->assertConflict();
    }
}
