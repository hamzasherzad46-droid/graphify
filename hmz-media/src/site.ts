/** Business details, read from .env (kept out of the public repository). Anything missing shows on the page as a marked gap. */
export const site = {
  name: "HMZ Media",
  phone: (import.meta.env.PUBLIC_PHONE || null) as string | null, // e.g. PUBLIC_PHONE="07700 900123"
  email: (import.meta.env.PUBLIC_EMAIL || null) as string | null,
  town: (import.meta.env.PUBLIC_TOWN || null) as string | null,
};
export const tel = (p: string) => "tel:" + p.replace(/^0/, "+44").replace(/[^\d+]/g, "");
