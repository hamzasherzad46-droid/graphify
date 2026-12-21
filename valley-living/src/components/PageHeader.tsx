import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, lede, children }: { eyebrow: string; title: ReactNode; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className="border-b border-line bg-paper">
      <div className="container-site pb-12 pt-16 md:pb-16 md:pt-24">
        <p className="eyebrow text-concrete-dark">{eyebrow}</p>
        <div className="mt-6 grid gap-8 md:grid-cols-12 md:items-end">
          <h1 className="display-xl md:col-span-8 text-balance">{title}</h1>
          {lede && <p className="lede md:col-span-4">{lede}</p>}
        </div>
        {children}
      </div>
    </header>
  );
}
