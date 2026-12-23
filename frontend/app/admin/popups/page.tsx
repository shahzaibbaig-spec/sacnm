"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/auth';
import { Advertisement, PopupSettings, categories, frequencies, publicPages } from '@/lib/popups';
import PopupCard from '@/components/PopupCard';

type Daily = { day: string; kind: string; total: number };
const blank: Advertisement = {
  id: 0, version: 1, title: '', category: categories[0], description: '', image_url: null, image_alt: '', cta_text: '', cta_url: '',
  starts_at: '', expires_at: '', published: false, enabled: false, priority: 0, frequency: 'session', delay_ms: 1500,
  target: 'home', pages: [], background_color: '#ffffff', button_color: '#cf292e', hide_today: true, image_only: false, status: 'Draft',
};
const localTime = (value: string | null) => value ? new Date(Date.parse(value) + 5 * 3600000).toISOString().slice(0, 16) : '';
const displayTime = (value: string | null) => value ? new Date(value).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }) : '—';

export default function PopupManagement() {
  const router = useRouter();
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [daily, setDaily] = useState<Daily[]>([]);
  const [settings, setSettings] = useState<PopupSettings>({ mode: 'priority', auto_rotate: false });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [edit, setEdit] = useState<Advertisement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [remove, setRemove] = useState<Advertisement | null>(null);
  const [preview, setPreview] = useState<Advertisement | null>(null);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const objectUrl = useRef<string | null>(null);

  const load = useCallback(async () => {
    const result = await api('/api/admin/popups', { cache: 'no-store' });
    setAds(result.data); setDaily(result.daily);
    setSettings({ mode: result.settings.mode, auto_rotate: Boolean(result.settings.auto_rotate) }); setReady(true);
  }, []);
  useEffect(() => { load().catch(e => {
    if (e.status === 401 || e.status === 403) router.replace('/account/');
    else setError(e.message);
  }); }, [load, router]);
  useEffect(() => () => { if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }, []);
  useEffect(() => {
    const node = remove ? confirmDialog.current : preview ? previewDialog.current : null;
    if (!node) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    node.showModal(); document.body.style.overflow = 'hidden';
    return () => { node.close(); document.body.style.overflow = overflow; previous?.focus(); };
  }, [remove, preview]);

  async function action(work: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); await load(); setNotice(success); }
    catch (e) {
      const err = e as Error & { errors?: Record<string, string[]> };
      setError(err.errors ? Object.values(err.errors).flat().join(' ') : err.message);
    } finally { setBusy(false); }
  }
  function begin(ad: Advertisement = blank) {
    if (objectUrl.current) { URL.revokeObjectURL(objectUrl.current); objectUrl.current = null; }
    setFile(null); setRemoveImage(false); setError('');
    setEdit({ ...ad, starts_at: localTime(ad.starts_at), expires_at: localTime(ad.expires_at) });
    setTimeout(() => document.getElementById('ad-title')?.focus(), 0);
  }
  function update<K extends keyof Advertisement>(key: K, value: Advertisement[K]) {
    setEdit(current => current ? { ...current, [key]: value } : current);
  }
  function selectImage(value: File | undefined) {
    if (!value || !edit) return;
    if (value.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(value.type)) {
      setError('Choose a JPG, PNG or WebP image no larger than 5 MB.'); return;
    }
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = URL.createObjectURL(value);
    setFile(value); setRemoveImage(false); update('image_url', objectUrl.current); setError('');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!edit) return;
    const form = new FormData();
    const keys: (keyof Advertisement)[] = ['title', 'category', 'description', 'image_alt', 'cta_text', 'cta_url', 'starts_at', 'expires_at', 'published', 'enabled', 'priority', 'frequency', 'delay_ms', 'target', 'background_color', 'button_color', 'hide_today', 'image_only'];
    for (const key of keys) {
      const value = edit[key];
      form.append(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value ?? ''));
    }
    edit.pages?.forEach(page => form.append('pages[]', page));
    form.append('remove_image', removeImage ? '1' : '0');
    if (file) form.append('image', file);
    await action(async () => { await api(`/api/admin/popups${edit.id ? `/${edit.id}` : ''}`, { method: 'POST', body: form }); setEdit(null); }, 'Advertisement saved.');
  }
  const filtered = ads.filter(ad => `${ad.title} ${ad.description || ''}`.toLowerCase().includes(search.toLowerCase()) && (!status || ad.status === status) && (!category || ad.category === category));
  const impressions = ads.reduce((total, ad) => total + (ad.impressions || 0), 0);
  const clicks = ads.reduce((total, ad) => total + (ad.clicks || 0), 0);
  const days = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(Date.now() + 5 * 3600000 - (29 - i) * 86400000).toISOString().slice(0, 10);
    return { day, views: Number(daily.find(row => row.day === day && row.kind === 'impression')?.total || 0), clicks: Number(daily.find(row => row.day === day && row.kind === 'click')?.total || 0), dismissals: Number(daily.find(row => row.day === day && row.kind === 'dismissal')?.total || 0) };
  });
  const max = Math.max(1, ...days.map(day => day.views));

  return <section className="popup-admin min-h-screen bg-slate-100 p-5 sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-navy p-6 text-white">
      <div><p className="text-xs font-bold uppercase tracking-widest text-teal-200">Secure Administration</p><h1 className="mt-2 text-3xl font-black">Popup Management</h1><p className="mt-2 text-sm">Announcements, schedules and performance · Pakistan Standard Time</p></div>
      {ready && <button className="btn-primary" disabled={busy} onClick={() => begin()}>Create advertisement</button>}
    </div>
    {error && <p role="alert" className="my-4 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    {notice && <p role="status" className="my-4 rounded-xl bg-emerald-50 p-4 text-emerald-800">{notice}</p>}
    {!ready ? <p className="py-12">{error ? 'Popup Management is unavailable. Check the API and migration, then reload.' : 'Loading advertisements…'}</p> : <>
      <div className="my-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[['Total Advertisements', ads.length], ['Active Advertisements', ads.filter(ad => ad.status === 'Active').length], ['Scheduled Advertisements', ads.filter(ad => ad.status === 'Scheduled').length], ['Total Impressions', impressions], ['Total Clicks', clicks]].map(([label, value]) => <div key={label} className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-600">{label}</p><p className="mt-2 text-3xl font-black text-navy">{value}</p></div>)}
      </div>
      <div className="mb-6 flex flex-wrap items-end gap-4 rounded-xl bg-white p-5">
        <label className="text-sm font-bold">Multiple advertisements<select className="field mt-2" value={settings.mode} onChange={e => setSettings({ ...settings, mode: e.target.value as PopupSettings['mode'] })}><option value="priority">Highest priority</option><option value="carousel">Carousel</option></select></label>
        <label className="flex items-center gap-2 py-3"><input type="checkbox" checked={settings.auto_rotate} onChange={e => setSettings({ ...settings, auto_rotate: e.target.checked })} />Automatically rotate every 6 seconds</label>
        <button className="popup-control" disabled={busy} onClick={() => action(() => api('/api/admin/popups/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) }), 'Display settings saved.')}>Save display settings</button>
      </div>

      {edit && <section className="mb-8 rounded-2xl bg-white p-5 sm:p-7" aria-label="Advertisement editor">
        <h2 className="text-2xl font-black">{edit.id ? 'Edit advertisement' : 'Create advertisement'}</h2>
        <p className="mt-2 text-sm text-slate-600">All schedule times use Asia/Karachi (UTC+05:00). Saving content changes creates a new publication version. Leave the description empty for a poster-led announcement.</p>
        <div className="mt-6 grid items-start gap-8 xl:grid-cols-2">
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2">Title<input id="ad-title" required maxLength={160} className="field mt-1" value={edit.title} onChange={e => update('title', e.target.value)} /></label>
            <label>Category<select className="field mt-1" value={edit.category} onChange={e => update('category', e.target.value)}>{categories.map(value => <option key={value}>{value}</option>)}</select></label>
            <label>Priority<input type="number" min={0} max={9999} required className="field mt-1" value={edit.priority} onChange={e => update('priority', Number(e.target.value))} /></label>
            <label className="sm:col-span-2">Description<textarea rows={4} maxLength={5000} className="field mt-1" value={edit.description || ''} onChange={e => update('description', e.target.value)} /></label>
            <label className="sm:col-span-2">Poster (JPG, PNG, WebP; up to 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" className="field mt-1" onChange={e => selectImage(e.target.files?.[0])} /></label>
            {edit.image_url && <button className="popup-control sm:col-span-2" type="button" onClick={() => { setRemoveImage(true); setFile(null); update('image_url', null); }}>Remove poster</button>}
            <label className="sm:col-span-2">Poster alternative text<input required={Boolean(edit.image_url)} maxLength={255} className="field mt-1" value={edit.image_alt || ''} onChange={e => update('image_alt', e.target.value)} /></label>
            <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" checked={edit.image_only} onChange={e => update('image_only', e.target.checked)} />Image-only display (keep the title as a screen-reader label)</label>
            <label>CTA button text<input maxLength={80} required={Boolean(edit.cta_url)} className="field mt-1" value={edit.cta_text || ''} onChange={e => update('cta_text', e.target.value)} /></label>
            <label>CTA destination<input maxLength={2048} required={Boolean(edit.cta_text)} placeholder="/apply/ or https://…" className="field mt-1" value={edit.cta_url || ''} onChange={e => update('cta_url', e.target.value)} /></label>
            <label>Start (PKT)<input type="datetime-local" className="field mt-1" value={edit.starts_at || ''} onChange={e => update('starts_at', e.target.value)} /></label>
            <label>Expiry (PKT)<input type="datetime-local" min={edit.starts_at || undefined} className="field mt-1" value={edit.expires_at || ''} onChange={e => update('expires_at', e.target.value)} /></label>
            <label>Display frequency<select className="field mt-1" value={edit.frequency} onChange={e => update('frequency', e.target.value as Advertisement['frequency'])}>{Object.entries(frequencies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>Display delay (milliseconds)<input required type="number" min={0} max={60000} step={100} className="field mt-1" value={edit.delay_ms} onChange={e => update('delay_ms', Number(e.target.value))} /></label>
            <label className="sm:col-span-2">Page targeting<select className="field mt-1" value={edit.target} onChange={e => update('target', e.target.value)}>{[['home', 'Homepage only'], ['all', 'All public pages'], ['admissions', 'Admissions page'], ['programs', 'Programs page'], ['selected', 'Selected public pages']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            {edit.target === 'selected' && <fieldset className="sm:col-span-2"><legend className="font-bold">Public pages</legend><div className="flex flex-wrap gap-3">{publicPages.map(page => <label key={page} className="flex items-center gap-2"><input type="checkbox" checked={edit.pages?.includes(page) || false} onChange={e => update('pages', e.target.checked ? [...(edit.pages || []), page] : edit.pages?.filter(p => p !== page) || [])} />{page}</label>)}</div></fieldset>}
            <label>Background colour<input type="color" className="field mt-1 h-12" value={edit.background_color} onChange={e => update('background_color', e.target.value)} /></label>
            <label>Button colour<input type="color" className="field mt-1 h-12" value={edit.button_color} onChange={e => update('button_color', e.target.value)} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={edit.published} onChange={e => update('published', e.target.checked)} />Published (uncheck for draft)</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={edit.enabled} onChange={e => update('enabled', e.target.checked)} />Enabled</label>
            <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" checked={edit.hide_today} onChange={e => update('hide_today', e.target.checked)} />Offer “Don&apos;t show again today”</label>
            <p className="text-sm text-slate-600 sm:col-span-2">Published and enabled advertisements become visible when their schedule permits. Portal, application, login and payment routes are always excluded.</p>
            <div className="flex flex-wrap gap-3 sm:col-span-2"><button disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Save advertisement'}</button><button type="button" disabled={busy} className="popup-control" onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
          <div className="min-w-0 rounded-xl bg-slate-100 p-3 xl:sticky xl:top-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Live preview · No analytics</h3><div className="flex gap-2"><button type="button" className="popup-control" aria-pressed={!mobile} onClick={() => setMobile(false)}>Desktop</button><button type="button" className="popup-control" aria-pressed={mobile} onClick={() => setMobile(true)}>Mobile</button></div></div>
            <div className="mx-auto max-h-[650px] overflow-auto rounded-2xl bg-white shadow-lg" style={{ maxWidth: mobile ? 375 : 740 }}><PopupCard ad={edit} preview titleId="live-preview-title" /></div>
            <button type="button" className="popup-control mt-3" onClick={() => setPreview(edit)}>Open modal preview</button>
          </div>
        </div>
      </section>}

      <section className="rounded-xl bg-white p-5">
        <div className="mb-4 flex flex-wrap gap-3">
          <input aria-label="Search advertisements" className="field max-w-xs" placeholder="Search advertisements…" value={search} onChange={e => setSearch(e.target.value)} />
          <select aria-label="Filter by status" className="field max-w-48" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{['Draft', 'Scheduled', 'Active', 'Expired', 'Disabled'].map(s => <option key={s}>{s}</option>)}</select>
          <select aria-label="Filter by category" className="field max-w-xs" value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select>
          <button disabled={busy} className="popup-control" onClick={() => action(async () => {}, 'Statistics refreshed.')}>Refresh</button>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">Advertisement management and lifetime performance</caption><thead><tr>{['Thumbnail', 'Title', 'Category', 'Status', 'Start Date (PKT)', 'Expiry Date (PKT)', 'Views', 'Clicks', 'Dismissals', 'CTR', 'Actions'].map(h => <th key={h} className="whitespace-nowrap border-b p-3">{h}</th>)}</tr></thead>
          <tbody>{filtered.map(ad => <tr key={ad.id} className="border-b align-top">
            <td className="p-3">{ad.image_url ? <img src={ad.image_url} alt="" className="h-16 w-16 object-contain" loading="lazy" /> : '—'}</td>
            <td className="min-w-40 p-3 font-bold">{ad.title}<span className="mt-1 block text-xs font-normal">Priority {ad.priority} · v{ad.version}</span></td><td className="p-3">{ad.category}</td>
            <td className="p-3"><span className={`rounded-full px-3 py-1 text-xs font-bold ${ad.status === 'Active' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{ad.status}</span></td>
            <td className="p-3">{displayTime(ad.starts_at)}</td><td className="p-3">{displayTime(ad.expires_at)}</td>
            <td className="p-3">{ad.impressions || 0}</td><td className="p-3">{ad.clicks || 0}</td><td className="p-3">{ad.dismissals || 0}</td><td className="p-3">{ad.impressions ? ((ad.clicks || 0) / ad.impressions * 100).toFixed(1) : '0.0'}%</td>
            <td className="min-w-64 p-3"><div className="flex flex-wrap gap-2">
              <button disabled={busy} className="popup-control" onClick={() => begin(ad)}>Edit</button><button className="popup-control" onClick={() => setPreview(ad)}>Preview</button>
              <button disabled={busy} className="popup-control" onClick={() => action(() => api(`/api/admin/popups/${ad.id}/enabled`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: !ad.enabled }) }), ad.enabled ? 'Advertisement disabled.' : 'Advertisement enabled. Drafts remain unpublished.')}>{ad.enabled ? 'Disable' : 'Enable'}</button>
              <button disabled={busy} className="popup-control" onClick={() => action(() => api(`/api/admin/popups/${ad.id}/duplicate`, { method: 'POST' }), 'Created an inactive draft copy.')}>Duplicate</button>
              <button disabled={busy} className="popup-control !text-red-700" onClick={() => setRemove(ad)}>Delete</button>
            </div></td>
          </tr>)}</tbody></table>{!filtered.length && <p className="py-10 text-center text-slate-500">No matching advertisements.</p>}</div>
      </section>

      <section className="mt-6 rounded-xl bg-white p-5">
        <h2 className="text-xl font-black">Daily performance · Last 30 days</h2><p className="mt-1 text-sm text-slate-600">Pakistan Standard Time · Lifetime CTR: {impressions ? (clicks / impressions * 100).toFixed(1) : '0.0'}% · Teal: impressions · Red: clicks</p>
        <div className="mt-5 flex h-44 items-end gap-1" role="img" aria-label="Daily impressions and clicks bar chart. Exact values are in the table below.">{days.map(day => <div key={day.day} className="flex h-full flex-1 items-end gap-px" title={`${day.day}: ${day.views} views, ${day.clicks} clicks`}><div className="flex-1 bg-teal" style={{ height: `${Math.max(1, day.views / max * 100)}%` }} /><div className="flex-1 bg-warm" style={{ height: `${Math.max(1, day.clicks / max * 100)}%` }} /></div>)}</div>
        <div className="mt-2 flex justify-between text-xs"><span>{days[0].day}</span><span>{days[29].day}</span></div>
        <details className="mt-4"><summary className="cursor-pointer font-bold">View daily data</summary><div className="max-h-64 overflow-auto"><table className="w-full text-left text-sm"><thead><tr>{['Date', 'Impressions', 'Clicks', 'Dismissals'].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{days.map(day => <tr key={day.day}><th className="p-2">{day.day}</th><td>{day.views}</td><td>{day.clicks}</td><td>{day.dismissals}</td></tr>)}</tbody></table></div></details>
      </section>
    </>}
    <dialog ref={confirmDialog} className="sacnm-popup" aria-labelledby="delete-title" onCancel={() => setRemove(null)}>
      <div className="rounded-2xl bg-white p-7"><h2 id="delete-title" className="text-xl font-black">Delete advertisement?</h2><p className="my-4">“{remove?.title}” and its analytics will be permanently deleted. This does not affect applications or other advertisements.</p><div className="flex gap-3"><button autoFocus className="popup-control" disabled={busy} onClick={() => setRemove(null)}>Cancel</button><button disabled={busy} className="btn-primary" onClick={() => remove && action(async () => { await api(`/api/admin/popups/${remove.id}`, { method: 'DELETE' }); setRemove(null); }, 'Advertisement deleted.')}>Delete advertisement</button></div></div>
    </dialog>
    <dialog ref={previewDialog} className="sacnm-popup" style={{ width: mobile ? 'min(375px, calc(100vw - 24px))' : undefined }} aria-labelledby="popup-title" onCancel={() => setPreview(null)} onClick={e => { if (e.target === e.currentTarget) setPreview(null); }}>
      {preview && <div className="popup-shell"><button autoFocus className="popup-close" aria-label="Close preview" onClick={() => setPreview(null)}>×</button><div className="popup-scroll"><PopupCard ad={preview} preview /><div className="bg-white p-4 text-center"><p className="mb-3 text-sm">Preview only · No analytics recorded</p><button className="popup-control" onClick={() => setMobile(m => !m)}>{mobile ? 'Desktop' : 'Mobile'} view</button><button className="popup-control ml-2" onClick={() => setPreview(null)}>Continue to Website</button></div></div></div>}
    </dialog>
  </section>;
}
