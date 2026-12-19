# Desktop builds

The Electron app is a hardened browser window that opens the hosted Student
Center. The URL is set by `defaultUrl` in `main.cjs` and can be overridden with
`SCHOLAR_APP_URL`; it currently still points at the old deployment and will be
changed to the Firebase App Hosting URL. All server credentials stay on the
server — the desktop package contains only the window shell.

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
and Apple Silicon. Signing and notarization credentials are not configured, so
these are development builds until the organization adds its distribution
credentials.
