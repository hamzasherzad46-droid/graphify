"use client";

import { useId, type ReactNode } from "react";

export function TextField({
  label, name, value, onChange, error, type = "text", required = false, autoComplete, hint, textarea = false, rows = 4,
}: {
  label: string; name: string; value: string; onChange: (v: string) => void; error?: string; type?: string; required?: boolean; autoComplete?: string; hint?: string; textarea?: boolean; rows?: number;
}) {
  const id = useId();
  const describedBy = [error ? `${id}-err` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  const common = {
    id, name, value, required, autoComplete,
    "aria-invalid": Boolean(error) || undefined,
    "aria-describedby": describedBy,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    className: `field text-[1rem] ${error ? "border-b-[#8a3b2e]" : ""}`,
  };
  return (
    <div>
      <label htmlFor={id} className="label">{label}{required && <span aria-hidden> *</span>}</label>
      {textarea ? <textarea rows={rows} {...common} className={`${common.className} resize-y`} /> : <input type={type} {...common} />}
      {hint && !error && <p id={`${id}-hint`} className="mt-1.5 text-[0.75rem] text-concrete-dark">{hint}</p>}
      {error && <p id={`${id}-err`} className="mt-1.5 text-[0.8125rem] text-[#8a3b2e]">{error}</p>}
    </div>
  );
}

export function SelectField({ label, name, value, onChange, error, required = false, children }: { label: string; name: string; value: string; onChange: (v: string) => void; error?: string; required?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="label">{label}{required && <span aria-hidden> *</span>}</label>
      <select id={id} name={name} value={value} required={required} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-err` : undefined} onChange={(e) => onChange(e.target.value)} className="field text-[1rem]">
        {children}
      </select>
      {error && <p id={`${id}-err`} className="mt-1.5 text-[0.8125rem] text-[#8a3b2e]">{error}</p>}
    </div>
  );
}

export function Confirmation({ reference, mode, title, children, onReset }: { reference: string; mode: "live" | "demo"; title: string; children: ReactNode; onReset: () => void }) {
  return (
    <div role="status" className="border border-line-strong p-8 md:p-10">
      <p className="eyebrow text-concrete-dark">Reference {reference}</p>
      <p className="display-m mt-4">{title}</p>
      <div className="mt-4 max-w-xl text-[0.9375rem] body-muted">{children}</div>
      {mode === "demo" && (
        <p className="mt-6 border-t border-line pt-4 text-[0.8125rem] text-concrete-dark">
          Demonstration mode: this site is not connected to a database, so your enquiry has been saved in this browser only and has not been sent.
        </p>
      )}
      <button type="button" onClick={onReset} className="btn btn-secondary mt-8">Send another enquiry</button>
    </div>
  );
}
