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

/** Fields checked before moving on from step one. */
const FIRST_STEP = ["name", "email", "company", "organisation", "phone"] as const;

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
  const [step, setStep] = useState<1 | 2>(1);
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
      <Confirmation reference={result.reference} mode={result.mode} title="Thank you. Your request is with our partnerships team." onReset={() => { setS(initial); setStep(1); setResult(null); }}>
        <p>
          We will reply to {s.email} within two working days to arrange an introductory call. Proposals set out the scope of photography and 3D production, the website build and the monthly service agreement.
        </p>
      </Confirmation>
    );

  const next = () => {
    const e = validate(s);
    const first = FIRST_STEP.filter((k) => e[k]);
    setErrors(Object.fromEntries(first.map((k) => [k, e[k]])));
    if (first.length) document.querySelector<HTMLElement>(`#proposal [name='${first[0]}']`)?.focus();
    else setStep(2);
  };

  return (
    <form onSubmit={step === 1 ? (e) => { e.preventDefault(); next(); } : onSubmit} noValidate>
      <div className="flex min-h-10 items-center justify-between border-b border-line-strong text-[0.875rem]">
        <p aria-live="polite"><span className="font-medium">Step {step} of 2:</span> {step === 1 ? "about you" : "your project"}</p>
        {step === 2 && <button type="button" onClick={() => setStep(1)} className="min-h-10 underline decoration-line-strong underline-offset-4 hover:decoration-graphite">← Back</button>}
      </div>

      {step === 1 ? (
        <div className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <TextField label="Full name" name="name" value={s.name} onChange={set("name")} error={errors.name} required autoComplete="name" />
          <TextField label="Work email" name="email" type="email" value={s.email} onChange={set("email")} error={errors.email} required autoComplete="email" />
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
          <TextField label="Role" name="role" value={s.role} onChange={set("role")} autoComplete="organization-title" />
          <TextField label="Telephone" name="phone" type="tel" value={s.phone} onChange={set("phone")} error={errors.phone} autoComplete="tel" />
          <div className="sm:col-span-2 sm:text-right">
            <button type="submit" className="btn btn-primary w-full sm:w-auto sm:min-w-[14rem]">Continue</button>
          </div>
        </div>
      ) : (
        <div className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2">
          <fieldset className="min-w-0 sm:col-span-2" data-error={Boolean(errors.services)}>
            <legend className="label">What do you need? *</legend>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {CORPORATE_SERVICES.map((svc) => {
                const on = s.services.includes(svc);
                return (
                  <label key={svc} className={`flex min-h-10 cursor-pointer items-center border px-3 text-[0.8125rem] transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-1 has-[:focus-visible]:outline-offset-2 ${on ? "border-olive bg-olive text-paper" : "border-line-strong hover:border-graphite"}`}>
                    <input type="checkbox" checked={on} onChange={() => toggleService(svc)} className="sr-only" aria-invalid={Boolean(errors.services) || undefined} />
                    {svc}
                  </label>
                );
              })}
            </div>
            {errors.services && <p className="mt-2 text-[0.8125rem] text-[#8a3b2e]">{errors.services}</p>}
          </fieldset>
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
          <div className="sm:col-span-2">
            <TextField label="Anything else" name="message" value={s.message} onChange={set("message")} error={errors.message} textarea rows={2} hint="Locations, number of units, launch dates." />
          </div>
          <label className="flex cursor-pointer items-start gap-3 text-[0.875rem] leading-snug sm:col-span-2" data-error={Boolean(errors.consent)}>
            <input type="checkbox" checked={s.consent} onChange={(e) => set("consent")(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-olive" aria-invalid={Boolean(errors.consent) || undefined} />
            <span>
              Valley Living may contact me about this enquiry. My details are not shared with third parties.
              {errors.consent && <span className="mt-1 block text-[0.8125rem] text-[#8a3b2e]">{errors.consent}</span>}
            </span>
          </label>
          <div className="sm:col-span-2 sm:text-right">
            <button type="submit" className="btn btn-primary w-full sm:w-auto sm:min-w-[14rem]" disabled={sending}>{sending ? "Sending…" : "Request a proposal"}</button>
          </div>
        </div>
      )}
    </form>
  );
}
