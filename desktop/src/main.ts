import { app, BrowserWindow, session, Notification, dialog, screen, nativeImage, Menu } from "electron"
import path from "node:path"
import fs from "node:fs"
import { createHash } from "node:crypto"
import { configureSecurity, consumeAuthVerifier } from "./security"
import { createAppMenu } from "./menu"
import { initAutoUpdater, isCriticalFinancialRoute, getUpdateChannel } from "./updater"
import { log, clean } from "./diagnostics"

const isDev = !app.isPackaged && (process.env.NODE_ENV === "development" || process.env.COLLECTBOT_DESKTOP_ENV === "development")
const targetUrl = isDev ? process.env.DESKTOP_DEV_URL || "http://localhost:3000" : "https://collectbot.vercel.app"
const preload = path.join(__dirname, "preload.js")
const offline = path.join(__dirname, "../assets/offline.html")
let mainWindow: BrowserWindow | null = null
let persistentSession: Electron.Session
let pendingLink: string | undefined
let exiting = false
let updaterStarted = false

function fatal(error: unknown) {
  if (exiting) return
  exiting = true
  log("fatal", error)
  try {
    dialog.showErrorBox("CollectBot Initialization Failure",
      clean(error instanceof Error ? error.message : "Unexpected startup error") +
      "\nPlease relaunch CollectBot. If this continues, check %APPDATA%\\CollectBot\\logs\\desktop.log.")
  } finally {
    app.exit(1)
  }
}
process.on("unhandledRejection", fatal)
process.on("uncaughtException", fatal)

function boundsFile() {
  return path.join(app.getPath("userData"), "window.json")
}

function initialBounds() {
  const area = screen.getPrimaryDisplay().workArea
  try {
    if (fs.existsSync(boundsFile())) {
      const { x, y, width, height, maximized } = JSON.parse(fs.readFileSync(boundsFile(), "utf8"))
      if ([x, y, width, height].every(Number.isSafeInteger) && width >= 600 && height >= 400 &&
          screen.getAllDisplays().some(({ workArea: a }) => x >= a.x && y >= a.y &&
            x + width <= a.x + a.width && y + height <= a.y + a.height)) {
        return { x, y, width, height, maximized: maximized === true }
      }
    }
  } catch (error) { log("bounds-invalid", error) }
  return { width: Math.min(1366, area.width), height: Math.min(868, area.height), maximized: true }
}

async function handleDeepLink(raw: string) {
  try {
    const url = new URL(raw)
    if (url.protocol !== "collectbot:" || url.host !== "auth" || url.pathname !== "/callback" || url.username || url.password) return
    const ticket = url.searchParams.get("ticket") || ""
    const state = url.searchParams.get("state") || ""
    const verifier = /^[a-f0-9]{64}$/.test(ticket) && consumeAuthVerifier(state)
    if (!verifier) throw new Error("Sign-in request expired or unsolicited")
    const res = await fetch(targetUrl + "/api/auth/desktop/exchange", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, verifier }),
    })
    if (!res.ok) throw new Error("Ticket exchange returned " + res.status)
    const data = await res.json()
    const dest = new URL(data.destination || "/dashboard", targetUrl)
    if (dest.origin !== new URL(targetUrl).origin) throw new Error("Invalid sign-in destination")
    const cookies = data.cookies ?? [data.supabaseCookie]
    if (!Array.isArray(cookies) || !cookies.length || !cookies.every(c => c && /^sb-[\w-]+-auth-token(?:\.\d+)?$/.test(c.name) && typeof c.value === "string")) {
      throw new Error("Missing session cookies")
    }
    const jar = persistentSession.cookies
    const base = { url: targetUrl, path: "/", secure: !isDev, sameSite: "lax" as const, expirationDate: Math.floor(Date.now()/1000) + 2592000 }
    for (const c of await jar.get({ url: targetUrl })) {
      if (/^sb-[\w-]+-auth-token(?:\.\d+)?$/.test(c.name) || c.name === "cb_active_business_id") await jar.remove(targetUrl, c.name)
    }
    for (const c of cookies) await jar.set({ ...base, name: c.name, value: c.value, httpOnly: true })
    if (data.activeBusinessId) await jar.set({ ...base, name: "cb_active_business_id", value: data.activeBusinessId })
    await jar.flushStore()
    await mainWindow?.loadURL(dest.href)
    log("sign-in-complete")
  } catch (error) {
    log("sign-in-failed", error)
    if (mainWindow) await dialog.showMessageBox(mainWindow, { type: "warning", message: "Sign-in could not finish. Please try again from CollectBot." }).catch(err => log("dialog", err))
  }
}

function windowIcon() {
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, "../assets/icon.ico"))
    if (!icon.isEmpty()) return icon
    log("icon-unavailable")
  } catch (error) { log("icon-error", error) }
}

function createMainWindow() {
  const { maximized, ...bounds } = initialBounds()
  log("creating-window")
  const win = new BrowserWindow({
    ...bounds, minWidth: Math.min(bounds.width, 800), minHeight: Math.min(bounds.height, 540),
    show: false, autoHideMenuBar: true, backgroundColor: "#FAF8F5",
    title: "CollectBot — One Business OS", icon: windowIcon(),
    webPreferences: { preload, nodeIntegration: false, contextIsolation: true, sandbox: true,
      webSecurity: true, allowRunningInsecureContent: false, session: persistentSession },
  })
  mainWindow = win
  win.removeMenu()
  win.on("page-title-updated", event => event.preventDefault())
  win.webContents.on("preload-error", (_event, _file, error) => fatal(error))
  configureSecurity(win, targetUrl, isDev)
  createAppMenu(win, isDev)
  let closing = false
  let confirmed = false
  mainWindow.on("close", event => {
    const currentUrl = win.webContents.getURL()
    if (!confirmed && isCriticalFinancialRoute(currentUrl)) {
      event.preventDefault()
      if (closing) return
      closing = true
      dialog.showMessageBox(win, {
        type: "warning", title: "Unsaved Changes Warning", message: "Closing CollectBot may discard unsaved changes.",
        buttons: ["Close Anyway", "Keep Working"], defaultId: 1, cancelId: 1,
      }).then(({ response }) => {
        if (response === 0 && !win.isDestroyed()) { confirmed = true; win.close() }
      }).catch(error => log("close-dialog", error)).finally(() => { closing = false })
      return
    }
    try {
      fs.writeFileSync(boundsFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() }))
    } catch (error) { log("bounds-save", error) }
  })
  let recovering = false
  let timeout: NodeJS.Timeout | undefined
  function recover(error: unknown) {
    if (recovering || win.isDestroyed() || exiting) return
    recovering = true
    clearTimeout(timeout)
    log("offline", error)
    win.loadFile(offline).catch(fatal)
  }
  win.webContents.on("did-start-navigation", details => {
    if (!details.isMainFrame || details.isSameDocument || details.url.startsWith("file:")) return
    recovering = false
    clearTimeout(timeout)
    timeout = setTimeout(() => recover("navigation timeout"), 25000)
  })
  win.webContents.on("did-fail-load", (_event, code, description, _url, main) => {
    if (main && code !== -3) recover(code + " " + description)
  })
  win.webContents.on("render-process-gone", (_event, details) => {
    if (details.reason !== "clean-exit") {
      if (recovering) fatal(new Error("Offline renderer failed"))
      else recover(details.reason)
    }
  })
  win.webContents.on("did-finish-load", () => {
    clearTimeout(timeout)
    log(recovering ? "offline-ready" : "remote-ready")
  })
  win.on("closed", () => { clearTimeout(timeout); mainWindow = null })
  win.loadURL(targetUrl).catch(error => {
    if (error.code !== "ERR_ABORTED") recover(error)
  })
  if (maximized) win.maximize()
  win.show()
  log("visible", win.isVisible())
  if (!updaterStarted) {
    updaterStarted = true
    setImmediate(() => {
      try { initAutoUpdater(win, isDev) } catch (error) { log("updater-init", error) }
    })
  }
  return win
}

function activate(link?: string) {
  if (exiting) return
  if (!persistentSession) { pendingLink = link ?? pendingLink; return }
  const win = !mainWindow || mainWindow.isDestroyed() ? createMainWindow() : mainWindow
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  log("focused", win.isFocused())
  if (link) void handleDeepLink(link)
}

async function start() {
  app.name = "CollectBot"
  const profile = path.join(app.getPath("appData"), "CollectBot")
  fs.mkdirSync(profile, { recursive: true })
  app.setPath("userData", profile)
  app.setAppUserModelId("in.collectbot.desktop")
  log("start", [app.getVersion(), process.platform, process.arch, process.versions.electron].join(" "))
  const locked = app.requestSingleInstanceLock()
  log("lock", locked)
  if (!locked) { app.quit(); return }
  app.on("second-instance", (_event, args) => activate(args.find(arg => arg.startsWith("collectbot://"))))
  app.on("open-url", (event, url) => { event.preventDefault(); activate(url) })
  app.on("activate", () => activate())
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit() })
  app.on("will-quit", () => { exiting = true; log("quit") })
  await app.whenReady()
  log("ready", getUpdateChannel())
  Menu.setApplicationMenu(null)
  if (createHash("sha256").update(fs.readFileSync(preload)).digest("hex") !== EXPECTED_PRELOAD_HASH) {
    throw new Error("CollectBot preload integrity check failed. Reinstall the application.")
  }
  fs.accessSync(offline, fs.constants.R_OK)
  log("assets-verified")
  try {
    if (app.isPackaged && !app.setAsDefaultProtocolClient("collectbot")) log("protocol-registration-failed")
  } catch (error) { log("protocol-registration", error) }
  persistentSession = session.fromPartition("persist:collectbot", { cache: true })
  persistentSession.setUserAgent(persistentSession.getUserAgent() + " CollectBotDesktop/" + app.getVersion())
  persistentSession.on("will-download", (_event, item) => {
    item.once("done", (_e, state) => {
      if (state === "completed" && Notification.isSupported()) {
        new Notification({ title: "Download complete", body: path.basename(item.getSavePath()), icon: windowIcon() }).show()
      }
    })
  })
  activate(pendingLink ?? process.argv.find(arg => arg.startsWith("collectbot://")))
  pendingLink = undefined
}
declare const EXPECTED_PRELOAD_HASH: string
start().catch(fatal)
