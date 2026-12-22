"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

export interface TabItem {
  /** Also the URL hash, so any tab can be linked to directly. */
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * The open tab follows the URL hash when it names one of our tabs. Any other hash
 * (for example #proposal further down the page) leaves the current tab alone.
 */
function createTabStore(ids: string[]) {
  let current = ids[0];
  const listeners = new Set<() => void>();
  const read = () => {
    const hash = window.location.hash.slice(1);
    if (ids.includes(hash)) current = hash;
    return current;
  };
  return {
    read,
    initial: () => ids[0],
    subscribe(notify: () => void) {
      listeners.add(notify);
      window.addEventListener("hashchange", notify);
      return () => {
        listeners.delete(notify);
        window.removeEventListener("hashchange", notify);
      };
    },
    open(id: string) {
      current = id;
      window.history.replaceState(window.history.state, "", `#${id}`);
      listeners.forEach((l) => l());
    },
  };
}

/** Swaps long stacked sections for one panel at a time. Panels stay in the HTML for search engines. */
export function Tabs({ items, label, sticky = false, panelClassName = "pt-6 md:pt-8" }: { items: TabItem[]; label: string; sticky?: boolean; panelClassName?: string }) {
  const [store] = useState(() => createTabStore(items.map((i) => i.id)));
  const active = useSyncExternalStore(store.subscribe, store.read, store.initial);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Arriving on, or following a link to, a tab: bring the tab strip to the top of the screen.
  useEffect(() => {
    const reveal = () => {
      if (window.location.hash === `#${store.read()}`) rootRef.current?.scrollIntoView();
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [store]);

  // Keep the open tab in view when the strip is wider than the screen.
  useEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>("[aria-selected='true']");
    if (list && tab) list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.clientWidth) / 2 });
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = items.findIndex((t) => t.id === active);
    const next = { ArrowRight: (i + 1) % items.length, ArrowLeft: (i - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    store.open(items[next].id);
    listRef.current?.querySelectorAll<HTMLElement>("[role='tab']")[next]?.focus();
  };

  return (
    <div ref={rootRef}>
      <div className={sticky ? "bleed sticky top-(--header) z-30 bg-paper" : "bleed"}>
        <div ref={listRef} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="no-scrollbar relative flex gap-7 overflow-x-auto border-b border-line-strong md:gap-9">
          {items.map((t) => {
            const on = t.id === active;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`${t.id}-tab`}
                aria-selected={on}
                aria-controls={t.id}
                tabIndex={on ? 0 : -1}
                onClick={() => store.open(t.id)}
                className={`min-h-12 shrink-0 whitespace-nowrap border-b-2 text-[0.9375rem] transition-colors focus-visible:outline-offset-[-3px] ${on ? "border-graphite text-graphite" : "border-transparent text-graphite/65 hover:text-graphite"}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
      {items.map((t) => (
        <div key={t.id} id={t.id} role="tabpanel" aria-labelledby={`${t.id}-tab`} hidden={t.id !== active} className={`scroll-mt-12 ${panelClassName}`}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
