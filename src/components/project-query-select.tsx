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
      searchable
      menuAlign="right"
      className="w-full sm:w-64"
      ariaLabel="Project"
      value={String(currentProjectId)}
      onChange={(val) => {
        const suffix = extraQuery ? `&${extraQuery}` : "";
        router.push(`${basePath}?projectId=${val}${suffix}`);
      }}
      options={options.map((p) => {
        const segments = p.pathWithNamespace.split("/");
        const shortName = segments[segments.length - 1] || p.pathWithNamespace;
        const parentPath = segments.length > 1 ? segments.slice(0, -1).join("/") : undefined;
        return {
          value: String(p.projectId),
          label: shortName,
          sublabel: parentPath,
        };
      })}
    />
  );
}
