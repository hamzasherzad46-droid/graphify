import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ContactForm } from "@/features/enquiries/ContactForm";

export const metadata: Metadata = { title: "Contact", description: "Contact Valley Living about a property, our services or a partnership." };

export default function ContactPage() {
  return (
    <>
      <PageHeader eyebrow="Contact" title="How can we help?" lede="We reply within one working day." />
      <div className="container-site grid gap-8 pb-12 pt-5 md:pb-16 md:pt-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-8">
          <Suspense fallback={null}>
            <ContactForm />
          </Suspense>
        </div>
        <aside className="lg:col-span-4">
          <dl className="border-t border-line-strong text-[0.9375rem] leading-normal">
            <div className="border-b border-line py-3">
              <dt className="font-medium">Hours</dt>
              <dd className="body-muted">Monday to Friday, 9am to 6pm UK time.</dd>
            </div>
            <div className="border-b border-line py-3">
              <dt className="font-medium">Businesses</dt>
              <dd className="body-muted">Portfolio or development? <Link href="/for-businesses/#proposal" className="link-rule text-graphite">Request a proposal</Link>.</dd>
            </div>
            <div className="border-b border-line py-3">
              <dt className="font-medium">About listings</dt>
              <dd className="body-muted">These are demonstration listings and cannot be viewed, bought or rented.</dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  );
}
