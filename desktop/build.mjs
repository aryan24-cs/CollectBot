import * as esbuild from "esbuild"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { generateWindowsIcon } from "./generate-icon.mjs"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const isDev =
  process.env.NODE_ENV === "development" ||
  process.env.COLLECTBOT_DESKTOP_ENV === "development"

console.log(`[CollectBot Desktop] Building desktop layer (Mode: ${isDev ? "Development" : "Production"})...`)

try {
  // Ensure Windows multi-resolution icon is generated from source
  await generateWindowsIcon(false)

  const options = {
    bundle: true,
    platform: "node",
    target: "node20",
    format: "cjs",
    outdir: path.resolve(__dirname, "dist"),
    external: ["electron"],
    sourcemap: isDev ? "inline" : false,
    minify: !isDev,
    logLevel: "info",
  }
  await esbuild.build({ ...options, entryPoints: [path.join(__dirname, "src/preload.ts")] })
  const hash = createHash("sha256").update(readFileSync(path.join(options.outdir, "preload.js"))).digest("hex")
  await esbuild.build({ ...options, entryPoints: [path.join(__dirname, "src/main.ts")], define: { EXPECTED_PRELOAD_HASH: JSON.stringify(hash) } })

  console.log("[CollectBot Desktop] Build completed successfully: desktop/dist/")
} catch (err) {
  console.error("[CollectBot Desktop] Build failed:", err)
  process.exit(1)
}

