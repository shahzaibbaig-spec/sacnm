export const publicPages = ['/', '/about', '/programs', '/admissions', '/contact'];
export const categories = ['Admissions Open', 'Job Opportunities', 'Scholarships', 'Important Announcements', 'Upcoming Events', 'Admission Deadline', 'General Advertisement'];
export const frequencies = { visit: 'Every page visit', session: 'Once per browser session', day: 'Once per day', '3days': 'Once every 3 days', '7days': 'Once every 7 days', once: 'Once per advertisement' };
export type Advertisement = {
  id: number; version: number; title: string; category: string; description: string | null;
  image_url: string | null; image_alt: string | null; cta_text: string | null; cta_url: string | null;
  starts_at: string | null; expires_at: string | null; published: boolean; enabled: boolean;
  priority: number; frequency: keyof typeof frequencies; delay_ms: number; target: string; pages: string[] | null;
  background_color: string; button_color: string; hide_today: boolean; image_only: boolean; status: string;
  impressions?: number; clicks?: number; dismissals?: number; event_token?: string;
};
export type PopupSettings = { mode: 'priority' | 'carousel'; auto_rotate: boolean };
const memory = new Map<string, string>();
function read(key: string, session = false): string | null {
  try { return (session ? sessionStorage : localStorage).getItem(key) ?? memory.get(key) ?? null; }
  catch { return memory.get(key) ?? null; }
}
function write(key: string, value: string, session = false) {
  memory.set(key, value);
  try { (session ? sessionStorage : localStorage).setItem(key, value); } catch { /* Memory fallback. */ }
}
const key = (ad: Advertisement) => `sacnm:popup:${ad.id}:v${ad.version}`;
export function pakistanDay(time = Date.now()) {
  return new Date(time + 5 * 3600000).toISOString().slice(0, 10);
}
export function canDisplay(ad: Advertisement, time = Date.now()) {
  if (read(`${key(ad)}:today`) === pakistanDay(time)) return false;
  if (ad.frequency === 'visit') return true;
  const seen = read(`${key(ad)}:seen`, ad.frequency === 'session');
  if (!seen) return true;
  if (ad.frequency === 'once' || ad.frequency === 'session') return false;
  if (ad.frequency === 'day') return pakistanDay(Number(seen)) !== pakistanDay(time);
  return time - Number(seen) >= (ad.frequency === '3days' ? 3 : 7) * 86400000;
}
export function markSeen(ad: Advertisement) { write(`${key(ad)}:seen`, String(Date.now()), ad.frequency === 'session'); }
export function markDismissed(ad: Advertisement, today: boolean) {
  write(`${key(ad)}:dismissed`, String(Date.now()), ad.frequency === 'session');
  if (today) write(`${key(ad)}:today`, pakistanDay());
}
export function contrast(color: string) {
  const rgb = color.replace('#', '').match(/.{2}/g)?.map(v => {
    const n = parseInt(v, 16) / 255;
    return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
  }) || [1, 1, 1];
  return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] > .179 ? '#000000' : '#ffffff';
}
