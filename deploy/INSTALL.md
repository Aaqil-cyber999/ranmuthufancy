# QuickBill POS - Production Installation Guide

This document explains how to transfer QuickBill POS to the client's Windows PC
using a USB drive and install it so it starts automatically after Windows boots.

The database stays **Supabase PostgreSQL**. There is **no local database** and
**no Docker**. The backend runs under **PM2** and serves the built frontend.

## Architecture (final)

```
Client Windows PC
       |
       v
QuickBill POS (browser, http://localhost:5000)
       |
       v
Node.js / Express backend  (PM2 process: pos-backend)
       |
       v
Prisma
       |
       v
SUPABASE POSTGRESQL
```

## 1. Build the package (development machine)

On the machine where the source code lives:

```bat
cd <repo>\deploy
build-package.bat
```

This creates `QuickBill-Production\` containing:

```
QuickBill-Production/
+-- install.bat
+-- setup-env.ps1
+-- INSTALL.md
+-- client/
|   +-- dist/            (production frontend build)
+-- server/
    +-- dist/            (compiled backend)
    +-- package.json
    +-- package-lock.json
    +-- ecosystem.config.js
    +-- .env.example
    +-- prisma/schema.prisma
```

`server\.env` is intentionally **not** included - it is created on the client
PC during installation with fresh random secrets, so nothing sensitive is ever
stored on the USB.

## 2. Copy to the USB and install on the client PC

1. Copy the `QuickBill-Production` folder to a USB drive.
2. On the client Windows PC:
   - Install **Node.js LTS** from https://nodejs.org if not already installed.
   - Open the USB drive and run **`install.bat`**.
3. When prompted, paste the Supabase `DATABASE_URL` (the connection string is
   masked while typing; it is written only to `server\.env` on the PC).
4. The installer will:
   - install PM2 (if missing),
   - copy the application to `C:\QuickBillPOS` (override: `install.bat <dir>`),
   - run `npm install --omit=dev`,
   - generate strong random `JWT_SECRET` / `JWT_REFRESH_SECRET` on the PC,
   - start the backend with PM2 as `pos-backend`,
   - register auto-start after Windows boots,
   - verify the backend health endpoint and the Supabase connection.

> Non-interactive variant:
> `install.bat C:\QuickBillPOS "postgresql://postgres....supabase.com/..."`

## 3. Verify

```bat
pm2 status
pm2 logs pos-backend
```

Expected: `pos-backend` is `online` and stays online (no crash loop, no
`EADDRINUSE`, no `CORS_ORIGINS` errors, no database connection failures).

Open a browser: **http://localhost:5000**

## 4. After verification

The USB drive can be removed and wiped. The application runs permanently from
`C:\QuickBillPOS`. Restarting Windows starts the backend automatically via the
Startup-folder entry (`QuickBill-PM2.vbs`, which runs `pm2 resurrect`).

## Useful commands

| Action                | Command                                   |
|-----------------------|-------------------------------------------|
| Status                | `pm2 status`                              |
| Logs                  | `pm2 logs pos-backend`                    |
| Restart               | `pm2 restart pos-backend`                 |
| Stop                  | `pm2 stop pos-backend`                    |
| Auto-start re-save    | `pm2 save`                                |
| First admin account   | register on the login page; an admin must approve the account, or create users from the Users screen. |

## Security notes

- The old published JWT secrets are **rotated**. The backend refuses to start
  in production if `JWT_SECRET` / `JWT_REFRESH_SECRET` are missing, weak, or the
  old published values.
- The frontend contains **no** database credentials. The browser only talks to
  the backend (`/api`).
- The seed script **refuses** to run in production and rejects known-default
  passwords; production accounts are created manually.
- Floating-point money is a documented future improvement - no schema change
  was made during deployment.
