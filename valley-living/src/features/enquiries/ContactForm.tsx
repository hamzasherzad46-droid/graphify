"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { propertyBySlug } from "@/features/marketplace/repository";
import { Confirmation, SelectField, TextField } from "./Field";
import { submitEnquiry, validateEmail, validatePhone, type EnquiryResult } from "./submit";

const SUBJECTS = ["A property listing", "Arranging a viewing", "The 3D viewer or transformation studio", "Press and partnerships", "Something else"];

export function ContactForm() {
  const params = useSearchParams();
  const property = propertyBySlug(params.get("property") ?? "");
  const [s, setS] = useState({
    name: "",
    email: "",
    phone: "",
    subject: property ? (params.get("intent") === "viewing" ? SUBJECTS[1] : SUBJECTS[0]) : "",
    message: property ? `I would like to know more about ${property.title}, ${property.location.town} (${property.id}).` : "",
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<EnquiryResult | null>(null);

  const set = (k: keyof typeof s) => (v: string) => {
    setS((p) => ({ ...p, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const e: Record<string, string> = {};
    if (!s.name.trim()) e.name = "Please enter your name.";
    if (!validateEmail(s.email)) e.email = "Please enter a valid email address.";
    if (!validatePhone(s.phone)) e.phone = "Please enter a valid telephone number, or leave this blank.";
    if (!s.subject) e.subject = "Please choose a subject.";
    if (s.message.trim().length < 10) e.message = "Please tell us a little more.";
    setErrors(e);
    if (Object.keys(e).length) {
      document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
      return;
    }
    setSending(true);
    const r = await submitEnquiry(s.subject === SUBJECTS[1] ? "viewing" : "general", { ...s, propertyId: property?.id ?? null });
    setSending(false);
    setResult(r);
    if (!r.ok) setErrors({ message: r.error });
  };

  if (result?.ok)
    return (
      <Confirmation reference={result.reference} mode={result.mode} title="Thank you. We will be in touch." onReset={() => { setResult(null); setS({ name: "", email: "", phone: "", subject: "", message: "" }); }}>
        <p>We aim to reply within one working day.{property ? " As this is a demonstration listing, we will explain how the property would be marketed rather than arrange a viewing." : ""}</p>
      </Confirmation>
    );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      {property && (
        <p className="border-l-2 border-olive pl-4 text-[0.875rem] sm:col-span-2">
          Regarding <strong className="font-medium">{property.title}</strong>, {property.location.area}, {property.location.town}. Reference {property.id}, demonstration listing.
        </p>
      )}
      <TextField label="Full name" name="name" value={s.name} onChange={set("name")} error={errors.name} required autoComplete="name" />
      <TextField label="Email" name="email" type="email" value={s.email} onChange={set("email")} error={errors.email} required autoComplete="email" />
      <TextField label="Telephone" name="phone" type="tel" value={s.phone} onChange={set("phone")} error={errors.phone} autoComplete="tel" />
      <SelectField label="Subject" name="subject" value={s.subject} onChange={set("subject")} error={errors.subject} required>
        <option value="">Select…</option>
        {SUBJECTS.map((x) => <option key={x}>{x}</option>)}
      </SelectField>
      <div className="sm:col-span-2">
        <TextField label="Message" name="message" value={s.message} onChange={set("message")} error={errors.message} required textarea rows={3} />
      </div>
      <div className="flex justify-end sm:col-span-2">
        <button type="submit" className="btn btn-primary w-full sm:w-auto sm:min-w-[12rem]" disabled={sending}>{sending ? "Sending…" : "Send message"}</button>
      </div>
    </form>
  );
}
