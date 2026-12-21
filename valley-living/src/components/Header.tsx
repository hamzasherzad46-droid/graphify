"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "./Wordmark";
import { primaryNav, experienceNav } from "./nav";

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname.startsWith(href.replace(/\/$/, ""));
}

export function Header() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);

  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-paper/95 backdrop-blur-[6px]">
      <div className="container-site flex h-[4.5rem] items-center justify-between gap-8">
        <Wordmark />

        <nav aria-label="Primary" className="hidden lg:block">
          <ul className="flex items-center gap-8 text-[0.875rem]">
            {primaryNav.slice(1).map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative py-2 transition-colors hover:text-graphite ${active ? "text-graphite" : "text-graphite/70"}`}
                  >
                    {item.label}
                    <span className={`absolute inset-x-0 -bottom-[1px] h-px bg-graphite transition-transform duration-300 ${active ? "scale-x-100" : "scale-x-0"}`} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex items-center gap-3">
          <Link href="/search/" className="hidden items-center gap-2 text-[0.875rem] text-graphite/80 hover:text-graphite sm:inline-flex">
            <SearchIcon />
            Search
          </Link>
          <Link href="/for-businesses/#proposal" className="btn btn-primary hidden min-h-[2.5rem] px-4 text-[0.8125rem] md:inline-flex">
            Request a proposal
          </Link>
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
          >
            <span className="relative block h-3 w-6">
              <span className={`absolute left-0 top-0 h-px w-6 bg-graphite transition-transform duration-300 ${open ? "translate-y-[6px] rotate-45" : ""}`} />
              <span className={`absolute bottom-0 left-0 h-px w-6 bg-graphite transition-transform duration-300 ${open ? "-translate-y-[5px] -rotate-45" : ""}`} />
            </span>
          </button>
        </div>
      </div>

      <div
        id="mobile-menu"
        className={`fixed inset-x-0 bottom-0 top-[4.5rem] overflow-y-auto bg-paper transition-opacity duration-300 lg:hidden ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
        hidden={!open}
      >
        <nav aria-label="Mobile" className="container-site flex min-h-full flex-col justify-between py-8">
          <ul className="border-t border-line">
            {primaryNav.map((item) => (
              <li key={item.href} className="border-b border-line">
                <Link href={item.href} className="flex items-baseline justify-between py-4 font-display text-[1.75rem] leading-tight">
                  {item.label}
                  <span aria-hidden className="text-sm text-concrete">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-10">
            <p className="eyebrow mb-3 text-concrete-dark">Experiences</p>
            <ul className="space-y-2 text-[0.95rem]">
              {experienceNav.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="link-rule">{item.label}</Link>
                </li>
              ))}
            </ul>
            <Link href="/for-businesses/#proposal" className="btn btn-primary mt-8 w-full">Request a proposal</Link>
          </div>
        </nav>
      </div>
    </header>
  );
}

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="6" cy="6" r="4.75" fill="none" stroke="currentColor" />
      <path d="M9.5 9.5 L13 13" stroke="currentColor" />
    </svg>
  );
}
