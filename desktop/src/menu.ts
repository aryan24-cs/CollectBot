import { log } from "./diagnostics"
import { Menu, MenuItemConstructorOptions, app, BrowserWindow, shell, dialog } from "electron"
import {
  checkForUpdatesManually,
  getUpdateChannel,
  setUpdateChannel,
  UpdateChannel,
} from "./updater"

function buildMenu(mainWindow: BrowserWindow, isDev: boolean): Menu {
  const currentChannel = getUpdateChannel() // rebuild on demand

  const template: MenuItemConstructorOptions[] = [
    {
      label: "&File",
      submenu: [
        {
          label: "E&xit",
          accelerator: "Alt+F4",
          click: () => {
            app.quit()
          },
        },
      ],
    },
    {
      label: "&Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "&View",
      submenu: [
        {
          label: "&Reload",
          accelerator: "Ctrl+R",
          click: () => {
            mainWindow.webContents.reload()
          },
        },
        ...(isDev
          ? [
              {
                label: "Force Reload",
                accelerator: "Ctrl+Shift+R",
                click: () => {
                  mainWindow.webContents.reloadIgnoringCache()
                },
              },
              {
                label: "Toggle Developer Tools",
                accelerator: "Ctrl+Shift+I",
                click: () => {
                  mainWindow.webContents.toggleDevTools()
                },
              },
              { type: "separator" as const },
            ]
          : []),
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "&History",
      submenu: [
        {
          label: "&Back",
          accelerator: "Alt+Left",
          click: () => {
            if (mainWindow.webContents.navigationHistory.canGoBack()) {
              mainWindow.webContents.navigationHistory.goBack()
            }
          },
        },
        {
          label: "&Forward",
          accelerator: "Alt+Right",
          click: () => {
            if (mainWindow.webContents.navigationHistory.canGoForward()) {
              mainWindow.webContents.navigationHistory.goForward()
            }
          },
        },
      ],
    },
    {
      label: "&Help",
      submenu: [
        {
          label: "Check for &Updates...",
          click: () => {
            checkForUpdatesManually(mainWindow)
          },
        },
        {
          label: "Update &Channel",
          submenu: [
            {
              label: "Stable",
              type: "radio",
              checked: currentChannel === "stable",
              click: () => {
                if (currentChannel !== "stable") {
                  dialog
                    .showMessageBox(mainWindow, {
                      type: "question",
                      title: "Switch to Stable Channel",
                      message: "Switch to Stable Release Channel?",
                      detail:
                        "You will receive only officially validated production releases.",
                      buttons: ["Switch to Stable", "Cancel"],
                      defaultId: 0,
                      cancelId: 1,
                    })
                    .then((res) => {
                      if (res.response === 0) {
                        setUpdateChannel("stable")
                        checkForUpdatesManually(mainWindow)
                      }
                    }).catch(error => log("channel-dialog", error))
                }
              },
            },
            {
              label: "Beta (Prerelease)",
              type: "radio",
              checked: currentChannel === "beta",
              click: () => {
                if (currentChannel !== "beta") {
                  dialog
                    .showMessageBox(mainWindow, {
                      type: "warning",
                      title: "Switch to Beta Channel",
                      message: "Switch to Beta Release Channel?",
                      detail:
                        "You will receive prerelease updates with early features. Beta builds may contain bugs. Do you wish to continue?",
                      buttons: ["Switch to Beta", "Cancel"],
                      defaultId: 0,
                      cancelId: 1,
                    })
                    .then((res) => {
                      if (res.response === 0) {
                        setUpdateChannel("beta")
                        checkForUpdatesManually(mainWindow)
                      }
                    }).catch(error => log("channel-dialog", error))
                }
              },
            },
          ],
        },
        { type: "separator" },
        {
          label: "CollectBot &Website",
          click: () => {
            shell.openExternal("https://collectbot.in").catch(error => log("external", error))
          },
        },
        {
          label: "Contact &Support",
          click: () => {
            shell.openExternal("mailto:support@collectbot.in").catch(error => log("external", error))
          },
        },
        { type: "separator" },
        {
          label: "&About CollectBot",
          click: () => {
            dialog.showMessageBoxSync(mainWindow, {
              type: "info",
              title: "About CollectBot",
              message: "CollectBot Desktop",
              detail: `Version: ${app.getVersion()}\nChannel: ${getUpdateChannel().toUpperCase()}\nOne Business OS — Finance • Sales • Marketing\nCopyright © 2026 CollectBot Technologies`,
              buttons: ["OK"],
            })
          },
        },
      ],
    },
  ]

  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(null)
  mainWindow.removeMenu()
  return menu
}

export function createAppMenu(win: BrowserWindow, isDev: boolean) {
  win.webContents.on("before-input-event", (event, key) => {
    if (key.type !== "keyDown") return
    const wc = win.webContents
    const history = wc.navigationHistory
    const k = key.key.toLowerCase()
    if (key.alt && k === "arrowleft" && history.canGoBack()) history.goBack()
    else if (key.alt && k === "arrowright" && history.canGoForward()) history.goForward()
    else if (key.shift && k === "f10") buildMenu(win, isDev).popup({ window: win })
    else if (k === "f11") win.setFullScreen(!win.isFullScreen())
    else if (key.control && k === "r") key.shift ? wc.reloadIgnoringCache() : wc.reload()
    else if (isDev && key.control && key.shift && k === "i") wc.toggleDevTools()
    else if (key.control && ["0", "-", "+", "="].includes(k)) {
      wc.setZoomLevel(k === "0" ? 0 : Math.max(-3, Math.min(5, wc.getZoomLevel() + (k === "-" ? -1 : 1))))
    } else return // Chromium handles native text editing shortcuts.
    event.preventDefault()
  })
}
