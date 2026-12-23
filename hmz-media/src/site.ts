/** Business details. Anything still null shows on the page as a marked gap. */
export const site = {
  name: "HMZ Media",
  phone: null as string | null,   // e.g. "07700 900123"
  email: null as string | null,
  town: null as string | null,
};
export const tel = (p: string) => "tel:" + p.replace(/^0/, "+44").replace(/[^\d+]/g, "");
