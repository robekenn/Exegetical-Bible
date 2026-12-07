# Capacitor architecture audit

Audited December 5, 2026 against main `b9236e36b1d0311963b9bb740b83d7addfba2fed`.

## Finding and decision

The repository is **not currently a Next.js/React app**, despite that assumption in earlier planning. It is a static HTML/CSS/ES-module reader, built with esbuild and hosted alongside Vercel functions. There is no Next.js SSR pipeline to export. The existing interface can be reused; changing frameworks is unnecessary for the Capacitor foundation.

Use bundled web assets in the eventual native application and keep Vercel/Supabase as the backend. Capacitor can consume a separate directory containing `index.html` and a head element. Its remote `server.url` option is documented for development, not as a production packaging strategy. This PR therefore builds only an explicitly labelled **development bridge shell**, not an apparently working reader that silently loses account/server functionality.

`mobile/` is a separate npm package with its own lockfile, pinned Capacitor 8.6.3 tooling and `www/` output. This maintains Node 22 compatibility with the existing website and CI; npm's newer Capacitor 9 line requires Node 24. Native SDK migrations should be a separate decision, not an implicit website engine upgrade. The identifier `app.exegetical.bible` is provisional: confirm store ownership and bundle/package naming before generating native projects or signing builds.

## Current architecture and native implications

| Area | Repository evidence | Native integration work |
| --- | --- | --- |
| Build and entry | `scripts/build.mjs` copies assets to `dist/`; `reader-entry.js` loads `app.js` and handles recovery routing | Add a native build target that shares source/assets but writes only `mobile/www/`. Keep website output and commands independent. Never package `api/`, database scripts, server environment variables or keys. |
| Scripture and study data | `app.js` centralizes chapter/resource access through `api(path)` and `/api/bible`; verse search also calls the proxy | Add explicit web/native API URL resolution, preserving the restricted proxy. Do not send provider secrets or bypass licensing/security controls by calling providers directly. Preserve requests, cancellation, attribution and rate limits. |
| Backend endpoints | `api/config.js`, `api/bible.js`, `api/account.js`, `api/admin.js`, `api/feedback.js` execute on Vercel; `api/account.js` checks Origin against Host | Local `capacitor://localhost` / Android localhost requests are cross-origin. Audit every endpoint's preflight, Origin, authentication and rate controls. Permit only specific approved native origins where necessary. Do not globally enable wildcard CORS or remove CSRF checks. No server changes in this PR. |
| Configuration | Reader, account, theme, feedback, admin and recovery code independently fetch `/api/config` | Centralize transport/config access before embedding the reader; return only deliberately public configuration, as the current endpoint does. The native package has no embedded config or credentials. |
| Supabase sessions | `account.js` uses `createBrowserClient`, document cookies, implicit flow, persistent sessions, epoch fencing and explicit sign-out cleanup | Preserve the browser session path. Design a separate native PKCE client, secure storage adapter, refresh/resume behavior and account cache isolation. The current cookie/implicit client cannot simply be reused as native secure storage. Validate revoked sessions and sign-out on both clients. |
| Google/email/recovery | `google-auth.js` redirects to `location.origin + /auth/callback`; `reader-entry.js` redirects recovery hashes to `/reset-password/`; recovery page has its own client | Use the system authentication browser and a validated return link, PKCE exchange and listener lifecycle; do not run Google login inside an embedded WebView. Configure redirects/app links only after review. Test cold/warm launch, cancel, expired code, duplicate callback, signup confirmation and password reset. Never log tokens or callback parameters. |
| Links and navigation | Bible state uses book/chapter/verse/translation query params; `community-plans.js` and `messaging.js` build invitations from `location.origin`; legal links use root paths and external `_blank` links | Separate public share origin from local app origin. Add allowlisted inbound reference/invitation parsing, system-browser external links, legal/internal routes and Android back behavior. Reject unknown hosts and unsafe URLs. Verify admin portal behavior separately. |
| Notes and preferences | `account.js`, `plan-store.js`, `preference-sync.js` isolate guest/account caches, preserve drafts, track revisions and conflicts | Reuse sync semantics and owner-only RLS. Native WebView storage is separate from browser storage; do not promise automatic guest-cache migration. Test background/foreground, process termination, storage failure and account switching without losing unsynced writing. |
| Phone/tablet layout | `mobile.js`, `style.css`, `messaging.css`, `plans.css` use responsive breakpoints; desktop navigation starts at 761px; safe-area rules already exist | Keep phone layout and desktop-style tablet workspace. Verify 768/820px tablet portrait widths as well as landscape; desktop minimum columns can squeeze smaller tablets. Test split view, on-screen keyboard, modal/composer scrolling and touch resize handles. No layout rewrite here. |
| Browser assumptions | File inputs/downloads, clipboard, vibration, history/URL changes and event listeners occur across reader, notebook and messaging | Add explicit capability adapters with browser fallbacks; verify camera/photo upload and export/share on devices rather than assuming browser behavior. Native haptics and push remain later work. |
| Headers and analytics | `vercel.json` supplies CSP/security headers; `telemetry.js` initializes Vercel analytics conditionally | Vercel headers do not protect bundled local assets. Native builds need a reviewed local CSP, navigation allowlist and separate telemetry/privacy decision. The foundation shell has restrictive local CSP and makes no network requests. |
| Operations and licensing | `scripts/migrate.mjs` provisions server schemas; `data/`, `lib/` and proxy logic include licensed resources | Database provisioning remains server-side. Preserve translation/commentary attribution and permissions. Do not prebundle remote Scripture/commentaries or enable offline caches as part of packaging. |

## What this PR changes

Adds the isolated package, local bridge-check shell, reproducible build and automated boundary checks. Adds this audit, the agreed phased roadmap and local setup instructions. The website application code, root dependency lock, Supabase schema, auth settings and hosted endpoints are untouched. The changelog records groundwork, not availability of a finished native reader.

The first branch commit includes a Vercel `git.deploymentEnabled` rule disabling deployment for `feature/capacitor-foundation`, so opening the PR should not create a preview deployment. Main and other branch rules remain unchanged. No deployment CLI or store distribution is part of the workflow.

## Phase 2 acceptance matrix

| Test | iPhone / Android phone | iPad / Android tablet | Website |
| --- | --- | --- | --- |
| Read, search, commentary, interlinear, compare, attribution | Existing mobile experience | Desktop-style workspace with touch | Existing behavior preserved |
| Notes/highlights, private/public plan reflections, conflicting edits | Foreground/background and restart recovery | Same plus rotation/split view | Same account isolation and sync |
| Google/email login, signup confirmation, recovery, sign-out | System browser, PKCE, secure return, cancel/revoke | Cold and warm launch | Cookie path unchanged |
| Invitation/reference links, external links, back navigation | Validated destinations and safe routing | Same | Public links still work |
| Composer, notebook, photo upload, export | Keyboard/safe-area accessibility | Portrait/landscape and touch targets | Existing controls intact |
| No connection / backend failure | Honest retry state; keep drafts | Same | No new offline claims |

Actual iOS/Android builds and device testing are pending native toolchains and phase 2 integration. Passing a web build or `cap doctor` does not establish device readiness or store approval.

## References checked

- [Capacitor installation requirements](https://capacitorjs.com/docs/v8/getting-started)
- [Capacitor configuration and server options](https://capacitorjs.com/docs/v8/config)
- [Native development environment](https://capacitorjs.com/docs/v8/getting-started/environment-setup)
- [Vercel branch deployment controls](https://vercel.com/docs/project-configuration/git-configuration)
- npm package metadata for `@capacitor/cli` (9.1.0 requires Node 24) and pinned 8.6.3 packages (Node 22-compatible).

## Phase 2a implementation follow-up

The `feature/capacitor-reader` PR bundles the shared website `dist/` into the separate native `www/`, replacing only the packaged entry document with a native bootstrap and local CSP. It does not change website runtime source. Native bootstrap intercepts only local public reader API GETs and calls the fixed HTTPS proxy through CapacitorHttp, with redirects disabled and no forwarded credentials. Config responses are reconstructed without Supabase credentials; all other local API paths/methods fail closed. iOS custom-scheme URL matching compares protocol/host rather than opaque `URL.origin`.

This is the first independently testable slice of phase 2, **not completion of phase 2**. The native reader supports guest/local writing; native account sync and account-dependent Plans/social features remain gated. External HTTPS links and hosted legal pages use Browser, and Android Back dismisses modal/study surfaces before returning to reading. Authentication callbacks, verified inbound app links, secure token storage, sharing/export refinements and physical-device tests remain pending. No native projects or signing files from the user's Mac were imported into this PR.
