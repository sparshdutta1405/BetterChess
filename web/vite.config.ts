import { existsSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Open the site in Brave (instead of the editor's built-in preview) when running `npm run dev` / `npm run preview`.
// Vite reads the BROWSER variable; an explicitly set BROWSER still wins. Falls back to the default browser.
function findBrave(): string | undefined {
  const candidates = [
    process.env.ProgramFiles && join(process.env.ProgramFiles, "BraveSoftware/Brave-Browser/Application/brave.exe"),
    process.env["ProgramFiles(x86)"] && join(process.env["ProgramFiles(x86)"], "BraveSoftware/Brave-Browser/Application/brave.exe"),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "BraveSoftware/Brave-Browser/Application/brave.exe"),
    "/Applications/Brave Browser.app",
    "/usr/bin/brave-browser",
    "/usr/bin/brave",
  ];
  return candidates.find((p): p is string => !!p && existsSync(p));
}
if (!process.env.BROWSER) {
  const brave = findBrave();
  if (brave) process.env.BROWSER = process.platform === "darwin" ? "Brave Browser" : brave;
}

// The production build is ONE self-contained index.html (JS, CSS and piece images inlined),
// so the game runs by simply opening dist/index.html - no server or backend needed.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: "./",
  server: {
    open: true, // launch the browser automatically
    fs: { allow: [".."] }, // piece images live in ../Assests (shared with the desktop game)
  },
  preview: {
    open: true,
  },
  build: {
    assetsInlineLimit: 100_000_000,
  },
});
