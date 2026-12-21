import Link from "next/link";
import { Wordmark } from "./Wordmark";
import { experienceNav } from "./nav";
import { categories } from "@/data/categories";

export function Footer() {
  return (
    <footer className="bg-olive text-paper">
      <div className="container-site pb-10 pt-20 md:pt-24">
        <div className="grid gap-14 border-b border-line-inverse pb-16 md:grid-cols-12">
          <div className="md:col-span-5">
            <Wordmark inverse />
            <p className="mt-8 max-w-sm font-display text-[1.75rem] leading-[1.15]">
              Property, technology and design, under one roof.
            </p>
          </div>

          <FooterColumn title="Properties" className="md:col-span-2">
            {categories.map((c) => (
              <li key={c.id}><Link href={`/properties/?category=${c.id}`} className="hover:text-paper">{c.name}</Link></li>
            ))}
            <li><Link href="/search/" className="hover:text-paper">Search by description</Link></li>
          </FooterColumn>

          <FooterColumn title="Company" className="md:col-span-2">
            <li><Link href="/for-businesses/" className="hover:text-paper">For Businesses</Link></li>
            <li><Link href="/services/" className="hover:text-paper">Our Services</Link></li>
            <li><Link href="/about/" className="hover:text-paper">About</Link></li>
            <li><Link href="/contact/" className="hover:text-paper">Contact</Link></li>
          </FooterColumn>

          <FooterColumn title="Experiences" className="md:col-span-3">
            {experienceNav.map((i) => (
              <li key={i.href}><Link href={i.href} className="hover:text-paper">{i.label}</Link></li>
            ))}
          </FooterColumn>
        </div>

        <div className="grid gap-6 pt-8 text-[0.8125rem] text-paper/60 md:grid-cols-12">
          <p className="md:col-span-5">
            Valley Living. Registered in England and Wales.
            <br />
            Listings on this site are demonstration data and are not available to buy or rent.
          </p>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 md:col-span-7 md:justify-end">
            <li><Link href="/legal/#privacy" className="hover:text-paper">Privacy</Link></li>
            <li><Link href="/legal/#terms" className="hover:text-paper">Terms</Link></li>
            <li><Link href="/legal/#visualisations" className="hover:text-paper">Visualisation notice</Link></li>
            <li><Link href="/credits/" className="hover:text-paper">Photography credits</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, className = "", children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <p className="eyebrow mb-5 text-paper/50">{title}</p>
      <ul className="space-y-3 text-[0.9375rem] text-paper/80">{children}</ul>
    </div>
  );
}
