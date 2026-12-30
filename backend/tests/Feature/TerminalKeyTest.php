<?php

namespace Tests\Feature;

use App\Models\AttributionCarte;
use App\Models\CarteNfc;
use App\Models\Eleve;
use App\Models\Utilisateur;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route as RouteDefinie;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

/**
 * F08 — Clé d'un terminal de pointage, limitée au pointage (capacité nfc:scan).
 */
class TerminalKeyTest extends TestCase
{
    use RefreshDatabase;

    private const UID = '04A1B2C3D4E5';

    private const ROUTES_DU_TERMINAL = ['GET api/nfc/cards', 'POST api/nfc/scan'];

    private Utilisateur $compte;

    protected function setUp(): void
    {
        parent::setUp();

        $this->compte = Utilisateur::factory()->create([
            'username' => 'admin',
            'mot_de_passe' => Hash::make('mot-de-passe-de-test'),
        ]);
    }

    private function creerLaCle(string $nom = 'portail', array $options = []): string
    {
        $code = Artisan::call('terminals:create-key', ['nom' => $nom, ...$options]);
        $sortie = Artisan::output();

        $this->assertSame(0, $code, $sortie);
        $this->assertMatchesRegularExpression('/\d+\|\w+/', $sortie);
        preg_match('/\d+\|\w+/', $sortie, $cle);

        return $cle[0];
    }

    /** Les gardes gardent l'utilisateur en mémoire d'une requête de test à l'autre. */
    private function avecLaCle(string $cle): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($cle);
    }

    private function carteAttribuee(): void
    {
        AttributionCarte::factory()->create([
            'id_carte' => CarteNfc::factory()->create(['uid' => self::UID]),
            'id_eleve' => Eleve::factory()->create(),
        ]);
    }

    public function test_a_terminal_key_records_a_scan(): void
    {
        $this->carteAttribuee();

        $this->avecLaCle($this->creerLaCle())
            ->postJson('/api/nfc/scan', ['uid' => self::UID])
            ->assertCreated();

        $this->assertDatabaseCount('presences', 1);
    }

    public function test_a_terminal_key_lists_the_cards(): void
    {
        $this->carteAttribuee();

        $this->avecLaCle($this->creerLaCle())
            ->getJson('/api/nfc/cards')
            ->assertOk()
            ->assertJsonPath('data.0.uid', self::UID);
    }

    /** Parcourt les routes réelles : une route ajoutée demain est vérifiée aussi. */
    public function test_a_terminal_key_is_refused_on_every_other_api_route(): void
    {
        $this->avecLaCle($this->creerLaCle());
        $verifiees = 0;
        $ouvertes = [];

        $routes = collect(Route::getRoutes()->getRoutes())
            ->filter(fn (RouteDefinie $route): bool => str_starts_with($route->uri(), 'api/'))
            ->reject(fn (RouteDefinie $route): bool => $route->uri() === 'api/auth/login');

        foreach ($routes as $route) {
            foreach (array_diff($route->methods(), ['HEAD']) as $methode) {
                $signature = $methode . ' ' . $route->uri();

                if (in_array($signature, self::ROUTES_DU_TERMINAL, true)) {
                    continue;
                }

                $chemin = '/' . preg_replace('/\{[^}]+\}/', '1', $route->uri());
                $code = $this->json($methode, $chemin)->status();
                $verifiees++;

                if ($code !== 403) {
                    $ouvertes[] = "$signature => $code";
                }
            }
        }

        $this->assertSame([], $ouvertes);
        $this->assertGreaterThan(20, $verifiees);
    }

    public function test_the_refusal_explains_that_the_key_is_limited(): void
    {
        $this->avecLaCle($this->creerLaCle())
            ->getJson('/api/students')
            ->assertForbidden()
            ->assertExactJson([
                'success' => false,
                'message' => 'Cette clé d’accès est limitée au pointage.',
            ]);
    }

    public function test_a_token_with_another_ability_is_refused(): void
    {
        $cle = $this->compte->createToken('autre', ['autre:chose'])->plainTextToken;

        $this->avecLaCle($cle)->getJson('/api/students')->assertForbidden();
        $this->postJson('/api/nfc/scan', ['uid' => self::UID])->assertForbidden();
    }

    public function test_an_existing_unrestricted_token_keeps_full_access(): void
    {
        $cle = $this->compte->createToken('pont-nfc')->plainTextToken;

        $this->avecLaCle($cle)->getJson('/api/students')->assertOk();
        $this->getJson('/api/auth/me')->assertOk();
        $this->getJson('/api/nfc/cards')->assertOk();
    }

    public function test_a_front_session_keeps_full_access(): void
    {
        config(['sanctum.stateful' => ['localhost:5173']]);
        $this->withHeader('Origin', 'http://localhost:5173');

        $this->postJson('/api/auth/login', [
            'email' => $this->compte->email,
            'password' => 'mot-de-passe-de-test',
        ])->assertOk();

        $this->app['auth']->forgetGuards();

        $this->getJson('/api/auth/me')->assertOk();
        $this->getJson('/api/students')->assertOk();
    }

    public function test_the_new_key_is_limited_to_scanning(): void
    {
        $this->creerLaCle('Entrée principale');

        $jeton = PersonalAccessToken::sole();

        $this->assertSame('terminal:Entrée principale', $jeton->name);
        $this->assertSame(['nfc:scan'], $jeton->abilities);
        $this->assertTrue($jeton->tokenable->is($this->compte));
    }

    public function test_the_key_can_belong_to_another_account_chosen_by_email(): void
    {
        $autre = Utilisateur::factory()->create();

        $this->creerLaCle('portail', ['--compte' => $autre->email]);

        $this->assertTrue(PersonalAccessToken::sole()->tokenable->is($autre));
    }

    public function test_a_terminal_cannot_have_two_keys(): void
    {
        $this->creerLaCle();

        $this->artisan('terminals:create-key', ['nom' => 'portail'])
            ->expectsOutputToContain('terminals:revoke-key')
            ->assertFailed();

        $this->assertDatabaseCount('personal_access_tokens', 1);
    }

    public function test_no_key_is_created_for_an_unknown_or_disabled_account(): void
    {
        Utilisateur::factory()->create(['username' => 'parti', 'actif' => false]);

        foreach (['inconnu', 'parti'] as $compte) {
            $this->artisan('terminals:create-key', ['nom' => 'portail', '--compte' => $compte])
                ->assertFailed();
        }

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_an_empty_or_too_long_terminal_name_is_refused(): void
    {
        foreach (['   ', str_repeat('a', 101)] as $nom) {
            $this->artisan('terminals:create-key', ['nom' => $nom])->assertFailed();
        }

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_a_revoked_key_no_longer_works(): void
    {
        $revoquee = $this->creerLaCle('portail');
        $conservee = $this->creerLaCle('cantine');
        $autreJeton = $this->compte->createToken('portail')->plainTextToken;

        $this->artisan('terminals:revoke-key', ['nom' => 'portail'])->assertSuccessful();

        $this->avecLaCle($revoquee)->getJson('/api/nfc/cards')->assertUnauthorized();
        $this->avecLaCle($conservee)->getJson('/api/nfc/cards')->assertOk();
        $this->avecLaCle($autreJeton)->getJson('/api/students')->assertOk();
    }

    /** Sinon « révoquer portail » laisserait active la clé de « Portail ». */
    public function test_the_terminal_name_ignores_case(): void
    {
        $cle = $this->creerLaCle('École Portail');

        $this->artisan('terminals:create-key', ['nom' => 'école portail'])->assertFailed();
        $this->artisan('terminals:revoke-key', ['nom' => 'ÉCOLE PORTAIL'])->assertSuccessful();

        $this->avecLaCle($cle)->getJson('/api/nfc/cards')->assertUnauthorized();
    }

    public function test_revoking_an_unknown_terminal_lists_the_existing_ones(): void
    {
        $this->creerLaCle('cantine');

        $this->artisan('terminals:revoke-key', ['nom' => 'portail'])
            ->expectsOutputToContain('cantine')
            ->assertFailed();

        $this->assertDatabaseCount('personal_access_tokens', 1);
    }
}
