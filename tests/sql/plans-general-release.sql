-- Controlled release verification. Only disposable fixtures; always ROLLBACK.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000701','release-author@example.test'),
 ('00000000-0000-4000-8000-000000000702','release-reader@example.test');
-- Even a previous preview opt-out must not block released features.
insert into beta_private.preferences(user_id,enabled) values
 ('00000000-0000-4000-8000-000000000701',false);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000701',true);
do $$declare run uuid; result jsonb; d jsonb;begin
 if beta_private.enabled() then raise exception 'Release fixture unexpectedly has beta access';end if;
 if not exists(select 1 from public.reading_plan_versions where id='mark-v1') then raise exception 'Ordinary member cannot browse plans';end if;
 select id into strict run from public.start_personal_reading_plan('mark-v1');
 perform public.save_reading_plan_progress(run,1,false,'Release private reflection',0);
 if not exists(select 1 from public.reading_plan_progress where run_id=run and reflection='Release private reflection') then raise exception 'Ordinary member cannot save private writing';end if;
 perform set_config('test.release_run',run::text,true);
 perform public.community_plan('catalog');
 if (public.community_plan('creator_list')->>'admin')::boolean then raise exception 'Release granted admin access';end if;
 begin perform public.community_plan('admin_list');raise exception 'Ordinary member can manage app-wide studies';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('creator_queue');raise exception 'Ordinary member can review submissions';exception when insufficient_privilege then null;end;
 d:='{"title":"Release fixture study","description":"A disposable human-authored release fixture.","author":"Fixture author","credits":"Original fixture for verification.","origin":"original","allowReuse":false,"rights_approved":true,"sessions":[{"title":"Fixture session","passages":[],"questions":["Fixture question?"],"flow":[{"id":"reflection","type":"reflection","label":"Reflect"}]}]}';
 perform public.community_plan('creator_save',jsonb_build_object('id','00000000-0000-4000-8000-000000000711','document',d,'revision',0));
 perform public.community_plan('creator_draft','{"id":"00000000-0000-4000-8000-000000000711"}');
 result:=public.community_plan('creator_publish','{"id":"00000000-0000-4000-8000-000000000711","revision":1}');
 perform set_config('test.release_version',result->>'version_id',true);
 perform public.community_plan('group_create',jsonb_build_object('id','00000000-0000-4000-8000-000000000721','version_id',result->>'version_id','flexible',true));
 perform set_config('test.release_invite',public.community_plan('group_manage','{"run_id":"00000000-0000-4000-8000-000000000721"}')->>'token',true);
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000702',true);
do $$declare version_key text:=current_setting('test.release_version');begin
 if exists(select 1 from public.reading_plan_runs where id=current_setting('test.release_run')::uuid) then raise exception 'Another member can read private run';end if;
 if exists(select 1 from public.reading_plan_progress where run_id=current_setting('test.release_run')::uuid) then raise exception 'Another member can read private writing';end if;
 if exists(select 1 from public.reading_plan_versions where id=version_key) then raise exception 'Private creator study leaked';end if;
 begin perform public.community_plan('creator_draft','{"id":"00000000-0000-4000-8000-000000000711"}');raise exception 'Another member can read private draft';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('creator_detail',jsonb_build_object('version_id',version_key));raise exception 'Private study readable without invitation';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('overview','{"run_id":"00000000-0000-4000-8000-000000000721"}');raise exception 'Private group readable without invitation';exception when insufficient_privilege then null;end;
 perform public.quit_personal_reading_plan(current_setting('test.release_run')::uuid,0);
 perform public.community_plan('group_join',jsonb_build_object('token',current_setting('test.release_invite')));
 perform public.community_plan('day','{"run_id":"00000000-0000-4000-8000-000000000721","day":1}');
 perform public.community_plan('private_save','{"run_id":"00000000-0000-4000-8000-000000000721","day":1,"reflection":"Invited reader private writing","completed":false,"revision":0}');
 if not exists(select 1 from public.reading_plan_versions where id=version_key) then raise exception 'Invited reader cannot read pinned version';end if;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000701',true);
do $$begin
 if not exists(select 1 from public.reading_plan_runs where id=current_setting('test.release_run')::uuid) then raise exception 'Another member deleted private run';end if;
 if exists(select 1 from public.reading_plan_progress where user_id='00000000-0000-4000-8000-000000000702') then raise exception 'Group leader can read another member private writing';end if;
 perform public.quit_personal_reading_plan(current_setting('test.release_run')::uuid,0);
 if exists(select 1 from public.reading_plan_runs where id=current_setting('test.release_run')::uuid) then raise exception 'Ordinary member cannot quit own plan';end if;
end;$$;
set local role anon;
do $$begin
 if exists(select 1 from public.reading_plan_versions) then raise exception 'Anonymous database catalog access granted';end if;
 begin perform 1 from public.reading_plan_progress;raise exception 'Anonymous private progress access granted';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('creator_list');raise exception 'Anonymous creator access';exception when insufficient_privilege then null;end;
end;$$;
reset role;
do $$begin
 if exists(select 1 from pg_policies where schemaname='public' and tablename like 'reading_plan_%' and policyname='Beta access required') then raise exception 'Plans beta policy remains';end if;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='plans_private' and p.prokind='f' and position('beta_private.enabled()' in pg_get_functiondef(p.oid))>0) then raise exception 'Plans beta function remains';end if;
end;$$;
rollback;
select 'Plans release access and privacy checks passed; fixtures rolled back.' as result;
