import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-20">
      <h1 className="text-4xl">This page does not exist</h1>
      <p className="mt-3 text-lg">The address may be mistyped. Go to the <Link className="font-semibold text-marker underline" href="/learn">lessons</Link> or the <Link className="font-semibold text-marker underline" href="/services">services</Link>.</p>
    </main>
  );
}
