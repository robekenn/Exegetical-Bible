begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000801'),('00000000-0000-4000-8000-000000000802');
insert into beta_private.testers(user_id) values('00000000-0000-4000-8000-000000000801'),('00000000-0000-4000-8000-000000000802');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000801',true);
select * from public.save_memorization_target('00000000-0000-4000-8000-000000000811','{"fixture":true}',0);
do $$begin
 if (select count(*) from public.memorization_targets)<>1 then raise exception 'Own record missing';end if;
 begin perform public.save_memorization_target('00000000-0000-4000-8000-000000000811','{}',0);raise exception 'Stale revision accepted';exception when sqlstate '40001' then null;end;
 begin update public.memorization_targets set user_id='00000000-0000-4000-8000-000000000802';raise exception 'Owner reassigned';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000802',true);
do $$begin
 if exists(select 1 from public.memorization_targets) then raise exception 'Another account progress leaked';end if;
 update public.memorization_targets set payload='{}' where id='00000000-0000-4000-8000-000000000811';
 if found then raise exception 'Another account progress edited';end if;
end;$$;
select * from public.save_memorization_target('00000000-0000-4000-8000-000000000811','{"second":true}',0);
set local role anon;
do $$begin
 begin perform 1 from public.memorization_targets;raise exception 'Anonymous reads allowed';exception when insufficient_privilege then null;end;
 begin perform public.save_memorization_target('00000000-0000-4000-8000-000000000811','{}',0);raise exception 'Anonymous write allowed';exception when insufficient_privilege then null;end;
end;$$;
rollback;
select 'Memorization privacy, revisions and account isolation passed; fixtures rolled back' as result;
