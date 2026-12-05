"use client";

import React, { useEffect, useState } from "react";
import { Plus, Save, Edit3, Trash2, Building2, Home, Search } from "lucide-react";
import { useCustomerDataBank } from "@/context/CustomerDataBankContext";
import { readAdminCacheJson } from "@/lib/adminCache";
import type { CustomerBankProject, CustomerBankProperty } from "@/types/customerBank";

export default function CustomerDataBankProjectsPage() {
  const { can, dropdowns, refreshReferenceData, notify } = useCustomerDataBank();
  const [projects, setProjects] = useState<CustomerBankProject[]>(
    () =>
      readAdminCacheJson<{ projects?: CustomerBankProject[] }>(
        "/api/customer/data/bank/projects?q="
      )?.projects || []
  );
  const [properties, setProperties] = useState<CustomerBankProperty[]>(
    () =>
      readAdminCacheJson<{ properties?: CustomerBankProperty[] }>(
        "/api/customer/data/bank/properties?projectId=All&q="
      )?.properties || []
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>("All");
  const [searchQ, setSearchQ] = useState("");
  const [registerView, setRegisterView] = useState(false);

  const [projForm, setProjForm] = useState({
    id: 0,
    project_name: "",
    developer_name: "",
    location: "",
    sector: "",
    full_address: "",
    is_active: 1,
  });

  const [unitForm, setUnitForm] = useState({
    id: 0,
    project_id: 0,
    unit_number: "",
    tower_floor: "",
    property_type: "Office Suit",
    size_value: "",
    size_unit: "Sq. Ft.",
    complete_property_details: "",
    is_active: 1,
  });

  const loadData = async (): Promise<{
    projects: CustomerBankProject[];
    properties: CustomerBankProperty[];
  }> => {
    const [pRes, uRes] = await Promise.all([
      fetch(`/api/customer/data/bank/projects?q=${encodeURIComponent(searchQ)}`),
      fetch(
        `/api/customer/data/bank/properties?projectId=${selectedProjectId}&q=${encodeURIComponent(
          searchQ
        )}`
      ),
    ]);
    let loadedProjects: CustomerBankProject[] = [];
    let loadedProps: CustomerBankProperty[] = [];
    if (pRes.ok) {
      const pd = await pRes.json();
      loadedProjects = pd.projects || [];
      setProjects(loadedProjects);
      if (unitForm.project_id === 0 && pd.projects?.length > 0) {
        setUnitForm((prev) => ({ ...prev, project_id: pd.projects[0].id }));
      }
    }
    if (uRes.ok) {
      const ud = await uRes.json();
      loadedProps = ud.properties || [];
      setProperties(loadedProps);
    }
    return { projects: loadedProjects, properties: loadedProps };
  };

  useEffect(() => {
    void loadData().then((loaded) => {
      if (typeof window === "undefined" || !loaded) return;
      const qs = new URLSearchParams(window.location.search);
      if (qs.get("view") === "register") setRegisterView(true);
      const editProjId = Number(qs.get("editProjectId") || 0);
      const editUnitId = Number(qs.get("editUnitId") || 0);
      if (editProjId > 0) {
        const p = loaded.projects.find((x) => x.id === editProjId);
        if (p) {
          setProjForm({
            id: p.id,
            project_name: p.project_name,
            developer_name: p.developer_name || "",
            location: p.location || "",
            sector: p.sector || "",
            full_address: p.full_address || "",
            is_active: p.is_active,
          });
        }
      }
      if (editUnitId > 0) {
        const u = loaded.properties.find((x) => x.id === editUnitId);
        if (u) {
          setUnitForm({
            id: u.id,
            project_id: u.project_id,
            unit_number: u.unit_number,
            tower_floor: u.tower_floor || "",
            property_type: u.property_type,
            size_value: u.size_value || "",
            size_unit: u.size_unit || "Sq. Ft.",
            complete_property_details: u.complete_property_details,
            is_active: u.is_active,
          });
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId]);

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/customer/data/bank/projects", {
      method: projForm.id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(projForm),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Failed to save project", "error");
      return;
    }
    notify(projForm.id ? "Project updated!" : "New project created!");
    setProjForm({
      id: 0,
      project_name: "",
      developer_name: "",
      location: "",
      sector: "",
      full_address: "",
      is_active: 1,
    });
    await refreshReferenceData();
    await loadData();
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/customer/data/bank/properties", {
      method: unitForm.id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(unitForm),
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Failed to save unit", "error");
      return;
    }
    notify(unitForm.id ? "Property unit updated!" : "New property unit added!");
    setUnitForm((prev) => ({
      ...prev,
      id: 0,
      unit_number: "",
      tower_floor: "",
      size_value: "",
      complete_property_details: "",
      is_active: 1,
    }));
    await loadData();
  };

  const handleDeleteProject = async (p: CustomerBankProject) => {
    if ((p.deals_count || 0) > 0 || (p.units_count || 0) > 0) {
      notify("Cannot delete project while units or deals exist under it.", "error");
      return;
    }
    const res = await fetch(`/api/customer/data/bank/projects?id=${p.id}`, {
      method: "DELETE",
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Failed to delete project", "error");
      return;
    }
    notify(`Deleted project '${p.project_name}'`);
    await refreshReferenceData();
    await loadData();
  };

  const handleDeleteUnit = async (u: CustomerBankProperty) => {
    if ((u.deals_count || 0) > 0) {
      notify("Cannot delete unit: a deal is already saved on this unit number.", "error");
      return;
    }
    const res = await fetch(`/api/customer/data/bank/properties?id=${u.id}`, {
      method: "DELETE",
    });
    const d = await res.json();
    if (!res.ok) {
      notify(d.error || "Failed to delete unit", "error");
      return;
    }
    notify(`Deleted unit '${u.unit_number}'`);
    await loadData();
  };

  const propertyTypes =
    dropdowns.property_type?.length > 0
      ? dropdowns.property_type.map((o) => o.option_value)
      : ["Flat", "Shop", "Studio", "Office", "Office Suit", "Land", "Plot"];

  const sizeUnits =
    dropdowns.size_unit?.length > 0
      ? dropdowns.size_unit.map((o) => o.option_value)
      : ["Sq. Ft.", "Sq. Meter", "Sq. Yard"];

  return (
    <div className="space-y-6">
      {registerView && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C6A66C]/40 bg-[#0C3323] p-5 text-white shadow-sm">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#E0C796]">
              Display &amp; Modify · Property &amp; Unit Register
            </span>
            <h2 className="font-editorial text-2xl font-semibold">
              Property &amp; Unit Master Register ({projects.length} Projects · {properties.length} Units)
            </h2>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#164B34]/12 bg-white p-4 shadow-sm">
        <div className="flex flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-[#F6F7F2] px-3 py-2 sm:max-w-sm">
          <Search className="h-4 w-4 text-gray-400" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void loadData()}
            placeholder="Search projects or unit numbers..."
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="rounded-lg bg-[#164B34] px-4 py-2 text-xs font-semibold text-white"
        >
          Search Master Data
        </button>
      </div>

      {/* Forms Row */}
      {(can("customer_bank.create") || can("customer_bank.edit")) && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Add/Edit Project */}
          <form
            onSubmit={handleSaveProject}
            className="space-y-3 rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-[#C6A66C]" />
                <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  {projForm.id ? "Edit Project" : "Add Project Master"}
                </h2>
              </div>
              {projForm.id > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setProjForm({
                      id: 0,
                      project_name: "",
                      developer_name: "",
                      location: "",
                      sector: "",
                      full_address: "",
                      is_active: 1,
                    })
                  }
                  className="text-xs font-semibold text-[#164B34] underline"
                >
                  + New Project
                </button>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Project Name *
              </label>
              <input
                required
                value={projForm.project_name}
                onChange={(e) => setProjForm({ ...projForm, project_name: e.target.value })}
                placeholder="e.g. ORION ONE32"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Developer
                </label>
                <input
                  value={projForm.developer_name}
                  onChange={(e) => setProjForm({ ...projForm, developer_name: e.target.value })}
                  placeholder="Developer Name"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Sector / Location
                </label>
                <input
                  value={projForm.location}
                  onChange={(e) => setProjForm({ ...projForm, location: e.target.value })}
                  placeholder="Sector 132, Noida"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Full Project Address
              </label>
              <input
                value={projForm.full_address}
                onChange={(e) => setProjForm({ ...projForm, full_address: e.target.value })}
                placeholder="Plot No. A-9, Sector 132, Noida – 201304"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={projForm.is_active === 1}
                onChange={(e) =>
                  setProjForm({ ...projForm, is_active: e.target.checked ? 1 : 0 })
                }
                className="accent-[#164B34]"
              />
              Project Active in Dropdowns
            </label>
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#164B34] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0C3323]"
            >
              {projForm.id ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {projForm.id ? "Update Project" : "Add Project"}
            </button>
          </form>

          {/* Add/Edit Unit Property */}
          <form
            onSubmit={handleSaveUnit}
            className="space-y-3 rounded-xl border border-[#164B34]/12 bg-white p-6 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Home className="h-5 w-5 text-[#C6A66C]" />
                <h2 className="font-editorial text-2xl font-semibold text-[#0C3323]">
                  {unitForm.id ? "Edit Unit / Property" : "Add Unit Under Project"}
                </h2>
              </div>
              {unitForm.id > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setUnitForm((prev) => ({
                      ...prev,
                      id: 0,
                      unit_number: "",
                      tower_floor: "",
                      size_value: "",
                      complete_property_details: "",
                      is_active: 1,
                    }))
                  }
                  className="text-xs font-semibold text-[#164B34] underline"
                >
                  + New Unit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Project Name *
                </label>
                <select
                  required
                  value={unitForm.project_id || ""}
                  onChange={(e) =>
                    setUnitForm({ ...unitForm, project_id: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                >
                  <option value="">Select project...</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.project_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Unit Number *
                </label>
                <input
                  required
                  value={unitForm.unit_number}
                  onChange={(e) => setUnitForm({ ...unitForm, unit_number: e.target.value })}
                  placeholder="e.g. B-1233"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Property Type *
                </label>
                <select
                  value={unitForm.property_type}
                  onChange={(e) => setUnitForm({ ...unitForm, property_type: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-xs"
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
                  Size Value
                </label>
                <input
                  value={unitForm.size_value}
                  onChange={(e) => setUnitForm({ ...unitForm, size_value: e.target.value })}
                  placeholder="525"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                  Size Unit
                </label>
                <select
                  value={unitForm.size_unit}
                  onChange={(e) => setUnitForm({ ...unitForm, size_unit: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-xs"
                >
                  {sizeUnits.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#164B34]">
                Complete Property Details *
              </label>
              <textarea
                required
                rows={2}
                value={unitForm.complete_property_details}
                onChange={(e) =>
                  setUnitForm({ ...unitForm, complete_property_details: e.target.value })
                }
                placeholder="Unit No. B-1233, 12th Floor, Tower B, measuring 525 sq. ft., in Orion One32..."
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0C3323] px-4 py-2.5 text-xs font-semibold text-[#E0C796] hover:bg-[#164B34]"
            >
              {unitForm.id ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {unitForm.id ? "Update Unit" : "Save Property Unit"}
            </button>
          </form>
        </div>
      )}

      {/* Projects & Units Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-[#164B34]/12 bg-white shadow-sm lg:col-span-5">
          <div className="border-b px-5 py-3.5">
            <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
              Saved Projects ({projects.length})
            </h3>
          </div>
          <div className="max-h-96 overflow-y-auto divide-y">
            {projects.length === 0 ? (
              <p className="p-6 text-center text-xs text-gray-400">No projects saved yet.</p>
            ) : (
              projects.map((p) => (
                <div
                  key={p.id}
                  onClick={() => setSelectedProjectId(String(p.id))}
                  className={`flex cursor-pointer items-center justify-between gap-3 px-5 py-3.5 transition ${
                    selectedProjectId === String(p.id)
                      ? "bg-[#164B34]/10"
                      : "hover:bg-[#F6F7F2]"
                  }`}
                >
                  <div>
                    <p className="font-semibold text-[#0C3323]">{p.project_name}</p>
                    <p className="text-[11px] text-gray-500">
                      {p.location || p.full_address || "Location not specified"} ·{" "}
                      {p.units_count || 0} units · {p.deals_count || 0} deals
                    </p>
                  </div>
                  {can("customer_bank.edit") && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setProjForm({
                            id: p.id,
                            project_name: p.project_name,
                            developer_name: p.developer_name || "",
                            location: p.location || "",
                            sector: p.sector || "",
                            full_address: p.full_address || "",
                            is_active: p.is_active,
                          });
                        }}
                        title="Edit Project"
                        className="rounded p-1.5 text-[#164B34] hover:bg-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={(p.deals_count || 0) > 0 || (p.units_count || 0) > 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteProject(p);
                        }}
                        title={
                          (p.deals_count || 0) > 0 || (p.units_count || 0) > 0
                            ? "Cannot delete: units/deals exist under this project"
                            : "Delete unused project"
                        }
                        className="rounded p-1.5 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-[#164B34]/12 bg-white shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <h3 className="font-editorial text-xl font-semibold text-[#0C3323]">
              Saved Property Units ({properties.length})
            </h3>
            {selectedProjectId !== "All" && (
              <button
                type="button"
                onClick={() => setSelectedProjectId("All")}
                className="text-xs font-semibold text-[#164B34] underline"
              >
                Show All Projects
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-x-auto overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#F6F7F2] text-[10px] uppercase text-gray-600">
                <tr>
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Unit</th>
                  <th className="px-4 py-2.5">Type / Size</th>
                  <th className="px-4 py-2.5">Complete Property Details</th>
                  <th className="px-4 py-2.5 text-right">Edit / Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {properties.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-gray-400">
                      No property units found.
                    </td>
                  </tr>
                ) : (
                  properties.map((u) => (
                    <tr key={u.id} className="hover:bg-[#F6F7F2]/60">
                      <td className="px-4 py-3 font-semibold text-[#0C3323]">
                        {u.project_name}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#164B34]">
                        {u.unit_number}
                      </td>
                      <td className="px-4 py-3">
                        {u.property_type}
                        <span className="block text-[11px] text-gray-500">
                          {u.size_value ? `${u.size_value} ${u.size_unit}` : "—"}
                        </span>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-[11px] text-gray-600">
                        {u.complete_property_details}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {can("customer_bank.edit") && (
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setUnitForm({
                                  id: u.id,
                                  project_id: u.project_id,
                                  unit_number: u.unit_number,
                                  tower_floor: u.tower_floor || "",
                                  property_type: u.property_type,
                                  size_value: u.size_value || "",
                                  size_unit: u.size_unit || "Sq. Ft.",
                                  complete_property_details: u.complete_property_details,
                                  is_active: u.is_active,
                                })
                              }
                              title="Edit Unit"
                              className="rounded p-1.5 text-[#164B34] hover:bg-gray-100"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={(u.deals_count || 0) > 0}
                              onClick={() => void handleDeleteUnit(u)}
                              title={
                                (u.deals_count || 0) > 0
                                  ? "Cannot delete: deal saved on this unit"
                                  : "Delete unused unit"
                              }
                              className="rounded p-1.5 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
