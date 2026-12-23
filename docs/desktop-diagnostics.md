# Windows startup investigation | 0.1.2-beta.1

## Finding

The reported “Window initialization failed” exception could not be reproduced on the installed baseline. The prior installation identified itself as 0.1.1-beta.1. Both the prior installed ASAR and the unpacked bundle already contained a later window factory without that literal. In the available minified bundle, line 71 near column 4790 is around asset/preload diagnostics and column 5704 is near subsequent lifecycle/financial guard wiring. Those offsets are build-specific. Neither establishes which statement threw in the earlier binary. Recover the exact failing installer, matching bundle/source map, timestamp and cause chain to close diagnosis. The old shortcut already produced a responsive window on this machine.

A main process retaining a single-instance lock after a rejected startup Promise can stay alive without a usable window. This fits the symptom. There was insufficient evidence to establish that sequence or identify an original cache, GPU, icon or preload error. No routine cache or profile deletion was performed. Do not disable the sandbox, web security, GPU or caches to hide initialization problems.

## Corrections and diagnostics

- desktop/src/main.ts owns the lock, routes subsequent launches to the existing window, handles early deep links and brings minimized windows forward. Startup and fatal failures have explicit logging and shutdown paths. Visibility and network completion are separate events. Navigation has a bounded offline fallback. Updater startup is isolated.
- The build bundles main and preload, checks the preload digest and ships local fallback assets. The persistent partition is retained. The menu is removed. Keyboard handling and context actions live in desktop/src/menu.ts. File IPC uses scoped grants. Review desktop/src/security.ts before adding any new protocol or external destination.
- Open `%APPDATA%\CollectBot\logs\desktop.log` in the current user's roaming profile. On this account the path is `C:\Users\Aryan\AppData\Roaming\CollectBot\logs\desktop.log`. Entries are JSON lines with UTC time, elapsed milliseconds, stage and sanitized detail. Rotation after 1 MiB keeps desktop.log.1. An unwritable log falls back to console output. Error stacks and immediate causes are filtered for URLs, credential labels and long tokens. Treat all logs as private and review excerpts manually.
- Collect version, Windows build, timestamp, last stage, lock result, asset validation, window visibility, renderer, authentication and update events. If no window appears, launch the shortcut once to refocus, then check Task Manager and Windows Application events. Check the shortcut target, ASAR and installed version before reinstalling. For offline startup check DNS, proxy and HTTPS access, retry and compare network events. Never share callback links, session directories or credentials.

## Installed evidence

| Check | Observation |
|---|---|
| Platform and install | Windows NT 10.0.26200 x64, per-user NSIS silent upgrade. FileVersion 0.1.2-beta.1, numeric product version 0.1.2.0. App ID in.collectbot.desktop. |
| Launch | C:\Users\Aryan\Desktop\CollectBot.lnk resolved to C:\Users\Aryan\AppData\Local\Programs\CollectBot\CollectBot.exe. Shortcut produced a visible, responsive native window. Remote load completed at the configured hosted origin. |
| Lifecycle | Native menu handle zero. Maximized, restored, minimized and launched shortcut again. Secondary lock denied and existing window returned to foreground. Quit and reopen worked. |
| Offline | Per-process resolver override for collectbot.vercel.app produced offline-ready at 855 ms. No system-wide network changes. Updater error did not block launch. Successful live reconnection in the same session needs a separate check. |
| Identity | HKCU collectbot protocol command references installed executable and quoted URL argument. Installed and build ASAR SHA-256 both 1dbfd81804ba7c06406b5ec13b5b8231d47973340ca1ac7ddc02646874f89fe4. Nine entries including directories, package metadata, offline page, icon files, main and preload. |
| Resources | App PE machine 8664. NSIS setup and uninstaller wrappers 014c. Each inspected PE had seven icons and one group. ICO sizes 16, 24, 32, 48, 64, 128 and 256. Check shell cache appearance visually on another Windows profile. |
| Update | Package generated beta.yml with matching version, filename, size and SHA-512. Blockmap present. Missing feed produced updater-error without hanging. No published upgrade or signature test. |

Still test Windows 10, scaling, multiple monitors, taskbar and Start menu appearance, Alt and context shortcuts, sleep/resume, corrupt asset in a disposable copy, signed upgrade, protocol launch from a cold process, Google consent, session renewal, restart and logout. The installed app hosts https://collectbot.vercel.app. It cannot exercise the unpublished server changes by itself.
