"use client";

import { Advertisement, contrast } from '@/lib/popups';

export default function PopupCard({ ad, preview = false, onClick, titleId = 'popup-title' }: { ad: Advertisement; preview?: boolean; onClick?: () => void; titleId?: string }) {
  return <article style={{ background: ad.background_color, color: contrast(ad.background_color) }}>
    {ad.image_url && <img src={ad.image_url} alt={ad.image_alt || ''} className="popup-poster" />}
    <div className={ad.image_only && !ad.cta_text ? '' : 'p-6 sm:p-8'}>
      {!ad.image_only && <span className="inline-block rounded-full border border-current px-3 py-1 text-xs font-bold uppercase tracking-wider">{ad.category}</span>}
      <h2 id={titleId} className={ad.image_only ? 'sr-only' : 'mt-4 text-2xl font-black sm:text-3xl'}>{ad.title}</h2>
      {!ad.image_only && ad.description && <p className="mt-3 whitespace-pre-line leading-relaxed">{ad.description}</p>}
      {ad.cta_text && ad.cta_url && (preview
        ? <button type="button" className="mt-6 rounded-full px-7 py-3 font-bold" style={{ background: ad.button_color, color: contrast(ad.button_color) }}>{ad.cta_text}</button>
        : <a href={ad.cta_url} onClick={onClick} className="mt-6 inline-block rounded-full px-7 py-3 font-bold" style={{ background: ad.button_color, color: contrast(ad.button_color) }}>{ad.cta_text}</a>)}
    </div>
  </article>;
}
