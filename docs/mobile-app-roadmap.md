# Exegetical Bible mobile app roadmap

## Agreed scope

Use Capacitor for iOS and Android. Reuse the current phone layout; tablets should retain the website's desktop-style reading and study workspace, refined for touch and rotation. Keep the website working independently. Internet access is required initially. Offline Bible downloads and offline note synchronization are later work. Mac and Apple Watch are long-term **widget-only** goals, not full interactive applications.

Every phase uses a separate branch and reviewable PR. Do not merge, deploy, distribute builds, change production authentication settings, or submit to stores without Kenneth's approval.

## Phases and exit criteria

| Phase | Deliverable | Exit criteria |
| --- | --- | --- |
| 1 — Architecture audit and foundation (this PR) | Source-based audit, decisions, isolated Capacitor package and local bridge-check shell | Website checks/build pass; shell builds locally; integration gaps recorded; no deployment |
| 2 — Native reader, backend and authentication | Reviewed iOS/Android projects, bundled reader assets, API adapter, native auth/session and routing adapters | Real reading, notes, account sync, sign-out, recovery, Google login and invitations work on both platforms; website regressions pass |
| 3 — Phone and tablet refinement | Existing design with safe areas, keyboard, touch, split view and orientation fixes | Phone and tablet acceptance matrix passes; no forced portrait or phone-only tablet layout |
| 4 — Native enhancements | Haptics, notification preferences/delivery and verified app links | Permissions are deliberate; notifications respect privacy/preferences; links route safely |
| 5 — Device beta and distribution | Signed development/beta builds, store assets/privacy disclosures, release process | Real-device tests, accessibility, account deletion, licenses and review requirements verified before approved submission |

The order within phase 2 matters: settle transport and session boundaries before connecting the reader to a native WebView. Do not use a production remote `server.url` as a shortcut around these gaps. Keep Scripture retrieval behind an adapter so offline sources can be added later without rewriting reading screens.

## Later extensions

Offline content requires a provider-by-provider licensing and cache-retention review. Existing guest/local draft storage is not an offline Bible feature. Widget data should come from a small, authenticated, purpose-specific backend projection (for example current reading reference and progress), never a dump of private reflections or browser session tokens. Widget implementation remains outside these phases.
