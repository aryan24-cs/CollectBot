import { BrowserWindow, shell, ipcMain, app, dialog, Notification } from "electron"
import path from "node:path"
import fs from "node:fs/promises"
import crypto from "node:crypto"
import { pathToFileURL } from "node:url"
import { log } from "./diagnostics"
import { getUpdateStatus } from "./updater"

const ALLOWED_PROD_HOSTS = ["collectbot.vercel.app"]
const ALLOWED_DEV_HOSTS = ["localhost", "127.0.0.1"]

// External service domains authorized to open in the user's default OS browser
const APPROVED_EXTERNAL_HOST_PATTERNS = [
  /^(.*\.)?razorpay\.com$/,
  /^rzp\.io$/,
  /^(.*\.)?whatsapp\.com$/,
  /^wa\.me$/,
  /^(.*\.)?supabase\.co$/,
  /^(.*\.)?google\.com$/,
  /^(.*\.)?accounts\.google\.com$/,
]

// In-memory registry of active OAuth state nonces (5-minute TTL)
const pending = new Map<string, { verifier: string; expires: number }>()

export function consumeAuthVerifier(state: string) {
  const entry = pending.get(state)
  pending.delete(state)
  return entry && entry.expires > Date.now() ? entry.verifier : undefined
}

export function isAllowedHost(hostname: string, isDev: boolean): boolean {
  if (ALLOWED_PROD_HOSTS.includes(hostname)) return true
  if (isDev && ALLOWED_DEV_HOSTS.includes(hostname)) return true
  return false
}

export function isApprovedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol === "mailto:") return true
    if (parsed.username || parsed.password || parsed.port || parsed.protocol !== "https:") return false

    return APPROVED_EXTERNAL_HOST_PATTERNS.some((pattern) => pattern.test(parsed.hostname))
  } catch {
    return false
  }
}

export function configureSecurity(mainWindow: BrowserWindow, targetUrl: string, isDev: boolean): void {
  const allowedOrigin = new URL(targetUrl).origin

  const open = (url: string) => {
    if (isApprovedExternalUrl(url)) shell.openExternal(url).catch(error => log("external", error))
  }
  mainWindow.webContents.on("will-navigate", event => {
    if (new URL(event.url).origin !== allowedOrigin) {
      event.preventDefault()
      open(event.url)
    }
  })
  mainWindow.webContents.on("will-redirect", event => {
    if (event.isMainFrame && new URL(event.url).origin !== allowedOrigin) event.preventDefault()
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (new URL(url).origin === allowedOrigin) {
      mainWindow.loadURL(url).catch(error => log("navigation", error))
    } else open(url)
    return { action: "deny" }
  })

  // 3. Disable DevTools Shortcuts in Production
  if (!isDev) {
    mainWindow.webContents.on("before-input-event", (event, input) => {
      const isDevToolsKey =
        (input.control && input.shift && input.key.toLowerCase() === "i") ||
        input.key === "F12"
      if (isDevToolsKey) {
        event.preventDefault()
      }
    })
  }

  // 4. Secure IPC Handlers with Origin Verification
  setupIpcHandlers(allowedOrigin, mainWindow)
}

function setupIpcHandlers(allowedOrigin: string, mainWindow: BrowserWindow) {
  let approvedPath: string | null = null
  mainWindow.webContents.on("did-start-navigation", event => {
    if (event.isMainFrame && !event.isSameDocument) approvedPath = null
  })
  function verifySender(event: Electron.IpcMainInvokeEvent, allowRetry = false) {
    const frame = event.senderFrame
    if (!frame || event.sender !== mainWindow.webContents || frame !== event.sender.mainFrame) throw new Error("Invalid IPC frame")
    if (allowRetry && frame.url === pathToFileURL(path.join(__dirname, "../assets/offline.html")).href) return
    if (new URL(frame.url).origin !== allowedOrigin) throw new Error("Invalid IPC origin")
  }
  // Clear any existing handlers to prevent duplicate registration
  const handlers = [
    "desktop:get-version",
    "desktop:reload",
    "desktop:open-external",
    "desktop:start-google-auth",
    "desktop:logout",
    "desktop:notify",
    "desktop:save-file-dialog",
    "desktop:save-file-content",
    "desktop:open-file-dialog",
    "desktop:get-update-status",
  ]
  handlers.forEach((h) => ipcMain.removeHandler(h))

  ipcMain.handle("desktop:get-version", (event) => {
    verifySender(event)
    return app.getVersion()
  })

  ipcMain.handle("desktop:get-update-status", (event) => {
    verifySender(event)
    return getUpdateStatus()
  })

  ipcMain.handle("desktop:reload", (event) => {
    verifySender(event, true)
    return mainWindow.loadURL(allowedOrigin).catch(error => log("retry", error))
  })

  ipcMain.handle("desktop:logout", async (event) => {
    verifySender(event)
    try {
      await mainWindow.webContents.session.clearStorageData({
        storages: ["cookies", "localstorage"],
      })
      console.log("[DesktopAuth] Desktop session storage cleared successfully on logout.")
      return true
    } catch (err) {
      log("ipc-failure", err)
      return false
    }
  })

  ipcMain.handle("desktop:open-external", async (event, targetUrl: string) => {
    verifySender(event)

    if (typeof targetUrl !== "string") {
      throw new Error("Invalid URL parameter")
    }

    try {
      if (!isApprovedExternalUrl(targetUrl)) {
        throw new Error("Disallowed protocol")
      }
      await shell.openExternal(targetUrl)
      return true
    } catch (err) {
      log("ipc-failure", err)
      return false
    }
  })

  // ─────────────────────────────────────────────────────────────
  // Google OAuth Desktop Trigger
  // ─────────────────────────────────────────────────────────────
  ipcMain.handle("desktop:start-google-auth", async (event) => {
    verifySender(event)

    try {
      // Generate 256-bit cryptographic state nonce
      const verifier = crypto.randomBytes(32).toString("hex")
      const stateNonce = crypto.createHash("sha256").update(verifier).digest("hex")
      pending.clear()
      pending.set(stateNonce, { verifier, expires: Date.now() + 300000 })

      const authUrl = `${allowedOrigin}/api/auth/desktop/login?state=${encodeURIComponent(stateNonce)}`
      log("oauth-start")

      await shell.openExternal(authUrl)
      return true
    } catch (err) {
      log("ipc-failure", err)
      return false
    }
  })

  // ─────────────────────────────────────────────────────────────
  // Native Desktop Notifications
  // ─────────────────────────────────────────────────────────────
  ipcMain.handle("desktop:notify", (event, options: { title: string; body: string; silent?: boolean }) => {
    verifySender(event)

    if (!Notification.isSupported()) {
      return false
    }

    // Sanitize title and body
    const cleanTitle = (options.title || "CollectBot").replace(/<[^>]*>?/gm, "").substring(0, 100)
    const cleanBody = (options.body || "").replace(/<[^>]*>?/gm, "").substring(0, 250)

    const iconPath = path.join(__dirname, "../assets/icon.ico")
    const notification = new Notification({
      title: cleanTitle,
      body: cleanBody,
      icon: iconPath,
      silent: !!options.silent,
    })

    notification.on("click", () => {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    })

    notification.show()
    return true
  })

  // ─────────────────────────────────────────────────────────────
  // Native File Operations
  // ─────────────────────────────────────────────────────────────
  ipcMain.handle("desktop:save-file-dialog", async (event, args: { defaultName?: string; filters?: Electron.FileFilter[] }) => {
    verifySender(event)

    const safeDefault = path.basename(args.defaultName || "document.pdf").replace(/[^a-zA-Z0-9._-]/g, "_")
    const result = await dialog.showSaveDialog(mainWindow, {
      title: "Save Document",
      defaultPath: safeDefault,
      filters: args.filters || [{ name: "All Files", extensions: ["*"] }],
    })

    if (result.canceled || !result.filePath) {
      return null
    }

    verifySender(event)
    approvedPath = result.filePath
    return result.filePath
  })

  ipcMain.handle("desktop:save-file-content", async (event, args: { filePath: string; buffer: ArrayBuffer }) => {
    verifySender(event)

    if (!args.filePath || typeof args.filePath !== "string") {
      throw new Error("Invalid file path")
    }

    if (args.filePath !== approvedPath) throw new Error("Save location not approved")
    approvedPath = null
    if (!(args.buffer instanceof ArrayBuffer) || args.buffer.byteLength > 50 * 1024 * 1024) throw new Error("Invalid file content")
    // 1. Prevent path traversal
    if (args.filePath.includes("..")) {
      throw new Error("Security Violation: Path traversal detected")
    }
    const normalized = path.normalize(args.filePath)
    if (normalized.includes("..")) {
      throw new Error("Security Violation: Path traversal detected")
    }

    // 2. Enforce absolute path
    if (!path.isAbsolute(normalized)) {
      throw new Error("Security Violation: Save path must be an absolute path")
    }

    // 3. Allowed document extension whitelist (prevents saving executables/scripts)
    const ext = path.extname(normalized).toLowerCase().replace(".", "")
    const allowedExtensions = ["pdf", "csv", "xml", "json", "xlsx", "png", "jpg", "jpeg", "txt"]
    if (!allowedExtensions.includes(ext)) {
      throw new Error(`Security Violation: Disallowed file extension (.${ext})`)
    }

    // 4. Disallow overwriting symbolic links
    try {
      const lstat = await fs.lstat(normalized)
      if (lstat.isSymbolicLink()) {
        throw new Error("Security Violation: Disallowed write to symbolic link target")
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err
    }

    // 5. Payload size cap (50MB)
    const nodeBuffer = Buffer.from(args.buffer)
    if (nodeBuffer.length > 50 * 1024 * 1024) {
      throw new Error("Security Violation: File size exceeds 50MB maximum limit")
    }

    await fs.writeFile(normalized, nodeBuffer)
    return true
  })

  ipcMain.handle("desktop:open-file-dialog", async (event, args: { filters?: Electron.FileFilter[] }) => {
    verifySender(event)

    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Select File to Upload",
      properties: ["openFile"],
      filters: args.filters || [{ name: "Supported Files", extensions: ["png", "jpg", "jpeg", "pdf", "csv"] }],
    })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    const chosenPath = result.filePaths[0]

    // Check for symbolic link
    const lstat = await fs.lstat(chosenPath)
    if (lstat.isSymbolicLink()) {
      throw new Error("Security Violation: Disallowed reading from symbolic link target")
    }

    const stat = await fs.stat(chosenPath)

    // Max 10MB limit
    if (stat.size > 10 * 1024 * 1024) {
      throw new Error("File too large. Maximum allowed size is 10MB.")
    }

    const fileBuffer = await fs.readFile(chosenPath)
    return {
      filePath: chosenPath,
      fileName: path.basename(chosenPath),
      fileData: fileBuffer.buffer.slice(fileBuffer.byteOffset, fileBuffer.byteOffset + fileBuffer.byteLength),
    }
  })
}
