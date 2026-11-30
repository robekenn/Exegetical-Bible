-- Run after nonretryable_edit_conflicts; disposable fixture always rolls back.
begin;
insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000159','conflict-regression@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000159',true);
do $$begin
 perform public.save_study_entry('JHN.1.1','{"note":"Original"}',0);
 begin
  perform public.save_study_entry('JHN.1.1','{"note":"Stale"}',0);
  raise exception 'Stale insert accepted';
 exception when sqlstate 'PT409' then null;
 end;
 begin
  perform public.save_study_entry('JHN.1.1','{"note":"Stale"}',99);
  raise exception 'Stale update accepted';
 exception when sqlstate 'PT409' then null;
 end;
 if not exists(select 1 from public.study_entries where passage='JHN.1.1' and payload->>'note'='Original' and revision=1) then
  raise exception 'Conflict changed the saved note';
 end if;
 perform public.save_study_entry('JHN.1.1','{"note":"Updated"}',1);
 if not exists(select 1 from public.study_entries where passage='JHN.1.1' and payload->>'note'='Updated' and revision=2) then
  raise exception 'Valid update failed';
 end if;
end;$$;
rollback;
