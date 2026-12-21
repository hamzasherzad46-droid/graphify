import { getSupabase } from "@/lib/supabase";

export type EnquiryKind = "corporate" | "general" | "viewing";

export interface EnquiryResult {
  ok: boolean;
  reference: string;
  /** "live" when stored in Supabase; "demo" when kept in this browser only. */
  mode: "live" | "demo";
  error?: string;
}

function reference(kind: EnquiryKind) {
  const prefix = kind === "corporate" ? "VLP" : kind === "viewing" ? "VLV" : "VLE";
  const d = new Date();
  const stamp = `${d.getFullYear().toString().slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `${prefix}-${stamp}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

/**
 * Stores an enquiry. With Supabase configured, inserts into `public.enquiries`
 * (row-level security allows anonymous inserts only). Otherwise the enquiry is kept
 * in this browser's storage and the UI says so plainly; nothing is sent anywhere.
 */
export async function submitEnquiry(kind: EnquiryKind, payload: Record<string, unknown>): Promise<EnquiryResult> {
  const ref = reference(kind);
  const supabase = getSupabase();
  if (supabase) {
    const { error } = await supabase.from("enquiries").insert({ reference: ref, kind, payload });
    if (error) return { ok: false, reference: ref, mode: "live", error: "We could not send your enquiry. Please try again, or email us directly." };
    return { ok: true, reference: ref, mode: "live" };
  }
  try {
    const key = "vl-demo-enquiries";
    const list = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown[];
    list.push({ reference: ref, kind, payload, createdAt: new Date().toISOString() });
    localStorage.setItem(key, JSON.stringify(list.slice(-50)));
  } catch {
    /* Storage unavailable: still confirm, the demo has no backend. */
  }
  await new Promise((r) => setTimeout(r, 450));
  return { ok: true, reference: ref, mode: "demo" };
}

export function validateEmail(v: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}

export function validatePhone(v: string) {
  const digits = v.replace(/[^\d+]/g, "");
  return digits.length === 0 || (digits.length >= 10 && digits.length <= 14);
}
