-- Community studies stay inside the existing beta gate. No study is published by this migration.
alter table public.reading_plan_runs add column if not exists community_state text not null default 'published' check(community_state in ('published','archived'));
alter table public.reading_plan_runs add column if not exists archived_at timestamptz;
alter table public.reading_plan_members add column if not exists left_at timestamptz;
alter table public.reading_plan_responses add column if not exists revision bigint not null default 1;
alter table public.reading_plan_responses add column if not exists edited_at timestamptz;
alter table public.reading_plan_responses add column if not exists deleted_at timestamptz;
alter table public.reading_plan_responses add column if not exists pinned boolean not null default false;
alter table public.reading_plan_responses add column if not exists guidance boolean not null default false;
alter table public.reading_plan_replies add column if not exists revision bigint not null default 1;
alter table public.reading_plan_replies add column if not exists edited_at timestamptz;
alter table public.reading_plan_replies add column if not exists deleted_at timestamptz;
create index if not exists reading_plan_discussion_page on public.reading_plan_responses(run_id,session_number,created_at,id);
create index if not exists reading_plan_reply_page on public.reading_plan_replies(response_id,created_at,id);
create table if not exists plans_private.community_drafts(
 id uuid primary key,author_id uuid references auth.users(id) on delete set null,
 document jsonb not null check(length(document::text)<=1500000),revision bigint not null default 1,
 published_run uuid references public.reading_plan_runs(id),updated_at timestamptz not null default now()
);
create table if not exists plans_private.community_reports(
 id uuid primary key default gen_random_uuid(),reporter uuid references auth.users(id) on delete set null,
 run_id uuid not null references public.reading_plan_runs(id) on delete cascade,
 response_id uuid references public.reading_plan_responses(id) on delete cascade,
 reply_id uuid references public.reading_plan_replies(id) on delete cascade,
 evidence text not null default '' check(length(evidence)<=20000),
 reason text not null check(length(reason) between 5 and 2000),resolved boolean not null default false,created_at timestamptz not null default now()
);
create table if not exists plans_private.community_audit(
 id bigint generated always as identity primary key,actor uuid references auth.users(id) on delete set null,
 run_id uuid references public.reading_plan_runs(id) on delete cascade,action text not null,target uuid,created_at timestamptz not null default now()
);
create index if not exists community_drafts_author on plans_private.community_drafts(author_id);
create index if not exists community_drafts_run on plans_private.community_drafts(published_run);
create index if not exists community_reports_run on plans_private.community_reports(run_id,created_at);
create index if not exists community_reports_response on plans_private.community_reports(response_id);
create index if not exists community_reports_reply on plans_private.community_reports(reply_id);
create index if not exists community_reports_reporter on plans_private.community_reports(reporter);
create index if not exists community_audit_actor on plans_private.community_audit(actor);
create index if not exists community_audit_run on plans_private.community_audit(run_id);
alter table plans_private.community_drafts enable row level security;
alter table plans_private.community_reports enable row level security;
alter table plans_private.community_audit enable row level security;
revoke all on plans_private.community_drafts,plans_private.community_reports,plans_private.community_audit from public,anon,authenticated;

-- Private definer helpers exist to perform non-recursive membership/block lookups.
create or replace function plans_private.community_book_chapters(p_book text) returns integer language sql immutable set search_path='' as $$ select coalesce(('{"GEN":50,"EXO":40,"LEV":27,"NUM":36,"DEU":34,"JOS":24,"JDG":21,"RUT":4,"1SA":31,"2SA":24,"1KI":22,"2KI":25,"1CH":29,"2CH":36,"EZR":10,"NEH":13,"EST":10,"JOB":42,"PSA":150,"PRO":31,"ECC":12,"SNG":8,"ISA":66,"JER":52,"LAM":5,"EZK":48,"DAN":12,"HOS":14,"JOL":3,"AMO":9,"OBA":1,"JON":4,"MIC":7,"NAM":3,"HAB":3,"ZEP":3,"HAG":2,"ZEC":14,"MAL":4,"MAT":28,"MRK":16,"LUK":24,"JHN":21,"ACT":28,"ROM":16,"1CO":16,"2CO":13,"GAL":6,"EPH":6,"PHP":4,"COL":4,"1TH":5,"2TH":3,"1TI":6,"2TI":4,"TIT":3,"PHM":1,"HEB":13,"JAS":5,"1PE":5,"2PE":3,"1JN":5,"2JN":1,"3JN":1,"JUD":1,"REV":22,"TOB":14,"JDT":16,"WIS":19,"SIR":51,"BAR":6,"1MA":16,"2MA":15}'::jsonb->>p_book)::integer,0); $$;
revoke all on function plans_private.community_book_chapters(text) from public,anon,authenticated;
create or replace function plans_private.community_admin() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (exists(select 1 from moderation.admins where user_id=auth.uid()) or exists(select 1 from beta_private.owners where user_id=auth.uid()));
$$;
create or replace function plans_private.community_release(p_run uuid,p_day integer) returns timestamptz language sql stable security definer set search_path='' as $$
 select ((r.starts_at at time zone r.timezone)+(p_day-1)*interval '1 day') at time zone r.timezone from public.reading_plan_runs r where r.id=p_run and r.mode='community';
$$;
create or replace function plans_private.community_leader(p_run uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (plans_private.community_admin() or exists(select 1 from public.reading_plan_members where run_id=p_run and user_id=auth.uid() and role='leader' and removed_at is null));
$$;
create or replace function plans_private.community_visible(p_run uuid,p_day integer,p_author uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and beta_private.enabled() and exists(select 1 from public.reading_plan_runs where id=p_run and mode='community')
 and plans_private.community_release(p_run,p_day)<=least(now(),coalesce((select archived_at from public.reading_plan_runs where id=p_run),now()))
 and exists(select 1 from public.reading_plan_members where run_id=p_run and user_id=auth.uid() and removed_at is null)
 and exists(select 1 from public.reading_plan_members where run_id=p_run and user_id=p_author and removed_at is null)
 and (plans_private.community_leader(p_run) or not exists(select 1 from public.user_blocks where (blocker=auth.uid() and blocked=p_author) or (blocker=p_author and blocked=auth.uid())));
$$;
revoke all on function plans_private.community_admin(),plans_private.community_release(uuid,integer),plans_private.community_leader(uuid),plans_private.community_visible(uuid,integer,uuid) from public,anon;
grant execute on function plans_private.community_admin(),plans_private.community_release(uuid,integer),plans_private.community_leader(uuid),plans_private.community_visible(uuid,integer,uuid) to authenticated;
-- Also protect direct table reads, not only the UI/RPC route. Personal/group policies remain intact.
drop policy if exists "Community response isolation" on public.reading_plan_responses;
create policy "Community response isolation" on public.reading_plan_responses as restrictive for select to authenticated
 using(not exists(select 1 from public.reading_plan_runs r where r.id=run_id and r.mode='community') or plans_private.community_visible(run_id,session_number,user_id));
drop policy if exists "Community reply isolation" on public.reading_plan_replies;
create policy "Community reply isolation" on public.reading_plan_replies as restrictive for select to authenticated
 using(exists(select 1 from public.reading_plan_responses r where r.id=response_id and (not exists(select 1 from public.reading_plan_runs x where x.id=r.run_id and x.mode='community') or plans_private.community_visible(r.run_id,r.session_number,reading_plan_replies.user_id))));

-- Close direct progress writes when a community run is archived; existing
-- private reflections remain readable under their original owner-only policy.
drop policy if exists "Community progress inserts" on public.reading_plan_progress;
create policy "Community progress inserts" on public.reading_plan_progress as restrictive for insert to authenticated
 with check(not exists(select 1 from public.reading_plan_runs r where r.id=run_id and r.mode='community' and r.community_state='archived'));
drop policy if exists "Community progress updates" on public.reading_plan_progress;
create policy "Community progress updates" on public.reading_plan_progress as restrictive for update to authenticated
 using(not exists(select 1 from public.reading_plan_runs r where r.id=run_id and r.mode='community' and r.community_state='archived'))
 with check(not exists(select 1 from public.reading_plan_runs r where r.id=run_id and r.mode='community' and r.community_state='archived'));

create or replace function plans_private.community_action(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $function$
#variable_conflict use_column
declare
 me uuid:=auth.uid(); admin boolean; leader boolean; member boolean;
 run public.reading_plan_runs; version public.reading_plan_versions; draft plans_private.community_drafts;
 post public.reading_plan_responses; reply public.reading_plan_replies;
 result jsonb; item jsonb; passage jsonb; document jsonb; sessions jsonb; rows jsonb;
 key uuid; target uuid; day integer; offset_rows integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),100000));
 n integer; revision bigint; text_body text; study_id text; version_id text; starts timestamptz; zone text;
begin
 if me is null or not exists(select 1 from auth.users where id=me) or not beta_private.enabled() then raise insufficient_privilege using message='Sign in with Plans beta previews enabled.';end if;
 if auth.jwt()->>'session_id' is not null and not exists(select 1 from auth.sessions where id=(auth.jwt()->>'session_id')::uuid and user_id=me) then raise insufficient_privilege using message='Your session ended. Sign in again.';end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>1600000 then raise exception 'Invalid study request';end if;
 admin:=plans_private.community_admin();
 if p_action like 'admin_%' and not admin then raise insufficient_privilege using message='Only admins can publish community studies.';end if;
 if p_action='admin_list' then
  return jsonb_build_object('drafts',coalesce((select jsonb_agg(x order by x.updated_at desc) from (select id,document->>'title' as title,revision,published_run,updated_at from plans_private.community_drafts order by updated_at desc limit 100) x),'[]'::jsonb),
   'sources',coalesce((select jsonb_agg(x order by x.title) from(select id,content->>'title' as title from public.reading_plan_versions where published limit 100)x),'[]'::jsonb));
 elsif p_action='admin_source' then
  select * into version from public.reading_plan_versions where id=p_data->>'version_id' and published;
  if not found then raise exception 'Source study unavailable';end if;
  select coalesce(jsonb_agg(jsonb_build_object('title',s.title,'passages',s.passages,'devotional',s.devotional,'questions',s.questions,'practice',s.practice,'credits',s.credits) order by session_number),'[]') into sessions from public.reading_plan_sessions s where s.version_id=version.id;
  return version.content||jsonb_build_object('sessions',sessions,'rights_approved',false);
 elsif p_action='admin_draft_get' then
  select * into strict draft from plans_private.community_drafts where id=(p_data->>'id')::uuid;
  return to_jsonb(draft);
 elsif p_action='admin_draft_save' then
  key:=(p_data->>'id')::uuid;document:=p_data->'document';revision:=coalesce((p_data->>'revision')::bigint,0);
  if key is null or jsonb_typeof(document)<>'object' or length(document::text)>1500000 then raise exception 'Study draft is invalid or too large';end if;
  perform pg_advisory_xact_lock(hashtextextended('community-draft:'||key::text,0));
  select * into draft from plans_private.community_drafts where id=key for update;
  if found then
   if draft.published_run is not null then raise exception 'Published content is frozen. Create a new draft to make changes.';end if;
   if draft.revision<>revision then raise sqlstate 'PT409' using message='Another admin updated this draft. Reload before saving.';end if;
   update plans_private.community_drafts set document=community_action.document,revision=revision+1,updated_at=now() where id=key returning * into draft;
  else
   if revision<>0 then raise sqlstate 'PT409' using message='Draft no longer exists';end if;
   insert into plans_private.community_drafts(id,author_id,document) values(key,me,document) returning * into draft;
  end if;
  return to_jsonb(draft);
 elsif p_action='admin_publish' then
  select * into strict draft from plans_private.community_drafts where id=(p_data->>'id')::uuid for update;
  if draft.published_run is not null then return jsonb_build_object('id',draft.published_run);end if;
  if draft.revision<>(p_data->>'revision')::bigint then raise sqlstate 'PT409' using message='The draft changed. Review it again before publishing.';end if;
  document:=draft.document;sessions:=document->'sessions';zone:=p_data->>'timezone';
  if not exists(select 1 from pg_timezone_names where name=zone) then raise exception 'Choose a valid IANA timezone';end if;
  starts:=(p_data->>'start_local')::timestamp at time zone zone;
  if starts at time zone zone is distinct from (p_data->>'start_local')::timestamp then raise exception 'That local time does not exist because of daylight-saving time. Choose another release time.';end if;
  if starts is null or starts<now()-interval '1 minute' then raise exception 'Choose a future starting date and release time';end if;
  if coalesce((document->>'rights_approved')::boolean,false) is not true or length(trim(coalesce(document->>'title',''))) not between 1 and 120
   or length(trim(coalesce(document->>'description',''))) not between 10 and 3000 or length(trim(coalesce(document->>'author',''))) not between 1 and 120
   or length(trim(coalesce(document->>'credits',''))) not between 5 and 10000 or length(coalesce(document->>'minutes',''))>80 then raise exception 'Add a title, purpose, human author, credits and rights approval';end if;
  if jsonb_typeof(sessions)<>'array' or jsonb_array_length(sessions) not between 1 and 366 then raise exception 'Add 1–366 study days';end if;
  foreach text_body in array array[document->>'sourceUrl'] loop
   if coalesce(text_body,'')<>'' and text_body!~'^https://[^[:space:]]+$' then raise exception 'Source links must use HTTPS';end if;
  end loop;
  for item in select value from jsonb_array_elements(sessions) loop
   if length(trim(coalesce(item->>'title',''))) not between 1 and 300 or jsonb_typeof(item->'passages')<>'array' or jsonb_array_length(item->'passages') not between 1 and 20
    or length(coalesce(item->>'devotional',''))>100000 or length(coalesce(item->>'practice',''))>10000 or length(coalesce(item->>'credits',''))>10000
    or jsonb_typeof(coalesce(item->'questions','[]'))<>'array' or length(coalesce(item->'questions','[]')::text)>20000 then raise exception 'Check each day’s title, passage, text and questions';end if;
   if exists(select 1 from jsonb_array_elements(coalesce(item->'questions','[]')) q where jsonb_typeof(q)<>'string' or length(q#>>'{}')>2000) then raise exception 'Questions must be plain text, up to 2,000 characters each';end if;
   for passage in select value from jsonb_array_elements(item->'passages') loop
    if coalesce(passage->>'book','')!~'^[A-Z0-9]{3}$' or coalesce((passage->>'chapter')::integer,0) not between 1 and plans_private.community_book_chapters(passage->>'book')
     or coalesce((passage->>'verse')::integer,1) not between 1 and 200 or coalesce((passage->>'endVerse')::integer,coalesce((passage->>'verse')::integer,1)) not between coalesce((passage->>'verse')::integer,1) and 200 then raise exception 'Invalid Bible passage';end if;
   end loop;
  end loop;
  study_id:='community-'||replace(draft.id::text,'-','');version_id:=study_id||'-v1';
  insert into public.reading_plan_studies(id,author_id,published) values(study_id,me,true);
  insert into public.reading_plan_versions(id,study_id,version,content,session_count) values(version_id,study_id,1,document-'sessions'-'rights_approved'-'schedule',jsonb_array_length(sessions));
  n:=0;for item in select value from jsonb_array_elements(sessions) loop
   n:=n+1;insert into public.reading_plan_sessions(version_id,session_number,title,passages,devotional,questions,practice,credits)
   values(version_id,n,item->>'title',item->'passages',nullif(item->>'devotional',''),coalesce(item->'questions','[]'),nullif(item->>'practice',''),nullif(item->>'credits',''));
  end loop;
  update public.reading_plan_versions set published=true where id=version_id;
  insert into public.reading_plan_runs(version_id,owner_id,mode,timezone,starts_at) values(version_id,me,'community',zone,starts) returning * into run;
  insert into public.reading_plan_members(run_id,user_id,role) values(run.id,me,'leader');
  update plans_private.community_drafts set published_run=run.id where id=draft.id;
  insert into plans_private.community_audit(actor,run_id,action) values(me,run.id,'publish');
  return jsonb_build_object('id',run.id);
 elsif p_action='catalog' then
  select coalesce(jsonb_agg(x order by x.starts_at desc),'[]') into rows from (
   select r.id,r.timezone,r.starts_at,r.community_state,v.content,v.session_count,
    exists(select 1 from public.reading_plan_members m where m.run_id=r.id and m.user_id=me and m.removed_at is null) as joined,
    (select count(*) from public.reading_plan_members m where m.run_id=r.id and m.removed_at is null) as participants,
    coalesce((select display_name from public.profiles where id=r.owner_id),'Study leader') as leader,
    plans_private.community_release(r.id,v.session_count+1) as ends_at
   from public.reading_plan_runs r join public.reading_plan_versions v on v.id=r.version_id
   where r.mode='community' and v.published and (r.community_state='published' or exists(select 1 from public.reading_plan_members m where m.run_id=r.id and m.user_id=me and m.removed_at is null) or admin)
   and (coalesce(p_data->>'filter','all')='all' or p_data->>'filter'='joined' and exists(select 1 from public.reading_plan_members m where m.run_id=r.id and m.user_id=me and m.removed_at is null) or p_data->>'filter'='upcoming' and r.starts_at>now() or p_data->>'filter'='current' and r.starts_at<=now() and plans_private.community_release(r.id,v.session_count+1)>now() or p_data->>'filter'='finished' and plans_private.community_release(r.id,v.session_count+1)<=now())
   order by r.starts_at desc,r.id offset offset_rows limit 21
  )x;
  return jsonb_build_object('rows',rows,'admin',admin,'now',now());
 end if;
 key:=(p_data->>'run_id')::uuid;
 if p_action='archive' then
  select * into run from public.reading_plan_runs where id=key and mode='community' for update;
 else
  select * into run from public.reading_plan_runs where id=key and mode='community' for share;
 end if;
 if not found then raise exception 'Community study unavailable';end if;
 leader:=plans_private.community_leader(run.id);
 select exists(select 1 from public.reading_plan_members where run_id=run.id and user_id=me and removed_at is null) into member;
 if p_action='join' then
  perform pg_advisory_xact_lock(hashtextextended(run.id::text||me::text,0));
  if run.community_state<>'published' and not admin then raise exception 'This study is archived';end if;
  if exists(select 1 from public.reading_plan_members where run_id=run.id and user_id=me and removed_at is not null and left_at is null) then raise insufficient_privilege using message='Your participation in this study was removed. Contact the leader.';end if;
  insert into public.reading_plan_members(run_id,user_id) values(run.id,me) on conflict(run_id,user_id) do update set removed_at=null,left_at=null;
  return jsonb_build_object('ok',true);
 elsif p_action='overview' then
  if run.community_state='archived' and not member and not leader then raise insufficient_privilege;end if;
  select * into version from public.reading_plan_versions where id=run.version_id;
  select jsonb_agg(jsonb_build_object('number',s.session_number,'title',s.title,'release_at',plans_private.community_release(run.id,s.session_number),'available',plans_private.community_release(run.id,s.session_number)<=least(now(),coalesce(run.archived_at,now())),'completed',member and exists(select 1 from public.reading_plan_progress p where p.run_id=run.id and p.user_id=me and p.session_number=s.session_number and p.completed)) order by s.session_number) into sessions from public.reading_plan_sessions s where s.version_id=run.version_id;
  return jsonb_build_object('run',run,'content',version.content,'sessions',sessions,'joined',member,'moderator',leader,'now',now());
 end if;
 if not member and not(leader and p_action in ('archive','remove_member','reports','resolve_report')) then raise insufficient_privilege using message='Join this study to read and respond.';end if;
 if p_action='leave' then
  if exists(select 1 from public.reading_plan_members where run_id=run.id and user_id=me and role='leader') then raise exception 'Study leaders must archive the study instead of leaving.';end if;
  perform pg_advisory_xact_lock(hashtextextended(run.id::text||me::text,0));
  delete from public.reading_plan_replies where user_id=me and response_id in(select id from public.reading_plan_responses where run_id=run.id);
  delete from public.reading_plan_responses where run_id=run.id and user_id=me;
  delete from public.reading_plan_progress where run_id=run.id and user_id=me;
  update public.reading_plan_members set removed_at=now(),left_at=now() where run_id=run.id and user_id=me;
  return jsonb_build_object('ok',true);
 elsif p_action in ('archive','remove_member','reports','resolve_report') then
  if not leader then raise insufficient_privilege;end if;
  if p_action='archive' then update public.reading_plan_runs set community_state='archived',archived_at=coalesce(archived_at,now()) where id=run.id;
  elsif p_action='remove_member' then
   target:=(p_data->>'user_id')::uuid;
   perform pg_advisory_xact_lock(hashtextextended(run.id::text||target::text,0));
   if exists(select 1 from public.reading_plan_members where run_id=run.id and user_id=target and role='leader') then raise exception 'Cannot remove a study leader';end if;
   update public.reading_plan_members set removed_at=now(),left_at=null where run_id=run.id and user_id=target;
  elsif p_action='reports' then
   return coalesce((select jsonb_agg(x order by x.created_at) from (select a.*,coalesce(nullif(a.evidence,''),p.body,q.body) as body from plans_private.community_reports a left join public.reading_plan_responses p on p.id=a.response_id left join public.reading_plan_replies q on q.id=a.reply_id where a.run_id=run.id and not a.resolved order by a.created_at offset offset_rows limit 21)x),'[]');
  else update plans_private.community_reports set resolved=true where id=(p_data->>'id')::uuid and run_id=run.id;end if;
  insert into plans_private.community_audit(actor,run_id,action,target) values(me,run.id,p_action,target);
  return jsonb_build_object('ok',true);
 end if;
 day:=coalesce((p_data->>'day')::integer,0);
 if not exists(select 1 from public.reading_plan_sessions where version_id=run.version_id and session_number=day) or plans_private.community_release(run.id,day)>least(now(),coalesce(run.archived_at,now())) then raise insufficient_privilege using message='This study day has not been released yet.';end if;
 if p_action='day' then
  select to_jsonb(s) into item from public.reading_plan_sessions s where s.version_id=run.version_id and session_number=day;
  select to_jsonb(p) into result from public.reading_plan_progress p where p.run_id=run.id and p.user_id=me and p.session_number=day;
  return jsonb_build_object('session',item,'progress',result,'archived',run.community_state='archived','moderator',leader);
 elsif p_action='discussion' then
  select coalesce(jsonb_agg(x order by x.pinned desc,x.created_at,x.id),'[]') into rows from (
   select p.*,coalesce(u.display_name,'Study participant') as author,(p.user_id=me) as own,
    (select count(*) from public.reading_plan_replies q where q.response_id=p.id and plans_private.community_visible(run.id,day,q.user_id)) as reply_count
   from public.reading_plan_responses p left join public.profiles u on u.id=p.user_id
   where p.run_id=run.id and p.session_number=day and plans_private.community_visible(run.id,day,p.user_id)
   order by p.pinned desc,p.created_at,p.id offset offset_rows limit 21
  )x;return rows;
 elsif p_action='replies' then
  select * into post from public.reading_plan_responses where id=(p_data->>'response_id')::uuid and run_id=run.id and session_number=day;
  if not found or not plans_private.community_visible(run.id,day,post.user_id) then raise insufficient_privilege;end if;
  return coalesce((select jsonb_agg(x order by x.created_at,x.id) from (
   select q.*,coalesce(u.display_name,'Study participant') as author,(q.user_id=me) as own from public.reading_plan_replies q left join public.profiles u on u.id=q.user_id
   where q.response_id=post.id and plans_private.community_visible(run.id,day,q.user_id) order by q.created_at,q.id offset offset_rows limit 21)x),'[]');
 end if;
 if run.community_state='archived' then raise exception 'This study is archived. You can revisit it, but discussion is closed.';end if;
 -- Serializing writes by participant makes leave/removal and rate checks deterministic.
 perform pg_advisory_xact_lock(hashtextextended(run.id::text||me::text,0));
 if not exists(select 1 from public.reading_plan_members where run_id=run.id and user_id=me and removed_at is null) then raise insufficient_privilege;end if;
 text_body:=trim(coalesce(p_data->>'body',''));revision:=coalesce((p_data->>'revision')::bigint,0);
 if p_action='private_save' then
  if length(coalesce(p_data->>'reflection',''))>20000 then raise exception 'Private reflections can contain up to 20,000 characters';end if;
  select to_jsonb(p) into result from public.reading_plan_progress p where p.run_id=run.id and p.user_id=me and p.session_number=day;
  if result is not null and result->>'reflection'=coalesce(p_data->>'reflection','') and (result->>'completed')::boolean=coalesce((p_data->>'completed')::boolean,false) then return result;end if;
  if revision=0 then
   insert into public.reading_plan_progress(run_id,version_id,user_id,session_number,completed,reflection)
    values(run.id,run.version_id,me,day,coalesce((p_data->>'completed')::boolean,false),coalesce(p_data->>'reflection','')) on conflict do nothing;
   if not found then raise sqlstate 'PT409' using message='A saved reflection already exists. Reload the saved copy before choosing what to keep.';end if;
   return (select to_jsonb(p) from public.reading_plan_progress p where p.run_id=run.id and p.user_id=me and p.session_number=day);
  end if;
  update public.reading_plan_progress set completed=coalesce((p_data->>'completed')::boolean,false),reflection=coalesce(p_data->>'reflection',''),revision=revision+1,updated_at=now()
   where run_id=run.id and user_id=me and session_number=day and reading_plan_progress.revision=community_action.revision returning to_jsonb(reading_plan_progress.*) into result;
  if not found then raise sqlstate 'PT409' using message='This private reflection changed on another device. Your draft is still on this device. Reload the saved copy before choosing what to keep.';end if;return result;
 elsif p_action='post' then
  if length(text_body) not between 1 and 20000 then raise exception 'Write a response of 1–20,000 characters';end if;
  key:=(p_data->>'id')::uuid;
  if key is null then raise exception 'A request ID is required';end if;
  select * into post from public.reading_plan_responses where id=key;
  if found then
   if post.user_id<>me or post.run_id<>run.id or post.session_number<>day or post.body<>text_body then raise sqlstate 'PT409' using message='This response request was already used.';end if;
   return to_jsonb(post);
  end if;
  if (select count(*) from public.reading_plan_responses where user_id=me and created_at>now()-interval '1 minute')>=10 then raise sqlstate 'PT429' using message='Please wait a minute before sharing again.';end if;
  if coalesce((p_data->>'guidance')::boolean,false) and not leader then raise insufficient_privilege;end if;
  insert into public.reading_plan_responses(id,run_id,version_id,user_id,session_number,body,guidance) values(key,run.id,run.version_id,me,day,text_body,leader and coalesce((p_data->>'guidance')::boolean,false)) returning to_jsonb(reading_plan_responses.*) into result;return result;
 end if;
 select * into post from public.reading_plan_responses where id=(p_data->>'response_id')::uuid and run_id=run.id and session_number=day for update;
 if not found or not plans_private.community_visible(run.id,day,post.user_id) then raise insufficient_privilege using message='Response unavailable';end if;
 if p_action='report' then
  if length(text_body) not between 5 and 2000 then raise exception 'Add a report reason of 5–2,000 characters';end if;
  if (select count(*) from plans_private.community_reports where reporter=me and created_at>now()-interval '1 day')>=10 then raise sqlstate 'PT429' using message='Your reports have been received. Please try again tomorrow.';end if;
  target:=(p_data->>'reply_id')::uuid;
  if target is not null and not exists(select 1 from public.reading_plan_replies where id=target and response_id=post.id and plans_private.community_visible(run.id,day,user_id)) then raise insufficient_privilege;end if;
  insert into plans_private.community_reports(reporter,run_id,response_id,reply_id,reason,evidence) values(me,run.id,case when target is null then post.id else null end,target,text_body,case when target is null then post.body else (select body from public.reading_plan_replies where id=target) end);return jsonb_build_object('ok',true);
 elsif p_action='reply' then
  if post.deleted_at is not null then raise exception 'This response was removed; its thread is closed';end if;
  if length(text_body) not between 1 and 10000 then raise exception 'Write a reply of 1–10,000 characters';end if;
  key:=(p_data->>'id')::uuid;
  if key is null then raise exception 'A request ID is required';end if;
  select * into reply from public.reading_plan_replies where id=key;
  if found then
   if reply.user_id<>me or reply.response_id<>post.id or reply.body<>text_body then raise sqlstate 'PT409' using message='This reply request was already used.';end if;return to_jsonb(reply);
  end if;
  if (select count(*) from public.reading_plan_replies where user_id=me and created_at>now()-interval '1 minute')>=20 then raise sqlstate 'PT429' using message='Please wait a minute before replying again.';end if;
  insert into public.reading_plan_replies(id,response_id,user_id,body) values(key,post.id,me,text_body) returning to_jsonb(reading_plan_replies.*) into result;return result;
 elsif p_action in ('edit_post','delete_post','pin') then
  if p_action='pin' then
   if not leader then raise insufficient_privilege;end if;
   update public.reading_plan_responses set pinned=coalesce((p_data->>'pinned')::boolean,false) where id=post.id;
  else
   if post.user_id<>me and not(p_action='delete_post' and leader) then raise insufficient_privilege;end if;
   if post.revision<>revision then raise sqlstate 'PT409' using message='This response changed. Refresh before editing.';end if;
   if p_action='edit_post' then
    if post.deleted_at is not null or length(text_body) not between 1 and 20000 then raise exception 'Response is removed or invalid';end if;
    update public.reading_plan_responses set body=text_body,revision=revision+1,edited_at=now() where id=post.id;
   else update public.reading_plan_responses set body='[Response removed]',deleted_at=now(),pinned=false,revision=revision+1 where id=post.id;end if;
  end if;
 elsif p_action in ('edit_reply','delete_reply') then
  select * into reply from public.reading_plan_replies where id=(p_data->>'reply_id')::uuid and response_id=post.id for update;
  if not found or (reply.user_id<>me and not(p_action='delete_reply' and leader)) then raise insufficient_privilege;end if;
  if reply.revision<>revision then raise sqlstate 'PT409' using message='This reply changed. Refresh before editing.';end if;
  if p_action='edit_reply' then
   if reply.deleted_at is not null or length(text_body) not between 1 and 10000 then raise exception 'Reply is removed or invalid';end if;
   update public.reading_plan_replies set body=text_body,revision=revision+1,edited_at=now() where id=reply.id;
  else update public.reading_plan_replies set body='[Reply removed]',deleted_at=now(),revision=revision+1 where id=reply.id;end if;
 else raise exception 'Unknown community study action';end if;
 insert into plans_private.community_audit(actor,run_id,action,target) values(me,run.id,p_action,coalesce(reply.id,post.id));
 return jsonb_build_object('ok',true);
end;
$function$;
revoke all on function plans_private.community_action(text,jsonb) from public,anon;
grant execute on function plans_private.community_action(text,jsonb) to authenticated;
create or replace function public.community_plan(p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select plans_private.community_action(p_action,p_data); $$;
revoke all on function public.community_plan(text,jsonb) from public,anon;
grant execute on function public.community_plan(text,jsonb) to authenticated;

notify pgrst, 'reload schema';
