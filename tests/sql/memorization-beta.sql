begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000821');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000821',true);
do $$begin
 if exists(select 1 from public.memorization_targets) then raise exception 'Ordinary user can read memorization';end if;
 begin perform public.save_memorization_target('00000000-0000-4000-8000-000000000831','{"fixture":true}',0);raise exception 'Ordinary user can write memorization';exception when insufficient_privilege then null;end;
end;$$;
reset role;
insert into beta_private.testers(user_id) values('00000000-0000-4000-8000-000000000821');
set local role authenticated;
select * from public.save_memorization_target('00000000-0000-4000-8000-000000000831','{"fixture":true}',0);
reset role;
insert into beta_private.preferences(user_id,enabled) values('00000000-0000-4000-8000-000000000821',false);
set local role authenticated;
do $$begin
 if exists(select 1 from public.memorization_targets) then raise exception 'Opted-out tester can read memorization';end if;
 begin perform public.save_memorization_target('00000000-0000-4000-8000-000000000832','{}',0);raise exception 'Opted-out tester can write memorization';exception when insufficient_privilege then null;end;
end;$$;
reset role;
delete from beta_private.preferences where user_id='00000000-0000-4000-8000-000000000821';
set local role authenticated;
do $$begin
 if (select count(*) from public.memorization_targets where id='00000000-0000-4000-8000-000000000831' and payload='{"fixture":true}'::jsonb)<>1 then raise exception 'Saved beta progress lost';end if;
end;$$;
rollback;
select 'Memorization beta access and preserved progress passed; fixtures rolled back' as result;
