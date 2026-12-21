import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-site py-32">
      <p className="eyebrow text-concrete-dark">404</p>
      <h1 className="display-l mt-6">This page could not be found.</h1>
      <div className="mt-10 flex gap-3">
        <Link href="/" className="btn btn-primary">Return home</Link>
        <Link href="/properties/" className="btn btn-secondary">Browse properties</Link>
      </div>
    </div>
  );
}
