"use client";

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { API_URL, TOKEN_KEY } from '@/lib/auth';
import { Advertisement, PopupSettings, canDisplay, markDismissed, markSeen, publicPages } from '@/lib/popups';
import PopupCard from './PopupCard';

export default function AdvertisementPopup() {
  const path = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [index, setIndex] = useState(0);
  const [settings, setSettings] = useState<PopupSettings>({ mode: 'priority', auto_rotate: false });
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [today, setToday] = useState(false);
  const seen = useRef(new Map<number, { id: string; ready: Promise<unknown> }>());
  const touch = useRef<number | null>(null);
  const ad = ads[index];

  const send = useCallback((item: Advertisement, kind: string, view: string) => fetch(`${API_URL}/api/popups/${item.id}/events`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ kind, view_id: view, event_token: item.event_token }), keepalive: true,
  }).catch(() => {}), []);

  const close = useCallback((record = true) => {
    if (record) for (const item of ads) {
      const view = seen.current.get(item.id);
      if (view) {
        markDismissed(item, today);
        void view.ready.then(() => send(item, 'dismissal', view.id));
      }
    }
    dialog.current?.close();
    setAds([]);
  }, [ads, today, send]);

  useEffect(() => {
    const normalized = '/'+path.split('/').filter(Boolean).join('/');
    if (!publicPages.includes(normalized)) return;
    try { if (localStorage.getItem(TOKEN_KEY)) return; } catch { /* Anonymous fallback. */ }
    let cancelled = false;
    let interacted = false;
    let timer: ReturnType<typeof setTimeout>;
    const abort = new AbortController();
    const interaction = (event: Event) => {
      if ((event.target as HTMLElement)?.closest('input, textarea, select, [contenteditable="true"], form, [role="dialog"], dialog')) interacted = true;
    };
    document.addEventListener('focusin', interaction);
    document.addEventListener('input', interaction);
    document.addEventListener('pointerdown', interaction);
    const safe = () => !interacted && !document.hidden && !document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') && !document.activeElement?.closest('input, textarea, select, [contenteditable="true"]');
    const load = async () => {
      try {
        const response = await fetch(`${API_URL}/api/popups?path=${encodeURIComponent(normalized)}`, { cache: 'no-store', signal: abort.signal });
        if (!response.ok) return;
        const result = await response.json();
        const eligible: Advertisement[] = result.data.filter((item: Advertisement) => canDisplay(item));
        if (!eligible.length || cancelled) return;
        timer = setTimeout(async () => {
          if (cancelled || !safe()) return;
          // Recheck the server after the delay to honor expiry, edits and disable actions.
          try {
            const fresh = await fetch(`${API_URL}/api/popups?path=${encodeURIComponent(normalized)}`, { cache: 'no-store', signal: abort.signal });
            if (!fresh.ok) return;
            const body = await fresh.json();
            const items = body.data.filter((item: Advertisement) => canDisplay(item));
            if (!cancelled && safe() && items.length) {
              seen.current.clear(); setIndex(0); setToday(false); setFocused(false); setHovered(false);
              setPaused(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
              setSettings(body.settings);
              setAds(body.settings.mode === 'carousel' ? items : items.slice(0, 1));
            }
          } catch { /* Never interrupt navigation for an unavailable advertisement. */ }
        }, eligible[0].delay_ms);
      } catch { /* The public website remains usable if the API fails. */ }
    };
    if (document.readyState === 'complete') void load();
    else window.addEventListener('load', load, { once: true });
    return () => {
      cancelled = true; abort.abort(); clearTimeout(timer); window.removeEventListener('load', load);
      document.removeEventListener('focusin', interaction); document.removeEventListener('input', interaction); document.removeEventListener('pointerdown', interaction);
      setAds([]);
    };
  }, [path]);

  const isOpen = ads.length > 0;
  useEffect(() => {
    if (!isOpen || !dialog.current?.showModal) return;
    const node = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    node.showModal(); node.focus({ preventScroll: true }); document.body.style.overflow = 'hidden';
    return () => { node.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [isOpen]);

  useEffect(() => {
    if (!ad) return;
    const impression = () => {
      if (document.hidden || !dialog.current?.open || seen.current.has(ad.id)) return;
      const id = crypto.randomUUID();
      markSeen(ad);
      seen.current.set(ad.id, { id, ready: send(ad, 'impression', id) });
    };
    const frame = requestAnimationFrame(impression);
    document.addEventListener('visibilitychange', impression);
    return () => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', impression); };
  }, [ad, send]);

  useEffect(() => {
    if (ads.length < 2 || !settings.auto_rotate || paused || hovered || focused) return;
    const timer = setInterval(() => {
      const shell = dialog.current?.firstElementChild;
      // Recheck native focus at the instant of rotation as well as React state.
      if (!document.hidden && !shell?.contains(document.activeElement)) setIndex(i => (i + 1) % ads.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [ads.length, settings.auto_rotate, paused, hovered, focused]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => {
      if (ads.some(item => item.expires_at && Date.parse(item.expires_at) <= Date.now())) close(false);
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, ads, close]);

  const move = (delta: number) => { setPaused(true); setIndex(i => (i + delta + ads.length) % ads.length); };
  return <dialog ref={dialog} tabIndex={-1} className="sacnm-popup" aria-labelledby="popup-title" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
    {ad && <div className="popup-shell" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}
      onTouchStart={e => { touch.current = e.touches[0].clientX; }} onTouchEnd={e => { if (touch.current !== null && ads.length > 1 && Math.abs(e.changedTouches[0].clientX - touch.current) > 60) move(e.changedTouches[0].clientX < touch.current ? 1 : -1); touch.current = null; }}>
      <button type="button" className="popup-close" aria-label="Close announcement" onClick={() => close()}>×</button>
      <div className="popup-scroll">
        <div aria-live={paused || !settings.auto_rotate ? 'polite' : 'off'} aria-atomic="true">
          <PopupCard ad={ad} onClick={() => {
            const view = seen.current.get(ad.id);
            if (view) void view.ready.then(() => send(ad, 'click', view.id));
            close(false);
          }} />
        </div>
        {ads.length > 1 && <div className="flex flex-wrap items-center justify-center gap-3 bg-white p-3 text-navy" aria-label="Announcement carousel">
          <button type="button" className="popup-control" onClick={() => move(-1)} aria-label="Previous announcement">←</button>
          <span className="text-sm">{index + 1} / {ads.length}</span>
          {ads.map((item, i) => <button type="button" key={item.id} className={`h-6 w-6 rounded-full border ${i === index ? 'bg-teal' : 'bg-slate-200'}`} aria-label={`Show announcement ${i + 1}: ${item.title}`} aria-pressed={i === index} onClick={() => { setPaused(true); setIndex(i); }} />)}
          <button type="button" className="popup-control" onClick={() => move(1)} aria-label="Next announcement">→</button>
          {settings.auto_rotate && <button type="button" className="popup-control" onClick={() => setPaused(p => !p)}>{paused ? 'Resume rotation' : 'Pause rotation'}</button>}
        </div>}
        <footer className="space-y-3 border-t bg-white p-4 text-center text-navy">
          {ad.hide_today && <label className="flex items-center justify-center gap-2 text-sm"><input type="checkbox" checked={today} onChange={e => setToday(e.target.checked)} />Don&apos;t show again today</label>}
          <button type="button" className="popup-control" onClick={() => close()}>Continue to Website</button>
        </footer>
      </div>
    </div>}
  </dialog>;
}
