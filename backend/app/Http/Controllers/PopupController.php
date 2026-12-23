<?php

namespace App\Http\Controllers;

use App\Models\Advertisement;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PopupController extends Controller
{
    public const PAGES = ['/', '/about', '/programs', '/admissions', '/contact'];

    public const CATEGORIES = ['Admissions Open', 'Job Opportunities', 'Scholarships', 'Important Announcements', 'Upcoming Events', 'Admission Deadline', 'General Advertisement'];

    private function settings(): object
    {
        return DB::table('popup_settings')->where('id', 1)->first();
    }

    public function index()
    {
        $ads = Advertisement::orderByDesc('priority')->orderByDesc('id')->get();
        $totals = DB::table('popup_events')->selectRaw('advertisement_id, kind, COUNT(*) as total')->groupBy('advertisement_id', 'kind')->get();
        foreach ($ads as $ad) {
            foreach (['impression', 'click', 'dismissal'] as $kind) {
                $ad->setAttribute($kind.'s', (int) ($totals->first(fn ($r) => $r->advertisement_id === $ad->id && $r->kind === $kind)->total ?? 0));
            }
        }
        $daily = DB::table('popup_events')->selectRaw('day, kind, COUNT(*) as total')
            ->where('day', '>=', now('Asia/Karachi')->subDays(29)->toDateString())->groupBy('day', 'kind')->orderBy('day')->get();

        return response()->json(['data' => $ads, 'settings' => $this->settings(), 'daily' => $daily])->header('Cache-Control', 'no-store');
    }

    public function settingsUpdate(Request $request)
    {
        $data = $request->validate(['mode' => ['required', Rule::in(['priority', 'carousel'])], 'auto_rotate' => 'required|boolean']);
        DB::table('popup_settings')->where('id', 1)->update($data);

        return response()->json(['data' => $this->settings()]);
    }

    public function save(Request $request, ?Advertisement $advertisement = null)
    {
        $ad = $advertisement ?? new Advertisement;
        $plain = function ($attribute, $value, $fail) {
            if (is_string($value) && preg_match('/[<>]/u', $value)) {
                $fail('Use plain text without HTML.');
            }
        };
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160', $plain], 'category' => ['required', Rule::in(self::CATEGORIES)],
            'description' => ['nullable', 'string', 'max:5000', $plain], 'image_alt' => ['nullable', 'string', 'max:255', $plain],
            'cta_text' => ['nullable', 'required_with:cta_url', 'string', 'max:80', $plain],
            'cta_url' => ['nullable', 'required_with:cta_text', 'string', 'max:2048', function ($attribute, $value, $fail) {
                $relative = preg_match('~^/(?!/)[a-zA-Z0-9/_?=&%#.+\~-]*$~', $value);
                $absolute = filter_var($value, FILTER_VALIDATE_URL) && in_array(strtolower(parse_url($value, PHP_URL_SCHEME) ?? ''), ['http', 'https']) && ! parse_url($value, PHP_URL_USER);
                if ((! $relative && ! $absolute) || preg_match('/[\\\\\s<>]/', $value)) {
                    $fail('Use a safe site path or an HTTP(S) URL.');
                }
            }],
            'starts_at' => 'nullable|date_format:Y-m-d\TH:i',
            'expires_at' => ['nullable', 'date_format:Y-m-d\TH:i', ...($request->filled('starts_at') ? ['after:starts_at'] : [])],
            'published' => 'required|boolean', 'enabled' => 'required|boolean', 'priority' => 'required|integer|min:0|max:9999',
            'frequency' => ['required', Rule::in(['visit', 'session', 'day', '3days', '7days', 'once'])],
            'delay_ms' => 'required|integer|min:0|max:60000', 'target' => ['required', Rule::in(['home', 'all', 'admissions', 'programs', 'selected'])],
            'pages' => 'nullable|array|max:5', 'pages.*' => [Rule::in(self::PAGES)],
            'background_color' => ['required', 'regex:/^#[0-9a-fA-F]{6}$/'], 'button_color' => ['required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'hide_today' => 'required|boolean', 'image_only' => 'required|boolean', 'remove_image' => 'sometimes|boolean',
            'image' => 'nullable|file|image|mimes:jpg,jpeg,png,webp|max:5120|dimensions:max_width=8000,max_height=8000',
        ]);
        if ($data['target'] === 'selected' && empty($data['pages'])) {
            throw ValidationException::withMessages(['pages' => 'Select at least one public page.']);
        }
        foreach (['starts_at', 'expires_at'] as $field) {
            // Match this application's existing Asia/Karachi database convention.
            // Eloquent serializes these instants to UTC ISO-8601 for the frontend.
            $data[$field] = ! empty($data[$field]) ? Carbon::createFromFormat('Y-m-d\TH:i', $data[$field], 'Asia/Karachi')->second(0)->setTimezone(config('app.timezone')) : null;
        }
        $newPath = null;
        if ($request->hasFile('image')) {
            if (! function_exists('imagecreatefromstring') || ! function_exists('imagewebp')) {
                throw ValidationException::withMessages(['image' => 'The server needs PHP GD with WebP support to securely process posters.']);
            }
            $file = $request->file('image');
            $size = @getimagesize($file->getRealPath());
            if (! $size || $size[0] * $size[1] > 24000000 || ! in_array($size['mime'], ['image/jpeg', 'image/png', 'image/webp'])) {
                throw ValidationException::withMessages(['image' => 'Invalid image or image exceeds 24 megapixels.']);
            }
            $image = @imagecreatefromstring(file_get_contents($file->getRealPath()));
            if (! $image) {
                throw ValidationException::withMessages(['image' => 'The image could not be decoded.']);
            }
            $ratio = min(1, 2400 / max($size[0], $size[1]));
            $scaled = imagescale($image, max(1, (int) ($size[0] * $ratio)), max(1, (int) ($size[1] * $ratio)));
            imagealphablending($scaled, false);
            imagesavealpha($scaled, true);
            ob_start();
            imagewebp($scaled, null, 90);
            $bytes = ob_get_clean();
            imagedestroy($scaled);
            imagedestroy($image);
            $newPath = 'popups/'.Str::uuid().'.webp';
            if (! $bytes || ! Storage::disk('local')->put($newPath, $bytes)) {
                abort(503, 'Poster storage is unavailable.');
            }
            $data['image_path'] = $newPath;
        } elseif ($request->boolean('remove_image')) {
            $data['image_path'] = null;
        }
        unset($data['image'], $data['remove_image']);
        $ad->fill($data);
        if ($ad->image_only && ! $ad->image_path) {
            throw ValidationException::withMessages(['image' => 'Image-only advertisements require a poster.']);
        }
        if ($ad->image_path && ! $ad->image_alt) {
            if ($newPath) {
                Storage::disk('local')->delete($newPath);
            }
            throw ValidationException::withMessages(['image_alt' => 'Describe the poster for screen readers.']);
        }
        // Content edits create a new publication version; a simple enable toggle does not.
        if ($ad->exists && $ad->isDirty()) {
            $ad->version++;
        }
        try {
            $ad->save();
        } catch (\Throwable $e) {
            if ($newPath) {
                Storage::disk('local')->delete($newPath);
            }
            throw $e;
        }

        return response()->json(['data' => $ad->fresh()], $advertisement ? 200 : 201);
    }

    public function toggle(Request $request, Advertisement $advertisement)
    {
        $data = $request->validate(['enabled' => 'required|boolean']);
        $advertisement->update($data);

        return response()->json(['data' => $advertisement]);
    }

    public function duplicate(Advertisement $advertisement)
    {
        $copy = $advertisement->replicate();
        $copy->title = Str::limit($copy->title, 150, '').' (copy)';
        $copy->published = false;
        $copy->enabled = false;
        $copy->version = 1;
        $copy->save();

        return response()->json(['data' => $copy], 201);
    }

    public function destroy(Advertisement $advertisement)
    {
        $advertisement->delete();

        // Retain immutable files for shared duplicates and rollback; no public storage link.
        return response()->noContent();
    }

    public function image(Advertisement $advertisement)
    {
        abort_unless($advertisement->image_path && Storage::disk('local')->exists($advertisement->image_path), 404);

        return response()->file(Storage::disk('local')->path($advertisement->image_path), [
            'Content-Type' => 'image/webp', 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'no-store',
        ]);
    }

    public function eligible(Request $request)
    {
        $path = '/'.trim((string) $request->query('path', '/'), '/');
        if (! in_array($path, self::PAGES)) {
            return response()->json(['data' => []])->header('Cache-Control', 'no-store');
        }
        $ads = Advertisement::eligible()->orderByDesc('priority')->orderByDesc('id')->get()->filter(function ($ad) use ($path) {
            return $ad->target === 'all' || ($ad->target === 'home' && $path === '/') || ($ad->target === 'selected' && in_array($path, $ad->pages ?? [])) || '/'.$ad->target === $path;
        })->values();
        foreach ($ads as $ad) {
            $ad->setAttribute('event_token', Crypt::encryptString(json_encode(['id' => $ad->id, 'version' => $ad->version, 'until' => now()->addHours(2)->timestamp])));
        }

        return response()->json(['data' => $ads, 'settings' => $this->settings(), 'server_time' => now()->toISOString()])->header('Cache-Control', 'no-store, private, max-age=0');
    }

    public function event(Request $request, Advertisement $advertisement)
    {
        $data = $request->validate(['kind' => ['required', Rule::in(['impression', 'click', 'dismissal'])], 'view_id' => 'required|uuid', 'event_token' => 'required|string|max:2048']);
        try {
            $proof = json_decode(Crypt::decryptString($data['event_token']), true, 512, JSON_THROW_ON_ERROR);
        } catch (\Throwable) {
            abort(422, 'Invalid event token.');
        }
        abort_unless(($proof['id'] ?? null) === $advertisement->id && ($proof['version'] ?? null) === $advertisement->version && ($proof['until'] ?? 0) > now()->timestamp, 422);
        if ($advertisement->status !== 'Active') {
            return response()->noContent();
        }
        $key = ['advertisement_id' => $advertisement->id, 'version' => $advertisement->version, 'view_id' => $data['view_id']];
        if ($data['kind'] !== 'impression' && ! DB::table('popup_events')->where($key)->where('kind', 'impression')->exists()) {
            return response()->noContent();
        }
        if ($data['kind'] === 'click' && ! $advertisement->cta_url) {
            return response()->noContent();
        }
        DB::table('popup_events')->insertOrIgnore([...$key, 'kind' => $data['kind'], 'day' => now('Asia/Karachi')->toDateString()]);

        return response()->noContent();
    }
}
