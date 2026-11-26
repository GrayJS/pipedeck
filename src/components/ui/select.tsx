"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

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
}

export function PdSelect({
  value,
  onChange,
  options,
  placeholder,
  mono = false,
  className = "",
  ariaLabel,
}: PdSelectProps) {
  const [open, setOpen] = useState(false);
  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        role="combobox"
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-[13px] transition-all outline-none"
        style={{
          background: "var(--control-bg)",
          borderColor: open ? "var(--primary)" : "var(--border-strong)",
          color: "var(--text)",
          boxShadow: open ? "0 0 0 3px var(--primary-soft)" : "0 1px 2px rgba(0,0,0,0.08)",
        }}
      >
        <span className={`truncate ${mono ? "mono" : ""}`}>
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
          className="pd-enter absolute right-0 left-0 z-40 mt-1.5 max-h-64 overflow-auto rounded-xl border p-1.5 shadow-2xl"
          style={{
            background: "var(--surface)",
            borderColor: "var(--border-strong)",
            boxShadow: "0 14px 36px -8px rgba(0, 0, 0, 0.45)",
          }}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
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
                <div className="min-w-0">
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
          })}
        </div>
      )}
    </div>
  );
}
