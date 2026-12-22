import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, lede, children }: { eyebrow: string; title: ReactNode; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className="border-b border-line bg-paper">
      <div className="container-site py-6 md:py-9">
        <p className="eyebrow text-concrete-dark">{eyebrow}</p>
        <div className="mt-2 grid gap-2 md:mt-3 md:grid-cols-12 md:items-end md:gap-8">
          <h1 className="display-l text-balance md:col-span-7">{title}</h1>
          {lede && <p className="lede md:col-span-5">{lede}</p>}
        </div>
        {children}
      </div>
    </header>
  );
}
