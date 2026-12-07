"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ShieldCheck, FileText, X, Mail, Globe, CheckCircle2 } from "lucide-react";

interface ConsentCheckboxesProps {
  consentChecked: boolean;
  onConsentChange: (checked: boolean) => void;
  marketingChecked: boolean;
  onMarketingChange: (checked: boolean) => void;
  dark?: boolean;
  idPrefix?: string;
  invalidConsent?: boolean;
}

const PRIVACY_CLAUSES = [
  {
    title: "1. Consent for Collection",
    text: "I voluntarily consent to the collection of my personal information, including my name, contact number, email address, residential address and other details provided in this form.",
  },
  {
    title: "2. Purpose of Data Collection",
    text: "I understand that my information may be used for customer identification, maintaining customer records, responding to enquiries, sharing relevant property details, arranging site visits, providing quotations and facilitating property transactions.",
  },
  {
    title: "3. Sharing of Information",
    text: "I authorise Growth Realtech to share relevant information, strictly for the above purposes, with property developers, builders, sellers, buyers, channel partners, banks, financial institutions, legal professionals, registration authorities and other concerned service providers, wherever required for facilitating the transaction.",
  },
  {
    title: "4. Data Storage & Security",
    text: "I understand that Growth Realtech will take reasonable measures to protect my personal information against unauthorised access, misuse, disclosure or loss and retain it only for as long as reasonably necessary or legally required.",
  },
  {
    title: "5. Accuracy of Information",
    text: "I declare that the information furnished by me is true, accurate and complete to the best of my knowledge.",
  },
  {
    title: "6. Privacy Rights",
    text: "I understand that I may request access to, correction or updating of my personal information, seek deletion where applicable, or withdraw my consent, subject to applicable legal and contractual obligations.",
  },
  {
    title: "7. Communication Consent",
    text: "I agree to receive communications relating to my property enquiries and transactions through phone calls, SMS, WhatsApp and email. Promotional and marketing communications shall be subject to my separate consent.",
  },
  {
    title: "8. Voluntary Consent",
    text: "I understand that my consent is voluntary and that I may withdraw it by contacting Growth Realtech. Withdrawal may affect services that require the relevant personal information.",
  },
];

export default function ConsentCheckboxes({
  consentChecked,
  onConsentChange,
  marketingChecked,
  onMarketingChange,
  dark = false,
  idPrefix = "gr",
  invalidConsent = false,
}: ConsentCheckboxesProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [modalOpen]);

  const cardBase = dark
    ? "border-white/15 bg-white/5 text-white/85"
    : "border-[#164B34]/15 bg-[#F6F7F2] text-[#1C2921]/85";

  const cardInvalid = invalidConsent
    ? dark
      ? "border-red-400/70 bg-red-950/30"
      : "border-red-400 bg-red-50/70"
    : cardBase;

  const modalContent =
    modalOpen && mounted
      ? createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${idPrefix}-privacy-title`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
          >
            <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#C6A66C]/50 bg-white shadow-2xl">
              {/* Header */}
              <div className="flex items-start justify-between gap-4 border-b border-[#C6A66C]/30 bg-gradient-to-r from-[#0C3323] via-[#123E2B] to-[#164B34] px-6 py-5 text-white">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C6A66C]/45 bg-white/10 text-[#E0C796]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#E0C796]">
                      Growth Realtech – Real Estate Consulting
                    </p>
                    <h2
                      id={`${idPrefix}-privacy-title`}
                      className="mt-1 font-editorial text-xl font-semibold tracking-wide text-white sm:text-2xl"
                    >
                      CUSTOMER DECLARATION, CONSENT &amp; PRIVACY NOTICE
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close privacy notice"
                  className="rounded-lg border border-white/15 bg-white/5 p-2 text-white/80 transition hover:bg-white/15 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Legal Body */}
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs leading-relaxed text-[#1C2921]/85 sm:text-[13px]">
                <div className="rounded-xl border border-[#C6A66C]/35 bg-[#F6F7F2] p-4">
                  <p className="font-medium text-[#0C3323]">
                    I hereby voluntarily provide my personal information to Growth Realtech for the purpose of customer registration, property-related enquiries, real estate consultancy, buying, selling, leasing, resale, investment advisory and facilitating property transactions.
                  </p>
                  <p className="mt-2 font-semibold text-[#164B34]">
                    By submitting this form, I acknowledge and agree to the following:
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {PRIVACY_CLAUSES.map((clause) => (
                    <div
                      key={clause.title}
                      className="rounded-xl border border-[#164B34]/12 bg-white p-3.5 shadow-2xs"
                    >
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#0C3323]">
                        {clause.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-gray-600">{clause.text}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-[#164B34]/20 bg-[#edf3ed] p-4 text-xs font-medium text-[#0C3323]">
                  I hereby confirm that I have read and understood this declaration and voluntarily provide my consent to the collection and processing of my personal information for the purposes stated above, in accordance with applicable data protection laws, including the{" "}
                  <strong>Digital Personal Data Protection Act, 2023 (DPDP Act)</strong>, and the rules thereunder.
                </div>

                <div className="rounded-xl border border-[#C6A66C]/40 bg-[#F6F7F2] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#164B34]">
                    Data Privacy Contact
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#0C3323]">Growth Realtech</p>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs">
                    <a
                      href="mailto:growthrealtechnoida@gmail.com"
                      className="inline-flex items-center gap-1.5 font-semibold text-[#164B34] hover:underline"
                    >
                      <Mail className="h-3.5 w-3.5 text-[#C6A66C]" />
                      growthrealtechnoida@gmail.com
                    </a>
                    <a
                      href="https://growthrealtech.in"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-[#164B34] hover:underline"
                    >
                      <Globe className="h-3.5 w-3.5 text-[#C6A66C]" />
                      https://growthrealtech.in
                    </a>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-[#F6F7F2] px-6 py-4">
                <span className="text-[11px] font-medium text-gray-500">
                  DPDP Act 2023 Compliant · Growth Realtech Customer Privacy
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onConsentChange(true);
                      setModalOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C3323] px-4 py-2 text-xs font-semibold text-[#E0C796] shadow-sm transition hover:bg-[#164B34]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    I Agree &amp; Close
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="space-y-2.5">
      {/* 1. Mandatory Customer Consent */}
      <div className={`rounded-xl border p-3.5 text-xs transition ${cardInvalid}`}>
        <label htmlFor={`${idPrefix}-consent`} className="flex cursor-pointer items-start gap-2.5">
          <input
            id={`${idPrefix}-consent`}
            type="checkbox"
            required
            checked={consentChecked}
            onChange={(e) => onConsentChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#164B34]"
          />
          <span className="leading-relaxed">
            <strong className={dark ? "text-[#E0C796]" : "text-[#0C3323]"}>
              Customer consent * :
            </strong>{" "}
            I have read and agree to the{" "}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setModalOpen(true);
              }}
              className={`inline-flex items-center gap-1 font-semibold underline underline-offset-2 ${
                dark ? "text-[#E0C796] hover:text-white" : "text-[#164B34] hover:text-[#0C3323]"
              }`}
            >
              <FileText className="h-3 w-3" />
              Customer Declaration, Consent &amp; Privacy Notice
            </button>{" "}
            of Growth Realtech. I consent to the collection and processing of my personal information for the purposes mentioned therein.
          </span>
        </label>
      </div>

      {/* 2. Optional Marketing Consent */}
      <div className={`rounded-xl border p-3.5 text-xs ${cardBase}`}>
        <label htmlFor={`${idPrefix}-marketing`} className="flex cursor-pointer items-start gap-2.5">
          <input
            id={`${idPrefix}-marketing`}
            type="checkbox"
            checked={marketingChecked}
            onChange={(e) => onMarketingChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#164B34]"
          />
          <span className="leading-relaxed">
            <strong className={dark ? "text-white" : "text-[#0C3323]"}>
              Optional marketing consent:
            </strong>{" "}
            I separately agree to receive promotional offers, new project launches, property investment opportunities and marketing updates from Growth Realtech through WhatsApp, SMS, phone calls and email.
          </span>
        </label>
      </div>

      {modalContent}
    </div>
  );
}
