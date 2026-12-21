import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { credits } from "@/data/credits";

export const metadata: Metadata = { title: "Photography credits" };

export default function CreditsPage() {
  const entries = Object.entries(credits);
  return (
    <>
      <PageHeader eyebrow="Credits" title="Photography." lede="Photographs on this demonstration site are used under the licences below. They illustrate the kind of property described and are not photographs of the listed buildings." />
      <div className="container-site py-16 pb-28">
        {entries.length === 0 ? (
          <p className="body-muted">No third-party photographs are currently in use.</p>
        ) : (
          <ul className="border-t border-line">
            {entries.map(([path, c]) => (
              <li key={path} className="grid gap-2 border-b border-line py-3 text-[0.875rem] md:grid-cols-[16rem_minmax(0,1fr)]">
                <span className="figure text-concrete-dark">{path.replace("media/", "")}</span>
                <span>{c.url ? <a href={c.url} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:decoration-graphite">{c.line}</a> : c.line}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
