"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export function PipelineIdJump({ projectId }: { projectId: number }) {
  const router = useRouter();
  const [value, setValue] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const pid = Number.parseInt(value.replace(/^#/, "").trim(), 10);
    if (!Number.isFinite(pid) || pid <= 0) return;
    router.push(`/detail?projectId=${projectId}&pipelineId=${pid}`);
  }

  return (
    <form onSubmit={handleSubmit} className="inline-flex items-center gap-1.5">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
          style={{ color: "var(--text-3)" }}
        />
        <input
          type="text"
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="#ID"
          aria-label="Lookup pipeline ID"
          className="pd-input mono h-9 w-28 !pl-8 text-[12.5px]"
        />
      </div>
      <button
        type="submit"
        className="pd-btn inline-flex h-9 items-center rounded-md border px-2.5 text-[12.5px] font-medium"
        style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
      >
        直达
      </button>
    </form>
  );
}
