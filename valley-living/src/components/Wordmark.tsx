import Link from "next/link";

/**
 * VALLEY LIVING wordmark: letter-spaced Caslon capitals over a hairline,
 * with a square monogram for compact use.
 */
export function Wordmark({ inverse = false, compact = false }: { inverse?: boolean; compact?: boolean }) {
  const color = inverse ? "text-paper" : "text-graphite";
  return (
    <Link href="/" aria-label="Valley Living, home" className={`group inline-flex items-center gap-3 ${color}`}>
      <Monogram />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-serif text-[0.95rem] tracking-[0.32em] sm:text-[1.02rem]">VALLEY&nbsp;LIVING</span>
        </span>
      )}
    </Link>
  );
}

export function Monogram({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true" className="shrink-0">
      <rect x="0.5" y="0.5" width="29" height="29" fill="none" stroke="currentColor" strokeWidth="1" />
      {/* A valley section: two slopes meeting a level ground line. */}
      <path d="M6 9 L15 21 L24 9" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M6 23.5 H24" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
