<?php

namespace Tests\Feature;

use App\Models\Utilisateur;
use Illuminate\Auth\Events\Attempting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Env;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * F01 — Connexion et déconnexion.
 */
class AuthenticationTest extends TestCase
{
    use RefreshDatabase;

    private const FRONT = 'http://localhost:5173';

    private const PASSWORD = 'mot-de-passe-de-test';

    protected function setUp(): void
    {
        parent::setUp();

        config(['sanctum.stateful' => ['localhost:5173']]);
    }

    private function utilisateur(array $attributes = []): Utilisateur
    {
        return Utilisateur::factory()->create([
            'mot_de_passe' => Hash::make(self::PASSWORD),
            ...$attributes,
        ]);
    }

    private function connexion(Utilisateur $user, string $password = self::PASSWORD): TestResponse
    {
        return $this->withHeader('Origin', self::FRONT)->postJson('/api/auth/login', [
            'email' => $user->email,
            'password' => $password,
        ]);
    }

    /** Laravel saute le contrôle CSRF en environnement de test. */
    private function activerLeControleCsrf(): void
    {
        $this->app['env'] = 'production';
    }

    public function test_a_valid_password_opens_a_session(): void
    {
        $user = $this->utilisateur();

        $this->connexion($user)
            ->assertOk()
            ->assertJsonPath('data.user.email', $user->email)
            ->assertJsonMissingPath('data.user.mot_de_passe');

        $this->assertAuthenticatedAs($user, 'web');
    }

    public function test_a_wrong_password_is_rejected(): void
    {
        $this->connexion($this->utilisateur(), 'faux')
            ->assertUnauthorized()
            ->assertJsonPath('success', false);

        $this->assertGuest('web');
    }

    public function test_login_is_blocked_after_five_failed_attempts(): void
    {
        $user = $this->utilisateur();

        for ($essai = 0; $essai < 5; $essai++) {
            $this->connexion($user, 'faux')->assertUnauthorized();
        }

        $this->connexion($user)
            ->assertTooManyRequests()
            ->assertJsonPath('success', false);

        $this->assertGuest('web');

        $this->travel(61)->seconds();
        $this->connexion($user)->assertOk();
    }

    public function test_an_attempt_is_counted_before_the_password_is_checked(): void
    {
        // Sinon des requêtes simultanées passeraient toutes avant le premier décompte.
        $user = $this->utilisateur();
        $compteur = null;
        Event::listen(Attempting::class, function () use (&$compteur, $user): void {
            $compteur = RateLimiter::attempts('login:' . strtolower($user->email) . '|127.0.0.1');
        });

        $this->connexion($user, 'faux');

        $this->assertSame(1, (int) $compteur);
    }

    public function test_case_and_accent_variants_of_an_email_share_the_same_limit(): void
    {
        // MySQL compare les e-mails sans tenir compte de la casse ni des accents.
        $user = $this->utilisateur(['email' => 'direction@landela.test']);

        foreach (['direction', 'DIRECTION', 'diréction', 'ｄirection', 'dｉrection'] as $variante) {
            $this->withHeader('Origin', self::FRONT)->postJson('/api/auth/login', [
                'email' => $variante . '@landela.test',
                'password' => 'faux',
            ]);
        }

        $this->connexion($user)->assertTooManyRequests();
    }

    public function test_the_local_front_is_allowed_without_extra_configuration(): void
    {
        $repository = Env::getRepository();
        $valeur = $repository->get('SANCTUM_STATEFUL_DOMAINS');
        $repository->clear('SANCTUM_STATEFUL_DOMAINS');

        try {
            $domaines = (require config_path('sanctum.php'))['stateful'];
        } finally {
            if ($valeur !== null) {
                $repository->set('SANCTUM_STATEFUL_DOMAINS', $valeur);
            }
        }

        $this->assertContains('localhost:5173', $domaines);
    }

    public function test_successful_logins_do_not_count_as_attempts(): void
    {
        $user = $this->utilisateur();

        for ($essai = 0; $essai < 25; $essai++) {
            $this->connexion($user)->assertOk();
        }
    }

    public function test_a_disabled_account_cannot_log_in(): void
    {
        $this->connexion($this->utilisateur(['actif' => false]))
            ->assertForbidden()
            ->assertJsonPath('success', false);

        $this->assertGuest('web');
    }

    public function test_a_disabled_account_is_not_revealed_without_its_password(): void
    {
        $this->connexion($this->utilisateur(['actif' => false]), 'faux')->assertUnauthorized();
    }

    public function test_an_account_disabled_during_its_session_is_refused(): void
    {
        $user = $this->utilisateur(['actif' => false]);

        $this->actingAs($user)->getJson('/api/auth/me')->assertUnauthorized();
        $this->actingAs($user)->getJson('/api/students')->assertUnauthorized();
    }

    public function test_the_access_token_of_a_disabled_account_is_refused(): void
    {
        $token = $this->utilisateur(['actif' => false])->createToken('pont-nfc')->plainTextToken;

        $this->withToken($token)->getJson('/api/students')->assertUnauthorized();
    }

    public function test_a_front_request_without_csrf_token_is_rejected(): void
    {
        $user = $this->utilisateur();
        $this->activerLeControleCsrf();

        $this->connexion($user)->assertStatus(419);

        $this->assertGuest('web');
    }

    public function test_a_front_request_with_the_csrf_token_is_accepted(): void
    {
        $user = $this->utilisateur();
        $this->activerLeControleCsrf();

        $this->withSession(['_token' => 'jeton-csrf-de-test'])
            ->withHeader('X-CSRF-TOKEN', 'jeton-csrf-de-test');

        $this->connexion($user)->assertOk();
    }

    public function test_the_access_token_of_the_nfc_reader_needs_no_csrf_token(): void
    {
        $token = $this->utilisateur()->createToken('pont-nfc')->plainTextToken;
        $this->activerLeControleCsrf();

        $this->withToken($token)
            ->postJson('/api/nfc/scan', ['uid' => '04A1B2C3D4E5', 'status' => 'present'])
            ->assertNotFound();
    }

    public function test_login_from_an_unknown_origin_is_refused(): void
    {
        $user = $this->utilisateur();

        $this->withHeader('Origin', 'http://site-inconnu.example')
            ->postJson('/api/auth/login', ['email' => $user->email, 'password' => self::PASSWORD])
            ->assertForbidden()
            ->assertJsonPath('success', false);

        $this->assertGuest('web');
    }

    public function test_logout_closes_the_session(): void
    {
        $user = $this->utilisateur();
        $this->connexion($user)->assertOk();

        $this->withHeader('Origin', self::FRONT)->postJson('/api/auth/logout')->assertOk();

        $this->assertGuest('web');
    }

    public function test_a_password_hashed_with_another_cost_does_not_break_login(): void
    {
        $user = $this->utilisateur([
            'mot_de_passe' => password_hash(self::PASSWORD, PASSWORD_BCRYPT, ['cost' => 5]),
        ]);

        $this->connexion($user)->assertOk();
    }
}
