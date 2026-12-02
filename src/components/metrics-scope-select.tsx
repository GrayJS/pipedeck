"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PdSelect, type SelectOption } from "@/components/ui/select";

export function MetricsScopeSelect({
  currentScopeValue,
  days,
  groups,
  projects,
}: {
  currentScopeValue: string;
  days: 7 | 30 | 90;
  groups: string[];
  projects: Array<{ projectId: number; name: string; pathWithNamespace: string }>;
}) {
  const router = useRouter();
  const t = useTranslations();

  const options: SelectOption[] = [
    {
      value: "all",
      label: t("metrics.allProjectsScope", { count: projects.length }),
      sublabel: t("metrics.scopeGroupHint"),
    },
    ...groups.map((g) => {
      const segments = g.split("/");
      const shortName = segments[segments.length - 1] || g;
      return {
        value: `group:${g}`,
        label: `${t("metrics.groupPrefix")} · ${shortName}`,
        sublabel: g,
      };
    }),
    ...projects.map((p) => {
      const segments = p.pathWithNamespace.split("/");
      const shortName = p.name || segments[segments.length - 1] || p.pathWithNamespace;
      const parentPath = segments.length > 1 ? segments.slice(0, -1).join("/") : undefined;
      return {
        value: `project:${p.projectId}`,
        label: shortName,
        sublabel: parentPath,
      };
    }),
  ];

  return (
    <PdSelect
      mono
      searchable
      menuAlign="right"
      className="w-full sm:w-72"
      ariaLabel={t("metrics.scopeLabel")}
      value={currentScopeValue}
      onChange={(val) => {
        if (val === "all") {
          router.push(`/metrics?days=${days}`);
        } else if (val.startsWith("group:")) {
          const groupPath = val.slice("group:".length);
          router.push(`/metrics?group=${encodeURIComponent(groupPath)}&days=${days}`);
        } else if (val.startsWith("project:")) {
          const pid = val.slice("project:".length);
          router.push(`/metrics?projectId=${pid}&days=${days}`);
        }
      }}
      options={options}
    />
  );
}
