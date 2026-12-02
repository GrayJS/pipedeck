"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface PdSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  mono?: boolean;
  className?: string;
  ariaLabel?: string;
  searchable?: boolean;
  menuAlign?: "left" | "right";
}

export function PdSelect({
  value,
  onChange,
  options,
  placeholder,
  mono = false,
  className = "",
  ariaLabel,
  searchable,
  menuAlign = "left",
}: PdSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((opt) => opt.value === value);
  const showSearch = searchable ?? options.length > 10;

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q)),
    );
  }, [options, search]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        setSearch("");
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const triggerTitle = selected
    ? selected.sublabel
      ? `${selected.label} — ${selected.sublabel}`
      : selected.label
    : placeholder;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        role="combobox"
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        title={triggerTitle}
        onClick={() => {
          setOpen((v) => {
            if (v) setSearch("");
            return !v;
          });
        }}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-[13px] transition-all outline-none"
        style={{
          background: "var(--control-bg)",
          borderColor: open ? "var(--primary)" : "var(--border-strong)",
          color: "var(--text)",
          boxShadow: open ? "0 0 0 3px var(--primary-soft)" : "0 1px 2px rgba(0,0,0,0.08)",
        }}
      >
        <span className={`min-w-0 truncate ${mono ? "mono" : ""}`}>
          {selected ? selected.label : (placeholder ?? "")}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          style={{ color: "var(--text-3)" }}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          className={`pd-enter absolute z-40 mt-1.5 flex max-h-80 min-w-full w-max max-w-[min(26rem,90vw)] flex-col overflow-hidden rounded-xl border shadow-2xl ${
            menuAlign === "right" ? "right-0" : "left-0"
          }`}
          style={{
            background: "var(--surface)",
            borderColor: "var(--border-strong)",
            boxShadow: "0 14px 36px -8px rgba(0, 0, 0, 0.45)",
          }}
        >
          {showSearch && (
            <div className="border-b p-2" style={{ borderColor: "var(--border)" }}>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
                  style={{ color: "var(--text-3)" }}
                />
                <input
                  type="search"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter…"
                  className="pd-input h-8 w-full !pl-8 text-[12.5px]"
                />
              </div>
            </div>
          )}
          <div className="overflow-auto p-1.5">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-[12px]" style={{ color: "var(--text-3)" }}>
                —
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                const optTitle = opt.sublabel ? `${opt.label} — ${opt.sublabel}` : opt.label;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    title={optTitle}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      setSearch("");
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors"
                    style={{
                      background: isSelected ? "var(--primary-soft)" : "transparent",
                      color: isSelected ? "var(--primary-ink)" : "var(--text)",
                      fontWeight: isSelected ? 600 : 400,
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.background = "var(--surface-hover)";
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.background = "transparent";
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className={`truncate ${mono ? "mono" : ""}`}>{opt.label}</div>
                      {opt.sublabel && (
                        <div className="truncate text-[11.5px]" style={{ color: "var(--text-3)" }}>
                          {opt.sublabel}
                        </div>
                      )}
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
