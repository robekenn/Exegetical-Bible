-- Disposable users and runs; no test data survives this transaction.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000501','group-leader@example.test'),
 ('00000000-0000-4000-8000-000000000502','group-reader@example.test'),
 ('00000000-0000-4000-8000-000000000503','group-next-leader@example.test');
insert into beta_private.testers(user_id) select id from auth.users where email like 'group-%@example.test';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000501',true);
do $$declare result jsonb; cfg jsonb;begin
 cfg:='{"id":"00000000-0000-4000-8000-000000000511","version_id":"mark-v1","flexible":true}';
 result:=public.community_plan('group_create',cfg);
 if public.community_plan('group_create',cfg)<>result then raise exception 'Create not idempotent';end if;
 perform public.community_plan('group_create',jsonb_build_object('id','00000000-0000-4000-8000-000000000512','version_id','mark-v1','flexible',false,'start_local',to_char(now()+interval '1 day','YYYY-MM-DD"T"HH24:MI:SS'),'timezone','UTC'));
 if jsonb_array_length(public.community_plan('group_list'))<>2 then raise exception 'Separate groups missing';end if;
 if exists(select 1 from jsonb_array_elements(public.community_plan('catalog')->'rows') x where x->>'id' in('00000000-0000-4000-8000-000000000511','00000000-0000-4000-8000-000000000512')) then raise exception 'Private group in public catalog';end if;
 perform set_config('test.group_token',public.community_plan('group_manage','{"run_id":"00000000-0000-4000-8000-000000000511"}')->>'token',true);
 if not(public.community_plan('overview','{"run_id":"00000000-0000-4000-8000-000000000511"}')->'flexible')::boolean then raise exception 'Missing flexible pace';end if;
 perform public.community_plan('day','{"run_id":"00000000-0000-4000-8000-000000000511","day":16}');
 begin perform public.community_plan('day','{"run_id":"00000000-0000-4000-8000-000000000512","day":1}');raise exception 'Future day opened';exception when insufficient_privilege then null;end;
end;$$;
set local role anon;
select public.plan_invitation(current_setting('test.group_token'))->>'title' as invitation_title;
do $$begin begin perform public.community_plan('group_list');raise exception 'Anonymous group access';exception when insufficient_privilege then null;end;end;$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000502',true);
do $$declare r jsonb:='{"run_id":"00000000-0000-4000-8000-000000000511","day":1}';begin
 begin perform public.community_plan('overview',r);raise exception 'Outsider read private overview';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('join',r);raise exception 'Run ID bypassed invitation';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('group_join',jsonb_build_object('token',current_setting('test.group_token'),'run_id','00000000-0000-4000-8000-000000000512'));raise exception 'Token joined unrelated run';exception when insufficient_privilege then null;end;
 perform public.community_plan('group_join',jsonb_build_object('token',current_setting('test.group_token')));
 perform public.community_plan('group_join',jsonb_build_object('token',current_setting('test.group_token')));
 perform public.start_personal_reading_plan('mark-v1');
 perform public.community_plan('private_save',r||'{"reflection":"Private group reflection","completed":false,"revision":0}'::jsonb);
 perform public.community_plan('post',r||'{"id":"00000000-0000-4000-8000-000000000521","body":"Only this invited group"}'::jsonb);
 begin perform public.community_plan('group_manage',r);raise exception 'Participant got leader controls';exception when insufficient_privilege then null;end;
 begin perform public.community_plan('day','{"run_id":"00000000-0000-4000-8000-000000000512","day":1}');raise exception 'Second group leaked';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000503',true);
do $$begin
 if exists(select 1 from public.reading_plan_responses where body='Only this invited group') then raise exception 'Direct RLS leaked discussion';end if;
 perform public.community_plan('group_join',jsonb_build_object('token',current_setting('test.group_token')));
 if(public.community_plan('day','{"run_id":"00000000-0000-4000-8000-000000000511","day":1}')->'progress')<>'null'::jsonb then raise exception 'Another member reflection leaked';end if;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000501',true);
do $$declare r jsonb:='{"run_id":"00000000-0000-4000-8000-000000000511"}';begin
 perform public.community_plan('remove_member',r||'{"user_id":"00000000-0000-4000-8000-000000000502"}'::jsonb);
 perform public.community_plan('group_rotate',r);
 begin perform public.plan_invitation(current_setting('test.group_token'));raise exception 'Rotated link still valid';exception when raise_exception then if sqlerrm='Rotated link still valid' then raise;end if;end;
 perform set_config('test.group_token',public.community_plan('group_manage',r)->>'token',true);
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000502',true);
do $$begin begin perform public.community_plan('group_join',jsonb_build_object('token',current_setting('test.group_token')));raise exception 'Removed participant rejoined';exception when insufficient_privilege then null;end;end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000501',true);
do $$declare r jsonb:='{"run_id":"00000000-0000-4000-8000-000000000511"}';begin
 perform public.community_plan('group_revoke',r);
 begin perform public.plan_invitation(current_setting('test.group_token'));raise exception 'Revoked link still valid';exception when raise_exception then if sqlerrm='Revoked link still valid' then raise;end if;end;
 perform public.community_plan('group_transfer',r||'{"user_id":"00000000-0000-4000-8000-000000000503"}'::jsonb);
 perform public.community_plan('leave',r);
end;$$;
reset role;
update plans_private.invited_runs set expires_at=now()-interval '1 second' where run_id='00000000-0000-4000-8000-000000000512';
do $$declare token text;begin select invite_token into token from plans_private.invited_runs where run_id='00000000-0000-4000-8000-000000000512';
 begin perform public.plan_invitation(token);raise exception 'Expired link still valid';exception when raise_exception then if sqlerrm='Expired link still valid' then raise;end if;end;
end;$$;
delete from auth.users where id='00000000-0000-4000-8000-000000000503';
do $$begin
 if not exists(select 1 from public.reading_plan_runs where id='00000000-0000-4000-8000-000000000511' and community_state='archived') then raise exception 'Leaderless group not archived';end if;
 if not exists(select 1 from public.reading_plan_progress where user_id='00000000-0000-4000-8000-000000000502' and reflection='Private group reflection') then raise exception 'Other member reflection deleted';end if;
end;$$;
rollback;
