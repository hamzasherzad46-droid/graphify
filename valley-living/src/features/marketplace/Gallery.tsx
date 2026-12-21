"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Photo } from "./types";

export function Gallery({ photos, title }: { photos: Photo[]; title: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const show = (i: number) => {
    setOpen(i);
    dialogRef.current?.showModal();
  };
  const close = useCallback(() => {
    dialogRef.current?.close();
    setOpen(null);
  }, []);
  const step = useCallback((d: number) => setOpen((i) => (i === null ? i : (i + d + photos.length) % photos.length)), [photos.length]);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, step]);

  const [main, ...rest] = photos;

  return (
    <>
      <div className="grid gap-2 md:grid-cols-12 md:gap-3">
        <button type="button" onClick={() => show(0)} className="group relative md:col-span-8" aria-label={`Open gallery: ${main.alt}`}>
          <div className="photo-frame aspect-[4/3] md:aspect-[16/11]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={main.src} alt={main.alt} fetchPriority="high" />
          </div>
        </button>
        <div className="grid grid-cols-2 gap-2 md:col-span-4 md:grid-cols-1 md:gap-3">
          {rest.slice(0, 2).map((p, i) => (
            <button key={p.src} type="button" onClick={() => show(i + 1)} className="group relative" aria-label={`Open gallery: ${p.alt}`}>
              <div className="photo-frame aspect-[4/3] md:aspect-auto md:h-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.src} alt={p.alt} loading="lazy" />
              </div>
              {i === 1 && (
                <span className="absolute bottom-3 right-3 bg-paper px-3 py-1.5 text-[0.75rem] font-medium">View all {photos.length} photographs</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <dialog
        ref={dialogRef}
        onClose={() => setOpen(null)}
        onClick={(e) => e.target === dialogRef.current && close()}
        className="m-0 h-full max-h-none w-full max-w-none bg-graphite p-0 text-paper backdrop:bg-graphite/90"
        aria-label={`${title} photographs`}
      >
        {open !== null && (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between px-5 py-4 text-[0.875rem]">
              <p className="figure text-paper/70">{open + 1} / {photos.length}</p>
              <button type="button" onClick={close} className="btn btn-ghost-inverse min-h-[2.25rem] px-4" autoFocus>Close</button>
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 md:px-20">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photos[open].src} alt={photos[open].alt} className="max-h-full max-w-full object-contain" />
              <button type="button" onClick={() => step(-1)} aria-label="Previous photograph" className="absolute left-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center border border-line-inverse hover:border-paper md:left-6">←</button>
              <button type="button" onClick={() => step(1)} aria-label="Next photograph" className="absolute right-2 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center border border-line-inverse hover:border-paper md:right-6">→</button>
            </div>
            <div className="px-5 py-4 text-[0.8125rem] text-paper/70">
              <p>{photos[open].alt}</p>
              {photos[open].credit && (
                <p className="mt-1 text-paper/50">
                  {photos[open].creditUrl ? <a href={photos[open].creditUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">{photos[open].credit}</a> : photos[open].credit}
                </p>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
