import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    ".playwright-cli/**",
    "out/**",
    "demo-dist/**",
    "private-docs/**",
    "build/**",
    "next-env.d.ts",
    "docs/**",
    "drizzle/**",
    "mcp-app/**",
  ]),
]);

export default eslintConfig;
