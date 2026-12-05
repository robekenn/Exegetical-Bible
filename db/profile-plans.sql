-- Profile sharing is opt-in. Private progress and reflections remain owner-only.
create table if not exists public.profile_plan_shares (
 user_id uuid not null references auth.users(id) on delete cascade,
 run_id uuid not null references public.reading_plan_runs(id) on delete cascade,
 primary key(user_id,run_id)
);
alter table public.profile_plan_shares enable row level security;
drop policy if exists "Manage own profile plan shares" on public.profile_plan_shares;
create policy "Manage own profile plan shares" on public.profile_plan_shares for all to authenticated
 using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and exists(select 1 from public.reading_plan_members m where m.run_id=profile_plan_shares.run_id and m.user_id=(select auth.uid()) and m.removed_at is null));
revoke all on public.profile_plan_shares from public,anon,authenticated;
grant select,insert,delete on public.profile_plan_shares to authenticated;
create or replace function plans_private.profile_plan_shelf(p_person uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); doing jsonb; made jsonb;
begin
 if actor is null or public.community_blocked(actor,p_person) or not(actor=p_person or public.community_friends(actor,p_person)) then raise exception 'Profile unavailable' using errcode='42501'; end if;
 select coalesce(jsonb_agg(x order by x.created_at desc),'[]'::jsonb) into doing from (
  select r.id as run_id,v.id as version_id,v.content->>'title' as title,v.content->>'description' as description,v.session_count,
   exists(select 1 from public.profile_plan_shares sh where sh.run_id=r.id and sh.user_id=p_person) as visible,r.created_at
  from public.reading_plan_members m join public.reading_plan_runs r on r.id=m.run_id join public.reading_plan_versions v on v.id=r.version_id
  where m.user_id=p_person and m.removed_at is null and r.is_active and v.published
   and (r.mode='personal' or r.community_state='published')
   and (actor=p_person or exists(select 1 from public.profile_plan_shares sh where sh.run_id=r.id and sh.user_id=p_person))
   and (select count(*) from public.reading_plan_progress pr where pr.run_id=r.id and pr.user_id=p_person and pr.completed)<v.session_count
 ) x;
 select coalesce(jsonb_agg(x order by x.created_at desc),'[]'::jsonb) into made from (
  select distinct on(s.id) s.id,v.id as version_id,v.content->>'title' as title,v.content->>'description' as description,v.session_count,v.created_at
  from public.reading_plan_studies s join public.reading_plan_versions v on v.study_id=s.id
  where s.author_id=p_person and s.published and v.published order by s.id,v.version desc
 ) x;
 return jsonb_build_object('doing',doing,'created',made);
end;$$;
revoke all on function plans_private.profile_plan_shelf(uuid) from public,anon;
grant execute on function plans_private.profile_plan_shelf(uuid) to authenticated;
create or replace function public.profile_plan_shelf(p_person uuid) returns jsonb language sql stable security invoker set search_path='' as $$select plans_private.profile_plan_shelf(p_person);$$;
revoke all on function public.profile_plan_shelf(uuid) from public,anon;
grant execute on function public.profile_plan_shelf(uuid) to authenticated;
