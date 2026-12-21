import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ContactForm } from "@/features/enquiries/ContactForm";

export const metadata: Metadata = { title: "Contact", description: "Contact Valley Living about a property, our services or a partnership." };

export default function ContactPage() {
  return (
    <>
      <PageHeader eyebrow="Contact" title="How can we help?" lede="Questions about a listing, our technology or working together. We reply within one working day." />
      <div className="container-site grid gap-16 py-16 pb-28 lg:grid-cols-12">
        <aside className="space-y-10 lg:col-span-4">
          <div>
            <p className="label">Businesses</p>
            <p className="mt-3 text-[0.9375rem] body-muted">Developers, landlords and operators looking for a proposal should use the dedicated form, which asks about the portfolio and services.</p>
            <Link href="/for-businesses/#proposal" className="link-rule mt-4 inline-block text-[0.9375rem]">Request a proposal →</Link>
          </div>
          <div>
            <p className="label">Hours</p>
            <p className="mt-3 text-[0.9375rem] body-muted">Monday to Friday, 9am to 6pm UK time.</p>
          </div>
          <div>
            <p className="label">About listings</p>
            <p className="mt-3 text-[0.9375rem] body-muted">The properties on this site are demonstration listings and cannot be viewed, bought or rented.</p>
          </div>
        </aside>
        <div className="lg:col-span-8">
          <Suspense fallback={null}>
            <ContactForm />
          </Suspense>
        </div>
      </div>
    </>
  );
}
