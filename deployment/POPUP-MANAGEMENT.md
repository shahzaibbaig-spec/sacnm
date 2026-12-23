# Advertisement and announcement management

This feature extends the existing Laravel API and statically exported Next.js site. It does not require a Node server on the hosting account, a cron job, third-party advertising scripts, browser permissions, or new application dependencies. Nothing has been deployed to sacnm.com.

## Included functionality

- Admin sidebar link at `/admin/popups/`, using the existing administrator bearer-token authentication and authorization.
- Create, edit, duplicate into an inactive draft, delete with an accessible confirmation dialog, enable/disable, search, category/status filters, priority and lifetime performance.
- Plain text, image-only or combined announcements, optional CTA, seven categories, configurable colours, accessible alternative text and desktop/mobile live and modal previews. Previews never send analytics.
- PNG/JPEG/WebP uploads up to 5 MB, checked by MIME and image decoder, limited to 8,000 pixels per dimension and 24 megapixels, stripped of original metadata/content by re-encoding to WebP, scaled proportionally to at most 2,400 pixels on the longest side at quality 90. Random filenames are stored on the private local disk and served as WebP with `nosniff`.
- Draft, Scheduled, Active, Expired and Disabled status; scheduling follows the application's existing Asia/Karachi database timezone. API dates serialize as UTC ISO-8601. Existing timezone/database configuration is unchanged.
- Native in-page `<dialog>` with background blur, fixed visible close control, focus containment, focus restoration, scroll restoration, Escape/outside/X/Continue dismissal and reduced-motion support.
- Homepage by default; allowlisted public pages are `/`, `/about`, `/programs`, `/admissions`, `/contact`. New public routes must be added to both allowlists intentionally. Applications, accounts, portals, admin, payments and unknown routes are excluded. Visitors with a stored portal token are also excluded.
- Default 1,500 ms delay, session frequency, all six frequency options, per-advertisement/per-publication storage, separate dismissal tracking, optional suppression until Pakistan midnight, and memory fallback when storage is blocked.
- Highest eligible priority or carousel with arrows, dots, swipe, optional six-second rotation, hover/focus pause, and pause/resume. Closing ends the display for that page visit.
- Impressions when the modal/card is visible, CTA clicks, dismissals, per-advertisement CTR, summary cards and a 30-day daily chart with accessible exact values. Event receipts contain no IP addresses, cookies, email or persistent visitor identifiers. Existing web-server access logs remain governed by the host.
- Event tokens, per-view/type deduplication, impression-before-click enforcement and 60-event/minute rate limiting. Public fetches and poster responses use `no-store`. The server rechecks enabled/scheduled/version state when accepting analytics.

## Files

Created:

1. `backend/app/Http/Controllers/PopupController.php`
2. `backend/app/Models/Advertisement.php`
3. `backend/database/migrations/2026_12_23_000001_create_popup_tables.php`
4. `backend/tests/Feature/PopupTest.php`
5. `frontend/app/admin/layout.tsx`
6. `frontend/app/admin/popups/page.tsx`
7. `frontend/components/AdvertisementPopup.tsx`
8. `frontend/components/PopupCard.tsx`
9. `frontend/lib/popups.ts`
10. `frontend/tests/popup-frequency.mjs`
11. `frontend/tests/popup-browser.mjs`
12. `deployment/POPUP-MANAGEMENT.md`
13. `frontend/tests/popup-demo.mjs` — reproducible local Chromium demo capture using the existing campus photo.
14. `deployment/popup-demo-desktop.png` — desktop demo screenshot.
15. `deployment/popup-demo-mobile.png` — mobile demo screenshot.
16. `deployment/SACNM-popup-update.zip` — production static frontend built for `https://sacnm.com/api`; no server-side Node.js required.
17. `deployment/SACNM-popup-update.zip.sha256` — archive integrity checksum, checked from the repository root.

Modified:

- `backend/app/Providers/AppServiceProvider.php`: dedicated popup rate limits, isolated from existing login/application traffic.
- `backend/routes/api.php`: new public and protected management endpoints, including the existing duplicate `/api/api` aliases.
- `frontend/app/layout.tsx`: mount the visitor component.
- `frontend/app/globals.css`: scoped modal/admin styles and reduced-motion rules.

Generated build files are in `frontend/out/` and `frontend/.next/`; they are not source files. The new `deployment/SACNM-popup-update.zip` packages only the static export. The older `SACNM-frontend-upload-single-domain.zip` was not replaced and does not include this feature.

## Hosting without Node.js/npm

Use the prebuilt production archive from the repository. Back up your site files and database first. From the existing SSH account, run these commands; `&&` stops the sequence if a step fails:

```sh
cd ~/public_html/sacnm &&
git pull --ff-only origin main &&
sha256sum -c deployment/SACNM-popup-update.zip.sha256 &&
cd backend &&
php artisan migrate --path=database/migrations/2026_12_23_000001_create_popup_tables.php --force &&
php artisan route:clear &&
cd .. &&
unzip -o deployment/SACNM-popup-update.zip -d . &&
curl --fail --show-error https://sacnm.com/api/health &&
curl --fail --show-error 'https://sacnm.com/api/popups?path=/'
```

The archive contains static site files only, including `admin/popups/index.html`. It contains no backend source, `.env`, database or `.htaccess`, so extracting it preserves those files. No Node.js/npm installation or build on the host is required. PHP GD/WebP and the other backend requirements below still apply. The sample remains unpublished and disabled after migration.

## Deployment on the existing hosting

1. Back up the current deployed frontend files, backend release, database and storage. Preserve the existing `.env`, `APP_KEY`, credentials, database configuration and admissions uploads. Do **not** run `migrate:fresh`, `db:wipe`, reset scripts, or import the old full database SQL.
2. On staging first, verify PHP 8.2+ with the existing extensions plus **GD with WebP support** and Fileinfo. `php -r 'var_export(gd_info());'` should report WebP support. Set the hosting PHP upload limit to at least 5 MB and its POST limit above 5 MB (8–10 MB is suitable). Have sufficient memory for a 24-megapixel image; 256 MB is a reasonable minimum to verify with your posters. A missing GD extension produces an actionable upload validation error; it does not affect text announcements.
3. Copy the changed/new backend files to the existing Laravel installation without replacing configuration or credentials. No Composer dependency changes are required. Ensure `storage/app/private`, `storage/framework/cache/data`, and the usual Laravel writable paths are writable by PHP.
4. From the existing backend directory run:

   ```sh
   php artisan migrate --path=database/migrations/2026_12_23_000001_create_popup_tables.php --force
   php artisan route:clear
   ```

   Rebuild route caches if your release process uses them. The migration only creates `advertisements`, `popup_settings`, and `popup_events`. It inserts one **unpublished, disabled draft** titled **Admissions Open 2026–27**, with `/apply/` as the CTA. It does not alter existing records. Do not rerun the migration manually in SQL; Laravel tracks it.
5. Build the frontend using the existing production `NEXT_PUBLIC_API_URL` configuration:

   ```sh
   cd frontend
   npm ci
   npm run build
   ```

   Build-time API configuration must point to the existing production API, not localhost. Do not change existing credentials. Use the project's existing lockfile and Node environment.
6. Upload the **contents** of the new `frontend/out/` into the main site's existing document root described in `FRONTEND-UPLOAD-GUIDE.txt` (`~/public_html/sacnm` in that guide). Include the new `admin/popups/` directory and all generated `_next/` assets. Preserve backend directories, storage, `.env`, protection rules and API routing. Do not upload to `backend/public`, and do not replace existing `.htaccess` rules with generic SPA rules.
7. Keep the existing API CORS configuration allowing the production frontend. Exclude `/api/popups*` and `/api/admin/popups*` (and any `/api/api/` aliases in use) from CDN/proxy response caching. Do not override `Cache-Control: no-store`. Static site HTML can remain cached; eligibility is fetched client-side and checked again after the display delay.
8. Sign in as an existing administrator; open Popup Management and inspect the inactive sample. Test the workflow below on staging, including a real production-sized poster. Check Laravel and browser logs. Publish only an advertisement you explicitly intend visitors to see.

No storage symlink is needed for popup posters. Existing admissions storage configuration remains untouched.

## Administrator instructions

1. Open `/admin/` → **Popup Management** → **Create advertisement**, or Edit the sample draft.
2. Enter the internal/accessibility title, category, optional description and optional poster. Provide meaningful poster alternative text. Choose Image-only to hide visible title/category/description while retaining an accessible heading. Leave the image empty for text-only.
3. For a CTA, provide both button text and either a site path such as `/apply/` or an HTTP(S) URL. The sample's Apply Now button follows the existing application's normal login/admissions gates.
4. Set optional start/expiry in Pakistan time, priority (higher wins; newer ID wins ties), frequency and delay in milliseconds. Empty start means immediately eligible when published and enabled. Empty expiry means no scheduled end.
5. Choose targeting. Keep Homepage Only unless broader coverage is needed. Preview the form in desktop and mobile modes; Open modal preview checks the full dialog. Preview buttons do not navigate or collect analytics.
6. Leave Published unchecked to save a draft. To publish now or on schedule, check both Published and Enabled and save. Enable/Disable switches visibility eligibility without creating a new version. Saving changed content creates a new publication version, allowing visitors to see the revision. Unchanged saves do not reset frequency.
7. Global display settings choose Priority or Carousel. Automatic rotation is optional and initially off. Reduced-motion visitors start with rotation paused; rotation also pauses while the pointer is over the card or keyboard focus is on its controls. Initial focus is placed on the named dialog; Tab reaches its close button first, and native modal behavior keeps focus inside.
8. Use Duplicate to start an inactive draft with a new ID and no inherited analytics. Delete requires confirmation and deletes that advertisement's analytics. Poster files are retained privately to preserve shared duplicate images and permit recovery.
9. Refresh the table for current schedule statuses and statistics. The daily chart includes the last 30 Pakistan calendar dates. Lifetime counts include earlier publication versions. CTR = clicks / impressions × 100. Each card displayed in a carousel counts once per modal visit; unviewed cards are not counted or marked seen.

## Recommended posters

- Portrait: **1080 × 1350** for a balanced announcement, or **1080 × 1620** for a longer admission poster.
- Landscape: **1600 × 900**; square: **1080 × 1080**.
- Use large readable type, strong contrast and generous margins. Essential deadlines should also appear in alternative text/description. Preview at 375 px width. Images are contained rather than cropped; the popup scrolls internally and stays within 90% of viewport height.

## Security and operational notes

Management uses the existing explicit `Authorization: Bearer` header, not ambient cookies. Cross-site forms cannot add this credential, and the API does not accept cookie authentication; that is the CSRF protection for these endpoints. Keep the existing restrictive CORS origin configuration. If the site later moves to cookie-based auth, add Laravel CSRF middleware/tokens as part of that authentication migration.

Inputs are server-validated and rendered as React text, never arbitrary HTML. Queries use Eloquent/query bindings. Image re-encoding prevents original file payloads from being served. Public poster URLs are unlisted, not confidential: do not upload private documents as advertisements. Existing credentials, admissions forms and auth implementation are unchanged.

Analytics are lightweight operational counts, not fraud-resistant billing metrics. Automated clients can request eligible advertisements; rate limiting/deduplication limit abuse but cannot prove a human viewed content. The rate-limit cache may use IP-derived keys transiently; no IP is stored in popup analytics. No permanent cross-site tracking identifier is created. Event receipts are retained for lifetime statistics; monitor table size and back up regularly. No automatic purge destroys history. Shared/orphaned private poster files are intentionally retained; review references before manual cleanup.

In browsers without usable storage, frequency is remembered only for the current page runtime. With JavaScript unavailable, no popup appears and the existing static public website remains available; existing form behavior is unchanged. A failed popup API request does not block navigation. A newly enabled announcement requires a subsequent page load; there is no background campaign-pushing service. An already-open modal checks scheduled expiry each second; admin changes affect subsequent fetches, and invalidated/disabled/deleted ads no longer accept analytics.

## Validation and test commands

Backend tests use in-memory SQLite, never the existing site database:

```sh
cd backend
CACHE_STORE=array php vendor/phpunit/phpunit/phpunit
```

On the provided Windows environment GD exists but is not enabled by default, so the full image tests were run with:

```powershell
$env:CACHE_STORE='array'
php -d extension=gd vendor\phpunit\phpunit\phpunit
```

Frontend checks:

```sh
cd frontend
npm run build
node tests/popup-frequency.mjs
# Set CHROME_PATH to an installed Chrome/Chromium executable first:
node tests/popup-browser.mjs
```

The browser smoke test serves the static build locally and intercepts API requests with fixtures. It does not contact the live API or mutate a real database. It uses default browser popup blocking (no bypass flags), native Chrome DevTools Protocol and Node's built-in WebSocket, so Node 22+ is required for that optional test script. Application dependencies are unchanged.

Backend result: **15 tests, 193 assertions passed**, including all six existing tests, admin access, CRUD, duplication, toggling, safe URL/plain-text validation, targeting exclusions, start/expiry boundaries, image decoding/WebP serving, invalid/oversized uploads, event deduplication, stale/deleted event rejection, and isolation of analytics rate limits from login. TypeScript and the production static export passed. Frequency checks passed for all six policies, version resets, daily suppression, PKT midnight and storage fallback.

Chromium browser checks **passed** with default popup blocking: four dismissal methods, initial dialog/Tab focus, scroll restoration, session/version behavior, form-interaction suppression, excluded routes, 390 px mobile viewport, carousel arrows/swipe/automatic rotation, pause while a control is focused, reduced-motion pause, portrait/landscape containment, CTA analytics, admin edit/preview/delete-confirmation controls, preview analytics exclusion, API failure fallback and no uncaught JavaScript errors. Browser APIs were mocked; backend behavior was tested separately with Laravel. The final static build includes the native focus guard verified by these checks.

Before live publishing, perform real-device/staging checks in Safari/iOS and Firefox, a screen-reader pass, a full application submission with your test account, and a real reverse-proxy/cache test. Automated backend tests cover the existing application workflow; fixture-based browser checks cannot validate production CORS, hosting upload limits, MySQL configuration, or real analytics delivery through the production network.

## Safe rollback

1. First disable active advertisements in Popup Management to stop new displays. Alternatively restore the previous static frontend release, which has no popup component. Keep application/portal files intact.
2. Restore the previous backend release/routes and rebuild its route cache. **Leave the three new tables and private posters in place** for the safest, reversible rollback. Existing code ignores them. Preserve all existing database records and settings.
3. Only if you explicitly want permanent removal after backing up popup data, and after verifying this migration's batch/path in `php artisan migrate:status`, run its scoped rollback:

   ```sh
   php artisan migrate:rollback --path=database/migrations/2026_12_23_000001_create_popup_tables.php --force
   ```

   Laravel normally rolls back only the latest eligible batch; if newer migrations exist, do not broaden the rollback command to force this one. Have the database administrator remove only the popup tables/migration record after review. This migration's `down()` drops only `popup_events`, `popup_settings` and `advertisements`, permanently removing popup statistics/sample data. It does not touch admissions, users, authentication tokens, enquiries or other settings.
4. Private poster files can remain safely for recovery; do not recursively delete shared storage or admissions directories.
