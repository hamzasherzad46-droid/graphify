"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const icon = (paths: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">{paths}</svg>
);

const ITEMS = [
  { href: "/", label: "Home", icon: icon(<path d="M3.5 9.5 11 3.5l7.5 6V18.5h-5v-5h-5v5h-5z" />) },
  { href: "/search/", label: "Search", icon: icon(<><circle cx="9.5" cy="9.5" r="6" /><path d="m14 14 5 5" /></>) },
  { href: "/properties/", label: "Browse", icon: icon(<path d="M3.5 3.5h6v6h-6zM12.5 3.5h6v6h-6zM3.5 12.5h6v6h-6zM12.5 12.5h6v6h-6z" />) },
  { href: "/experience/", label: "3D", icon: icon(<path d="m11 2.5 7.5 4.25v8.5L11 19.5l-7.5-4.25v-8.5zM3.5 6.75 11 11l7.5-4.25M11 11v8.5" />) },
  { href: "/studio/", label: "Studio", icon: icon(<path d="M3.5 18.5v-9l5-4 5 4v9zM13.5 11.5h5v7h-5" />) },
];

/** A listing has its own action bar in the same place, so the tab bar steps aside there. */
const isListing = (path: string) => /^\/properties\/[^/]+/.test(path);

/** Phone and tablet tab bar: the five things people come for, always one tap away. */
export function BottomNav() {
  const pathname = usePathname() ?? "/";
  return (
    <>
      {/* Keeps the end of the page clear of the fixed bar. */}
      <div aria-hidden className="h-[calc(var(--tabbar)+env(safe-area-inset-bottom))] bg-olive lg:hidden" />
      {!isListing(pathname) && (
        <nav aria-label="Quick links" className="fixed inset-x-0 bottom-0 z-40 border-t border-line-strong bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden">
          <ul className="mx-auto grid h-(--tabbar) max-w-xl grid-cols-5">
            {ITEMS.map((i) => {
              const on = i.href === "/" ? pathname === "/" : pathname.startsWith(i.href.slice(0, -1));
              return (
                <li key={i.href}>
                  <Link href={i.href} aria-current={on ? "page" : undefined} className={`flex h-full flex-col items-center justify-center gap-1 border-t-2 text-[0.6875rem] font-medium focus-visible:outline-offset-[-3px] ${on ? "border-olive text-olive" : "border-transparent text-graphite/65"}`}>
                    {i.icon}
                    {i.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </>
  );
}
