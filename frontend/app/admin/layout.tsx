import Link from 'next/link';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="lg:grid lg:grid-cols-[210px_minmax(0,1fr)]">
    <aside className="bg-navy p-5 text-white">
      <nav aria-label="Administration" className="flex flex-wrap gap-3 lg:sticky lg:top-6 lg:flex-col">
        <Link className="rounded-lg px-3 py-3 hover:bg-white/10" href="/admin/">Admissions</Link>
        <Link className="rounded-lg px-3 py-3 hover:bg-white/10" href="/admin/popups/"><span aria-hidden="true">▣ </span>Popup Management</Link>
      </nav>
    </aside>
    <div className="min-w-0">{children}</div>
  </div>;
}
