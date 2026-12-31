-- Restrict only memorization. Keep saved rows and Plans access intact.
drop policy if exists "Memorization beta access" on public.memorization_targets;
create policy "Memorization beta access"
on public.memorization_targets as restrictive for all to authenticated
using(beta_private.enabled()) with check(beta_private.enabled());
