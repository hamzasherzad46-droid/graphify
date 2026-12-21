"use client";

import { useState } from "react";
import { Confirmation, SelectField, TextField } from "./Field";
import { CORPORATE_SERVICES } from "./services";
import { submitEnquiry, validateEmail, validatePhone, type EnquiryResult } from "./submit";


const initial = {
  name: "",
  role: "",
  company: "",
  email: "",
  phone: "",
  organisation: "",
  portfolio: "",
  timeline: "",
  message: "",
  consent: false,
  services: [] as string[],
};

type State = typeof initial;
type Errors = Partial<Record<keyof State, string>>;

function validate(s: State): Errors {
  const e: Errors = {};
  if (!s.name.trim()) e.name = "Please enter your name.";
  if (!s.company.trim()) e.company = "Please enter your organisation.";
  if (!validateEmail(s.email)) e.email = "Please enter a valid work email address.";
  if (!validatePhone(s.phone)) e.phone = "Please enter a valid UK telephone number, or leave this blank.";
  if (!s.organisation) e.organisation = "Please choose the type of organisation.";
  if (!s.services.length) e.services = "Please choose at least one service.";
  if (!s.consent) e.consent = "Please confirm we may contact you about this enquiry.";
  return e;
}

export function CorporateEnquiryForm() {
  const [s, setS] = useState<State>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<EnquiryResult | null>(null);

  const set = <K extends keyof State>(k: K) => (v: State[K]) => {
    setS((p) => ({ ...p, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const toggleService = (svc: string) => set("services")(s.services.includes(svc) ? s.services.filter((x) => x !== svc) : [...s.services, svc]);

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const e = validate(s);
    setErrors(e);
    if (Object.keys(e).length) {
      const first = document.querySelector<HTMLElement>("[aria-invalid='true'], [data-error='true'] input");
      first?.focus();
      return;
    }
    setSending(true);
    const r = await submitEnquiry("corporate", { ...s });
    setSending(false);
    setResult(r);
    if (!r.ok) setErrors({ message: r.error });
  };

  if (result?.ok)
    return (
      <Confirmation reference={result.reference} mode={result.mode} title="Thank you. Your request is with our partnerships team." onReset={() => { setS(initial); setResult(null); }}>
        <p>
          We will reply to {s.email} within two working days to arrange an introductory call. Proposals set out the scope of photography and 3D production, the website build and the monthly service agreement.
        </p>
      </Confirmation>
    );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-x-10 gap-y-8 md:grid-cols-2">
      <TextField label="Full name" name="name" value={s.name} onChange={set("name")} error={errors.name} required autoComplete="name" />
      <TextField label="Role" name="role" value={s.role} onChange={set("role")} autoComplete="organization-title" />
      <TextField label="Organisation" name="company" value={s.company} onChange={set("company")} error={errors.company} required autoComplete="organization" />
      <SelectField label="Type of organisation" name="organisation" value={s.organisation} onChange={set("organisation")} error={errors.organisation} required>
        <option value="">Select…</option>
        <option>Residential developer</option>
        <option>Build-to-rent operator</option>
        <option>Student accommodation operator</option>
        <option>Institutional or private landlord</option>
        <option>Commercial property company</option>
        <option>Estate or letting agency</option>
        <option>Other</option>
      </SelectField>
      <TextField label="Work email" name="email" type="email" value={s.email} onChange={set("email")} error={errors.email} required autoComplete="email" />
      <TextField label="Telephone" name="phone" type="tel" value={s.phone} onChange={set("phone")} error={errors.phone} autoComplete="tel" />
      <SelectField label="Portfolio size" name="portfolio" value={s.portfolio} onChange={set("portfolio")}>
        <option value="">Select…</option>
        <option>A single development or building</option>
        <option>2–10 properties or schemes</option>
        <option>11–50 properties or schemes</option>
        <option>More than 50</option>
      </SelectField>
      <SelectField label="When would you like to start?" name="timeline" value={s.timeline} onChange={set("timeline")}>
        <option value="">Select…</option>
        <option>Within a month</option>
        <option>In one to three months</option>
        <option>In three to six months</option>
        <option>Exploring options</option>
      </SelectField>

      <fieldset className="md:col-span-2" data-error={Boolean(errors.services)}>
        <legend className="label">Services of interest *</legend>
        <div className="mt-4 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          {CORPORATE_SERVICES.map((svc) => {
            const on = s.services.includes(svc);
            return (
              <label key={svc} className="flex cursor-pointer items-center gap-3 border-b border-line py-2.5 text-[0.9375rem]">
                <input type="checkbox" checked={on} onChange={() => toggleService(svc)} className="peer sr-only" aria-invalid={Boolean(errors.services) || undefined} />
                <span aria-hidden className={`flex h-4 w-4 shrink-0 items-center justify-center border peer-focus-visible:outline peer-focus-visible:outline-1 peer-focus-visible:outline-offset-2 ${on ? "border-olive bg-olive" : "border-line-strong"}`}>
                  {on && <svg width="9" height="7" viewBox="0 0 9 7"><path d="M1 3.5 L3.4 6 L8 1" fill="none" stroke="#f5f5f1" strokeWidth="1.2" /></svg>}
                </span>
                {svc}
              </label>
            );
          })}
        </div>
        {errors.services && <p className="mt-2 text-[0.8125rem] text-[#8a3b2e]">{errors.services}</p>}
      </fieldset>

      <div className="md:col-span-2">
        <TextField label="About the project" name="message" value={s.message} onChange={set("message")} error={errors.message} textarea rows={5} hint="Locations, number of units, launch dates and any existing website or brand guidelines." />
      </div>

      <div className="md:col-span-2 flex flex-col gap-6 border-t border-line pt-6 md:flex-row md:items-center md:justify-between">
        <label className="flex max-w-xl cursor-pointer items-start gap-3 text-[0.875rem]" data-error={Boolean(errors.consent)}>
          <input type="checkbox" checked={s.consent} onChange={(e) => set("consent")(e.target.checked)} className="mt-1 accent-olive" aria-invalid={Boolean(errors.consent) || undefined} />
          <span>
            I agree that Valley Living may contact me about this enquiry. We do not share enquiry details with third parties.
            {errors.consent && <span className="mt-1 block text-[0.8125rem] text-[#8a3b2e]">{errors.consent}</span>}
          </span>
        </label>
        <button type="submit" className="btn btn-primary md:min-w-[14rem]" disabled={sending}>
          {sending ? "Sending…" : "Request a proposal"}
        </button>
      </div>
    </form>
  );
}
