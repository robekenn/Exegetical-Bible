# Native Google sign-in: development setup

This branch adds Google to the existing native sign-in form and targets `main` directly. Website authentication code and production settings are unchanged. Do not merge, deploy or change production authentication configuration without Kenneth's approval.

## Update your Mac

Preserve your local iOS/Android projects and any uncommitted changes before switching branches. Do not regenerate existing projects or uninstall an app with unexported guest notes. Use Node 22+ and Python 3.

From the repository root:

```sh
git fetch origin
git switch fix/capacitor-google-visibility
npm ci --ignore-scripts
npm --prefix mobile ci --ignore-scripts
npm --prefix mobile run configure:google -- --dry-run
npm --prefix mobile run configure:google
npm --prefix mobile run sync
npm --prefix mobile run open:ios
# Or: npm --prefix mobile run open:android
```

`configure:google` updates existing `mobile/ios/App/App/Info.plist` and `mobile/android/app/src/main/AndroidManifest.xml`. It adds the `app.exegetical.bible` URL scheme on iOS and a separate Android VIEW filter restricted to host `auth` and path `/callback`. Existing URL types and Android intent filters are retained. The Android activity must already use Capacitor's exported `singleTask` configuration. Both present files are validated before either is changed; rerunning is safe. Original files are saved once as ignored `.google-auth-backup` siblings. Review the native-file diff before committing it on your Mac. This command does not create native projects, change Google/Supabase settings or install credentials.

Rebuild/run the binary in Xcode or Android Studio after syncing. Reloading the old web assets alone cannot register a URL scheme.

## One dashboard setting, after approval

In [Supabase Authentication → URL Configuration](https://supabase.com/dashboard/project/kafceboizdzwvwmecgat/auth/url-configuration), add this **additional Redirect URL**:

```text
app.exegetical.bible://auth/callback?attempt=*
```

Paste this without backslashes; the dashboard rejects them. Supabase's `?` glob matches the query delimiter here, and `*` permits the random per-attempt UUID. The app additionally checks the exact scheme, host and path, and requires the matching device-held pending attempt and PKCE verifier. Do not replace existing redirects or change Site URL.

The actual requested return link looks like `app.exegetical.bible://auth/callback?attempt=<random-UUID>`. Supabase appends the one-use code after Google authentication.

Google's existing **Web application** OAuth client and its Supabase HTTPS provider callback remain in use. Do not add the custom app scheme to Google Cloud's web-client Authorized redirect URIs. No Google client secret belongs in the app, environment examples or repository. If Google works on the website, no new iOS/Android Google client IDs are required for this browser-based flow. If the app still returns to the website, check the Supabase additional Redirect URL first.

No dashboard settings have been changed by this PR. Until the return URL is approved/added and platform links are registered, live native Google sign-in is not ready to verify.

## What happens

1. Google stays visible when native secure accounts are ready; rendering does not depend on a WebView network probe. Tapping Google checks the provider through a fixed-path native HTTP request using only the public project key. Network failures show a retryable error, and closing the form cancels a pending check. The existing Google form requires consent. Password controls pause while Google is pending; closing the sign-in dialog cancels the attempt.
2. The Supabase SDK generates PKCE using the secure storage adapter. A random attempt UUID and timestamp are stored alongside the verifier in device-only secure storage, never browser storage.
3. Capacitor Browser opens the fixed project's HTTPS authorization endpoint. Google runs outside the app WebView, using iOS Safari view / Android Custom Tabs.
4. Warm `appUrlOpen` and cold `getLaunchUrl` returns use the same handler. The app validates the link and pending attempt, then exchanges the code once through Supabase. No access/refresh token from a URL is accepted. Provider error text is never rendered or logged.
5. The normal account session and cloud sync resume. Consent metadata is recorded; a metadata-only outage shows a warning while preserving the successfully established session. Session data stays in the existing Keychain/Keystore adapter.

The secure adapter supports the installed SDK's per-flow verifier slots and index as well as its legacy verifier key. Cancellation/sign-out remove those keys, including orphaned slots left by an interrupted write, without touching another account's keys. Startup failures name only a safe stage (storage, PKCE, URL validation or system browser), never an SDK error or callback URL.

Attempts expire after ten minutes. Cancellation and failures remove pending state and the verifier. Sign-out invalidates pending work and uses the existing secure-storage fence against late writes. Capacitor bridge logging is disabled for native builds to avoid logging callback codes/session values. Browser sessions remain independent from the app session.

This uses a custom scheme for the development preview. Other apps can register custom schemes; PKCE protects intercepted codes, but verified universal/app links should replace the provisional scheme before store distribution. Native email confirmation/recovery and complete account management remain separate roadmap work.

## Verify on both platforms

Automated tests cover routing, parser validation, cold restoration, duplicate deliveries, timeouts, cancellation during SDK setup, sign-out during exchange, secure storage and native-file setup. They mock native plugins; they do not prove live provider or device behavior.

- Sign in with your existing Google account. Check the same profile, notes, highlights and favorites as on the website; guest writing must not silently import.
- Cancel the browser, then retry. Try an offline/failed return and verify an actionable error and a working retry.
- Background the app during Google sign-in. Also terminate the app while the browser is open, then finish sign-in to test a cold return.
- Restart after success, verify secure session restoration, sign out, restart again and verify that account stays signed out. Test another account for isolation.
- Close the app's sign-in dialog while pending; an old return must not sign you in. Repeated/unknown return links must not trigger a second exchange or navigate the WebView.
- Check that Android Back and iOS Done cancel correctly and return controls to the form. Confirm Google browser dismissal on success on each simulator/device.
- Confirm existing website Google sign-in and email/password native sign-in still work. This PR changes no website authentication runtime.

Real iOS/Android Google returns, cancellation timing, consent syncing and account sync still require Kenneth's Mac/device verification. Do not capture private notes, OAuth URLs or session values in screenshots/logs.

References: [Supabase PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [Supabase redirect patterns](https://supabase.com/docs/guides/auth/redirect-urls), [Capacitor App](https://capacitorjs.com/docs/v8/apis/app), [Capacitor Browser](https://capacitorjs.com/docs/v8/apis/browser).

## If Google was missing

The earlier Google PR targeted the accounts branch after that branch had already merged into main, leaving main with email-only sign-in. This branch includes the complete Google integration directly against main. It also replaces a four-second WebView provider check that silently hid Google after any timeout/network failure. This branch now shows the option independently of that check and reports provider errors when you tap it. Pull the latest `fix/capacitor-google-visibility`, run `npm --prefix mobile run sync`, then stop and run the app again in Xcode/Android Studio. There is no need to uninstall, recreate platform projects, or change the Supabase return URL again.
