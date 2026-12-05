-- Ephemeral fixtures: publication, privacy, review and revisions all roll back.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000601','creator-owner@example.test'),
 ('00000000-0000-4000-8000-000000000602','creator-member@example.test'),
 ('00000000-0000-4000-8000-000000000603','creator-outsider@example.test'),
 ('00000000-0000-4000-8000-000000000604','creator-admin@example.test');
insert into beta_private.testers(user_id) select id from auth.users where email like 'creator-%@example.test';
insert into moderation.admins(user_id) values('00000000-0000-4000-8000-000000000604');
select set_config('test.creator_start',to_char(greatest(now()+interval '1 day',coalesce((select max(plans_private.community_release(r.id,v.session_count+1))+interval '1 day' from public.reading_plan_runs r join public.reading_plan_versions v on v.id=r.version_id where r.mode='community' and r.community_state='published' and not exists(select 1 from plans_private.invited_runs where run_id=r.id)),now())) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS'),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000601',true);
do $$declare d jsonb; result jsonb; sid text; vid text;begin
 d:='{"title":"Fixture custom study","description":"Human-authored fixture for isolated tests.","author":"Test author","credits":"Original test fixture only.","origin":"original","allowReuse":false,"rights_approved":true,"sessions":[{"title":"Fixture session","passages":[],"questions":["Fixture question?"],"flow":[{"id":"first","type":"devotional","label":"Start here","content":"Fixture opening text."},{"id":"reflection","type":"reflection","label":"Private writing"},{"id":"practice","type":"devotional","label":"Practice","content":"Fixture practice."},{"id":"discussion","type":"public-reflection","label":"Discuss","content":"Fixture prompt.","optional":true}]}]}';
 perform set_config('test.creator_document',d::text,true);
 result:=public.community_plan('creator_save',jsonb_build_object('id','00000000-0000-4000-8000-000000000611','revision',0,'document',d));
 if (result->>'revision')::int<>1 then raise exception 'Draft did not save';end if;
 begin perform public.community_plan('creator_save',jsonb_build_object('id','00000000-0000-4000-8000-000000000611','revision',0,'document',d));raise exception 'Draft conflict ignored';exception when sqlstate 'PT409' then null;end;
 result:=public.community_plan('creator_publish','{"id":"00000000-0000-4000-8000-000000000611","revision":1}');
 vid:=result->>'version_id';sid:=public.community_plan('creator_detail',jsonb_build_object('version_id',vid))->>'study_id';
 perform set_config('test.creator_version',vid,true);perform set_config('test.creator_study',sid,true);
 if public.community_plan('creator_publish','{"id":"00000000-0000-4000-8000-000000000611","revision":1}')<>result then raise exception 'Publish retry created new version';end if;
 begin perform public.community_plan('creator_save',jsonb_build_object('id','00000000-0000-4000-8000-000000000611','revision',1,'document',d));raise exception 'Published draft edited';exception when raise_exception then if sqlerrm='Published draft edited' then raise;end if;end;
 perform public.community_plan('group_create',jsonb_build_object('id','00000000-0000-4000-8000-000000000621','version_id',vid,'flexible',true));
 perform public.community_plan('group_create',jsonb_build_object('id','00000000-0000-4000-8000-000000000622','version_id',vid,'flexible',true));
 perform set_config('test.creator_token',public.community_plan('group_manage','{"run_id":"00000000-0000-4000-8000-000000000621"}')->>'token',true);
 if jsonb_array_length(public.profile_plan_shelf(auth.uid())->'created')<>0 then raise exception 'Unapproved creator study leaked via profile';end if;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000603',true);
do $$declare vid text:=current_setting('test.creator_version');d jsonb:=current_setting('test.creator_document')::jsonb;begin
 if exists(select 1 from public.reading_plan_versions where id=vid) or exists(select 1 from public.reading_plan_sessions where version_id=vid) then raise exception 'Private published content leaked by direct SELECT';end if;
 begin perform public.start_personal_reading_plan(vid);raise exception 'Started private version without access';exception when raise_exception then if sqlerrm='Started private version without access' then raise;end if;end;
 begin perform public.community_plan('creator_draft','{"id":"00000000-0000-4000-8000-000000000611"}');raise exception 'Foreign draft read';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('creator_save',jsonb_build_object('id','00000000-0000-4000-8000-000000000611','document',d,'revision',1));raise exception 'Foreign draft overwritten';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('creator_detail',jsonb_build_object('version_id',vid));raise exception 'Private detail leaked';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('group_create',jsonb_build_object('id','00000000-0000-4000-8000-000000000623','version_id',vid));raise exception 'Started private study';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('creator_review',jsonb_build_object('study_id',current_setting('test.creator_study'),'version_id',vid,'decision','approved'));raise exception 'Nonadmin approved study';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000602',true);
do $$declare v text:=current_setting('test.creator_version');begin
 perform public.community_plan('group_join',jsonb_build_object('token',current_setting('test.creator_token')));
 if not exists(select 1 from public.reading_plan_sessions where version_id=v) then raise exception 'Enrolled participant cannot read pinned sessions';end if;
 begin perform public.community_plan('creator_fork',jsonb_build_object('version_id',v));raise exception 'Copy permission bypassed';exception when insufficient_privilege then null;end;
 perform public.community_plan('private_save','{"run_id":"00000000-0000-4000-8000-000000000621","day":1,"reflection":"Retain this private fixture","completed":true,"revision":0}');
 perform public.community_plan('creator_report',jsonb_build_object('study_id',current_setting('test.creator_study'),'version_id',v,'reason','Fixture report to verify moderation.'));
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000601',true);
do $$declare r jsonb;d jsonb;begin
 if public.community_plan('day','{"run_id":"00000000-0000-4000-8000-000000000621","day":1}')->'progress'<>'null'::jsonb then raise exception 'Creator saw member reflection';end if;
 perform public.community_plan('creator_submit',jsonb_build_object('study_id',current_setting('test.creator_study')));
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000604',true);
do $$begin
 if jsonb_array_length(public.community_plan('creator_queue')->'reports')<>1 then raise exception 'Report absent';end if;
 perform public.community_plan('creator_review',jsonb_build_object('study_id',current_setting('test.creator_study'),'version_id',current_setting('test.creator_version'),'decision','approved','reason','Fixture approval.'));
 perform public.community_plan('creator_official',jsonb_build_object('id','00000000-0000-4000-8000-000000000624','version_id',current_setting('test.creator_version'),'start_local',current_setting('test.creator_start'),'timezone','UTC'));
 begin perform public.community_plan('creator_official',jsonb_build_object('id','00000000-0000-4000-8000-000000000626','version_id',current_setting('test.creator_version'),'start_local',current_setting('test.creator_start'),'timezone','UTC'));raise exception 'Overlapping official schedule accepted';exception when raise_exception then if sqlerrm='Overlapping official schedule accepted' then raise;end if;end;
 if not exists(select 1 from jsonb_array_elements(public.community_plan('catalog')->'rows') x where x->>'id'='00000000-0000-4000-8000-000000000624') then raise exception 'Official study absent from public catalog';end if;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000601',true);
do $$declare d jsonb:=current_setting('test.creator_document')::jsonb;r jsonb;v text;begin
 d:=jsonb_set(d,'{title}','"Revised fixture"');d:=jsonb_set(d,'{allowReuse}','true');
 perform public.community_plan('creator_copy',jsonb_build_object('id','00000000-0000-4000-8000-000000000612','version_id',current_setting('test.creator_version'),'document',d));
 r:=public.community_plan('creator_publish','{"id":"00000000-0000-4000-8000-000000000612","revision":1}');v:=r->>'version_id';perform set_config('test.creator_v2',v,true);
 perform public.community_plan('group_create',jsonb_build_object('id','00000000-0000-4000-8000-000000000625','version_id',v,'flexible',true));
 if public.community_plan('overview','{"run_id":"00000000-0000-4000-8000-000000000621"}')->'content'->>'title'<>'Fixture custom study' then raise exception 'Revision replaced existing group content';end if;
 if public.community_plan('overview','{"run_id":"00000000-0000-4000-8000-000000000625"}')->'content'->>'title'<>'Revised fixture' then raise exception 'New version unavailable to new group';end if;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000603',true);
do $$begin
 if exists(select 1 from public.reading_plan_versions where id=current_setting('test.creator_v2')) then raise exception 'Unreviewed revision inherited public approval';end if;
 if not exists(select 1 from public.reading_plan_versions where id=current_setting('test.creator_version')) then raise exception 'Previously approved version lost approval';end if;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000604',true);
do $$begin
 begin perform public.community_plan('creator_review',jsonb_build_object('study_id',current_setting('test.creator_study'),'version_id',current_setting('test.creator_version'),'decision','approved'));raise exception 'Stale review accepted';exception when sqlstate 'PT409' then null;end;
 perform public.community_plan('creator_review',jsonb_build_object('study_id',current_setting('test.creator_study'),'version_id',current_setting('test.creator_v2'),'decision','approved','reason','Review revised fixture.'));
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000603',true);
do $$declare r jsonb;begin
 r:=public.community_plan('creator_copy',jsonb_build_object('id','00000000-0000-4000-8000-000000000613','version_id',current_setting('test.creator_v2'),'document',current_setting('test.creator_document')::jsonb));
 r:=public.community_plan('creator_publish','{"id":"00000000-0000-4000-8000-000000000613","revision":1}');
 if public.community_plan('creator_detail',jsonb_build_object('version_id',r->>'version_id'))->'content'->'basedOn'->>'version'<>current_setting('test.creator_v2') then raise exception 'Copy lost provenance';end if;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000604',true);
do $$begin
 perform public.community_plan('creator_review',jsonb_build_object('study_id',current_setting('test.creator_study'),'version_id',current_setting('test.creator_v2'),'decision','removed','reason','Fixture takedown.'));
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000602',true);
do $$declare r jsonb;begin
 r:=public.community_plan('day','{"run_id":"00000000-0000-4000-8000-000000000621","day":1}');
 if r->'progress'->>'reflection'<>'Retain this private fixture' then raise exception 'Takedown erased private reflection';end if;
 if r->'session'->>'title'<>'Private reflection' or not(r->>'archived')::boolean then raise exception 'Takedown still serves original content';end if;
 if exists(select 1 from public.reading_plan_sessions where version_id=current_setting('test.creator_version')) then raise exception 'Takedown bypass via direct SELECT';end if;
 if public.community_plan('group_list')->0->>'title'<>'Unavailable study' then raise exception 'Takedown title not redacted';end if;
end;$$;
reset role;
-- Even privileged writes cannot mutate the text of a published session.
do $$begin
 begin update public.reading_plan_sessions set flow='[]' where version_id=current_setting('test.creator_version');raise exception 'Published blocks were mutable';exception when raise_exception then if sqlerrm='Published blocks were mutable' then raise;end if;end;
 begin perform plans_private.validate_creator_document(jsonb_set(current_setting('test.creator_document')::jsonb,'{sessions,0,passages}','[{"book":"ZZZ","chapter":1}]'));raise exception 'Unknown book accepted';exception when raise_exception then if sqlerrm='Unknown book accepted' then raise;end if;end;
end;$$;
rollback;
