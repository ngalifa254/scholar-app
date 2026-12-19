# Desktop builds

The Electron app is a hardened browser window that opens the hosted Student
Center on Firebase App Hosting:

`https://student-center--wahome-foundation.europe-west4.hosted.app`

The URL is set by `defaultUrl` in `main.cjs` and can be overridden with
`SCHOLAR_APP_URL`. The window refuses to navigate anywhere outside that origin.
All server credentials stay on the server — the desktop package contains only
the window shell.

`electron/` is a pnpm workspace package, so one `pnpm install` at the repository
root installs both the web app and the desktop dependencies.

For local development, start Next.js in one terminal and point Electron at it
from another PowerShell terminal:

```powershell
$env:SCHOLAR_APP_URL = "http://localhost:3000"
pnpm desktop
```

Build an installer on the matching operating system:

```powershell
pnpm desktop:win
```

On macOS, run:

```sh
pnpm desktop:mac
```

Installers are written to `release/`. The macOS build is universal for Intel
and Apple Silicon.

The shell has no runtime dependencies — `main.cjs` requires only `electron` and
`node:path` — so `build.files` packages just `main.cjs`, `package.json` and
`assets/`, and excludes `node_modules` outright. Without that exclusion
electron-builder walks up to the pnpm workspace root and packages the whole web
app (next, sharp, @img/*), which bloats the Windows installer and makes the
macOS universal merge fail on duplicate `.node` binaries. `npmRebuild` is off
for the same reason: there is nothing native to rebuild.

Icons live in `assets/`: `wahome.ico` for Windows and a 1024x1024
`icon.png` for macOS, which electron-builder converts to `.icns`.

Signing and notarization credentials are not configured, so these are
development builds until the organization adds its distribution credentials.
