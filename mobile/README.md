# Capacitor foundation (phase 1)

Start with [the architecture audit](../docs/capacitor-architecture-audit.md) and [mobile roadmap](../docs/mobile-app-roadmap.md).

The original phase 1 shell exercises the Capacitor bridge. The phase 2a build below now bundles the guest reader; native sign-in and cloud sync remain pending. No production settings need to change to build it. Use Node 22 or newer.

From the repository root:

```sh
npm --prefix mobile ci --ignore-scripts
npm --prefix mobile run build
npm --prefix mobile run check
npm --prefix mobile run doctor
```

`mobile/www/` is generated and ignored; root `dist/` and website dependencies are independent. The shell shares the reader's evergreen/cream colors and serif headings and respects OS color preference and safe areas. A successful browser rendering reports Web preview; a real native build should report iOS/Android and Available.

## Next phase: platform projects

Confirm the provisional `app.exegetical.bible` identifier before generating permanent platform sources. On a machine with the native toolchains described in the Capacitor environment documentation:

```sh
npm --prefix mobile run add:ios
npm --prefix mobile run add:android
npm --prefix mobile run sync
npm --prefix mobile run open:ios
npm --prefix mobile run open:android
```

The add commands create local native projects; review and commit their source in the phase 2 PR. iOS requires macOS/Xcode. Android requires Android Studio and the appropriate SDK/JDK. Do not commit build output, signing keys, provisioning profiles, local SDK paths, user IDE state, or secrets. Do not configure remote `server.url`, broad `allowNavigation`, or cleartext HTTP as a production shortcut.

After native source is added, rebuild and sync after changing shared assets/plugins. Do not regenerate platform projects over manual changes. Native reader integration must first resolve the API, auth and routing blockers in the audit. Signed binaries, device verification, push, haptics, app-store submissions and widgets are outside phase 1.

## Review-only workflow

Work stays on review branches; Vercel auto-deployment is disabled for both `feature/capacitor-foundation` and `feature/capacitor-reader` in their first commits. Do not merge or deploy without Kenneth's approval. There is no native publishing or deployment workflow here.

## Phase 2a: bundled guest reader (current PR)

The default build now opens the existing reader, not the diagnostic shell. It uses native HTTP for **GET /api/bible** and **GET /api/config** at the fixed Exegetical website origin. Account configuration is deliberately removed from the native response; sign-in/cloud sync/Plans and submissions remain disabled pending the secure native auth milestone. Guest notes/highlights stay in this app's WebView storage, separate from browser notes. This is an online reader, not an offline Bible download.

This PR is stacked on the unmerged foundation PR. Neither PR is merged or deployed automatically. No native platform sources from your Mac are overwritten by the build script.

Update your Mac checkout (commit or stash any local platform work first):

```sh
git fetch origin
git switch feature/capacitor-reader
npm ci --ignore-scripts
npm --prefix mobile ci --ignore-scripts
npm --prefix mobile run sync
npm --prefix mobile run open:ios
# Or:
npm --prefix mobile run open:android
```

Do not run `add:ios`/`add:android` again if your local projects already exist. `sync` copies rebuilt web assets and registers the new App/Browser plugins in those projects. Xcode/Android Studio must rebuild and run the native binary afterward, not just reload the old shell. If the projects exist only on your previous branch, preserve/carry those local platform directories into this branch rather than regenerating over manual changes.

Browser `python3 -m http.server` is no longer a functional preview of the default native build: its transport depends on the native bridge. The original bridge diagnostic remains at `mobile/www/diagnostics/`. Use `npm run dev` for normal browser testing of the website.

Test on both simulators: read chapters and change translation; open commentary, original-language tools, compare and related references; search; add guest notes/tags/highlights and restart the app; open a source/license or privacy link in the system browser; dismiss a dialog and study drawer using Android Back; rotate and check tablet layout. Verify a network outage shows the existing reader retry/error state while local writing survives. Native sign-in opens an honest guest-preview explanation. No device test is claimed until these runs pass on your Mac.

Native HTTP timeouts are bounded. Abort rejects the JavaScript operation and drops late results; the OS request itself may continue until it times out. No broad fetch/XHR patching, CORS/CSRF changes, remote `server.url`, native token storage or production Supabase changes are introduced.

`mobile/reader-assets.json` is a curated frontend-only packaging manifest. Update it when adding shared reader modules; unlisted or stale `dist/` files are never packaged.


### Native safe-area fix

The `fix/capacitor-safe-area` branch fixes the iOS header being squeezed underneath the passage picker. The header now reserves space for the top inset once; page padding no longer duplicates it. Bottom navigation uses its original content height plus the home-indicator inset, and tablet side panels account for the extra header height. All overrides are native-only.

Preserve your local native project changes, fetch and switch to this branch, then run `npm --prefix mobile run sync` and rebuild in Xcode/Android Studio. No platform regeneration is needed. Check iPhone with the Dynamic Island, Android with gesture navigation, phone rotation, tablet portrait/landscape, and the passage picker, study drawer and notebook dialogs. Confirm the logo/Christmas label and top actions are fully visible, chapter controls remain reachable, and the highlighter stays above the bottom tabs. Also check dark mode and a scrolled chapter. Device validation remains pending your simulator runs; website source is unchanged.

## Phase 2b: native email sign-in and cloud sync

`feature/capacitor-accounts` enables the existing email/password form with a native Supabase client. Existing notes, highlights, favorites, profiles and permitted community/plan data use the same account sync and RLS as the website. Guest data stays separate and imports only through the existing explicit import choice.

Sessions use the pinned `@aparajita/capacitor-secure-storage` 8.0.1 plugin: device-only unlocked iOS Keychain and Android Keystore-backed encrypted storage. iCloud synchronization is disabled. No session or refresh token is stored in cookies or localStorage. A non-secret install marker clears this app's old Keychain session keys on a fresh WebView install, since iOS Keychain may survive uninstall. Missing/locked storage fails closed to guest mode; it never falls back to plaintext. Sync/rebuild the native project if account storage is unavailable.

Preserve your local platform projects and changes, then:

```sh
git fetch origin
git switch feature/capacitor-accounts
npm ci --ignore-scripts
npm --prefix mobile ci --ignore-scripts
npm --prefix mobile run sync
npm --prefix mobile run open:ios
# Or npm --prefix mobile run open:android
```

Rebuild in the IDE to register the new secure-storage plugin. Do not run `add` again or uninstall a test app containing unexported guest notes. This branch is stacked on the safe-area fix PR; it does not merge or deploy any earlier PR.

### Supported now and remaining work

Email/password sign-in, secure session restore, sign-out and account-backed sync are implemented for device verification. Google is hidden in the native form while PKCE return-link configuration remains pending. Create account and Forgot password open the hosted website; after creating/confirming or resetting an account there, return to the app and sign in with the new password. These do not transfer the browser's session into the app.

The admin portal opens on the hosted website in the system browser, using that browser's independent sign-in. Read-only role/beta eligibility checks can forward a bearer token solely to the fixed first-party endpoint. Native POST operations for beta settings, profile-photo conversion, feedback and account deletion remain unsupported: use the website for those tasks. Deletion clicks explicitly explain and open the website. This is a development preview, not an App Store-ready account-management release. Inbound auth links, native Google/signup/recovery, full account management and store disclosures remain pending. No Supabase redirects, provider settings, schema, CORS or CSRF rules were changed.

### Test on iOS and Android

1. Sign in with an existing account. Verify the same notes/highlights/favorites as the website and no guest writing is silently imported.
2. Save a distinct test note, verify it on the website, edit there and verify it returns to the app. Use disposable writing, not private notes in screenshots/logs.
3. Restart without uninstalling; confirm session restoration. Background/foreground the app, then check sync and translation preference.
4. Try wrong credentials and a disconnected network; ensure errors remain actionable and unsynced writing is preserved.
5. Sign out, restart and confirm the old account cannot restore. Sign into another account and confirm isolation. Test pending-write confirmation before sign-out.
6. Verify signup/recovery/admin links use the hosted browser. Native Google must remain hidden.

The automated tests mock native bridges and verify storage fencing, ordering, failure handling, SDK setup and lifecycle. They do not establish real-device Keychain/Keystore or live-account sign-in success. Simulator/device results remain to be confirmed on your Mac. Android backup/restore behavior and full account deletion must be verified before distribution.

## Phase 2c: native Google sign-in

`fix/capacitor-google-visibility` adds system-browser Google sign-in, secure PKCE return handling and an idempotent `configure:google` command for your existing native projects. Follow [the Google setup and device checklist](../docs/native-google-sign-in.md) for Mac commands and the one additional Supabase Redirect URL requiring approval. The earlier phase notes describe their original scopes; Google stays visible once native secure accounts are ready; tapping it checks the provider through native networking and reports retryable errors. No website runtime, production provider configuration or deployment is changed.
