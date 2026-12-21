import type { ReactNode } from "react";

type Tone = "paper" | "parchment" | "olive" | "graphite";

const toneClass: Record<Tone, string> = {
  paper: "bg-paper text-graphite",
  parchment: "bg-parchment text-graphite",
  olive: "bg-olive text-paper",
  graphite: "bg-graphite text-paper",
};

export function Section({ tone = "paper", id, className = "", children, labelledBy }: { tone?: Tone; id?: string; className?: string; children: ReactNode; labelledBy?: string }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={`${toneClass[tone]} py-20 md:py-28 lg:py-32 ${className}`}>
      <div className="container-site">{children}</div>
    </section>
  );
}

/** Editorial section header: index and label on a hairline, then a serif title and optional lede. */
export function SectionHeader({
  index,
  label,
  title,
  lede,
  id,
  action,
  inverse = false,
}: {
  index?: string;
  label: string;
  title: ReactNode;
  lede?: ReactNode;
  id?: string;
  action?: ReactNode;
  inverse?: boolean;
}) {
  return (
    <header className="mb-12 md:mb-16">
      <div className={`flex items-center gap-4 border-t pt-4 ${inverse ? "border-line-inverse" : "border-line-strong"}`}>
        {index && <span className={`eyebrow figure ${inverse ? "text-paper/60" : "text-concrete-dark"}`}>{index}</span>}
        <span className={`eyebrow ${inverse ? "text-paper/80" : "text-graphite"}`}>{label}</span>
      </div>
      <div className="mt-8 grid gap-6 md:grid-cols-12 md:items-end">
        <h2 id={id} className="display-l reveal md:col-span-7">{title}</h2>
        {(lede || action) && (
          <div className="md:col-span-5 md:pl-8">
            {lede && <p className="lede">{lede}</p>}
            {action && <div className="mt-6">{action}</div>}
          </div>
        )}
      </div>
    </header>
  );
}

export function DemoNotice({ className = "", inverse = false }: { className?: string; inverse?: boolean }) {
  return (
    <p className={`flex items-start gap-2 text-[0.8125rem] ${inverse ? "text-paper/70" : "text-concrete-dark"} ${className}`}>
      <span aria-hidden className={`mt-[0.45rem] inline-block h-[5px] w-[5px] shrink-0 ${inverse ? "bg-paper/70" : "bg-concrete-dark"}`} />
      <span>Demonstration listings. These properties illustrate the platform and are not available to buy or rent.</span>
    </p>
  );
}
