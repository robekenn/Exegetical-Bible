-- Custom definitions are private to their creator and enrolled groups until
-- an admin approves catalog distribution. Published text is immutable.
alter table public.reading_plan_sessions add column if not exists flow jsonb;
alter table public.reading_plan_sessions drop constraint if exists reading_plan_sessions_passages_check;
alter table public.reading_plan_sessions add constraint reading_plan_sessions_passages_check check(jsonb_typeof(passages)='array' and jsonb_array_length(passages) between 0 and 20 and length(passages::text)<=12000);
create table if not exists plans_private.creator_definitions(
 study_id text primary key references public.reading_plan_studies(id) on delete cascade,
 review_status text not null default 'private' check(review_status in ('private','pending','approved','rejected','removed')),
 review_note text not null default ''
);
alter table plans_private.creator_definitions add column if not exists approved_version text references public.reading_plan_versions(id);
create table if not exists plans_private.creator_drafts(
 id uuid primary key,author_id uuid not null references auth.users(id) on delete cascade,
 study_id text references public.reading_plan_studies(id),source_version text references public.reading_plan_versions(id),
 document jsonb not null check(length(document::text)<=1500000),revision bigint not null default 1,
 published_version text references public.reading_plan_versions(id),updated_at timestamptz not null default now()
);
create table if not exists plans_private.creator_withdrawals(version_id text primary key references public.reading_plan_versions(id),reason text not null);
create table if not exists plans_private.creator_reports(id uuid primary key default gen_random_uuid(),reporter uuid references auth.users(id) on delete set null,study_id text not null references public.reading_plan_studies(id),reason text not null check(length(reason) between 5 and 2000),created_at timestamptz not null default now(),resolved boolean not null default false);
create index if not exists creator_drafts_author on plans_private.creator_drafts(author_id,updated_at desc);
create index if not exists creator_drafts_study on plans_private.creator_drafts(study_id);
create index if not exists creator_drafts_source on plans_private.creator_drafts(source_version);
create index if not exists creator_drafts_published on plans_private.creator_drafts(published_version);
create index if not exists creator_reports_study on plans_private.creator_reports(study_id) where not resolved;
create index if not exists creator_reports_reporter on plans_private.creator_reports(reporter,created_at);
create index if not exists creator_approved_version on plans_private.creator_definitions(approved_version);
alter table plans_private.creator_definitions enable row level security;
alter table plans_private.creator_drafts enable row level security;
alter table plans_private.creator_withdrawals enable row level security;
alter table plans_private.creator_reports enable row level security;
revoke all on plans_private.creator_definitions,plans_private.creator_drafts,plans_private.creator_withdrawals,plans_private.creator_reports from public,anon,authenticated;
create or replace function plans_private.creator_readable(p_study text,p_version text default null) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from plans_private.creator_definitions where study_id=p_study) or (
 auth.uid() is not null and beta_private.enabled() and
 (plans_private.community_admin() or (not exists(select 1 from plans_private.creator_withdrawals where version_id=p_version) and
 (exists(select 1 from public.reading_plan_studies where id=p_study and author_id=auth.uid()) or
 exists(select 1 from plans_private.creator_definitions where study_id=p_study and approved_version is not null and (p_version is null or approved_version=p_version)) or
 exists(select 1 from public.reading_plan_members m join public.reading_plan_runs r on r.id=m.run_id join public.reading_plan_versions v on v.id=r.version_id where v.study_id=p_study and (p_version is null or v.id=p_version) and m.user_id=auth.uid() and m.removed_at is null)))));
$$;
revoke all on function plans_private.creator_readable(text,text) from public,anon;
grant execute on function plans_private.creator_readable(text,text) to authenticated;
drop policy if exists "Creator definition privacy" on public.reading_plan_studies;
create policy "Creator definition privacy" on public.reading_plan_studies as restrictive for select to authenticated using(plans_private.creator_readable(id));
drop policy if exists "Creator version privacy" on public.reading_plan_versions;
create policy "Creator version privacy" on public.reading_plan_versions as restrictive for select to authenticated using(plans_private.creator_readable(study_id,id));
drop policy if exists "Creator session privacy" on public.reading_plan_sessions;
create policy "Creator session privacy" on public.reading_plan_sessions as restrictive for select to authenticated using(exists(select 1 from public.reading_plan_versions v where v.id=version_id and plans_private.creator_readable(v.study_id,v.id)));

-- Wrap, never expose, the invited-group engine. Provision all layers atomically.
do $$declare definition text;begin
 select pg_get_functiondef('plans_private.community_action(text,jsonb)'::regprocedure) into definition;
 if position('creator_list' in definition)=0 then
  if position('group_create' in definition)=0 then raise exception 'Install invited groups first';end if;
  execute replace(definition,'community_action','creator_group_base');
 end if;
end;$$;
revoke all on function plans_private.creator_group_base(text,jsonb) from public,anon,authenticated;

create or replace function plans_private.validate_creator_document(d jsonb) returns void language plpgsql set search_path='' as $$
declare s jsonb; step jsonb; p jsonb; ids text[]; reflections int; discussions int; n int;begin
 if exists(select 1 from unnest(array['title','description','author','credits','minutes','sourceUrl','origin','permission']) field where d?field and jsonb_typeof(d->field)<>'string') then raise exception 'Study details must be plain text';end if;
 if jsonb_typeof(d)<>'object' or length(d::text)>1500000 or length(trim(coalesce(d->>'title',''))) not between 1 and 120 or length(trim(coalesce(d->>'description',''))) not between 10 and 3000 or length(trim(coalesce(d->>'author',''))) not between 1 and 120 or length(trim(coalesce(d->>'credits',''))) not between 5 and 10000 or length(coalesce(d->>'minutes',''))>80 then raise exception 'Add a title, purpose, human author and credits';end if;
 if jsonb_typeof(d->'rights_approved') is distinct from 'boolean' or jsonb_typeof(d->'allowReuse') is distinct from 'boolean' then raise exception 'Confirm authorship and reuse choices';end if;
 if coalesce(d->>'origin','') not in ('original','reused','mixed') or coalesce((d->>'rights_approved')::boolean,false) is not true or (d->>'origin'<>'original' and length(trim(coalesce(d->>'permission','')))<5) or length(coalesce(d->>'permission',''))>10000 then raise exception 'Confirm human authorship and reuse permission';end if;
 if coalesce(d->>'sourceUrl','')<>'' and d->>'sourceUrl'!~'^https://[^[:space:]]+$' then raise exception 'Source links must use HTTPS';end if;
 if jsonb_typeof(d->'sessions')<>'array' or jsonb_array_length(d->'sessions') not between 1 and 366 then raise exception 'Use 1–366 sessions';end if;
 for s in select value from jsonb_array_elements(d->'sessions') loop
  if length(trim(coalesce(s->>'title',''))) not between 1 and 300 or jsonb_typeof(s->'passages')<>'array' or jsonb_array_length(s->'passages')>20 or length((s->'passages')::text)>12000 or jsonb_typeof(s->'flow')<>'array' or jsonb_array_length(s->'flow') not between 1 and 40 or jsonb_typeof(s->'questions')<>'array' or length((s->'questions')::text)>20000 or length(coalesce(s->>'credits',''))>10000 then raise exception 'Check session titles, passages, blocks and questions';end if;
  if exists(select 1 from jsonb_array_elements(s->'questions') q where jsonb_typeof(q)<>'string' or length(q#>>'{}')>2000) then raise exception 'Questions must be plain text';end if;
  for p in select value from jsonb_array_elements(s->'passages') loop
   if plans_private.community_book_chapters(p->>'book') is null or jsonb_typeof(p->'chapter') is distinct from 'number' or coalesce(p->>'chapter','')!~'^[0-9]+$' or (p?'verse' and (jsonb_typeof(p->'verse')<>'number' or p->>'verse'!~'^[0-9]+$')) or (p?'endVerse' and (jsonb_typeof(p->'endVerse')<>'number' or p->>'endVerse'!~'^[0-9]+$')) or coalesce(p->>'book','')!~'^[A-Z0-9]{3}$' or coalesce((p->>'chapter')::int,0) not between 1 and plans_private.community_book_chapters(p->>'book') or coalesce((p->>'verse')::int,1) not between 1 and 200 or coalesce((p->>'endVerse')::int,coalesce((p->>'verse')::int,1)) not between coalesce((p->>'verse')::int,1) and 200 then raise exception 'Invalid Scripture reference';end if;
  end loop;
  ids:='{}';reflections:=0;discussions:=0;
  for step in select value from jsonb_array_elements(s->'flow') loop
   if jsonb_typeof(step->'id') is distinct from 'string' or jsonb_typeof(step->'label') is distinct from 'string' or (step?'optional' and jsonb_typeof(step->'optional')<>'boolean') or (step?'content' and jsonb_typeof(step->'content')<>'string') then raise exception 'Blocks must use plain text';end if;
   if coalesce(step->>'id','')!~'^[a-zA-Z0-9_-]{1,80}$' or (step->>'id')=any(ids) or length(trim(coalesce(step->>'label',''))) not between 1 and 80 or coalesce(step->>'type','') not in ('passage','devotional','reflection','public-reflection') or length(coalesce(step->>'content',''))>100000 then raise exception 'Invalid session block';end if;
   ids:=array_append(ids,step->>'id');
   if step->>'type'='passage' and (jsonb_typeof(step->'passageIndex') is distinct from 'number' or step->>'passageIndex'!~'^[0-9]+$') then raise exception 'Invalid passage block';end if;
   if step->>'type'='passage' and coalesce((step->>'passageIndex')::int,-1) not between 0 and jsonb_array_length(s->'passages')-1 then raise exception 'Reading block has no passage';end if;
   if step->>'type'='devotional' and length(trim(coalesce(step->>'content','')))=0 then raise exception 'Add authored block text';end if;
   if step->>'type'='reflection' then reflections:=reflections+1;end if;
   if step->>'type'='public-reflection' then discussions:=discussions+1;end if;
  end loop;
  if reflections>1 or discussions>1 then raise exception 'Use one private reflection and one discussion per session';end if;
 end loop;
end;$$;
revoke all on function plans_private.validate_creator_document(jsonb) from public,anon,authenticated;

create or replace function plans_private.assert_official_schedule(p_run uuid) returns void language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.reading_plan_runs candidate join public.reading_plan_versions cv on cv.id=candidate.version_id
 join public.reading_plan_runs other on other.id<>candidate.id and other.mode='community' and other.community_state='published'
 join public.reading_plan_versions ov on ov.id=other.version_id
 where candidate.id=p_run and not exists(select 1 from plans_private.invited_runs where run_id=other.id)
 and candidate.starts_at<plans_private.community_release(other.id,ov.session_count+1)
 and other.starts_at<plans_private.community_release(candidate.id,cv.session_count+1)) then
 raise exception 'Another app-wide study overlaps these dates. Choose a start after it ends.';end if;
end;$$;
revoke all on function plans_private.assert_official_schedule(uuid) from public,anon,authenticated;

create or replace function plans_private.community_action(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare me uuid:=auth.uid(); admin boolean; draft plans_private.creator_drafts; definition plans_private.creator_definitions; version public.reading_plan_versions; d jsonb; item jsonb; result jsonb; sessions jsonb; key uuid; sid text; vid text; revision bigint; number int; target text; reason text;
begin
 if me is null or not exists(select 1 from auth.users where id=me) or not beta_private.enabled() then raise insufficient_privilege;end if;
 if auth.jwt()->>'session_id' is not null and not exists(select 1 from auth.sessions where id=(auth.jwt()->>'session_id')::uuid and user_id=me) then raise insufficient_privilege;end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>1600000 then raise exception 'Invalid study request';end if;
 admin:=plans_private.community_admin();
 if p_action='creator_list' then
  return jsonb_build_object('admin',admin,'drafts',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',document->>'title','revision',revision,'published_version',published_version,'updated_at',updated_at) order by updated_at desc) from plans_private.creator_drafts where author_id=me),'[]'::jsonb),'studies',coalesce((select jsonb_agg(x) from (select distinct on(s.id) s.id,v.id as version_id,v.version,v.content->>'title' as title,c.review_status,c.review_note from public.reading_plan_studies s join plans_private.creator_definitions c on c.study_id=s.id join public.reading_plan_versions v on v.study_id=s.id where s.author_id=me and v.published order by s.id,v.version desc)x),'[]'::jsonb),'catalog',coalesce((select jsonb_agg(x) from (select distinct on(s.id) s.id,v.id as version_id,v.content->>'title' as title,v.content->>'description' as description,v.content->>'author' as author,(v.content->>'allowReuse')::boolean as reusable from public.reading_plan_studies s join plans_private.creator_definitions c on c.study_id=s.id join public.reading_plan_versions v on v.study_id=s.id where c.approved_version=v.id and v.published and not exists(select 1 from plans_private.creator_withdrawals w where w.version_id=v.id) order by s.id,v.version desc)x),'[]'::jsonb));
 elsif p_action='creator_save' then
  key:=(p_data->>'id')::uuid;d:=p_data->'document';revision:=coalesce((p_data->>'revision')::bigint,0);
  if key is null or jsonb_typeof(d)<>'object' or length(d::text)>1500000 or jsonb_typeof(d->'sessions')<>'array' or jsonb_array_length(d->'sessions') not between 1 and 366 then raise exception 'Invalid or oversized draft';end if;
  perform pg_advisory_xact_lock(hashtextextended('creator:'||key::text,0));select * into draft from plans_private.creator_drafts where id=key for update;
  if found then
   if draft.author_id<>me then raise insufficient_privilege;end if;
   if draft.published_version is not null then raise exception 'Publish a new revision instead of editing a used version';end if;
   if draft.revision<>revision then raise sqlstate 'PT409' using message='Another device changed this draft. Review the saved copy before overwriting it.';end if;
   update plans_private.creator_drafts set document=d,revision=revision+1,updated_at=now() where id=key returning * into draft;
  else
   if revision<>0 then raise sqlstate 'PT409' using message='This draft no longer exists';end if;
   insert into plans_private.creator_drafts(id,author_id,document) values(key,me,d) returning * into draft;
  end if;return to_jsonb(draft);
 elsif p_action='creator_draft' then
  select * into draft from plans_private.creator_drafts where id=(p_data->>'id')::uuid and author_id=me;
  if not found then raise insufficient_privilege;end if;return to_jsonb(draft);
 elsif p_action='creator_detail' or p_action='creator_fork' then
  select * into version from public.reading_plan_versions where id=p_data->>'version_id' and published;
  if not found or not plans_private.creator_readable(version.study_id,version.id) then raise insufficient_privilege;end if;
  if p_action='creator_fork' and not exists(select 1 from public.reading_plan_studies where id=version.study_id and author_id=me) and coalesce((version.content->>'allowReuse')::boolean,false) is not true then raise insufficient_privilege using message='The author has not permitted copying this study';end if;
  select coalesce(jsonb_agg(to_jsonb(s) order by session_number),'[]'::jsonb) into sessions from public.reading_plan_sessions s where s.version_id=version.id;
  return jsonb_build_object('version_id',version.id,'study_id',version.study_id,'content',version.content,'sessions',sessions,'own',exists(select 1 from public.reading_plan_studies where id=version.study_id and author_id=me));
 elsif p_action='creator_copy' then
  key:=(p_data->>'id')::uuid;
  perform pg_advisory_xact_lock(hashtextextended('creator:'||key::text,0));
  select * into draft from plans_private.creator_drafts where id=key;
  if found then if draft.author_id<>me then raise insufficient_privilege;end if;return to_jsonb(draft);end if;
  result:=plans_private.community_action('creator_fork',jsonb_build_object('version_id',p_data->>'version_id'));
  sid:=case when (result->>'own')::boolean then result->>'study_id' else null end;
  d:=p_data->'document';if key is null or jsonb_typeof(d)<>'object' or length(d::text)>1500000 then raise exception 'Invalid draft';end if;
  insert into plans_private.creator_drafts(id,author_id,study_id,source_version,document) values(key,me,sid,p_data->>'version_id',d) returning * into draft;return to_jsonb(draft);
 elsif p_action='creator_publish' then
  key:=(p_data->>'id')::uuid;select * into draft from plans_private.creator_drafts where id=key for update;
  if not found or draft.author_id<>me then raise insufficient_privilege;end if;
  if draft.published_version is not null then return jsonb_build_object('version_id',draft.published_version);end if;
  if draft.revision is distinct from (p_data->>'revision')::bigint then raise sqlstate 'PT409' using message='The draft changed. Preview it again before publishing.';end if;
  d:=draft.document;perform plans_private.validate_creator_document(d);
  sid:=coalesce(draft.study_id,'creator-'||replace(key::text,'-',''));
  perform pg_advisory_xact_lock(hashtextextended(sid,0));
  if exists(select 1 from public.reading_plan_studies where id=sid and author_id is distinct from me) then raise insufficient_privilege;end if;
  insert into public.reading_plan_studies(id,author_id,published) values(sid,me,true) on conflict(id) do nothing;
  insert into plans_private.creator_definitions(study_id) values(sid) on conflict(study_id) do update set review_status='private',review_note='';
  select coalesce(max(v.version),0)+1 into number from public.reading_plan_versions v where v.study_id=sid;vid:=sid||'-v'||number;
  if draft.source_version is not null then
   select * into version from public.reading_plan_versions where id=draft.source_version;
   if version.study_id<>sid then
    if coalesce((version.content->>'allowReuse')::boolean,false) is not true then raise insufficient_privilege;end if;
    d:=jsonb_set(d,'{basedOn}',jsonb_build_object('version',version.id,'author',version.content->>'author','title',version.content->>'title','credits',version.content->>'credits','permission',version.content->>'permission','sourceUrl',version.content->>'sourceUrl'));
    d:=jsonb_set(d,'{credits}',to_jsonb((d->>'credits')||E'\nBased on '||(version.content->>'title')||' by '||(version.content->>'author')||E'\n'||(version.content->>'credits')));
   end if;
  end if;
  insert into public.reading_plan_versions(id,study_id,version,content,session_count) values(vid,sid,number,d-'sessions'-'rights_approved',jsonb_array_length(d->'sessions'));
  number:=0;for item in select value from jsonb_array_elements(d->'sessions') loop
   number:=number+1;insert into public.reading_plan_sessions(version_id,session_number,title,passages,questions,credits,flow) values(vid,number,item->>'title',item->'passages',item->'questions',nullif(item->>'credits',''),item->'flow');
  end loop;
  update public.reading_plan_versions set published=true where id=vid;
  update plans_private.creator_drafts set study_id=sid,published_version=vid where id=key;
  return jsonb_build_object('version_id',vid);
 elsif p_action='creator_submit' then
  sid:=p_data->>'study_id';if not exists(select 1 from public.reading_plan_studies where id=sid and author_id=me) then raise insufficient_privilege;end if;
  update plans_private.creator_definitions set review_status='pending',review_note='' where study_id=sid and review_status<>'removed';return '{}'::jsonb;
 elsif p_action='creator_official' then
  if not admin then raise insufficient_privilege;end if;
  select v.* into version from public.reading_plan_versions v join plans_private.creator_definitions c on c.study_id=v.study_id where v.id=p_data->>'version_id' and v.published and c.approved_version=v.id and not exists(select 1 from plans_private.creator_withdrawals w where w.version_id=v.id);
  if not found then raise exception 'Approve this version for public use first';end if;
  key:=(p_data->>'id')::uuid;perform pg_advisory_xact_lock(hashtextextended('official:'||key::text,0));
  if exists(select 1 from public.reading_plan_runs where id=key) then
   if exists(select 1 from public.reading_plan_runs where id=key and owner_id=me and version_id=version.id) and not exists(select 1 from plans_private.invited_runs where run_id=key) then return jsonb_build_object('id',key);end if;raise insufficient_privilege;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('official-study-calendar',0));
  result:=plans_private.creator_group_base('group_create',p_data||'{"flexible":false}'::jsonb);delete from plans_private.invited_runs where run_id=(result->>'id')::uuid;
  perform plans_private.assert_official_schedule((result->>'id')::uuid);
  insert into plans_private.community_audit(actor,run_id,action) values(me,(result->>'id')::uuid,'creator_official');return result;
 elsif p_action='creator_report' then
  sid:=p_data->>'study_id';if not exists(select 1 from public.reading_plan_versions where id=p_data->>'version_id' and study_id=sid and published) or not plans_private.creator_readable(sid,p_data->>'version_id') or not exists(select 1 from plans_private.creator_definitions where study_id=sid) then raise insufficient_privilege;end if;
  if (select count(*) from plans_private.creator_reports where reporter=me and created_at>now()-interval '1 day')>=20 then raise exception 'Daily report limit reached';end if;
  insert into plans_private.creator_reports(reporter,study_id,reason) values(me,sid,trim(p_data->>'reason'));return '{}'::jsonb;
 elsif p_action='creator_queue' then
  if not admin then raise insufficient_privilege;end if;
  return jsonb_build_object('submissions',coalesce((select jsonb_agg(x) from (select distinct on(c.study_id) c.study_id,c.review_status,v.id as version_id,v.content->>'title' as title from plans_private.creator_definitions c join public.reading_plan_versions v on v.study_id=c.study_id where c.review_status='pending' and v.published order by c.study_id,v.version desc)x),'[]'::jsonb),'reports',coalesce((select jsonb_agg(to_jsonb(r)) from plans_private.creator_reports r where not resolved),'[]'::jsonb));
 elsif p_action='creator_review_version' then
  if not admin then raise insufficient_privilege;end if;
  select v.* into version from public.reading_plan_versions v join plans_private.creator_definitions c on c.study_id=v.study_id where v.study_id=p_data->>'study_id' and v.published order by v.version desc limit 1;
  if not found then raise exception 'Study unavailable';end if;return jsonb_build_object('version_id',version.id);
 elsif p_action in ('creator_review','creator_withdraw') then
  sid:=p_data->>'study_id';target:=p_data->>'decision';reason:=coalesce(p_data->>'reason','');
  if p_action='creator_withdraw' then
   if not exists(select 1 from public.reading_plan_studies where id=sid and author_id=me) then raise insufficient_privilege;end if;target:='removed';reason:='Withdrawn by the creator';
  elsif not admin then raise insufficient_privilege;end if;
  perform pg_advisory_xact_lock(hashtextextended(sid,0));
  if target not in ('approved','rejected','removed') then raise exception 'Choose a review decision';end if;
  if p_action='creator_review' and p_data->>'version_id' is distinct from (select id from public.reading_plan_versions where study_id=sid and published order by version desc limit 1) then raise sqlstate 'PT409' using message='A new revision was published. Review that version first.';end if;
  update plans_private.creator_definitions set review_status=target,review_note=left(reason,2000),approved_version=case when target='approved' then p_data->>'version_id' when target='removed' then null else approved_version end where study_id=sid;
  if target='removed' then
   insert into plans_private.creator_withdrawals(version_id,reason) select id,left(reason,2000) from public.reading_plan_versions where study_id=sid on conflict(version_id) do nothing;
   update public.reading_plan_runs set community_state='archived',archived_at=coalesce(archived_at,now()) where version_id in(select id from public.reading_plan_versions where study_id=sid);
  end if;
  insert into plans_private.community_audit(actor,action) values(me,'creator_'||target||':'||sid);
  update plans_private.creator_reports set resolved=true where study_id=sid;return '{}'::jsonb;
 elsif p_action like 'creator_%' then raise exception 'Unknown creator action';
 end if;
 -- Do not let the group's privileged create/source operations bypass private
 -- definition visibility or the author's explicit permission to copy material.
 if p_action in ('group_create','admin_source') then
  select * into version from public.reading_plan_versions where id=p_data->>'version_id';
  if not plans_private.creator_readable(version.study_id,version.id) then raise insufficient_privilege;end if;
  if p_action='admin_source' and exists(select 1 from plans_private.creator_definitions where study_id=version.study_id) then raise exception 'Use the custom-study creator to copy or schedule a block-based study';end if;
 end if;
 if p_action='admin_publish' then perform pg_advisory_xact_lock(hashtextextended('official-study-calendar',0));end if;
 result:=plans_private.creator_group_base(p_action,p_data);
 if p_action='admin_publish' then perform plans_private.assert_official_schedule((result->>'id')::uuid);end if;
 if p_action='group_list' then
  select coalesce(jsonb_agg(case when exists(select 1 from public.reading_plan_runs r join plans_private.creator_withdrawals w on w.version_id=r.version_id where r.id=(x->>'id')::uuid) then x||'{"title":"Unavailable study"}'::jsonb else x end),'[]'::jsonb) into result from jsonb_array_elements(result) x;
 end if;
 if p_action='overview' or p_action='day' then
  select v.* into version from public.reading_plan_runs r join public.reading_plan_versions v on v.id=r.version_id where r.id=(p_data->>'run_id')::uuid;
  if exists(select 1 from plans_private.creator_definitions where study_id=version.study_id) then
   result:=result||jsonb_build_object('creator_study',version.study_id,'creator_version',version.id);
   if exists(select 1 from plans_private.creator_withdrawals where version_id=version.id) then
    if p_action='overview' then
     result:=jsonb_set(result,'{content}',jsonb_build_object('title','Unavailable study','description','This study was withdrawn. Your private reflections are preserved.','credits','')); 
     select jsonb_agg(x||jsonb_build_object('title','Session '||(x->>'number'))) into sessions from jsonb_array_elements(result->'sessions') x;result:=jsonb_set(result,'{sessions}',sessions);
    else result:=jsonb_set(result,'{session}',jsonb_build_object('title','Private reflection','passages','[]'::jsonb,'questions','[]'::jsonb,'flow','[{"id":"reflection","type":"reflection","label":"Private reflection"}]'::jsonb));result:=result||'{"archived":true}'::jsonb;
    end if;
   end if;
  end if;
 end if;
 return result;
end;$$;
revoke all on function plans_private.community_action(text,jsonb) from public,anon;
grant execute on function plans_private.community_action(text,jsonb) to authenticated;

-- Profile publication is not an alternate way to expose a private custom study.
do $$declare definition text;begin
 if to_regprocedure('plans_private.profile_plan_shelf(uuid)') is not null then
  select pg_get_functiondef('plans_private.profile_plan_shelf(uuid)'::regprocedure) into definition;
  if position('creator_definitions' in definition)=0 then
   definition:=replace(definition,'where s.author_id=p_person and s.published and v.published','where s.author_id=p_person and s.published and v.published and (not exists(select 1 from plans_private.creator_definitions c where c.study_id=s.id) or exists(select 1 from plans_private.creator_definitions c where c.study_id=s.id and c.approved_version=v.id)) and not exists(select 1 from plans_private.creator_withdrawals w where w.version_id=v.id)');execute definition;
  end if;
 end if;
end;$$;
notify pgrst,'reload schema';
