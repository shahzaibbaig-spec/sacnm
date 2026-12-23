<?php

namespace Tests\Feature;

use App\Models\Advertisement;
use App\Models\AuthToken;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class PopupTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.default' => 'array']);
    }

    private function admin(bool $admin = true): void
    {
        $user = User::create(['name' => 'Popup tester', 'email' => Str::uuid().'@example.com', 'password' => 'Testing123!', 'is_admin' => $admin]);
        $raw = Str::random(64);
        AuthToken::create(['user_id' => $user->id, 'token_hash' => hash('sha256', $raw), 'expires_at' => now()->addHour()]);
        $this->withToken($raw);
    }

    private function data(array $overrides = []): array
    {
        return array_replace([
            'title' => 'Test announcement', 'category' => 'Admissions Open', 'description' => 'A plain text announcement.',
            'cta_text' => 'Apply Now', 'cta_url' => '/apply/', 'starts_at' => null, 'expires_at' => null,
            'published' => true, 'enabled' => true, 'priority' => 10, 'frequency' => 'session', 'delay_ms' => 1500,
            'target' => 'home', 'pages' => [], 'background_color' => '#ffffff', 'button_color' => '#cf292e', 'hide_today' => true, 'image_only' => false,
        ], $overrides);
    }

    public function test_sample_is_an_inactive_draft_and_management_requires_admin(): void
    {
        $this->assertDatabaseHas('advertisements', ['title' => 'Admissions Open 2026–27', 'published' => false, 'enabled' => false, 'cta_url' => '/apply/']);
        $this->getJson('/api/popups')->assertOk()->assertJsonCount(0, 'data')->assertHeader('Cache-Control', 'max-age=0, no-store, private');
        $this->postJson('/api/admin/popups', $this->data())->assertUnauthorized();
        $this->admin(false);
        $this->getJson('/api/admin/popups')->assertForbidden();
        $this->postJson('/api/admin/popups', $this->data())->assertForbidden();
    }

    public function test_create_edit_duplicate_toggle_delete_and_statistics(): void
    {
        $this->admin();
        $id = $this->postJson('/api/admin/popups', $this->data())->assertCreated()->json('data.id');
        $this->postJson('/api/admin/popups/'.$id, $this->data(['title' => 'Updated']))->assertOk()->assertJsonPath('data.version', 2);
        $copy = $this->postJson('/api/admin/popups/'.$id.'/duplicate')->assertCreated()->assertJsonPath('data.published', false)->assertJsonPath('data.enabled', false)->json('data.id');
        $this->patchJson('/api/admin/popups/'.$id.'/enabled', ['enabled' => false])->assertOk()->assertJsonPath('data.status', 'Disabled')->assertJsonPath('data.version', 2);
        $this->getJson('/api/popups')->assertJsonCount(0, 'data');
        $this->patchJson('/api/admin/popups/'.$id.'/enabled', ['enabled' => true])->assertOk();
        $this->getJson('/api/admin/popups')->assertOk()->assertJsonStructure(['data', 'daily', 'settings']);
        $this->deleteJson('/api/admin/popups/'.$copy)->assertNoContent();
        $this->assertDatabaseMissing('advertisements', ['id' => $copy]);
    }

    public function test_schedule_uses_pakistan_time_and_expires_without_a_job(): void
    {
        $this->travelTo(Carbon::parse('2026-12-23 04:00:00', 'UTC'));
        $this->admin();
        $id = $this->postJson('/api/admin/popups', $this->data(['starts_at' => '2026-12-23T10:00', 'expires_at' => '2026-12-23T11:00']))
            ->assertCreated()->assertJsonPath('data.status', 'Scheduled')->json('data.id');
        $this->assertDatabaseHas('advertisements', ['id' => $id, 'starts_at' => '2026-12-23 10:00:00']);
        $this->getJson('/api/popups')->assertJsonCount(0, 'data');
        $this->travelTo(Carbon::parse('2026-12-23 05:00:00', 'UTC'));
        $this->getJson('/api/popups')->assertJsonCount(1, 'data');
        $this->travelTo(Carbon::parse('2026-12-23 06:00:00', 'UTC'));
        $this->getJson('/api/popups')->assertJsonCount(0, 'data');
        $this->assertSame('Expired', Advertisement::find($id)->status);
    }

    public function test_target_allowlist_and_priority_and_modes(): void
    {
        $this->admin();
        $this->postJson('/api/admin/popups', $this->data(['target' => 'all']))->assertCreated();
        $higher = $this->postJson('/api/admin/popups', $this->data(['priority' => 20, 'target' => 'selected', 'pages' => ['/programs']]))->assertCreated()->json('data.id');
        $this->getJson('/api/popups?path=/programs/')->assertJsonCount(2, 'data')->assertJsonPath('data.0.id', $higher);
        $this->getJson('/api/popups?path=/')->assertJsonCount(1, 'data');
        foreach (['/admin', '/admin/popups', '/apply', '/portal', '/account', '/payment', '/unknown'] as $path) {
            $this->getJson('/api/popups?path='.$path)->assertJsonCount(0, 'data');
        }
        $this->putJson('/api/admin/popups/settings', ['mode' => 'carousel', 'auto_rotate' => true])->assertOk();
        $this->getJson('/api/popups')->assertJsonPath('settings.mode', 'carousel');
    }

    public function test_validation_rejects_unsafe_content_and_dates(): void
    {
        $this->admin();
        foreach (['javascript:alert(1)', '//evil.example', '/\\evil.example', 'data:text/html,abc', 'https://user:pass@example.com'] as $url) {
            $this->postJson('/api/admin/popups', $this->data(['cta_url' => $url]))->assertUnprocessable()->assertJsonValidationErrors('cta_url');
        }
        $this->postJson('/api/admin/popups', $this->data(['description' => '<script>test</script>']))->assertUnprocessable();
        $this->postJson('/api/admin/popups', $this->data(['target' => 'selected', 'pages' => ['/apply']]))->assertUnprocessable();
        $this->postJson('/api/admin/popups', $this->data(['target' => 'selected']))->assertUnprocessable();
        $this->postJson('/api/admin/popups', $this->data(['starts_at' => '2026-12-24T12:00', 'expires_at' => '2026-12-23T12:00']))->assertUnprocessable();
        $this->postJson('/api/admin/popups', $this->data(['image_only' => true]))->assertUnprocessable();
        $this->postJson('/api/admin/popups', $this->data(['expires_at' => '2027-01-01T12:00']))->assertCreated();
    }

    public function test_events_are_deduplicated_require_impression_and_reject_old_versions(): void
    {
        $this->admin();
        $id = $this->postJson('/api/admin/popups', $this->data())->assertCreated()->json('data.id');
        $proof = $this->getJson('/api/popups')->json('data.0.event_token');
        $event = ['event_token' => $proof, 'view_id' => (string) Str::uuid()];
        $url = '/api/popups/'.$id.'/events';
        $this->postJson($url, [...$event, 'kind' => 'click'])->assertNoContent();
        $this->assertDatabaseCount('popup_events', 0);
        foreach (['impression', 'impression', 'click', 'click', 'dismissal', 'dismissal'] as $kind) {
            $this->postJson($url, [...$event, 'kind' => $kind])->assertNoContent();
        }
        $this->assertDatabaseCount('popup_events', 3);
        $this->getJson('/api/admin/popups')->assertJsonPath('data.0.impressions', 1)->assertJsonPath('data.0.clicks', 1)->assertJsonPath('data.0.dismissals', 1);
        $this->postJson($url, [...$event, 'kind' => 'impression', 'event_token' => 'invalid'])->assertUnprocessable();
        $this->postJson('/api/admin/popups/'.$id, $this->data(['title' => 'New version']))->assertOk();
        $this->postJson($url, [...$event, 'kind' => 'impression'])->assertUnprocessable();
        $this->deleteJson('/api/admin/popups/'.$id)->assertNoContent();
        $this->postJson($url, [...$event, 'kind' => 'impression'])->assertNotFound();
        $this->assertDatabaseCount('popup_events', 0);
    }

    public function test_fake_images_and_oversized_uploads_are_rejected(): void
    {
        $this->admin();
        $this->postJson('/api/admin/popups', $this->data(['image' => UploadedFile::fake()->createWithContent('fake.jpg', '<?php echo 1;')]))->assertUnprocessable();
        $this->postJson('/api/admin/popups', $this->data(['image' => UploadedFile::fake()->create('huge.png', 5121, 'image/png')]))->assertUnprocessable();
    }

    public function test_event_rate_limit_does_not_consume_login_limit(): void
    {
        $id = Advertisement::first()->id;
        for ($i = 0; $i < 60; $i++) {
            $this->postJson('/api/popups/'.$id.'/events', [])->assertUnprocessable();
        }
        $this->postJson('/api/popups/'.$id.'/events', [])->assertStatus(429);
        $this->postJson('/api/auth/login', [])->assertUnprocessable();
    }

    public function test_image_is_reencoded_served_safely_and_duplicate_survives_deletion(): void
    {
        if (! function_exists('imagecreatefromstring')) {
            $this->markTestSkipped('PHP GD is required for image processing.');
        }
        Storage::fake('local');
        $this->admin();
        $id = $this->postJson('/api/admin/popups', $this->data(['image' => UploadedFile::fake()->image('poster.png', 1200, 1800), 'image_alt' => 'Admissions poster', 'image_only' => true]))->assertCreated()->json('data.id');
        $path = Advertisement::find($id)->image_path;
        $this->assertStringEndsWith('.webp', $path);
        Storage::disk('local')->assertExists($path);
        $this->get('/api/popups/'.$id.'/image')->assertOk()->assertHeader('Content-Type', 'image/webp')->assertHeader('X-Content-Type-Options', 'nosniff');
        $copy = $this->postJson('/api/admin/popups/'.$id.'/duplicate')->assertCreated()->json('data.id');
        $this->deleteJson('/api/admin/popups/'.$id)->assertNoContent();
        $this->get('/api/popups/'.$copy.'/image')->assertOk();
    }
}
