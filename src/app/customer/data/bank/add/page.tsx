"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Trash2,
  UserPlus,
  UserCheck,
  Search,
  Save,
  Loader2,
  X,
  BriefcaseBusiness,
  Building2,
  Eye,
  Edit3,
  Camera,
  CheckCircle2,
  User,
  FileText,
  Clock,
  Upload,
} from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import SearchableSelect from "@/components/customerBank/SearchableSelect";
import type {
  CustomerBankDeal,
  CustomerBankProperty,
  CustomerBankSalesPerson,
  DealDocumentItem,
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
  photo_url: string;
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
  photo_url?: string | null;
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
    photo_url: "",
  };
}

export default function CustomerDataBankAddPage() {
  const router = useRouter();
  const { dropdowns, projects, refreshReferenceData, notify } = useCustomerDataBank();

  const [dealMode, setDealMode] = useState<"new" | "existing">("new");
  const [deals, setDeals] = useState<CustomerBankDeal[]>([]);
  const [selectedDealId, setSelectedDealId] = useState<string>("");

  // Inline Project Name & Unit Number (auto-suggests saved projects/units OR accepts direct inline entry)
  const [projectNameInput, setProjectNameInput] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [units, setUnits] = useState<CustomerBankProperty[]>([]);
  const [unitNumberInput, setUnitNumberInput] = useState("");
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>("");

  // Inline edit modals + Quick Add Project / Unit modals (1-input clean modals)
  const [editingProject, setEditingProject] = useState<{ id: number; project_name: string } | null>(null);
  const [editingUnit, setEditingUnit] = useState<CustomerBankProperty | null>(null);
  const [quickProjectOpen, setQuickProjectOpen] = useState(false);
  const [quickProjectName, setQuickProjectName] = useState("");
  const [quickUnitOpen, setQuickUnitOpen] = useState(false);
  const [quickUnitNumber, setQuickUnitNumber] = useState("");

  const [dealForm, setDealForm] = useState({
    complete_property_details: "",
    property_type: "Office Suit",
    property_size: "",
    property_size_unit: "Sq. Ft.",
    deal_type: "Fresh",
    deal_date: "",
    deal_status: "In Progress",
    remarks: "",
    photo_urls: [] as string[],
    document_urls: [] as DealDocumentItem[],
    sales_person_ids: [] as number[],
  });

  const [salesPersons, setSalesPersons] = useState<CustomerBankSalesPerson[]>([]);
  const [salesPersonSelect, setSalesPersonSelect] = useState<string>("");
  const [uploadingDealPhoto, setUploadingDealPhoto] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadingParticipantUid, setUploadingParticipantUid] = useState<string | null>(null);

  const [participants, setParticipants] = useState<ParticipantDraft[]>([
    makeBlankParticipant("Buyer"),
  ]);

  const [existingCustomerOpen, setExistingCustomerOpen] = useState(false);
  const [existingCustomerRole, setExistingCustomerRole] = useState<"Buyer" | "Seller">("Buyer");
  const [custLookupQ, setCustLookupQ] = useState("");
  const [custLookupResults, setCustLookupResults] = useState<LookupCustomer[]>([]);

  const [savingStep1, setSavingStep1] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Recently saved Step 1 Deal banner + Eye preview
  const [savedStep1Deal, setSavedStep1Deal] = useState<{
    dealId: number;
    dealCode: string;
    projectName: string;
    unitNumber: string;
    propertyType: string;
    size: string;
    dealType: string;
    dealDate: string;
    dealStatus: string;
    details: string;
    photoUrls: string[];
  } | null>(null);
  const [eyePreviewOpen, setEyePreviewOpen] = useState(false);

  // Load deals list for "Existing Deal" auto-fill mode
  const reloadDealsList = () => {
    fetch("/api/customer/data/bank/deals")
      .then((r) => r.json())
      .then((d) => setDeals(d.deals || []))
      .catch(() => {});
  };

  useEffect(() => {
    reloadDealsList();
    fetch("/api/customer/data/bank/profiles/sales-persons?activeOnly=1")
      .then((r) => (r.ok ? r.json() : { salesPersons: [] }))
      .then((d) => setSalesPersons(d.salesPersons || []))
      .catch(() => {});
  }, []);

  // Load units whenever selectedProjectId resolves
  const reloadUnitsForProject = (projId: string) => {
    if (!projId) {
      setUnits([]);
      return;
    }
    fetch(`/api/customer/data/bank/properties?projectId=${projId}&activeOnly=1`)
      .then((r) => r.json())
      .then((d) => setUnits(d.properties || []))
      .catch(() => {});
  };

  useEffect(() => {
    reloadUnitsForProject(selectedProjectId);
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

  const handleProjectNameChange = (val: string) => {
    setProjectNameInput(val);
    const matched = projects.find(
      (p) => p.project_name.trim().toLowerCase() === val.trim().toLowerCase()
    );
    if (matched) {
      setSelectedProjectId(String(matched.id));
    } else {
      setSelectedProjectId("");
      setUnits([]);
    }
    setSelectedPropertyId("");
  };

  const handleUnitNumberChange = (val: string) => {
    setUnitNumberInput(val);
    const matched = units.find(
      (u) => u.unit_number.trim().toLowerCase() === val.trim().toLowerCase()
    );
    if (matched) {
      setSelectedPropertyId(String(matched.id));
      setDealForm((prev) => ({
        ...prev,
        complete_property_details: matched.complete_property_details,
        property_type: matched.property_type,
        property_size: matched.size_value || "",
        property_size_unit: matched.size_unit || "Sq. Ft.",
      }));
    } else {
      setSelectedPropertyId("");
    }
  };

  const handleSelectExistingDeal = (dealIdStr: string) => {
    setSelectedDealId(dealIdStr);
    const found = deals.find((d) => String(d.id) === dealIdStr);
    if (!found) return;
    setProjectNameInput(found.project_name_snapshot);
    setSelectedProjectId(String(found.project_id));
    setUnitNumberInput(found.unit_number_snapshot);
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
      photo_urls: (() => {
        try {
          if (Array.isArray(found.photo_urls)) return found.photo_urls;
          if (typeof found.photo_urls === "string" && found.photo_urls) {
            return JSON.parse(found.photo_urls);
          }
        } catch {
          // ignore
        }
        return [];
      })(),
      document_urls: (() => {
        try {
          if (Array.isArray(found.document_urls)) return found.document_urls;
          if (typeof found.document_urls === "string" && found.document_urls) {
            return JSON.parse(found.document_urls);
          }
        } catch {
          // ignore
        }
        return [];
      })(),
      sales_person_ids: Array.isArray(found.sales_person_ids) ? found.sales_person_ids : [],
    });
    notify(`Auto-filled shared deal & property data from ${found.deal_code}`, "info");
  };

  const handleDeleteSavedUnit = async (u: CustomerBankProperty) => {
    if ((u.deals_count || 0) > 0) {
      notify("Cannot delete unit: one or more deals are saved on this unit number.", "error");
      return;
    }
    const res = await fetch(`/api/customer/data/bank/properties?id=${u.id}`, {
      method: "DELETE",
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Unable to delete unit", "error");
      return;
    }
    if (String(u.id) === selectedPropertyId) {
      setSelectedPropertyId("");
      setUnitNumberInput("");
    }
    notify(`Deleted unused unit ${u.unit_number}`);
    reloadUnitsForProject(selectedProjectId);
  };

  const handleSaveEditedUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUnit) return;
    const res = await fetch("/api/customer/data/bank/properties", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editingUnit),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Failed to update unit", "error");
      return;
    }
    notify(`Updated unit ${editingUnit.unit_number}!`);
    if (String(editingUnit.id) === selectedPropertyId) {
      setUnitNumberInput(editingUnit.unit_number);
      setDealForm((prev) => ({
        ...prev,
        complete_property_details: editingUnit.complete_property_details,
        property_type: editingUnit.property_type,
        property_size: editingUnit.size_value || "",
        property_size_unit: editingUnit.size_unit || "Sq. Ft.",
      }));
    }
    setEditingUnit(null);
    reloadUnitsForProject(selectedProjectId);
  };

  const handleCreateQuickProject = async () => {
    const cleanName = quickProjectName.trim();
    if (!cleanName) {
      notify("Project Name is required", "error");
      return;
    }
    const res = await fetch("/api/customer/data/bank/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_name: cleanName, is_active: 1 }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Unable to create project", "error");
      return;
    }
    await refreshReferenceData();
    setProjectNameInput(cleanName);
    setSelectedProjectId(String(d.id));
    setSelectedPropertyId("");
    setUnitNumberInput("");
    setQuickProjectOpen(false);
    setQuickProjectName("");
    notify("Project created and selected!");
  };

  const handleSaveEditedProject = async () => {
    if (!editingProject || !editingProject.project_name.trim()) return;
    const existingProj = projects.find((p) => p.id === editingProject.id);
    const res = await fetch("/api/customer/data/bank/projects", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editingProject.id,
        project_name: editingProject.project_name.trim(),
        developer_name: existingProj?.developer_name || null,
        location: existingProj?.location || null,
        sector: existingProj?.sector || null,
        full_address: existingProj?.full_address || null,
        is_active: existingProj?.is_active ?? 1,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Failed to update project", "error");
      return;
    }
    await refreshReferenceData();
    if (String(editingProject.id) === selectedProjectId) {
      setProjectNameInput(editingProject.project_name.trim());
    }
    setEditingProject(null);
    notify("Project name updated!");
  };

  const handleDeleteSavedProject = async () => {
    const proj = projects.find((p) => String(p.id) === selectedProjectId);
    if (!proj) return;
    if ((proj.deals_count || 0) > 0 || (proj.units_count || 0) > 0) {
      notify("Cannot delete project while units or deals exist under it.", "error");
      return;
    }
    const res = await fetch(`/api/customer/data/bank/projects?id=${proj.id}`, {
      method: "DELETE",
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Failed to delete project", "error");
      return;
    }
    await refreshReferenceData();
    setSelectedProjectId("");
    setProjectNameInput("");
    setSelectedPropertyId("");
    setUnitNumberInput("");
    notify(`Deleted unused project '${proj.project_name}'`);
  };

  const handleCreateQuickUnit = async () => {
    if (!selectedProjectId) {
      notify("Select or add a Project first", "error");
      return;
    }
    const cleanUnit = quickUnitNumber.trim();
    if (!cleanUnit) {
      notify("Unit Number is required", "error");
      return;
    }
    const fallbackDetails =
      dealForm.complete_property_details.trim() ||
      `Unit No. ${cleanUnit}, ${projectNameInput.trim() || "Project"}`;

    const res = await fetch("/api/customer/data/bank/properties", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: Number(selectedProjectId),
        unit_number: cleanUnit,
        property_type: dealForm.property_type || "Office Suit",
        size_value: dealForm.property_size || null,
        size_unit: dealForm.property_size_unit || "Sq. Ft.",
        complete_property_details: fallbackDetails,
        is_active: 1,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Unable to add unit", "error");
      return;
    }
    reloadUnitsForProject(selectedProjectId);
    setSelectedPropertyId(String(d.id));
    setUnitNumberInput(cleanUnit);
    if (!dealForm.complete_property_details.trim()) {
      setDealForm((prev) => ({
        ...prev,
        complete_property_details: fallbackDetails,
      }));
    }
    setQuickUnitOpen(false);
    setQuickUnitNumber("");
    notify("Unit added and selected!");
  };

  const uploadSinglePhoto = async (file: File, scope: "deal" | "customer"): Promise<string | null> => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("scope", scope);
    const res = await fetch("/api/customer/data/bank/upload", { method: "POST", body: fd });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Photo upload failed", "error");
      return null;
    }
    return d.fileUrl as string;
  };

  const handleDealDocumentUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingDoc(true);
    try {
      const added: DealDocumentItem[] = [];
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("scope", "document");
        const res = await fetch("/api/customer/data/bank/upload", { method: "POST", body: fd });
        const d = await res.json();
        if (res.ok && d.fileUrl) {
          added.push({
            name: d.originalName || f.name,
            url: d.fileUrl,
            fileType: d.fileType || "document",
            uploadedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
          });
        } else {
          notify(d.error || `Failed to upload ${f.name}`, "error");
        }
      }
      if (added.length > 0) {
        setDealForm((prev) => ({ ...prev, document_urls: [...prev.document_urls, ...added] }));
        notify(`Attached ${added.length} document(s)!`);
      }
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDealPhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingDealPhoto(true);
    try {
      const added: string[] = [];
      for (const f of Array.from(files)) {
        const url = await uploadSinglePhoto(f, "deal");
        if (url) added.push(url);
      }
      if (added.length > 0) {
        setDealForm((prev) => ({ ...prev, photo_urls: [...prev.photo_urls, ...added] }));
        notify(`Uploaded ${added.length} deal photo(s)`);
      }
    } finally {
      setUploadingDealPhoto(false);
    }
  };

  const handleParticipantPhotoUpload = async (uid: string, file: File) => {
    setUploadingParticipantUid(uid);
    try {
      const url = await uploadSinglePhoto(file, "customer");
      if (url) {
        updateParticipant(uid, { photo_url: url });
        notify("Customer photo uploaded!");
      }
    } finally {
      setUploadingParticipantUid(null);
    }
  };

  // Save Step 1 Deal & Property Information directly into Deals Registry
  const handleSaveStep1Only = async () => {
    if (!projectNameInput.trim()) {
      notify("Please enter Project Name first.", "error");
      return;
    }
    if (!unitNumberInput.trim()) {
      notify("Please enter Unit Number first.", "error");
      return;
    }
    if (!dealForm.complete_property_details.trim()) {
      notify("Please enter Complete Property Details.", "error");
      return;
    }

    setSavingStep1(true);
    try {
      const payload = {
        existing_deal_id: null,
        project_id: selectedProjectId ? Number(selectedProjectId) : null,
        property_id: selectedPropertyId ? Number(selectedPropertyId) : null,
        project_name: projectNameInput.trim(),
        unit_number: unitNumberInput.trim(),
        ...dealForm,
        customers: [],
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

      setSavedStep1Deal({
        dealId: Number(d.dealId),
        dealCode: String(d.dealCode),
        projectName: projectNameInput.trim(),
        unitNumber: unitNumberInput.trim(),
        propertyType: dealForm.property_type,
        size: dealForm.property_size
          ? `${dealForm.property_size} ${dealForm.property_size_unit}`
          : "—",
        dealType: dealForm.deal_type,
        dealDate: dealForm.deal_date || "Pending",
        dealStatus: dealForm.deal_status,
        details: dealForm.complete_property_details.trim(),
        photoUrls: [...dealForm.photo_urls],
      });
      notify(`Deal ${d.dealCode} saved directly to Deals Registry!`);
      await refreshReferenceData();
      reloadDealsList();
      if (selectedProjectId) reloadUnitsForProject(selectedProjectId);
    } finally {
      setSavingStep1(false);
    }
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
        photo_url: c.photo_url || "",
      },
    ]);
    setExistingCustomerOpen(false);
  };

  const updateParticipant = (uid: string, patch: Partial<ParticipantDraft>) => {
    setParticipants((prev) => prev.map((p) => (p.uid === uid ? { ...p, ...patch } : p)));
  };

  const removeParticipant = (uid: string) => {
    if (participants.length <= 1) {
      setParticipants([]);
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
    if (dealMode === "new") {
      if (!projectNameInput.trim() || !unitNumberInput.trim()) {
        notify("Please enter both Project Name and Unit Number.", "error");
        return;
      }
      if (!dealForm.complete_property_details.trim()) {
        notify("Please enter Complete Property Details.", "error");
        return;
      }
    }

    const activeParticipants = participants.filter(
      (p) => p.customer_name.trim() !== "" || p.phone_number.trim() !== "" || p.existing_customer_id
    );

    if (dealMode === "existing" && activeParticipants.length === 0) {
      notify("Please add at least one Buyer or Seller to attach to the selected deal.", "error");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        existing_deal_id: dealMode === "existing" ? Number(selectedDealId) : null,
        project_id: selectedProjectId ? Number(selectedProjectId) : null,
        property_id: selectedPropertyId ? Number(selectedPropertyId) : null,
        project_name: projectNameInput.trim() || null,
        unit_number: unitNumberInput.trim() || null,
        ...dealForm,
        customers: activeParticipants.map((p) => ({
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
          photo_url: p.photo_url || null,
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
      await refreshReferenceData();
      notify(
        activeParticipants.length > 0
          ? `Saved Deal ${d.dealCode} with ${d.createdCustomers?.length || 0} customer(s)!`
          : `Saved Deal ${d.dealCode} to Deals Registry!`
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

  return (
    <form onSubmit={handleSubmitAll} className="mx-auto max-w-6xl space-y-6">
      {/* Step 1 Saved Deal Confirmation Bar with Eye Button */}
      {savedStep1Deal && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-5 py-4 shadow-sm">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <p className="text-sm font-bold text-[#0C3323]">
                Deal {savedStep1Deal.dealCode} saved to Deals Registry!
              </p>
              <p className="text-xs text-emerald-800">
                {savedStep1Deal.projectName} · Unit {savedStep1Deal.unitNumber} ·{" "}
                {savedStep1Deal.dealStatus}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEyePreviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B34] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0C3323]"
            >
              <Eye className="h-3.5 w-3.5 text-[#E0C796]" />
              Eye View Deal
            </button>
            <Link
              href={`/customer/data/bank/deals`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#164B34]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[#164B34] hover:bg-[#F6F7F2]"
            >
              Open Deals Registry
            </Link>
          </div>
        </div>
      )}

      {/* Step 1: Deal Mode & Property Information */}
      <section className="rounded-2xl border border-[#164B34]/15 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-2.5">
            <BriefcaseBusiness className="h-5 w-5 text-[#C6A66C]" />
            <div>
              <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                Step 1 · Deal &amp; Property Information
              </h2>
              <p className="text-xs text-gray-500">
                Enter Project Name &amp; Unit Number directly, upload deal photos, and save straight to Deals Registry (Step 2 customers optional).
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
                    <strong>{projectNameInput || "-"}</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] text-gray-500">Unit Number</span>
                    <strong>{unitNumberInput || "-"}</strong>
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
          <div className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#164B34]">Project Name *</label>
                  <div className="flex items-center gap-2">
                    {selectedProjectId && (() => {
                      const selProj = projects.find((p) => String(p.id) === selectedProjectId);
                      if (!selProj) return null;
                      const cannotDel = (selProj.deals_count || 0) > 0 || (selProj.units_count || 0) > 0;
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingProject({
                                id: selProj.id,
                                project_name: selProj.project_name,
                              })
                            }
                            title="Edit selected project"
                            className="rounded p-0.5 text-[#164B34] hover:bg-emerald-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={cannotDel}
                            onClick={() => void handleDeleteSavedProject()}
                            title={
                              cannotDel
                                ? "Cannot delete: deals or units exist on this project"
                                : "Delete unused project"
                            }
                            className="rounded p-0.5 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => setQuickProjectOpen(true)}
                      className="text-[11px] font-bold text-[#164B34] underline hover:text-[#0C3323]"
                    >
                      + Add New Project
                    </button>
                  </div>
                </div>
                <input
                  required
                  list="cb-project-suggestions"
                  value={projectNameInput}
                  onChange={(e) => handleProjectNameChange(e.target.value)}
                  placeholder="Type or select project (e.g. ORION ONE32)"
                  className="w-full rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2.5 text-sm outline-none focus:border-[#164B34]"
                />
                <datalist id="cb-project-suggestions">
                  {projects.map((p) => (
                    <option key={p.id} value={p.project_name} />
                  ))}
                </datalist>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#164B34]">Unit Number *</label>
                  <button
                    type="button"
                    disabled={!selectedProjectId}
                    onClick={() => setQuickUnitOpen(true)}
                    className="text-[11px] font-bold text-[#164B34] underline hover:text-[#0C3323] disabled:opacity-40"
                  >
                    + Add New Unit
                  </button>
                </div>
                <input
                  required
                  list="cb-unit-suggestions"
                  value={unitNumberInput}
                  onChange={(e) => handleUnitNumberChange(e.target.value)}
                  placeholder="Type or select unit (e.g. B-1233)"
                  className="w-full rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2.5 text-sm outline-none focus:border-[#164B34]"
                />
                <datalist id="cb-unit-suggestions">
                  {units.map((u) => (
                    <option key={u.id} value={u.unit_number} />
                  ))}
                </datalist>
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
                  placeholder="Unit No., Tower, Floor, Facing, Project Location..."
                  className="w-full rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2 text-sm"
                />
              </div>
            </div>

            {/* Saved Units Quick Pick + Edit/Delete (Delete ONLY allowed when no deal saved on unit) */}
            {units.length > 0 && (
              <div className="rounded-xl border border-[#164B34]/12 bg-[#F6F7F2]/60 p-3.5">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#164B34]">
                  Saved Units in {projectNameInput} (Select, Edit, or Delete unused units)
                </p>
                <div className="flex flex-wrap gap-2">
                  {units.map((u) => {
                    const hasSavedDeals = Number(u.deals_count || 0) > 0;
                    const active = String(u.id) === selectedPropertyId;
                    return (
                      <div
                        key={u.id}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${
                          active
                            ? "border-[#164B34] bg-[#164B34] text-white"
                            : "border-gray-200 bg-white text-[#0C3323]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleUnitNumberChange(u.unit_number)}
                          className="font-mono font-bold hover:underline"
                        >
                          {u.unit_number}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingUnit(u)}
                          title="Edit Unit"
                          className={`rounded p-0.5 ${
                            active ? "hover:bg-white/20" : "text-[#164B34] hover:bg-gray-100"
                          }`}
                        >
                          <Edit3 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={hasSavedDeals}
                          onClick={() => void handleDeleteSavedUnit(u)}
                          title={
                            hasSavedDeals
                              ? "Cannot delete: deal already saved on this unit"
                              : "Delete unused unit"
                          }
                          className={`rounded p-0.5 disabled:cursor-not-allowed disabled:opacity-30 ${
                            active ? "hover:bg-white/20" : "text-red-600 hover:bg-red-50"
                          }`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Deal / Property Photos Upload + Step 1 Direct Save */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#164B34]/12 bg-[#F6F7F2]/60 p-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#164B34]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#164B34] hover:bg-[#164B34] hover:text-white">
                    {uploadingDealPhoto ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-[#C6A66C]" />
                    )}
                    Add Deal / Property Photos ({dealForm.photo_urls.length})
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => void handleDealPhotoUpload(e.target.files)}
                    />
                  </label>
                  {dealForm.photo_urls.map((url, idx) => (
                    <div key={idx} className="relative h-12 w-12 overflow-hidden rounded-lg border bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={`Photo ${idx + 1}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setDealForm((prev) => ({
                            ...prev,
                            photo_urls: prev.photo_urls.filter((_, i) => i !== idx),
                          }))
                        }
                        className="absolute right-0.5 top-0.5 rounded-full bg-red-600 p-0.5 text-white"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={savingStep1}
                onClick={() => void handleSaveStep1Only()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0C3323] px-5 py-2.5 text-xs font-semibold text-[#E0C796] shadow hover:bg-[#164B34] disabled:opacity-50"
              >
                {savingStep1 ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Deal to Registry (Step 1)
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Step 2: Optional Multiple Buyers & Sellers Builder */}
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
          {participants.length === 0 ? (
            <p className="rounded-xl border border-dashed py-6 text-center text-xs text-gray-500">
              No buyers or sellers added yet — you can save just the Deal from Step 1, or click Add Buyer / Add Seller above.
            </p>
          ) : (
            participants.map((p, idx) => (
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
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                </div>

                {/* Optional Customer Photo Row */}
                {!p.existing_customer_id && (
                  <div className="mb-4 flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#C6A66C]/50 bg-white">
                      {p.photo_url ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={p.photo_url} alt="Customer" className="h-full w-full object-cover" />
                      ) : (
                        <User className="h-5 w-5 text-gray-300" />
                      )}
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#164B34] hover:bg-gray-50">
                      {uploadingParticipantUid === p.uid ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Camera className="h-3.5 w-3.5 text-[#C6A66C]" />
                      )}
                      {p.photo_url ? "Change Customer Photo" : "Add Customer Photo (Optional)"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleParticipantPhotoUpload(p.uid, f);
                        }}
                      />
                    </label>
                    {p.photo_url && (
                      <button
                        type="button"
                        onClick={() => updateParticipant(p.uid, { photo_url: "" })}
                        className="text-xs font-semibold text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                )}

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
            ))
          )}
        </div>

        <div className="mt-6 flex justify-end gap-3 border-t pt-5">
          <button
            type="button"
            onClick={() => setParticipants((p) => [...p, makeBlankParticipant("Buyer")])}
            className="rounded-lg border border-[#164B34]/25 px-4 py-2 text-xs font-semibold text-[#164B34] hover:bg-[#F6F7F2]"
          >
            + Add Another Buyer
          </button>
        </div>
      </section>

      {/* Step 3: Sales Person Details (Multiple Sales Persons supported) */}
      {dealMode === "new" && (
        <section className="rounded-2xl border border-[#164B34]/15 bg-white p-6 shadow-sm">
          <div className="border-b border-gray-100 pb-4">
            <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
              Step 3 · Sales Person Details ({dealForm.sales_person_ids.length} Selected)
            </h2>
            <p className="text-xs text-gray-500">
              Select one or multiple Sales Person Codes (`GR-SPID-...`). Create new Sales Persons under Profile Creation &rarr; Sales Person Code.
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="w-full max-w-md">
              <SearchableSelect
                value={salesPersonSelect}
                onChange={(val) => {
                  const id = Number(val);
                  if (id > 0 && !dealForm.sales_person_ids.includes(id)) {
                    setDealForm((prev) => ({
                      ...prev,
                      sales_person_ids: [...prev.sales_person_ids, id],
                    }));
                  }
                  setSalesPersonSelect("");
                }}
                options={salesPersons.map((sp) => ({
                  value: String(sp.id),
                  label: `${sp.sales_person_code} · ${sp.name}`,
                  subLabel: sp.phone_number,
                }))}
                placeholder="Select Sales Person Code to add..."
              />
            </div>
            <Link
              href="/customer/data/bank/profiles/sales-persons"
              className="rounded-lg border border-[#C6A66C]/50 bg-[#F6F7F2] px-3.5 py-2 text-xs font-semibold text-[#0C3323] hover:bg-[#C6A66C]/20"
            >
              + Manage Sales Person Codes
            </Link>
          </div>

          {dealForm.sales_person_ids.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {dealForm.sales_person_ids.map((spId) => {
                const sp = salesPersons.find((s) => s.id === spId);
                return (
                  <span
                    key={spId}
                    className="inline-flex items-center gap-2 rounded-full border border-[#C6A66C]/50 bg-[#0C3323] px-3.5 py-1.5 text-xs font-semibold text-[#E0C796]"
                  >
                    <span>
                      {sp ? `${sp.sales_person_code} · ${sp.name}` : `Sales Person #${spId}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDealForm((prev) => ({
                          ...prev,
                          sales_person_ids: prev.sales_person_ids.filter((id) => id !== spId),
                        }))
                      }
                      className="rounded-full bg-white/15 p-0.5 text-white hover:bg-red-500"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Step 4: Any Remarks, Documents Tab & Creation Date/Time */}
      <section className="rounded-2xl border border-[#164B34]/15 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-4">
          <div>
            <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
              Step 4 · Any Remarks &amp; Deal Documents
            </h2>
            <p className="text-xs text-gray-500">
              Capture internal remarks, attach ATS / Allotment / KYC PDFs &amp; documents, and record creation timestamp automatically.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F6F7F2] px-3 py-1.5 text-[11px] font-semibold text-[#164B34]">
            <Clock className="h-3.5 w-3.5 text-[#C6A66C]" />
            Auto-Captured Creation Timestamp
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#164B34]">
              Any Remarks
            </label>
            <textarea
              rows={4}
              value={dealForm.remarks}
              onChange={(e) => setDealForm((prev) => ({ ...prev, remarks: e.target.value }))}
              placeholder="Enter deal notes, payment schedule terms, broker remarks, or special conditions..."
              className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-xs outline-none focus:border-[#164B34]"
            />
          </div>

          <div className="rounded-xl border border-[#164B34]/15 bg-[#F6F7F2]/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0C3323]">
                <FileText className="h-4 w-4 text-[#C6A66C]" />
                Documents Tab ({dealForm.document_urls.length})
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#164B34] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0C3323]">
                {uploadingDoc ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5 text-[#E0C796]" />
                )}
                Attach Document (PDF / Image / Doc)
                <input
                  type="file"
                  multiple
                  accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
                  className="hidden"
                  onChange={(e) => void handleDealDocumentUpload(e.target.files)}
                />
              </label>
            </div>

            {dealForm.document_urls.length === 0 ? (
              <p className="mt-4 text-center text-[11px] text-gray-500">
                No documents attached yet. Supported: PDF, JPG, PNG, DOC, DOCX, XLS, XLSX.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {dealForm.document_urls.map((doc, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-xs"
                  >
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate font-semibold text-[#164B34] hover:underline"
                    >
                      {doc.name}
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        setDealForm((prev) => ({
                          ...prev,
                          document_urls: prev.document_urls.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-red-600 hover:text-red-800"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3 border-t pt-5">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#164B34] px-7 py-3 text-xs font-semibold uppercase tracking-wider text-white shadow-lg transition hover:bg-[#0C3323] disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 text-[#E0C796]" />}
            {dealMode === "existing" ? "Attach Customers to Deal" : "Save Deal & Customers"}
          </button>
        </div>
      </section>

      {/* Edit Saved Unit Modal */}
      {editingUnit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                Edit Saved Unit ({editingUnit.unit_number})
              </h3>
              <button type="button" onClick={() => setEditingUnit(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <input
                value={editingUnit.unit_number}
                onChange={(e) =>
                  setEditingUnit({ ...editingUnit, unit_number: e.target.value })
                }
                placeholder="Unit No *"
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={editingUnit.property_type}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, property_type: e.target.value })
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
                  value={editingUnit.size_value || ""}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, size_value: e.target.value })
                  }
                  placeholder="Size"
                  className="rounded-lg border px-3 py-2 text-sm"
                />
                <select
                  value={editingUnit.size_unit}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, size_unit: e.target.value })
                  }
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
                value={editingUnit.complete_property_details}
                onChange={(e) =>
                  setEditingUnit({ ...editingUnit, complete_property_details: e.target.value })
                }
                placeholder="Complete Property Details *"
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={handleSaveEditedUnit}
                className="w-full rounded-lg bg-[#164B34] py-2.5 text-xs font-semibold text-white"
              >
                Save Unit Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Eye View Modal for Newly Saved Step 1 Deal */}
      {eyePreviewOpen && savedStep1Deal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#C6A66C]">
                  {savedStep1Deal.dealCode}
                </p>
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  {savedStep1Deal.projectName} · Unit {savedStep1Deal.unitNumber}
                </h3>
              </div>
              <button type="button" onClick={() => setEyePreviewOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#F6F7F2] p-4 text-xs">
              <div>
                <span className="block text-[10px] text-gray-500">Property Type</span>
                <strong>{savedStep1Deal.propertyType}</strong>
              </div>
              <div>
                <span className="block text-[10px] text-gray-500">Size</span>
                <strong>{savedStep1Deal.size}</strong>
              </div>
              <div>
                <span className="block text-[10px] text-gray-500">Deal Type &amp; Status</span>
                <strong>
                  {savedStep1Deal.dealType} · {savedStep1Deal.dealStatus}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-gray-500">ATS Date</span>
                <strong>{savedStep1Deal.dealDate}</strong>
              </div>
              <div className="col-span-2 border-t border-gray-200 pt-2">
                <span className="block text-[10px] text-gray-500">Complete Property Details</span>
                <p className="mt-0.5 text-gray-800">{savedStep1Deal.details}</p>
              </div>
            </div>
            {savedStep1Deal.photoUrls.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {savedStep1Deal.photoUrls.map((url, idx) => (
                  <a key={idx} href={url} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`Deal photo ${idx + 1}`}
                      className="h-16 w-16 rounded-lg border object-cover"
                    />
                  </a>
                ))}
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2 border-t pt-4">
              <button
                type="button"
                onClick={() => setEyePreviewOpen(false)}
                className="rounded-lg border px-4 py-2 text-xs font-semibold"
              >
                Close
              </button>
              <Link
                href="/customer/data/bank/deals"
                className="rounded-lg bg-[#164B34] px-4 py-2 text-xs font-semibold text-white"
              >
                Open Deals Registry
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add New Project Modal (Single Input) */}
      {quickProjectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#C6A66C]" />
                <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  Add New Project
                </h3>
              </div>
              <button type="button" onClick={() => setQuickProjectOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Project Name *
                </label>
                <input
                  autoFocus
                  value={quickProjectName}
                  onChange={(e) => setQuickProjectName(e.target.value)}
                  placeholder="e.g. ORION ONE32"
                  className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-[#164B34]"
                />
              </div>
              <button
                type="button"
                onClick={handleCreateQuickProject}
                className="w-full rounded-lg bg-[#164B34] py-2.5 text-xs font-semibold text-white hover:bg-[#0C3323]"
              >
                Save &amp; Select Project
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Project Modal (Single Input) */}
      {editingProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                Edit Project Name
              </h3>
              <button type="button" onClick={() => setEditingProject(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <input
                autoFocus
                value={editingProject.project_name}
                onChange={(e) =>
                  setEditingProject({ ...editingProject, project_name: e.target.value })
                }
                placeholder="Project Name *"
                className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-[#164B34]"
              />
              <button
                type="button"
                onClick={handleSaveEditedProject}
                className="w-full rounded-lg bg-[#164B34] py-2.5 text-xs font-semibold text-white hover:bg-[#0C3323]"
              >
                Update Project Name
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add New Unit Modal (Single Input) */}
      {quickUnitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                Add New Unit ({projectNameInput})
              </h3>
              <button type="button" onClick={() => setQuickUnitOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Unit Number *
                </label>
                <input
                  autoFocus
                  value={quickUnitNumber}
                  onChange={(e) => setQuickUnitNumber(e.target.value)}
                  placeholder="e.g. B-1233"
                  className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-[#164B34]"
                />
              </div>
              <button
                type="button"
                onClick={handleCreateQuickUnit}
                className="w-full rounded-lg bg-[#164B34] py-2.5 text-xs font-semibold text-white hover:bg-[#0C3323]"
              >
                Save &amp; Select Unit Number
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
