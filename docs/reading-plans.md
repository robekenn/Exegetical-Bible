# Reading plans: first release

The Plans navigation opens a full-page catalog while retaining the reader and its drafts. Mark, John, and the 150-day Psalms edition are reference-only schedules. Five classic devotional plans use imported public-domain text by C. H. Spurgeon and Andrew Murray. No devotional, interpretation, or questions have been generated and attributed to a human author.

## Content and versions

`plan-catalog.js` is the bundled, offline-readable catalog. Its version IDs and session order match the seed in `supabase/migrations/20261118221916_reading_plans_foundation.sql`. Do not edit a published version in place. Add a new version and sessions in an additive migration, then expose that version in the catalog. Preserve the old definition while it has participants. The database rejects edits to published sessions and pins each run to its version. A future publishing interface can replace the bundled catalog with a version-aware catalog endpoint.

The migration models studies, versions, sessions, personal/group/community runs, enrollment, private progress, separate shared responses, and replies. This release exposes personal runs only. Group creation/enrollment, response writes, creator editing and admin publication require their later workflow and moderation implementation; client permissions deliberately do not expose them yet. Scheduled runs store an explicit timezone and start instant; the release helper advances by calendar days in that timezone. Drafts are readable by their author and published content is readable publicly.

## Storage and privacy

Guests save to `exegetical-plans`. Each account uses `exegetical-user-<id>-plans`; account cache cleanup also removes this key on sign-out. Device progress is imported only through an explicit action and never overwrites a plan already in the account. The guest copy remains intact.

Personal run creation is idempotent per owner/version. Each session's completion and reflection share an optimistic revision. Pending edits retain their base revision across reloads. Conflicts preserve both copies for an explicit choice; lost responses that already stored the exact intended value can retry without a false conflict. Reflections remain private even inside a group run. Account changes invalidate old requests and clear the rendered reflection. Explicit sign-out asks before discarding unsynced plan writes.

Account deletion removes the user's enrollments, progress, responses and replies. Run ownership becomes null so deleting a future group leader does not erase other members' private work; the future leader-management workflow must assign a replacement or archive the run.

## Verification and deployment

Run `npm run check` and `npm run build`. Apply the foundation and lookup-index migrations before deploying. `npm run db:migrate` also provisions the foundation if it is absent, using the existing configured database connection.

`tests/plans.test.mjs` covers storage, identity boundaries, retries, conflict choices, explicit import and the catalog/session/reader flow. `tests/sql/reading-plans.sql` uses disposable fixtures in a rolled-back transaction to verify real PostgreSQL RLS, version immutability, release rules and optimistic writes. Run it against an isolated database or a controlled transaction after applying the migration. No fixture should survive.

Check desktop and phone: open Plans, explore a plan, start it, write a reflection, open Scripture, return to the plan, complete a session, reload, filter in-progress/completed plans, and revisit a completed session. Verify a second-device account sees saved work, and an unrelated account cannot read it.

## Beta access

Plans is currently gated by the Beta tester role or admin/owner eligibility. My account offers a server-persisted preview toggle. Public and regular authenticated accounts cannot read or write Plans tables; restrictive policies apply even if the navigation is bypassed. Existing progress is preserved when previews are off. Apply `db/beta-access.sql` after the Plans foundation; `npm run db:migrate` provisions it when absent. The SQL fixtures now require this gate. Beta testers receive no moderation permissions.

## Quitting personal plans

The default Available studies filter excludes active, unfinished plans. Quit is offered in the overview and session page with a confirmation that progress and private reflections will be permanently deleted. Quitting clears the run and all its dependent data, removes the reader-return banner, and returns the same untouched catalog card with no progress bar. Starting again creates a new run at session one.

Guest data is erased immediately. Accounts erase the local content immediately and retain only a temporary deletion marker until the owner-only, beta-gated `quit_personal_reading_plan` RPC confirms the cascading deletion. Retries are idempotent. Starting again waits for that deletion to sync, so old requests cannot populate the new run. Account refreshes discard data for server-deleted or replaced runs, including stale pending reflections. In-flight responses cannot restore data after a local quit. Other studies, other accounts, and the separate guest cache are not changed.

Apply `20261130210107_quit_plan_deletes_personal_data.sql` before deploying the frontend. The provisioning script also applies it. Existing inactive personal runs are deleted, including progress/reflections; active studies are untouched. Group/community runs cannot be deleted through this RPC. The earlier reset-only migrations remain historical and are superseded by this migration.

## Ordered day flow

`plan-flow.js` resolves a session’s `flow` array. Without explicit metadata it uses an authored devotional when present, each assigned passage in order, then one private reflection. Mark, John, and Psalms therefore start in the normal reader and continue to reflection. Finishing the final step marks the day complete; the next day starts only when requested. Reading, selecting verses, and studying within the assigned passage remain available. Attempting to navigate to a different passage advances the flow instead of loading that target. Leave study pauses this behavior and restores ordinary Bible navigation.

Example for a future authored study:

```js
flow: [
 { id: 'devotional', type: 'devotional' },
 { id: 'reading', type: 'passage', passageIndex: 0 },
 { id: 'private', type: 'reflection' },
 { id: 'discussion', type: 'public-reflection', optional: true }
]
```

Devotional text must be supplied by approved human authors. Public-reflection steps require an explicitly supplied `publicReflectionRenderer` adapter; an optional public step is omitted until that capability exists. A required public step without an adapter fails before starting. The adapter receives the session definition and an onContinue callback, never the user's private reflection. It must implement a separate explicit sharing form and the relevant backend authorization before being enabled. No public-sharing feature is activated by this change.

A validated cursor on the personal run cache remembers the day and step on this device. Reloading the same assigned passage restores an active reading/reflection flow. A paused flow does not auto-resume; Continue resumes its stored step. Completion and reflections continue using the existing account synchronization. The cursor is not a new public field or cross-device completion record; quitting deletes it along with the run. Account/beta changes invalidate in-flight opening requests. Failed passage loads remain retryable and never complete a day.

The reader dispatches cancelable `study-before-navigate` events before changing passage state. Related links, translation fallback choices, verse search, and community links also check before changing edition/book data. Preference hydration cannot advance a study. Ordinary navigation is unchanged when no passage flow is active.

## Public-domain devotional library and Psalms edition 2

Five 31-day plans provide 155 complete readings: January mornings and evenings from Spurgeon’s *Morning and Evening*, January from *Faith’s Checkbook*, and all 31 devotional chapters each from Andrew Murray’s *Waiting on God* and *Working for God*. Calendar labels describe the original readings, not release dates; every plan starts whenever the reader chooses. The original daily readings are unabridged. Publisher summaries, introductions, indexes and navigation are excluded. Whitespace, paragraph/poem layout and presentation are normalized; original wording and historical Scripture quotations are retained. Modern paraphrases/editions are not used. There are no generated devotional questions.

`docs/devotional-sources.json` records exact CCEL download URLs, selections and SHA-256 fingerprints. The source XML declares Public Domain for Morning and Evening and both Murray books; Faith’s Checkbook is Spurgeon’s original 1888 work (public domain in the US), rather than a later adaptation. The original-text designation does not assert that a modern edition or the CCEL PDF wrapper is reusable. `python scripts/import-devotionals.py /directory/of/xml` requires lxml and fails if any downloaded source digest changes. Review any source update before repinning. Verify the generated file before publishing.

Each devotional day defaults to Devotional → its source Scripture reference(s) → Private reflection. Complete opening quotations are retained, including when a chapter quotes more than one passage. Source links are visible at plan and day level, and the author is identified. Historical source reference corrections are explicit: Waiting chapter 31 quotes Psalm 62:5–6 although its label says Isaiah; Working chapter 6 quotes John 4:34 although its label says 5:34. Working chapter 1’s parsed XML incorrectly assigns the second quote to Isaiah 40:64; its printed label correctly reads 64:4. Working chapter 30 discusses the letters across Revelation 2–3, so both chapters are assigned. Devotional prose is never silently rewritten.

`psalms-v2` contains Psalms 1–150, one chapter per day. `psalms-v1` keeps its immutable seven-psalm sequence so existing progress and private writing retain their original meaning. The retired edition is hidden from new-plan discovery, but existing in-progress/completed runs are still accessible. Neither server records nor local caches are renumbered, merged, erased or marked complete. Long session lists show 30 days at a time. The catalog can be filtered by Scripture reading or Devotionals in addition to progress status.

Apply `20261130214016_devotional_library_and_full_psalms.sql` before deploying the frontend. It adds six published version definitions and 305 sessions without altering earlier published versions or any user data. The provisioning script applies the same migration; replay validates existing published metadata and skips it. Regenerate with `node scripts/seed-devotional-plans.mjs supabase/migrations/20261130214016_devotional_library_and_full_psalms.sql`. Existing beta access and owner-only progress rules apply without permission changes.

`tests/devotional-plans.test.mjs` checks the full catalog, source links, opening quotations, old-version compatibility, real UI transitions and long-list navigation. `tests/sql/devotional-plans.sql` verifies all five starts and saves, Psalm 150, rejection of day 151, the beta gate, and private-data isolation with disposable accounts in a rolled-back transaction. The seed was also replayed in a rolled-back transaction to verify idempotence.
