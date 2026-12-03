-- Local PL/pgSQL variables belong to their DECLARE block, not the implicit
-- parameter block named after the function. An explicit label disambiguates
-- the document/revision variables from SQL columns without changing access rules.
do $migration$
declare definition text;
begin
 definition:=pg_get_functiondef('plans_private.community_action(text,jsonb)'::regprocedure);
 if strpos(definition,'<<community_vars>>')=0 then
  if strpos(definition,'#variable_conflict use_column')=0 then
   raise exception 'Community function scope changed; review this migration before applying';
  end if;
  definition:=replace(definition,'#variable_conflict use_column',E'#variable_conflict use_column\n<<community_vars>>');
 end if;
 definition:=replace(definition,'community_action.document','community_vars.document');
 definition:=replace(definition,'community_action.revision','community_vars.revision');
 execute definition;
end;
$migration$;
notify pgrst, 'reload schema';
