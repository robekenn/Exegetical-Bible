-- Disposable accounts and study data; nothing survives this transaction.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000171','devotionals-first@example.test'),
 ('00000000-0000-4000-8000-000000000172','devotionals-second@example.test');
insert into beta_private.testers(user_id) values
 ('00000000-0000-4000-8000-000000000171'),('00000000-0000-4000-8000-000000000172');
set local role anon;
do $$begin
 if exists(select 1 from public.reading_plan_versions) then raise exception 'Beta catalog leaked';end if;
end;$$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000171',true);
do $$declare version_key text;run_id uuid;begin
 foreach version_key in array array['spurgeon-morning-v1','spurgeon-evening-v1','faith-checkbook-v1','murray-waiting-v1','murray-working-v1'] loop
  if (select count(*) from public.reading_plan_sessions where version_id=version_key and length(devotional)>500)<>31 then raise exception 'Incomplete devotional %',version_key;end if;
  select id into run_id from public.start_personal_reading_plan(version_key);
  perform public.save_reading_plan_progress(run_id,1,true,'Disposable private reflection',0);
 end loop;
 if (select count(*) from public.reading_plan_sessions where version_id='psalms-v2')<>150 then raise exception 'Psalms must have 150 days';end if;
 if exists(select 1 from public.reading_plan_sessions where version_id='psalms-v2' and (passages->0->>'chapter')::int<>session_number) then raise exception 'Psalms chapter mismatch';end if;
 if (select passages->0->>'chapter' from public.reading_plan_sessions where version_id='psalms-v1' and session_number=3)<>'23' then raise exception 'Old Psalms version changed';end if;
 select id into run_id from public.start_personal_reading_plan('psalms-v2');
 perform public.save_reading_plan_progress(run_id,150,true,'Day 150 fixture',0);
 begin perform public.save_reading_plan_progress(run_id,151,true,'Invalid day',0);raise exception 'Day 151 accepted';exception when foreign_key_violation then null;end;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000172',true);
do $$begin
 if exists(select 1 from public.reading_plan_progress) then raise exception 'Another account can read private reflections';end if;
 if exists(select 1 from public.reading_plan_runs) then raise exception 'Another account can read personal runs';end if;
end;$$;
reset role;
rollback;
