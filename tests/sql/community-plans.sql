-- Requires community migration; run with BEGIN and always ROLLBACK.
insert into auth.users(id,email) values
('00000000-0000-4000-8000-000000000181','community-admin@example.test'),
('00000000-0000-4000-8000-000000000182','community-one@example.test'),
('00000000-0000-4000-8000-000000000183','community-two@example.test'),
('00000000-0000-4000-8000-000000000184','community-outsider@example.test'),
('00000000-0000-4000-8000-000000000185','community-nonbeta@example.test');
insert into beta_private.owners(user_id) values('00000000-0000-4000-8000-000000000181');
-- Place the disposable schedule after existing app-wide studies.
select set_config('test.community_start',to_char(greatest(now()+interval '1 day',coalesce((select max(plans_private.community_release(r.id,v.session_count+1))+interval '1 day' from public.reading_plan_runs r join public.reading_plan_versions v on v.id=r.version_id where r.mode='community' and r.community_state='published' and not exists(select 1 from plans_private.invited_runs g where g.run_id=r.id)),now())) at time zone 'America/Los_Angeles','YYYY-MM-DD"T"HH24:MI:SS'),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000182',true);
do $$begin
 begin perform public.community_plan('admin_list');raise exception 'Participant got editor';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000181',true);
do $$declare d jsonb; published jsonb;begin
 d:=jsonb_build_object('title','Fixture study','description','A disposable schedule fixture.','author','Fixture human','credits','Original test schedule only.','rights_approved',true,'sessions',jsonb_build_array(
 jsonb_build_object('title','Day one','passages','[{"book":"MRK","chapter":1}]'::jsonb,'questions','[]'::jsonb),
 jsonb_build_object('title','Day two','passages','[{"book":"MRK","chapter":2}]'::jsonb,'questions','[]'::jsonb)));
 perform public.community_plan('admin_draft_save',jsonb_build_object('id','00000000-0000-4000-8000-000000000191','document',d,'revision',0));
 begin perform public.community_plan('admin_draft_save',jsonb_build_object('id','00000000-0000-4000-8000-000000000191','document',d,'revision',0));raise exception 'Stale draft accepted';exception when sqlstate 'PT409' then null;end;
 perform public.community_plan('admin_draft_save',jsonb_build_object('id','00000000-0000-4000-8000-000000000191','document',d||'{"title":"Updated fixture study"}'::jsonb,'revision',1));
 if (public.community_plan('admin_draft_get','{"id":"00000000-0000-4000-8000-000000000191"}')#>>'{document,title}')<>'Updated fixture study' then raise exception 'Successful draft update lost content';end if;
 published:=public.community_plan('admin_publish',jsonb_build_object('id','00000000-0000-4000-8000-000000000191','revision',2,'timezone','America/Los_Angeles','start_local',current_setting('test.community_start')));
 perform set_config('test.community_run',published->>'id',true);
 if public.community_plan('admin_publish',jsonb_build_object('id','00000000-0000-4000-8000-000000000191','revision',1))<>published then raise exception 'Publish was not idempotent';end if;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000182',true);
do $$declare r jsonb:=jsonb_build_object('run_id',current_setting('test.community_run'));begin
 perform public.community_plan('join',r);perform public.community_plan('join',r);
 begin perform public.community_plan('day',r||'{"day":1}');raise exception 'Future day leaked';exception when insufficient_privilege then null;end;
end;$$;
reset role;
update public.reading_plan_runs set starts_at=now()-interval '1 hour' where id=current_setting('test.community_run')::uuid;
set local role authenticated;
do $$declare r jsonb:=jsonb_build_object('run_id',current_setting('test.community_run'),'day',1); x jsonb;begin
 perform public.community_plan('private_save',r||'{"reflection":"Private fixture","completed":true,"revision":0}');
 begin perform public.community_plan('private_save',r||'{"reflection":"Stale","revision":0}');raise exception 'Private conflict accepted';exception when sqlstate 'PT409' then null;end;
 perform public.community_plan('private_save',r||'{"reflection":"Updated private fixture","completed":true,"revision":1}');
 if (public.community_plan('day',r)#>>'{progress,reflection}')<>'Updated private fixture' then raise exception 'Successful private update lost content';end if;
 perform public.community_plan('post',r||'{"id":"00000000-0000-4000-8000-000000000192","body":"Shared fixture"}');
 perform public.community_plan('post',r||'{"id":"00000000-0000-4000-8000-000000000192","body":"Shared fixture"}');
 x:=public.community_plan('discussion',r);if jsonb_array_length(x)<>1 then raise exception 'Post retry duplicated response';end if;
 begin perform public.community_plan('post',r||'{"id":"00000000-0000-4000-8000-000000000193","body":"Pretend guidance","guidance":true}');raise exception 'Participant posted guidance';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000183',true);
do $$declare r jsonb:=jsonb_build_object('run_id',current_setting('test.community_run'),'day',1);x jsonb;begin
 begin perform public.community_plan('discussion',r);raise exception 'Unenrolled discussion access';exception when insufficient_privilege then null;end;
 perform public.community_plan('join',r);x:=public.community_plan('day',r);
 if x->'progress'<>'null'::jsonb then raise exception 'Private reflection leaked';end if;
 if exists(select 1 from public.reading_plan_progress where run_id=current_setting('test.community_run')::uuid) then raise exception 'Direct private reflection leaked';end if;
 perform public.community_plan('reply',r||'{"id":"00000000-0000-4000-8000-000000000194","response_id":"00000000-0000-4000-8000-000000000192","body":"Reply fixture"}');
 begin perform public.community_plan('edit_post',r||'{"response_id":"00000000-0000-4000-8000-000000000192","body":"Unauthorized","revision":1}');raise exception 'Other participant edited response';exception when insufficient_privilege then null;end;
 perform public.community_plan('report',r||'{"response_id":"00000000-0000-4000-8000-000000000192","body":"Fixture report reason"}');
end;$$;
reset role;
insert into public.user_blocks(blocker,blocked) values('00000000-0000-4000-8000-000000000182','00000000-0000-4000-8000-000000000183');
set local role authenticated;
do $$declare r jsonb:=jsonb_build_object('run_id',current_setting('test.community_run'),'day',1);begin
 if public.community_plan('discussion',r)<>'[]'::jsonb then raise exception 'Blocked response leaked via RPC';end if;
 if exists(select 1 from public.reading_plan_responses where run_id=current_setting('test.community_run')::uuid) then raise exception 'Blocked response leaked via RLS';end if;
end;$$;
reset role;
delete from public.user_blocks where blocker='00000000-0000-4000-8000-000000000182' and blocked='00000000-0000-4000-8000-000000000183';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000181',true);
do $$declare r jsonb:=jsonb_build_object('run_id',current_setting('test.community_run'),'day',1);begin
 if jsonb_array_length(public.community_plan('reports',r))<>1 then raise exception 'Leader cannot see reports';end if;
 perform public.community_plan('pin',r||'{"response_id":"00000000-0000-4000-8000-000000000192","pinned":true}');
 perform public.community_plan('remove_member',r||'{"user_id":"00000000-0000-4000-8000-000000000183"}');
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000183',true);
do $$declare r jsonb:=jsonb_build_object('run_id',current_setting('test.community_run'),'day',1);begin
 begin perform public.community_plan('join',r);raise exception 'Removed user rejoined';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('day',r);raise exception 'Removed user read day';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000182',true);
do $$declare r jsonb:=jsonb_build_object('run_id',current_setting('test.community_run'),'day',1);begin
 perform public.community_plan('delete_post',r||'{"response_id":"00000000-0000-4000-8000-000000000192","revision":1}');
 if (public.community_plan('discussion',r)->0->>'body')<>'[Response removed]' then raise exception 'Deleted text retained';end if;
 perform public.community_plan('leave',r);perform public.community_plan('join',r);
 if public.community_plan('day',r)->'progress'<>'null'::jsonb then raise exception 'Leave retained progress';end if;
 if public.community_plan('discussion',r)<>'[]'::jsonb then raise exception 'Leave retained contributions';end if;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000185',true);
do $$begin
 perform public.community_plan('catalog');
 begin perform public.community_plan('admin_list');raise exception 'Ordinary member got admin access';exception when insufficient_privilege then null;end;
end;$$;
reset role;

-- Daily release follows the study's wall-clock time across daylight-saving changes.
update public.reading_plan_runs set timezone='America/Los_Angeles',starts_at='2026-03-07T17:00:00Z' where id=current_setting('test.community_run')::uuid;
do $$begin
 if plans_private.community_release(current_setting('test.community_run')::uuid,2)<>'2026-03-08T16:00:00Z'::timestamptz then raise exception 'DST spring release drifted';end if;
end;$$;
update public.reading_plan_runs set starts_at='2026-10-31T16:00:00Z' where id=current_setting('test.community_run')::uuid;
do $$begin
 if plans_private.community_release(current_setting('test.community_run')::uuid,2)<>'2026-11-01T17:00:00Z'::timestamptz then raise exception 'DST fall release drifted';end if;
end;$$;
set local role anon;
do $$begin
 begin perform public.community_plan('catalog');raise exception 'Anonymous community RPC allowed';exception when insufficient_privilege then null;end;
end;$$;
reset role;
insert into beta_private.preferences(user_id,enabled) values('00000000-0000-4000-8000-000000000182',false);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000182',true);
do $$begin
 perform public.community_plan('catalog');
end;$$;
reset role;
delete from beta_private.preferences where user_id='00000000-0000-4000-8000-000000000182';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000181',true);
do $$declare r jsonb:=jsonb_build_object('run_id',current_setting('test.community_run'));begin
 perform public.community_plan('archive',r);
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000182',true);
do $$declare r jsonb:=jsonb_build_object('run_id',current_setting('test.community_run'),'day',1);begin
 perform public.community_plan('day',r);
 begin perform public.community_plan('post',r||'{"id":"00000000-0000-4000-8000-000000000199","body":"Archived write"}');raise exception 'Archived post accepted';exception when raise_exception then
  if sqlerrm='Archived post accepted' then raise;end if;
 end;
end;$$;
reset role;
-- The public facade is invoker-only; private storage has no client privileges.
do $$declare name text;begin
 if (select prosecdef from pg_proc where oid='public.community_plan(text,jsonb)'::regprocedure) then raise exception 'Public facade bypasses RLS';end if;
 foreach name in array array['community_drafts','community_reports','community_audit'] loop
  if has_table_privilege('authenticated','plans_private.'||name,'SELECT') or has_table_privilege('anon','plans_private.'||name,'SELECT') then raise exception 'Private study storage exposed';end if;
 end loop;
 if has_function_privilege('anon','public.community_plan(text,jsonb)','EXECUTE') then raise exception 'Anonymous execute exposed';end if;
end;$$;
