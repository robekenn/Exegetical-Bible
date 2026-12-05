-- Invited runs reuse the community reader and moderation engine, but are never
-- public community studies. Access is guarded here and by membership RLS.
create table if not exists plans_private.invited_runs (
 run_id uuid primary key references public.reading_plan_runs(id) on delete cascade,
 flexible boolean not null,
 invite_token text unique,
 expires_at timestamptz
);
alter table plans_private.invited_runs enable row level security;
revoke all on plans_private.invited_runs from public,anon,authenticated;

-- Rebuild the underlying engine from the already-installed community version.
-- Replaying provisioning replaces it before this file, so this is repeatable.
do $migration$ declare definition text;begin
 select pg_get_functiondef('plans_private.community_action(text,jsonb)'::regprocedure) into definition;
 if position('group_create' in definition)=0 then
  if position('where r.mode=''community'' and v.published' in definition)=0 then raise exception 'Unsupported community catalog definition; invited groups were not installed';end if;
  definition:=replace(definition,'community_action','community_base_action');
  definition:=replace(definition,'where r.mode=''community'' and v.published','where r.mode=''community'' and not exists(select 1 from plans_private.invited_runs g where g.run_id=r.id) and v.published');
  execute definition;
 end if;
end;$migration$;
revoke all on function plans_private.community_base_action(text,jsonb) from public,anon,authenticated;

create or replace function plans_private.community_release(p_run uuid,p_day integer) returns timestamptz language sql stable security definer set search_path='' as $$
 select case when coalesce(g.flexible,false) then r.starts_at else ((r.starts_at at time zone r.timezone)+(p_day-1)*interval '1 day') at time zone r.timezone end
 from public.reading_plan_runs r left join plans_private.invited_runs g on g.run_id=r.id where r.id=p_run and r.mode='community';
$$;
create or replace function plans_private.plan_invitation(p_token text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' then raise exception 'This invitation is unavailable or expired';end if;
 select jsonb_build_object('run_id',r.id,'title',v.content->>'title','description',v.content->>'description','author',v.content->>'author','days',v.session_count,'leader',coalesce(p.display_name,'Study leader'),'flexible',g.flexible,'starts_at',r.starts_at,'timezone',r.timezone)
 into result from plans_private.invited_runs g join public.reading_plan_runs r on r.id=g.run_id join public.reading_plan_versions v on v.id=r.version_id left join public.profiles p on p.id=r.owner_id
 where g.invite_token=p_token and g.expires_at>now() and r.community_state='published';
 if result is null then raise exception 'This invitation is unavailable or expired';end if;return result;
end;$$;
revoke all on function plans_private.plan_invitation(text) from public;
grant execute on function plans_private.plan_invitation(text) to anon,authenticated;
create or replace function public.plan_invitation(p_token text) returns jsonb language sql stable security invoker set search_path='' as $$select plans_private.plan_invitation(p_token);$$;
grant usage on schema plans_private to anon;
revoke all on function public.plan_invitation(text) from public;
grant execute on function public.plan_invitation(text) to anon,authenticated;

create or replace function plans_private.community_action(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare actor uuid:=auth.uid(); rid uuid; r public.reading_plan_runs; g plans_private.invited_runs; v public.reading_plan_versions; result jsonb; token text; zone text; begins timestamptz; target uuid;
begin
 if actor is null or not beta_private.enabled() or not exists(select 1 from auth.users where id=actor) then raise insufficient_privilege using message='Sign in with Plans beta previews enabled.';end if;
 if auth.jwt()->>'session_id' is not null and not exists(select 1 from auth.sessions where id=(auth.jwt()->>'session_id')::uuid and user_id=actor) then raise insufficient_privilege;end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>1600000 then raise exception 'Invalid study request';end if;
 if p_action='group_create' then
  rid:=(p_data->>'id')::uuid;if rid is null then raise exception 'A study request ID is required';end if;
  perform pg_advisory_xact_lock(hashtextextended(rid::text,0));
  select * into r from public.reading_plan_runs where id=rid;
  if found then
   if r.owner_id is distinct from actor or not exists(select 1 from plans_private.invited_runs where run_id=rid) then raise insufficient_privilege;end if;
   return jsonb_build_object('id',rid);
  end if;
  select pv.* into v from public.reading_plan_versions pv where pv.id=p_data->>'version_id' and pv.published and exists(select 1 from public.reading_plan_studies s where s.id=pv.study_id and s.published);
  if not found then raise exception 'Choose an approved study';end if;
  zone:=coalesce(p_data->>'timezone','UTC');if not exists(select 1 from pg_timezone_names where name=zone) then raise exception 'Choose a valid timezone';end if;
  begins:=case when coalesce((p_data->>'flexible')::boolean,true) then now() else (p_data->>'start_local')::timestamp at time zone zone end;
  if begins is null or begins<now()-interval '1 minute' or (not coalesce((p_data->>'flexible')::boolean,true) and begins at time zone zone is distinct from (p_data->>'start_local')::timestamp) then raise exception 'Choose a valid future local start time';end if;
  insert into public.reading_plan_runs(id,version_id,owner_id,mode,timezone,starts_at) values(rid,v.id,actor,'community',zone,begins);
  insert into plans_private.invited_runs(run_id,flexible,invite_token,expires_at) values(rid,coalesce((p_data->>'flexible')::boolean,true),replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),now()+interval '30 days');
  insert into public.reading_plan_members(run_id,user_id,role) values(rid,actor,'leader');return jsonb_build_object('id',rid);
 elsif p_action='group_list' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'title',v.content->>'title','flexible',g.flexible,'archived',r.community_state='archived') order by r.created_at desc) from plans_private.invited_runs g join public.reading_plan_runs r on r.id=g.run_id join public.reading_plan_versions v on v.id=r.version_id join public.reading_plan_members m on m.run_id=r.id where m.user_id=actor and m.removed_at is null),'[]'::jsonb);
 elsif p_action='group_join' then
  token:=p_data->>'token';result:=plans_private.plan_invitation(token);rid:=(result->>'run_id')::uuid;
  if p_data->>'run_id' is not null and (p_data->>'run_id')::uuid<>rid then raise insufficient_privilege;end if;
  select * into r from public.reading_plan_runs where id=rid for update;
  -- Recheck after locking to serialize joining with rotation and revocation.
  if not exists(select 1 from plans_private.invited_runs where run_id=rid and invite_token=token and expires_at>now()) then raise exception 'This invitation is unavailable or expired';end if;
  if r.owner_id is not null and public.community_blocked(actor,r.owner_id) then raise insufficient_privilege;end if;
  perform plans_private.community_base_action('join',jsonb_build_object('run_id',rid));return jsonb_build_object('id',rid);
 end if;
 rid:=(p_data->>'run_id')::uuid;
 select * into g from plans_private.invited_runs where run_id=rid;
 if found then
  select * into r from public.reading_plan_runs where id=rid for update;
  if not exists(select 1 from public.reading_plan_members where run_id=rid and user_id=actor and removed_at is null) and not plans_private.community_admin() then raise insufficient_privilege using message='Use your invitation to join this private group.';end if;
  if p_action='join' then raise insufficient_privilege using message='Use your invitation to join this private group.';end if;
  if p_action in ('group_manage','group_rotate','group_revoke','group_transfer') then
   if not plans_private.community_leader(rid) then raise insufficient_privilege;end if;
   if p_action='group_rotate' then update plans_private.invited_runs set invite_token=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),expires_at=now()+interval '30 days' where run_id=rid;
   elsif p_action='group_revoke' then update plans_private.invited_runs set invite_token=null,expires_at=null where run_id=rid;
   elsif p_action='group_transfer' then
    target:=(p_data->>'user_id')::uuid;
    if target=actor or not exists(select 1 from public.reading_plan_members where run_id=rid and user_id=target and removed_at is null) then raise exception 'Choose another active participant';end if;
    update public.reading_plan_members set role=case when user_id=target then 'leader' else 'participant' end where run_id=rid;
    update public.reading_plan_runs set owner_id=target where id=rid;
   end if;
   select * into g from plans_private.invited_runs where run_id=rid;
   return jsonb_build_object('token',g.invite_token,'expires_at',g.expires_at,'archived',r.community_state='archived','members',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(p.display_name,'Study participant'),'role',m.role)) from public.reading_plan_members m left join public.profiles p on p.id=m.user_id where m.run_id=rid and m.removed_at is null),'[]'::jsonb));
  end if;
  result:=plans_private.community_base_action(p_action,p_data);
  if p_action='overview' then result:=result||jsonb_build_object('invited_group',true,'flexible',g.flexible);end if;
  return result;
 elsif p_action like 'group_%' then raise exception 'Group unavailable';end if;
 return plans_private.community_base_action(p_action,p_data);
end;$$;
revoke all on function plans_private.community_action(text,jsonb) from public,anon;
grant execute on function plans_private.community_action(text,jsonb) to authenticated;

-- If deletion removes the final leader, freeze the group rather than erase
-- other participants' reflections. Leaders can transfer before leaving.
create or replace function plans_private.archive_leaderless_group() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.role='leader' and exists(select 1 from plans_private.invited_runs where run_id=old.run_id) and not exists(select 1 from public.reading_plan_members where run_id=old.run_id and role='leader' and removed_at is null) then
 update public.reading_plan_runs set community_state='archived',archived_at=coalesce(archived_at,now()) where id=old.run_id;
 end if;return old;
end;$$;
revoke all on function plans_private.archive_leaderless_group() from public,anon,authenticated;
drop trigger if exists archive_leaderless_group on public.reading_plan_members;
create trigger archive_leaderless_group after delete on public.reading_plan_members for each row execute function plans_private.archive_leaderless_group();
notify pgrst,'reload schema';
