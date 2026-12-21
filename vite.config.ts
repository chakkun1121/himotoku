import { defineConfig } from "vite";
// @ts-expect-error type error without @types/node package
import process from "node:process";
// @ts-expect-error Vite runs the config in Node without @types/node
import { execFileSync } from "node:child_process";
import build from "./public/version.json";
import { betaLabel } from "./scripts/build-label";

function versionLabel() {
  if (build.channel === "stable") return "v" + build.version
  if (build.channel === "beta") {
    let commit = process.env.GITHUB_SHA
    if (!commit) {
      try {
        commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim()
      } catch {
        // Source archives may not contain a Git checkout.
      }
    }
    return betaLabel(build.version, commit)
  }
  if (process.env.HIMOTOKU_DEV_VERSION) return "開発版 v" + process.env.HIMOTOKU_DEV_VERSION
  try {
    return "開発版 " + execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim()
  } catch {
    return "開発版"
  }
}

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  base: "./",
  worker: { format: "es" },
  define: { "import.meta.env.HIMOTOKU_PLATFORM": JSON.stringify(process.env.TAURI_ENV_PLATFORM ?? ""), "import.meta.env.HIMOTOKU_LINUX": process.env.TAURI_ENV_PLATFORM === "linux", "import.meta.env.HIMOTOKU_VERSION": JSON.stringify(versionLabel()) },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
