<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Advertisement extends Model
{
    protected $guarded = ['id'];

    protected $hidden = ['image_path'];

    protected $appends = ['status', 'image_url'];

    protected function casts(): array
    {
        return ['published' => 'boolean', 'enabled' => 'boolean', 'hide_today' => 'boolean', 'image_only' => 'boolean',
            'pages' => 'array', 'starts_at' => 'datetime', 'expires_at' => 'datetime'];
    }

    public function scopeEligible($query)
    {
        return $query->where('published', true)->where('enabled', true)
            ->where(fn ($q) => $q->whereNull('starts_at')->orWhere('starts_at', '<=', now()))
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()));
    }

    public function getStatusAttribute(): string
    {
        if (! $this->published) {
            return 'Draft';
        }
        if (! $this->enabled) {
            return 'Disabled';
        }
        if ($this->expires_at && $this->expires_at->lte(now())) {
            return 'Expired';
        }
        if ($this->starts_at && $this->starts_at->gt(now())) {
            return 'Scheduled';
        }

        return 'Active';
    }

    public function getImageUrlAttribute(): ?string
    {
        return $this->image_path ? url('/api/popups/'.$this->id.'/image').'?v='.$this->version : null;
    }
}
