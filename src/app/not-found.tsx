import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center bg-[#F6F7F2] px-4 py-16">
      <div className="max-w-md rounded-2xl border border-[#164B34]/15 bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#C6A66C]">
          404 · Page Not Found
        </p>
        <h1 className="mt-2 font-editorial text-3xl font-semibold text-[#0C3323]">
          Growth Realtech
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          The page you are looking for could not be found or has moved.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#0C3323] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#E0C796] transition hover:bg-[#164B34]"
        >
          Back to Home
        </Link>
      </div>
    </main>
  );
}
