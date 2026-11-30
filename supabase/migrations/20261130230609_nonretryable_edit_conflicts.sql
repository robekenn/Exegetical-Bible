-- Edit conflicts are permanent until the reader resolves them, not retryable
-- serialization failures. PostgREST 14 retries 40001 indefinitely, exhausting
-- its connection pool. PT409 returns HTTP 409 without retrying the transaction.
-- Preserve each function's body, ownership, grants, security mode and RLS.
do $migration$
declare
 signature text;
 function_oid regprocedure;
begin
 foreach signature in array array[
  'public.save_study_entry(text,jsonb,bigint)',
  'public.save_reading_plan_progress(uuid,integer,boolean,text,bigint)',
  'public.quit_personal_reading_plan(uuid,bigint)',
  'public.set_personal_reading_plan_active(uuid,boolean,bigint)'
 ] loop
  function_oid := signature::regprocedure;
  execute replace(pg_get_functiondef(function_oid),quote_literal('40001'),quote_literal('PT409'));
 end loop;
end;
$migration$;
