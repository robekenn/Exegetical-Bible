# Scripture memorization

Memorize opens a dedicated dialog from desktop and phone navigation. Add the current translation's verse range, a chapter, or a book. Chapter/book targets load one chapter at a time through the existing Bible proxy. Five-verse sections provide manageable practice; the last section and stage resume on return.

1. Visible text: enter each word's first letter or digit.
2. Alternating words: enter initials; the hidden parity flips on each stage-two attempt.
3. Full recall: type the complete passage. A reveal marks the attempt as assisted, even if hidden again, and cannot complete the section.

Case, punctuation, whitespace and combining marks are ignored when checking answers. Scripture punctuation is preserved in the display. Provider license notices and tracking are retained. No passage text is stored in targets or progress.

Guest progress is device-only. Accounts use owner-scoped caches plus the RLS-protected `memorization_targets` table. Pending edits survive failures; retry from the library. Compare saved progress offers an explicit choice after a revision conflict. Guest data is never silently imported into an account.

Apply `db/memorization.sql` before deploying; the explicit maintenance runner includes it. `tests/sql/memorization.sql` verifies ownership, anonymous denial and optimistic revisions with rolled-back fixtures. DOM/model tests are in `tests/memorization.test.mjs`.
