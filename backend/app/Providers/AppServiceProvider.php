<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void {}

    public function boot(): void
    {
        // Keep popup traffic separate from login, enquiry and application limits.
        RateLimiter::for('popup-read', fn (Request $request) => Limit::perMinute(120)->by('popup-read:'.$request->ip()));
        RateLimiter::for('popup-events', fn (Request $request) => Limit::perMinute(60)->by('popup-events:'.$request->ip()));
    }
}
