"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string;
}

export default function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Select an option...",
  searchPlaceholder = "Type to search...",
  disabled = false,
  allowClear = false,
  className = "",
}: {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  allowClear?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel && o.sublabel.toLowerCase().includes(q)) ||
        o.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#164B34]/20 bg-[#fcfdfb] px-3 py-2.5 text-left text-sm text-[#1C2921] transition hover:border-[#164B34]/45 focus:border-[#164B34] focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
      >
        <span className="min-w-0 truncate">
          {selected ? (
            <span className="font-medium text-[#0C3323]">
              {selected.label}
              {selected.sublabel && (
                <span className="ml-1.5 text-xs font-normal text-gray-500">
                  ({selected.sublabel})
                </span>
              )}
            </span>
          ) : (
            <span className="text-gray-400">{placeholder}</span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {allowClear && value && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
                setOpen(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.stopPropagation();
                  onChange("");
                }
              }}
              className="rounded p-0.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700"
              aria-label="Clear selection"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown className="h-4 w-4 text-[#164B34]/60" />
        </span>
      </button>

      {open && !disabled && (
        <div className="absolute z-40 mt-1.5 w-full min-w-[220px] overflow-hidden rounded-xl border border-[#164B34]/20 bg-white shadow-xl">
          <div className="flex items-center gap-2 border-b border-gray-100 bg-[#F6F7F2] px-3 py-2">
            <Search className="h-3.5 w-3.5 text-gray-400" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-xs text-[#1C2921] outline-none"
            />
          </div>
          <ul className="max-h-60 overflow-y-auto py-1 text-xs">
            {filtered.length === 0 ? (
              <li className="px-3 py-3 text-center text-gray-400">No matching options</li>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <li key={opt.value}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setQuery("");
                        setOpen(false);
                      }}
                      className={`flex w-full flex-col px-3 py-2 text-left transition ${
                        isSelected
                          ? "bg-[#164B34] text-white"
                          : "text-[#1C2921] hover:bg-[#F6F7F2]"
                      }`}
                    >
                      <span className="font-semibold">{opt.label}</span>
                      {opt.sublabel && (
                        <span
                          className={`text-[10px] ${
                            isSelected ? "text-[#E0C796]" : "text-gray-500"
                          }`}
                        >
                          {opt.sublabel}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
