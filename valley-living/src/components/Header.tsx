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
    <header className="sticky top-0 z-50 border-b border-line bg-paper">
      <div className="container-site flex h-(--header) items-center justify-between gap-6">
        <Wordmark />

        <nav aria-label="Primary" className="hidden lg:block">
          <ul className="flex items-center gap-6 text-[0.875rem] xl:gap-7">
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
          <ul className="hidden items-center gap-5 pr-2 text-[0.875rem] lg:flex">
            {[["/experience/", "3D"], ["/studio/", "Studio"]].map(([href, label]) => (
              <li key={href} className="hidden xl:block">
                <Link href={href} aria-current={isActive(pathname, href) ? "page" : undefined} className={`hover:text-graphite ${isActive(pathname, href) ? "text-graphite underline underline-offset-8" : "text-graphite/70"}`}>{label}</Link>
              </li>
            ))}
            <li>
              <Link href="/search/" aria-current={isActive(pathname, "/search/") ? "page" : undefined} className={`inline-flex items-center gap-2 hover:text-graphite ${isActive(pathname, "/search/") ? "text-graphite underline underline-offset-8" : "text-graphite/70"}`}>
                <SearchIcon />
                Search
              </Link>
            </li>
          </ul>
          <Link href="/for-businesses/#proposal" className="btn btn-primary hidden min-h-[2.5rem] px-4 text-[0.8125rem] md:inline-flex">
            Request a proposal
          </Link>
          <button
            type="button"
            className="-mr-2.5 inline-flex h-11 w-11 items-center justify-center lg:hidden"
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
        className={`fixed inset-x-0 bottom-0 top-(--header) overflow-y-auto bg-paper transition-opacity duration-300 lg:hidden ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
        hidden={!open}
      >
        <nav aria-label="Mobile" className="container-site flex min-h-full flex-col justify-between py-4">
          <ul className="border-t border-line">
            {primaryNav.map((item) => (
              <li key={item.href} className="border-b border-line">
                <Link href={item.href} className="flex items-baseline justify-between py-3 font-display text-[1.5rem] leading-tight">
                  {item.label}
                  <span aria-hidden className="text-sm text-concrete">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-6 pb-[env(safe-area-inset-bottom)]">
            <ul className="grid grid-cols-3 gap-2 text-center text-[0.8125rem] leading-tight">
              {experienceNav.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="flex min-h-14 items-center justify-center border border-line-strong px-2">{item.label}</Link>
                </li>
              ))}
            </ul>
            <Link href="/for-businesses/#proposal" className="btn btn-primary mt-3 w-full">Request a proposal</Link>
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
