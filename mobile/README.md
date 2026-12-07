# Capacitor foundation (phase 1)

Start with [the architecture audit](../docs/capacitor-architecture-audit.md) and [mobile roadmap](../docs/mobile-app-roadmap.md).

This is an isolated developer shell that exercises the Capacitor bridge. It does **not** yet include Bible reading, sign-in, sync, or the production website in a remote WebView. No production settings need to change to build it. Use Node 22 or newer.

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

Work stays on `feature/capacitor-foundation`; Vercel auto-deployment is disabled for this branch in its first commit. Do not merge or deploy without Kenneth's approval. There is no native publishing or deployment workflow here.
