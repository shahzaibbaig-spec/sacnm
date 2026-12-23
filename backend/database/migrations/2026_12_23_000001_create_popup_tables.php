<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('advertisements', function (Blueprint $table) {
            $table->id();
            $table->string('title', 160);
            $table->string('category');
            $table->text('description')->nullable();
            $table->string('image_path')->nullable();
            $table->string('image_alt')->nullable();
            $table->string('cta_text', 80)->nullable();
            $table->string('cta_url', 2048)->nullable();
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->boolean('published')->default(false);
            $table->boolean('enabled')->default(false);
            $table->unsignedInteger('version')->default(1);
            $table->integer('priority')->default(0);
            $table->string('frequency')->default('session');
            $table->unsignedInteger('delay_ms')->default(1500);
            $table->string('target')->default('home');
            $table->json('pages')->nullable();
            $table->string('background_color', 7)->default('#ffffff');
            $table->string('button_color', 7)->default('#cf292e');
            $table->boolean('hide_today')->default(true);
            $table->boolean('image_only')->default(false);
            $table->timestamps();
            $table->index(['published', 'enabled', 'starts_at', 'expires_at']);
        });
        Schema::create('popup_settings', function (Blueprint $table) {
            $table->unsignedInteger('id')->primary();
            $table->string('mode')->default('priority');
            $table->boolean('auto_rotate')->default(false);
        });
        DB::table('popup_settings')->insert(['id' => 1, 'mode' => 'priority', 'auto_rotate' => false]);
        Schema::create('popup_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('advertisement_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('version');
            $table->uuid('view_id');
            $table->string('kind', 16);
            $table->date('day');
            $table->unique(['advertisement_id', 'version', 'view_id', 'kind'], 'popup_event_unique');
            $table->index(['advertisement_id', 'day', 'kind']);
        });
        DB::table('advertisements')->insert([
            'title' => 'Admissions Open 2026–27', 'category' => 'Admissions Open',
            'description' => 'Begin your journey towards a rewarding healthcare career at Shamim Akhtar College of Nursing & Midwifery, Mirpur AJK.',
            'cta_text' => 'Apply Now', 'cta_url' => '/apply/',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('popup_events');
        Schema::dropIfExists('popup_settings');
        Schema::dropIfExists('advertisements');
    }
};
