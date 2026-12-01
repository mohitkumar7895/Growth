"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Trash2,
  UserPlus,
  UserCheck,
  Search,
  Building2,
  Save,
  Loader2,
  X,
  BriefcaseBusiness,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import SearchableSelect from "@/components/customerBank/SearchableSelect";
import type {
  CustomerBankDeal,
  CustomerBankProperty,
} from "@/types/customerBank";

interface ParticipantDraft {
  uid: string;
  existing_customer_id: number | null;
  customer_code?: string;
  customer_type: "Buyer" | "Seller";
  customer_name: string;
  father_husband_name: string;
  pan_number: string;
  aadhaar_number: string;
  complete_address: string;
  phone_number: string;
  email_id: string;
}

interface LookupCustomer {
  id: number;
  customer_code: string;
  customer_name: string;
  father_husband_name: string | null;
  pan_masked: string | null;
  aadhaar_masked: string | null;
  complete_address: string | null;
  phone_number: string;
  email_id: string | null;
}

function makeBlankParticipant(customer_type: "Buyer" | "Seller"): ParticipantDraft {
  return {
    uid: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    existing_customer_id: null,
    customer_type,
    customer_name: "",
    father_husband_name: "",
    pan_number: "",
    aadhaar_number: "",
    complete_address: "",
    phone_number: "",
    email_id: "",
  };
}

export default function CustomerDataBankAddPage() {
  const router = useRouter();
  const { dropdowns, projects, refreshReferenceData, notify } = useCustomerDataBank();

  const [dealMode, setDealMode] = useState<"new" | "existing">("new");
  const [deals, setDeals] = useState<CustomerBankDeal[]>([]);
  const [selectedDealId, setSelectedDealId] = useState<string>("");

  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [units, setUnits] = useState<CustomerBankProperty[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>("");

  const [dealForm, setDealForm] = useState({
    complete_property_details: "",
    property_type: "Office Suit",
    property_size: "",
    property_size_unit: "Sq. Ft.",
    deal_type: "Fresh",
    deal_date: "",
    deal_status: "In Progress",
    remarks: "",
  });

  const [participants, setParticipants] = useState<ParticipantDraft[]>([
    makeBlankParticipant("Buyer"),
  ]);

  // Quick-add modals for Project, Unit, Existing Customer Lookup
  const [quickProjectOpen, setQuickProjectOpen] = useState(false);
  const [quickProject, setQuickProject] = useState({
    project_name: "",
    developer_name: "",
    location: "",
    full_address: "",
  });

  const [quickUnitOpen, setQuickUnitOpen] = useState(false);
  const [quickUnit, setQuickUnit] = useState({
    unit_number: "",
    property_type: "Office Suit",
    size_value: "",
    size_unit: "Sq. Ft.",
    complete_property_details: "",
  });

  const [existingCustomerOpen, setExistingCustomerOpen] = useState(false);
  const [existingCustomerRole, setExistingCustomerRole] = useState<"Buyer" | "Seller">("Buyer");
  const [custLookupQ, setCustLookupQ] = useState("");
  const [custLookupResults, setCustLookupResults] = useState<LookupCustomer[]>([]);

  const [submitting, setSubmitting] = useState(false);

  // Load deals list for "Existing Deal" auto-fill mode
  useEffect(() => {
    fetch("/api/customer/data/bank/deals")
      .then((r) => r.json())
      .then((d) => setDeals(d.deals || []))
      .catch(() => {});
  }, []);

  // Load units whenever selectedProjectId changes
  useEffect(() => {
    if (!selectedProjectId) {
      setUnits([]);
      return;
    }
    fetch(`/api/customer/data/bank/properties?projectId=${selectedProjectId}&activeOnly=1`)
      .then((r) => r.json())
      .then((d) => setUnits(d.properties || []))
      .catch(() => {});
  }, [selectedProjectId]);

  // Searchable Existing Customer Lookup
  useEffect(() => {
    if (!existingCustomerOpen) return;
    const t = setTimeout(() => {
      fetch(`/api/customer/data/bank/customers?mode=lookup&q=${encodeURIComponent(custLookupQ)}`)
        .then((r) => r.json())
        .then((d) => setCustLookupResults(d.customers || []))
        .catch(() => {});
    }, 120);
    return () => clearTimeout(t);
  }, [existingCustomerOpen, custLookupQ]);

  const handleSelectExistingDeal = (dealIdStr: string) => {
    setSelectedDealId(dealIdStr);
    const found = deals.find((d) => String(d.id) === dealIdStr);
    if (!found) return;
    setSelectedProjectId(String(found.project_id));
    setSelectedPropertyId(String(found.property_id));
    setDealForm({
      complete_property_details: found.complete_property_details,
      property_type: found.property_type,
      property_size: found.property_size_display || "",
      property_size_unit: found.property_size_unit || "Sq. Ft.",
      deal_type: found.deal_type,
      deal_date: found.deal_date ? String(found.deal_date).slice(0, 10) : "",
      deal_status: found.deal_status,
      remarks: found.remarks || "",
    });
    notify(`Auto-filled shared deal & property data from ${found.deal_code}`, "info");
  };

  const handleSelectUnit = (propIdStr: string) => {
    setSelectedPropertyId(propIdStr);
    const u = units.find((x) => String(x.id) === propIdStr);
    if (!u) return;
    setDealForm((prev) => ({
      ...prev,
      complete_property_details: u.complete_property_details,
      property_type: u.property_type,
      property_size: u.size_value || "",
      property_size_unit: u.size_unit || "Sq. Ft.",
    }));
  };

  const handleCreateQuickProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/customer/data/bank/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...quickProject, is_active: 1 }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Unable to create project", "error");
      return;
    }
    await refreshReferenceData();
    setSelectedProjectId(String(d.id));
    setSelectedPropertyId("");
    setQuickProjectOpen(false);
    setQuickProject({ project_name: "", developer_name: "", location: "", full_address: "" });
    notify("Project created and selected!");
  };

  const handleCreateQuickUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    const res = await fetch("/api/customer/data/bank/properties", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: Number(selectedProjectId),
        ...quickUnit,
        is_active: 1,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Unable to add unit", "error");
      return;
    }
    const uRes = await fetch(
      `/api/customer/data/bank/properties?projectId=${selectedProjectId}&activeOnly=1`
    );
    const uJson = await uRes.json();
    setUnits(uJson.properties || []);
    setSelectedPropertyId(String(d.id));
    setDealForm((prev) => ({
      ...prev,
      complete_property_details: quickUnit.complete_property_details,
      property_type: quickUnit.property_type,
      property_size: quickUnit.size_value,
      property_size_unit: quickUnit.size_unit,
    }));
    setQuickUnitOpen(false);
    setQuickUnit({
      unit_number: "",
      property_type: "Office Suit",
      size_value: "",
      size_unit: "Sq. Ft.",
      complete_property_details: "",
    });
    notify("Unit saved and auto-filled!");
  };

  const addExistingCustomerRow = (c: LookupCustomer) => {
    if (
      participants.some(
        (p) => p.existing_customer_id === c.id && p.customer_type === existingCustomerRole
      )
    ) {
      notify("This customer is already added with that role in this form.", "info");
      return;
    }
    setParticipants((prev) => [
      ...prev,
      {
        uid: `${Date.now()}-${c.id}`,
        existing_customer_id: c.id,
        customer_code: c.customer_code,
        customer_type: existingCustomerRole,
        customer_name: c.customer_name,
        father_husband_name: c.father_husband_name || "",
        pan_number: c.pan_masked || "",
        aadhaar_number: c.aadhaar_masked || "",
        complete_address: c.complete_address || "",
        phone_number: c.phone_number,
        email_id: c.email_id || "",
      },
    ]);
    setExistingCustomerOpen(false);
  };

  const updateParticipant = (uid: string, patch: Partial<ParticipantDraft>) => {
    setParticipants((prev) => prev.map((p) => (p.uid === uid ? { ...p, ...patch } : p)));
  };

  const removeParticipant = (uid: string) => {
    if (participants.length <= 1) {
      notify("A deal requires at least one Buyer or Seller.", "info");
      return;
    }
    setParticipants((prev) => prev.filter((p) => p.uid !== uid));
  };

  const handleSubmitAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dealMode === "existing" && !selectedDealId) {
      notify("Please select an existing Deal ID first.", "error");
      return;
    }
    if (dealMode === "new" && (!selectedProjectId || !selectedPropertyId)) {
      notify("Please select both Project Name and Unit Number (or quick-add them).", "error");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        existing_deal_id: dealMode === "existing" ? Number(selectedDealId) : null,
        project_id: selectedProjectId ? Number(selectedProjectId) : null,
        property_id: selectedPropertyId ? Number(selectedPropertyId) : null,
        ...dealForm,
        customers: participants.map((p) => ({
          existing_customer_id: p.existing_customer_id,
          customer_code: p.customer_code,
          customer_type: p.customer_type,
          customer_name: p.customer_name,
          father_husband_name: p.father_husband_name,
          pan_number: p.pan_number,
          aadhaar_number: p.aadhaar_number,
          complete_address: p.complete_address,
          phone_number: p.phone_number,
          email_id: p.email_id,
        })),
      };

      const res = await fetch("/api/customer/data/bank/deals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) {
        notify(d.error || "Unable to save deal", "error");
        return;
      }
      notify(
        `Saved Deal ${d.dealCode} with ${d.createdCustomers?.length || 1} customer(s)!`
      );
      router.push("/customer/data/bank/deals");
    } finally {
      setSubmitting(false);
    }
  };

  const dealTypes =
    dropdowns.deal_type?.length > 0
      ? dropdowns.deal_type.map((o) => o.option_value)
      : ["Fresh", "Resale"];
  const propertyTypes =
    dropdowns.property_type?.length > 0
      ? dropdowns.property_type.map((o) => o.option_value)
      : ["Flat", "Shop", "Studio", "Office", "Office Suit", "Land", "Plot"];
  const dealStatuses =
    dropdowns.deal_status?.length > 0
      ? dropdowns.deal_status.map((o) => o.option_value)
      : ["In Progress", "Under Transfer", "Completed"];
  const sizeUnits =
    dropdowns.size_unit?.length > 0
      ? dropdowns.size_unit.map((o) => o.option_value)
      : ["Sq. Ft.", "Sq. Meter", "Sq. Yard"];

  const dealOptions = useMemo(
    () =>
      deals.map((d) => ({
        value: String(d.id),
        label: `${d.deal_code} — ${d.project_name_snapshot}`,
        sublabel: `Unit ${d.unit_number_snapshot} · ${d.deal_type} · ${d.deal_status}`,
      })),
    [deals]
  );

  const projectOptions = useMemo(
    () =>
      projects.map((p) => ({
        value: String(p.id),
        label: p.project_name,
        sublabel: p.location || p.full_address || undefined,
      })),
    [projects]
  );

  const unitOptions = useMemo(
    () =>
      units.map((u) => ({
        value: String(u.id),
        label: u.unit_number,
        sublabel: `${u.property_type}${u.size_value ? ` · ${u.size_value} ${u.size_unit}` : ""}`,
      })),
    [units]
  );

  return (
    <form onSubmit={handleSubmitAll} className="mx-auto max-w-6xl space-y-6">
      {/* Step 1: Deal Mode & Property Auto-Fill */}
      <section className="rounded-2xl border border-[#164B34]/15 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-2.5">
            <BriefcaseBusiness className="h-5 w-5 text-[#C6A66C]" />
            <div>
              <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                Step 1 · Deal &amp; Property Information
              </h2>
              <p className="text-xs text-gray-500">
                Create a new sequential Deal ID (GR-DID-XXX) or attach more buyers/sellers to an existing deal.
              </p>
            </div>
          </div>

          <div className="flex rounded-xl border border-[#164B34]/15 bg-[#F6F7F2] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setDealMode("new");
                setSelectedDealId("");
              }}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                dealMode === "new" ? "bg-[#0C3323] text-[#E0C796]" : "text-gray-600"
              }`}
            >
              New Deal ID (Auto)
            </button>
            <button
              type="button"
              onClick={() => setDealMode("existing")}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                dealMode === "existing" ? "bg-[#0C3323] text-[#E0C796]" : "text-gray-600"
              }`}
            >
              Existing Deal ID
            </button>
          </div>
        </div>

        {dealMode === "existing" ? (
          <div className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#164B34]">
                Select Existing Deal ID (Auto-fills Shared Property &amp; Deal Data) *
              </label>
              <SearchableSelect
                options={dealOptions}
                value={selectedDealId}
                onChange={handleSelectExistingDeal}
                placeholder="Search by GR-DID-XXX, Project, or Unit..."
              />
            </div>

            {selectedDealId && (
              <div className="rounded-xl border border-emerald-200 bg-[#F6F7F2] p-4 text-xs">
                <p className="font-bold text-[#0C3323]">
                  Shared Deal Details Locked (Edit consistently via Deals Registry if needed):
                </p>
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <span className="block text-[10px] text-gray-500">Project</span>
                    <strong>{projects.find((p) => String(p.id) === selectedProjectId)?.project_name || "-"}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-gray-500">Unit Number</span>
                    <strong>{units.find((u) => String(u.id) === selectedPropertyId)?.unit_number || "-"}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-gray-500">Deal Type &amp; Status</span>
                    <strong>
                      {dealForm.deal_type} · {dealForm.deal_status}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-gray-500">Property Type &amp; Size</span>
                    <strong>
                      {dealForm.property_type} ({dealForm.property_size} {dealForm.property_size_unit})
                    </strong>
                  </div>
                </div>
                <p className="mt-2 text-gray-600">{dealForm.complete_property_details}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-[#164B34]">Project Name *</label>
                <button
                  type="button"
                  onClick={() => setQuickProjectOpen(true)}
                  className="text-[11px] font-bold text-[#164B34] underline"
                >
                  + Add New Project
                </button>
              </div>
              <SearchableSelect
                options={projectOptions}
                value={selectedProjectId}
                onChange={(val) => {
                  setSelectedProjectId(val);
                  setSelectedPropertyId("");
                }}
                placeholder="Select project (e.g. ORION ONE32)"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-[#164B34]">Unit Number *</label>
                <button
                  type="button"
                  disabled={!selectedProjectId}
                  onClick={() => setQuickUnitOpen(true)}
                  className="text-[11px] font-bold text-[#164B34] underline disabled:opacity-40"
                >
                  + Add New Unit
                </button>
              </div>
              <SearchableSelect
                options={unitOptions}
                value={selectedPropertyId}
                onChange={handleSelectUnit}
                disabled={!selectedProjectId}
                placeholder={selectedProjectId ? "Select unit number..." : "Select Project first"}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Property Type *
              </label>
              <select
                value={dealForm.property_type}
                onChange={(e) => setDealForm({ ...dealForm, property_type: e.target.value })}
                className="w-full rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2.5 text-sm"
              >
                {propertyTypes.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Property Size &amp; Unit
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={dealForm.property_size}
                  onChange={(e) => setDealForm({ ...dealForm, property_size: e.target.value })}
                  placeholder="525"
                  className="rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2 text-sm"
                />
                <select
                  value={dealForm.property_size_unit}
                  onChange={(e) =>
                    setDealForm({ ...dealForm, property_size_unit: e.target.value })
                  }
                  className="rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-2.5 py-2 text-xs"
                >
                  {sizeUnits.map((su) => (
                    <option key={su} value={su}>
                      {su}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">Deal Type *</label>
              <select
                value={dealForm.deal_type}
                onChange={(e) => setDealForm({ ...dealForm, deal_type: e.target.value })}
                className="w-full rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2.5 text-sm"
              >
                {dealTypes.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Deal Date (ATS Date)
              </label>
              <input
                type="date"
                value={dealForm.deal_date}
                onChange={(e) => setDealForm({ ...dealForm, deal_date: e.target.value })}
                className="w-full rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Deal Status *
              </label>
              <select
                value={dealForm.deal_status}
                onChange={(e) => setDealForm({ ...dealForm, deal_status: e.target.value })}
                className="w-full rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2.5 text-sm"
              >
                {dealStatuses.map((ds) => (
                  <option key={ds} value={ds}>
                    {ds}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Complete Property Details *
              </label>
              <textarea
                required={dealMode === "new"}
                rows={2}
                value={dealForm.complete_property_details}
                onChange={(e) =>
                  setDealForm({ ...dealForm, complete_property_details: e.target.value })
                }
                placeholder="Auto-fills on unit select, or refine floor/tower details..."
                className="w-full rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}
      </section>

      {/* Step 2: Multiple Buyers & Sellers Builder */}
      <section className="rounded-2xl border border-[#164B34]/15 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
              Step 2 · Buyers &amp; Sellers ({participants.length})
            </h2>
            <p className="text-xs text-gray-500">
              Each customer receives an independent Customer ID (GR-CUSID-XXX) while sharing this Deal ID.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setParticipants((p) => [...p, makeBlankParticipant("Buyer")])}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B34] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0C3323]"
            >
              <UserPlus className="h-3.5 w-3.5 text-[#E0C796]" /> Add Buyer
            </button>
            <button
              type="button"
              onClick={() => setParticipants((p) => [...p, makeBlankParticipant("Seller")])}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0C3323] px-3 py-2 text-xs font-semibold text-[#E0C796] hover:bg-[#164B34]"
            >
              <UserCheck className="h-3.5 w-3.5" /> Add Seller
            </button>
            <button
              type="button"
              onClick={() => {
                setExistingCustomerRole("Buyer");
                setExistingCustomerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6A66C] bg-[#F6F7F2] px-3 py-2 text-xs font-semibold text-[#0C3323] hover:bg-white"
            >
              <Search className="h-3.5 w-3.5 text-[#164B34]" /> Add Existing Customer
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-5">
          {participants.map((p, idx) => (
            <div
              key={p.uid}
              className="rounded-xl border border-[#164B34]/15 bg-[#F6F7F2]/60 p-5"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                      p.customer_type === "Buyer"
                        ? "bg-emerald-700 text-white"
                        : "bg-amber-600 text-white"
                    }`}
                  >
                    {p.customer_type} #{idx + 1}
                  </span>
                  <span className="font-mono text-xs font-semibold text-gray-600">
                    {p.customer_code ? `Existing: ${p.customer_code}` : "Customer ID: Auto (GR-CUSID-XXX)"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={p.customer_type}
                    onChange={(e) =>
                      updateParticipant(p.uid, {
                        customer_type: e.target.value as "Buyer" | "Seller",
                      })
                    }
                    className="rounded-lg border bg-white px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="Buyer">Buyer</option>
                    <option value="Seller">Seller</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => removeParticipant(p.uid)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove Customer
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                    Customer Name *
                  </label>
                  <input
                    required
                    disabled={Boolean(p.existing_customer_id)}
                    value={p.customer_name}
                    onChange={(e) =>
                      updateParticipant(p.uid, { customer_name: e.target.value })
                    }
                    placeholder="Full Name"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm disabled:bg-gray-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                    Father / Husband Name
                  </label>
                  <input
                    disabled={Boolean(p.existing_customer_id)}
                    value={p.father_husband_name}
                    onChange={(e) =>
                      updateParticipant(p.uid, { father_husband_name: e.target.value })
                    }
                    placeholder="Father / Husband Name"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm disabled:bg-gray-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                    Phone Number *
                  </label>
                  <input
                    required
                    disabled={Boolean(p.existing_customer_id)}
                    value={p.phone_number}
                    onChange={(e) =>
                      updateParticipant(p.uid, { phone_number: e.target.value })
                    }
                    placeholder="+91 98XXXXXXXX"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm disabled:bg-gray-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                    Email ID
                  </label>
                  <input
                    type="email"
                    disabled={Boolean(p.existing_customer_id)}
                    value={p.email_id}
                    onChange={(e) => updateParticipant(p.uid, { email_id: e.target.value })}
                    placeholder="name@example.com"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm disabled:bg-gray-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                    PAN Number (Encrypted at Rest)
                  </label>
                  <input
                    disabled={Boolean(p.existing_customer_id)}
                    value={p.pan_number}
                    onChange={(e) =>
                      updateParticipant(p.uid, { pan_number: e.target.value.toUpperCase() })
                    }
                    maxLength={10}
                    placeholder="ABCDE1234F (optional)"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-mono text-sm uppercase disabled:bg-gray-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                    Aadhaar No. (Last 4 Digits Preferred · Optional)
                  </label>
                  <input
                    disabled={Boolean(p.existing_customer_id)}
                    value={p.aadhaar_number}
                    onChange={(e) =>
                      updateParticipant(p.uid, { aadhaar_number: e.target.value })
                    }
                    maxLength={14}
                    placeholder="XXXX XXXX 9995 or last 4 digits"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-mono text-sm disabled:bg-gray-100"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                    Complete Address
                  </label>
                  <input
                    disabled={Boolean(p.existing_customer_id)}
                    value={p.complete_address}
                    onChange={(e) =>
                      updateParticipant(p.uid, { complete_address: e.target.value })
                    }
                    placeholder="Flat / House No., Sector, City, State, PIN Code"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm disabled:bg-gray-100"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 flex justify-end gap-3 border-t pt-5">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#164B34] px-7 py-3 text-xs font-semibold uppercase tracking-wider text-white shadow-lg transition hover:bg-[#0C3323] disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 text-[#E0C796]" />}
            {dealMode === "existing" ? "Attach Customers to Deal" : "Create Deal & Customers"}
          </button>
        </div>
      </section>

      {/* Quick Add New Project Modal */}
      {quickProjectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#C6A66C]" />
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  Quick Add Project
                </h3>
              </div>
              <button type="button" onClick={() => setQuickProjectOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <input
                value={quickProject.project_name}
                onChange={(e) =>
                  setQuickProject({ ...quickProject, project_name: e.target.value })
                }
                placeholder="Project Name * (e.g. ORION ONE32)"
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
              <input
                value={quickProject.location}
                onChange={(e) =>
                  setQuickProject({ ...quickProject, location: e.target.value })
                }
                placeholder="Location (e.g. Sector 132, Noida)"
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
              <input
                value={quickProject.full_address}
                onChange={(e) =>
                  setQuickProject({ ...quickProject, full_address: e.target.value })
                }
                placeholder="Full Address"
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={handleCreateQuickProject}
                className="w-full rounded-lg bg-[#164B34] py-2.5 text-xs font-semibold text-white"
              >
                Save &amp; Select Project
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add New Unit Modal */}
      {quickUnitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                Add New Unit to Project
              </h3>
              <button type="button" onClick={() => setQuickUnitOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <input
                value={quickUnit.unit_number}
                onChange={(e) => setQuickUnit({ ...quickUnit, unit_number: e.target.value })}
                placeholder="Unit No * (e.g. B-1233)"
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={quickUnit.property_type}
                  onChange={(e) =>
                    setQuickUnit({ ...quickUnit, property_type: e.target.value })
                  }
                  className="rounded-lg border px-2 py-2 text-xs"
                >
                  {propertyTypes.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
                <input
                  value={quickUnit.size_value}
                  onChange={(e) => setQuickUnit({ ...quickUnit, size_value: e.target.value })}
                  placeholder="Size (525)"
                  className="rounded-lg border px-3 py-2 text-sm"
                />
                <select
                  value={quickUnit.size_unit}
                  onChange={(e) => setQuickUnit({ ...quickUnit, size_unit: e.target.value })}
                  className="rounded-lg border px-2 py-2 text-xs"
                >
                  {sizeUnits.map((su) => (
                    <option key={su} value={su}>
                      {su}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={3}
                value={quickUnit.complete_property_details}
                onChange={(e) =>
                  setQuickUnit({ ...quickUnit, complete_property_details: e.target.value })
                }
                placeholder="Complete Property Details *"
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={handleCreateQuickUnit}
                className="w-full rounded-lg bg-[#164B34] py-2.5 text-xs font-semibold text-white"
              >
                Save Unit &amp; Auto-Fill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Searchable Existing Customer Picker Modal */}
      {existingCustomerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                Select Existing Customer (No Auto-Merge)
              </h3>
              <button type="button" onClick={() => setExistingCustomerOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <input
                value={custLookupQ}
                onChange={(e) => setCustLookupQ(e.target.value)}
                placeholder="Search by Customer ID (GR-CUSID-...), Name, or Phone..."
                className="flex-1 rounded-lg border px-3 py-2 text-sm"
              />
              <select
                value={existingCustomerRole}
                onChange={(e) =>
                  setExistingCustomerRole(e.target.value as "Buyer" | "Seller")
                }
                className="rounded-lg border bg-[#F6F7F2] px-3 py-2 text-xs font-bold"
              >
                <option value="Buyer">Add as Buyer</option>
                <option value="Seller">Add as Seller</option>
              </select>
            </div>
            <div className="mt-4 max-h-72 divide-y overflow-y-auto rounded-xl border">
              {custLookupResults.length === 0 ? (
                <p className="p-6 text-center text-xs text-gray-400">
                  No existing customers matched.
                </p>
              ) : (
                custLookupResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => addExistingCustomerRow(c)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs hover:bg-[#F6F7F2]"
                  >
                    <div>
                      <p className="font-bold text-[#0C3323]">
                        {c.customer_code} · {c.customer_name}
                      </p>
                      <p className="text-[11px] text-gray-500">
                        {c.phone_number}
                        {c.father_husband_name ? ` · S/o / W/o ${c.father_husband_name}` : ""}
                      </p>
                    </div>
                    <span className="rounded bg-[#164B34] px-2.5 py-1 text-[11px] font-semibold text-white">
                      <Plus className="inline h-3 w-3" /> Add as {existingCustomerRole}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
