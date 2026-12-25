-- Private reference/progress records only. Scripture is fetched on demand.
create table if not exists public.memorization_targets(
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null,payload jsonb not null check(jsonb_typeof(payload)='object' and length(payload::text)<=100000),
 revision bigint not null default 1,primary key(user_id,id)
);
alter table public.memorization_targets enable row level security;
revoke all on public.memorization_targets from public,anon,authenticated;
grant select,insert,update on public.memorization_targets to authenticated;
drop policy if exists "Private memorization" on public.memorization_targets;
create policy "Private memorization" on public.memorization_targets to authenticated
 using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create or replace function public.save_memorization_target(p_id uuid,p_payload jsonb,p_revision bigint)
returns setof public.memorization_targets language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege;end if;
 if p_revision=0 then
  return query insert into public.memorization_targets(user_id,id,payload) values(auth.uid(),p_id,p_payload) on conflict do nothing returning *;
 else
  return query update public.memorization_targets set payload=p_payload,revision=revision+1 where user_id=auth.uid() and id=p_id and revision=p_revision returning *;
 end if;
 if not found then raise exception 'Memorization changed on another device' using errcode='40001';end if;
end;$$;
revoke all on function public.save_memorization_target(uuid,jsonb,bigint) from public,anon;
grant execute on function public.save_memorization_target(uuid,jsonb,bigint) to authenticated;
