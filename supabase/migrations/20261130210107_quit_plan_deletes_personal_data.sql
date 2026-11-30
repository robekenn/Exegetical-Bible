-- Owner-only deletion of personal runs; dependent progress/reflections/membership cascade.
grant delete on public.reading_plan_runs to authenticated;
drop policy if exists "Quit own personal study" on public.reading_plan_runs;
create policy "Quit own personal study" on public.reading_plan_runs for delete to authenticated
 using(owner_id=(select auth.uid()) and mode='personal');

create or replace function public.quit_personal_reading_plan(p_run_id uuid,p_revision bigint)
 returns boolean language plpgsql security invoker set search_path='' as $$
declare result public.reading_plan_runs;
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 select * into result from public.reading_plan_runs
 where id=p_run_id and owner_id=auth.uid() and mode='personal' for update;
 if not found then return true;end if; -- Idempotent after a lost delete response.
 if p_revision is null or result.activity_revision<>p_revision then
  raise exception 'This study changed on another device. Refresh and try quitting again' using errcode='40001';
 end if;
 delete from public.reading_plan_runs where id=result.id and owner_id=auth.uid() and mode='personal';
 return true;
end; $$;
revoke all on function public.quit_personal_reading_plan(uuid,bigint) from public,anon;
grant execute on function public.quit_personal_reading_plan(uuid,bigint) to authenticated;

-- Older open clients also quit by deleting, instead of retaining an inactive run.
create or replace function public.set_personal_reading_plan_active(p_run_id uuid,p_active boolean,p_revision bigint)
 returns setof public.reading_plan_runs language plpgsql security invoker set search_path='' as $$
declare result public.reading_plan_runs;
begin
 if auth.uid() is null then raise exception 'Sign in required';end if;
 if p_active is null or p_revision is null or p_revision<0 then raise exception 'Invalid plan status' using errcode='22023';end if;
 select * into result from public.reading_plan_runs where id=p_run_id and owner_id=auth.uid() and mode='personal' for update;
 if not found then raise exception 'This plan is unavailable';end if;
 if not p_active then
  perform public.quit_personal_reading_plan(p_run_id,p_revision);
  result.is_active=false;return next result;return;
 end if;
 if result.is_active then return next result;return;end if;
 if result.activity_revision<>p_revision then raise exception 'This plan changed on another device' using errcode='40001';end if;
 return query update public.reading_plan_runs set is_active=true,activity_revision=activity_revision+1 where id=p_run_id returning *;
end; $$;

-- Previously quit studies must also look untouched, with no retained personal data.
delete from public.reading_plan_runs where mode='personal' and not is_active;
