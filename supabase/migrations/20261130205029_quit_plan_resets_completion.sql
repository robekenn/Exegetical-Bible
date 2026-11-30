-- Clear only completion, retaining private reflections and the existing owner/beta policies.
create or replace function public.set_personal_reading_plan_active(p_run_id uuid,p_active boolean,p_revision bigint)
 returns setof public.reading_plan_runs language plpgsql security invoker set search_path='' as $$
declare result public.reading_plan_runs;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_active is null or p_revision is null or p_revision<0 then raise exception 'Invalid plan status' using errcode='22023'; end if;
 select * into result from public.reading_plan_runs
 where id=p_run_id and owner_id=auth.uid() and mode='personal' for update;
 if not found then raise exception 'This plan is unavailable'; end if;
 -- An identical retry also succeeds after a lost response.
 if result.is_active=p_active then return next result;return;end if;
 if result.activity_revision<>p_revision then raise exception 'This plan changed on another device' using errcode='40001';end if;
 update public.reading_plan_progress set completed=false,revision=revision+1,updated_at=now()
 where run_id=p_run_id and user_id=auth.uid() and not p_active;
 return query update public.reading_plan_runs set is_active=p_active,activity_revision=activity_revision+1
 where id=p_run_id and owner_id=auth.uid() and mode='personal' returning *;
end; $$;

create or replace function public.save_reading_plan_progress(p_run_id uuid,p_session integer,p_completed boolean,p_reflection text,p_revision bigint)
 returns setof public.reading_plan_progress language plpgsql security invoker set search_path='' as $$
declare version text;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select r.version_id into version from public.reading_plan_runs r join public.reading_plan_members m on m.run_id=r.id where r.id=p_run_id and m.user_id=auth.uid() and m.removed_at is null;
 if version is null then raise exception 'This study is unavailable'; end if;
 if exists(select 1 from public.reading_plan_runs where id=p_run_id and mode='personal') then
  perform 1 from public.reading_plan_runs where id=p_run_id and owner_id=auth.uid() and mode='personal' for update;
  if p_completed and exists(select 1 from public.reading_plan_runs where id=p_run_id and not is_active) then
   raise exception 'This study was quit. Reload before continuing' using errcode='40001';
  end if;
 end if;
 if not public.reading_plan_session_released(p_run_id,p_session) then raise exception 'This session has not been released'; end if;
 if p_revision=0 then
  return query insert into public.reading_plan_progress(run_id,version_id,user_id,session_number,completed,reflection)
   values(p_run_id,version,auth.uid(),p_session,p_completed,p_reflection) on conflict do nothing returning *;
 else
  return query update public.reading_plan_progress set completed=p_completed,reflection=p_reflection,revision=revision+1,updated_at=now()
   where run_id=p_run_id and user_id=auth.uid() and session_number=p_session and revision=p_revision returning *;
 end if;
 if not found then raise exception 'This session changed on another device' using errcode='40001'; end if;
end; $$;

-- Apply the same meaning to previously quit personal studies; active studies are untouched.
update public.reading_plan_progress p set completed=false,revision=p.revision+1,updated_at=now()
from public.reading_plan_runs r where p.run_id=r.id and r.mode='personal' and not r.is_active and p.completed;
