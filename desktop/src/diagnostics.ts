import { app } from "electron"
import fs from "node:fs"
import path from "node:path"

const started = performance.now()

export function clean(value: string) {
  return value.replace(/(?:https?|collectbot):\/\/\S+/gi, "[url]")
    .replace(/(?:bearer|ticket|state|cookie|password|token|secret|key|authorization)[\s"':=]+[^\n]*/gi, "[redacted]")
    .replace(/[A-Za-z0-9_+/=-]{32,}/g, "[redacted]").slice(0, 2400)
}

export function log(stage: string, detail?: unknown) {
  const message = detail instanceof Error
    ? [detail.stack || detail.message, detail.cause instanceof Error ? detail.cause.stack : ""].join("\n")
    : String(detail ?? "")
  const entry = JSON.stringify({ time: new Date().toISOString(), ms: Math.round(performance.now() - started), stage, detail: clean(message) })
  try {
    const dir = path.join(app.getPath("userData"), "logs")
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, "desktop.log")
    if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, file + ".1")
    fs.appendFileSync(file, entry + "\n")
  } catch {
    console.warn(entry)
  }
}
