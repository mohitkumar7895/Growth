"use client";

import React from "react";
import Link from "next/link";

export default function CustomerBankErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-[#F3F5F0] p-6">
      <div className="max-w-md rounded-2xl border border-[#164B34]/15 bg-white p-8 text-center shadow-lg">
        <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
          Temporary Connection Issue
        </h2>
        <p className="mt-2 text-xs text-gray-600">
          {error?.message || "Unable to load this Customer Data Bank page right now. Please retry."}
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-lg bg-[#164B34] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0C3323]"
          >
            Retry
          </button>
          <Link
            href="/customer/data/bank/login"
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            Sign In Again
          </Link>
        </div>
      </div>
    </div>
  );
}
