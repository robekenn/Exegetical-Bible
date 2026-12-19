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

## General availability

Plans, invited groups, and the study creator are available to everyone. Signed-out readers can follow personal plans with browser-local progress; an account is required for cloud sync, group participation, and creating studies. Beta preferences no longer affect Plans navigation or active work.

Apply `db/plans-general-release.sql` after the existing creator/group migrations and before deploying the released frontend. `npm run db:migrate` applies it last. It removes only the Plans beta policies and beta predicates in the five Plans helpers; ownership, membership, release calendars, private creator definitions, and admin review remain enforced. Anonymous database access stays denied. Beta roles and preferences remain available for future experimental features and do not grant moderation powers. `tests/sql/plans-general-release.sql` verifies regular-account access, preview opt-outs, private drafts and writing, invitation requirements, admin denial, and anonymous denial in a rolled-back transaction.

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

`tests/devotional-plans.test.mjs` checks the full catalog, source links, opening quotations, old-version compatibility, real UI transitions and long-list navigation. `tests/sql/devotional-plans.sql` verifies all five starts and saves, Psalm 150, rejection of day 151, general availability and private-data isolation with disposable accounts in a rolled-back transaction. The seed was also replayed in a rolled-back transaction to verify idempotence.

## Scheduled community studies (roadmap steps 3–4)

Plans → Community studies is a separate catalog from personal studies. It remains behind the existing admin/beta-tester preview switch. Anonymous and non-beta accounts cannot call the community RPC. No community study is created or enrolled by the migration.

Admins open Admin → Community studies to start a blank draft or copy approved published material. The editor accepts human-authored devotionals, questions, practices, passage references and credits; it never generates interpretation. Five days are edited at a time, with ordering controls, local recovery, explicit cloud saves, conflict revisions, and a participant preview. Rights/editorial approval and a future local start date/time with an IANA timezone are required to publish. Publishing atomically freezes a new version and enrolls its admin as leader. Retrying publication returns the same run. Substantive changes require a new draft/version; existing participants retain their original context.

Each session releases at the original wall-clock time in the study timezone. PostgreSQL computes the schedule, including daylight-saving changes; impossible first-release times are rejected. A released session never becomes a missed/deleted session merely because a participant did not finish it. Late joining is allowed. Upcoming days show their titles and release times but cannot be entered, completed or discussed. Published study definitions remain reusable/previewable content; release locks protect the run's participation and discussion, not secrecy of the underlying approved material. Finished runs remain available until archived. Archiving freezes the release cutoff and closes enrollment, progress writes and discussion; already released days remain available to members.

The participant flow follows Devotional (if present) → Scripture passage(s) in the existing reader → Private reflection → Optional discussion. The reader's return banner and navigation interception continue the shared flow. Private reflections use separate progress records, optimistic revisions, local drafts and an explicit saved-copy/device-copy conflict choice. A second device cannot silently replace an unsynced local draft. Shared responses begin with an empty, separate composer. Sharing and replying are explicit, identify their audience, and use persisted UUID request IDs so retries cannot duplicate a contribution. Requests pin the bearer token to the initiating account and discard results after identity or beta changes. Device drafts are scoped to account/run/day and participate in sign-out warnings/cache cleanup.

Discussion and reply pages contain 20 items. Authors can edit their own text and delete it to a removal notice; existing replies remain, but a removed root closes to new replies. Leaders/admins can post guidance, pin responses, remove content, remove participants and resolve private reports. Removed participants cannot rejoin; their contributions are hidden. Blocks apply symmetrically to ordinary participants through both the RPC and direct-table RLS. Moderators can review reported content. Private reflections are never included in moderation reports or participant lists. Rate limits apply to posts, replies and reports. Author account deletion cascades through contributions; if a study leader leaves the service, admins can still archive/moderate the study.

Voluntary Leave requires a clear confirmation and deletes that participant's progress, private reflections, shared posts and replies in this run, including replies below their removed root posts. Device drafts for that run are cleared. The membership retains a voluntary-leave marker so the participant can join again with fresh progress. Moderator removal uses a different marker and cannot be bypassed by Join. Personal-plan quitting retains its existing behavior.

Apply `20261201230443_community_study_publishing_and_discussion.sql` before the frontend. `npm run db:migrate` also applies it. All new privileged orchestration lives in `plans_private`, checks `auth.uid()`, current-session validity and role/membership on each call, and is reached through the invoker-only `public.community_plan` wrapper. Anonymous execute is revoked. Drafts, reports and audit tables have RLS and no direct client grants. Normal personal/group policies and immutable versions remain intact.

`tests/community-plans.test.mjs` exercises the real participant/editor DOM flow, private/shared separation, retry IDs, draft restoration, account switching, conflict choices, validation and escaping. `tests/sql/community-plans.sql`, inside a controlled transaction after the migration, checks publication, enrollment, release locks, private isolation, direct RLS, blocks, moderator permissions, leaving/rejoining, access with previews disabled, anonymous denial, archive writes and both DST boundaries. Always roll back fixtures. Before public launch, Kenneth still chooses/reviews the actual study and launch date; publishing sends no unsolicited notifications.


## Invited group studies (step 5)

Study overviews offer Start on my own and Start with a group. Your groups lists
runs the signed-in reader belongs to. Each invited run pins an approved version,
has independent membership, reflections and discussion, and uses either a daily
calendar in an IANA timezone or flexible access to every session from the start.

`db/invited-plans.sql` extends the existing community engine rather than copying
its private/shared reflection logic. Invited runs use its scheduled-run storage
and have a private `plans_private.invited_runs` marker. The public catalog
excludes these runs. All group read/write operations check membership before
delegating to the established engine; joining by a run ID is prohibited. Direct
response/progress access still uses the existing member-only RLS and release rules.

A 256-bit invitation capability expires after 30 days and can be rotated or
revoked. The anonymous invitation endpoint deliberately exposes only purpose,
leader display name, pace, dates and duration to someone with the valid link;
it returns neither rosters, private reflections nor discussion. Enrollment still
requires current authenticated beta access. A pending invitation is stored on
the device so sign-in and email confirmation can return to it. Invitations are
never sent automatically; leaders copy the link into a message themselves.

Leaders can remove participants, moderate discussions and transfer leadership
to an enrolled member. Removed members cannot rejoin using a new link. Transfer
changes the owner and roles atomically; the former leader can then leave. If
account deletion removes the last leader, a trigger archives the run, preserving
other participants’ private reflections and released readings.

Provisioning reapplies the original community SQL and invited-run adapter in one
transaction, so private groups are never exposed between function replacements. The adapter snapshots that engine under a private base function name,
revokes direct execution, and wraps it with invitation guards. Reapplying the
adapter alone is idempotent. Apply this file only after the existing community
migrations. No existing run is converted, enrolled, published or notified.

`tests/sql/invited-plans.sql` exercises concurrent group/personal runs, public
catalog exclusion, anonymous preview, unauthorized reads and joins, removed
participants, link rotation/revocation, leadership transfer, leader deletion,
and private reflection retention in a rolled-back transaction. The existing
community SQL fixtures should pass unchanged after the adapter is installed.


## Step 6: Custom study creator

Signed-in Plans beta users open **My studies** from the catalog. The editor saves every change on the device and offers an explicit account save with revision conflict choices. A device draft can be recovered after interruption. Account changes clear rendered content and invalidate pending responses. Device cache keys remain account-specific and follow the existing sign-out cleanup.

A definition has a purpose, human author, time estimate, source credits, origin, permission statement and optional copying permission. Sessions can be added, duplicated, reordered and removed. Each session contains reorderable reading, authored text, private reflection, discussion and practice blocks; multiple reading/text/practice blocks are supported. Reading blocks accept semicolon-separated references. Text-only sessions are allowed. The current progress model has one private reflection field and one discussion per session, so related questions share those blocks. Scripture opens in the standard reader in the selected translation. No interpretation is generated by the editor.

Preview shows the actual block order and distinguishes private writing from deliberately shared discussion. Publishing freezes a version for invited groups. Starting another group reuses that immutable definition with independent members, progress and responses. An author revises via **New revision**; a licensed copy creates a separate author's definition. Copied publications append the original credit and retain structured provenance on the server, even when the editor changes its credits.

Public catalog distribution requires an admin to approve the specific version through **My studies → Review submissions**. An unreviewed revision never inherits an earlier version's approval. The previously approved version remains publicly readable until approval moves or the study is removed. Approved versions can be scheduled as app-wide studies through **Schedule app-wide**. Existing app-wide selection still shows the current study and an upcoming-studies button when applicable.

Readers can report a creator study from its preview or group overview. Admins review reports in the creator queue. Withdrawal/removal archives associated runs and stops serving removed text; each participant can still revisit their private reflection. Removed versions are not restored by later revisions. Group titles and profile-created shelves are also filtered.

Provision `db/creator-studies.sql` after the community, variable-scope, invited-group and profile adapters, in the same locked transaction. `scripts/migrate.mjs` applies that complete chain atomically whenever database provisioning is run so no deployment temporarily replaces creator/group privacy guards. Private creator tables have RLS and no direct client grants. All ownership, copying and review decisions are enforced through the guarded RPC, not client visibility.

`tests/study-creator.test.mjs` covers ordered blocks, validation, editing, preview, publication, recovery, account switching and conflict resolution. `tests/sql/creator-studies.sql` uses rolled-back fixtures to verify draft ownership, direct-table privacy, group version pins, version-specific approval, authorized copies, official scheduling, takedown and preserved private writing. Run the community, invited-group and foundation SQL fixtures after this adapter too.
