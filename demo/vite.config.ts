import path from "node:path";
import { defineConfig } from "vite";

const rootDir = path.resolve(__dirname, "..");

export default defineConfig({
  root: path.resolve(__dirname),
  base: "./",
  publicDir: path.resolve(rootDir, "public"),
  css: {
    postcss: rootDir,
  },
  resolve: {
    alias: [
      { find: /^next\/link$/, replacement: path.resolve(__dirname, "shims/next-link.tsx") },
      {
        find: /^next\/navigation$/,
        replacement: path.resolve(__dirname, "shims/next-navigation.ts"),
      },
      { find: "@", replacement: path.resolve(rootDir, "src") },
    ],
  },
  build: {
    outDir: path.resolve(rootDir, "demo-dist"),
    emptyOutDir: true,
  },
});
