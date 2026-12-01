"use client";

import { useRouter } from "next/navigation";
import { PdSelect } from "@/components/ui/select";

export function ProjectQuerySelect({
  basePath,
  currentProjectId,
  extraQuery,
  options,
}: {
  basePath: string;
  currentProjectId: number;
  extraQuery?: string;
  options: Array<{ projectId: number; pathWithNamespace: string }>;
}) {
  const router = useRouter();
  if (options.length <= 1) return null;

  return (
    <PdSelect
      mono
      className="w-full sm:w-64"
      ariaLabel="Project"
      value={String(currentProjectId)}
      onChange={(val) => {
        const suffix = extraQuery ? `&${extraQuery}` : "";
        router.push(`${basePath}?projectId=${val}${suffix}`);
      }}
      options={options.map((p) => ({
        value: String(p.projectId),
        label: p.pathWithNamespace,
      }))}
    />
  );
}
