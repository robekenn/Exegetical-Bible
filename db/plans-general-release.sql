-- Apply last, after the community/invited-group/creator adapters. Repeatable.
-- Graduate Plans without changing beta roles or any ownership/membership policy.
do $$declare t text; signature text; definition text;begin
 foreach t in array array['reading_plan_studies','reading_plan_versions','reading_plan_sessions','reading_plan_runs','reading_plan_members','reading_plan_progress','reading_plan_responses','reading_plan_replies'] loop
  execute format('drop policy if exists "Beta access required" on public.%I',t);
 end loop;
 -- These helpers already check identity and the appropriate owner, membership,
 -- approval, release and admin boundaries. Remove only their obsolete beta test.
 foreach signature in array array[
  'plans_private.community_action(text,jsonb)',
  'plans_private.community_base_action(text,jsonb)',
  'plans_private.creator_group_base(text,jsonb)',
  'plans_private.community_visible(uuid,integer,uuid)',
  'plans_private.creator_readable(text,text)'
 ] loop
  definition:=pg_get_functiondef(signature::regprocedure);
  if position('beta_private.enabled()' in definition)>0 then
   definition:=replace(definition,'beta_private.enabled()','(auth.uid() is not null)');
   definition:=replace(definition,'Sign in with Plans beta previews enabled.','Sign in to use Plans.');
   execute definition;
  end if;
 end loop;
end;$$;
-- Keep the restrictive anonymous denial policies and all existing RPC grants.
-- In particular, drafts/reflections are not made public by this release.
