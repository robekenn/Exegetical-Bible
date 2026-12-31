import postgres from 'postgres';
import {readFile} from 'node:fs/promises';
const connection=process.env.POSTGRES_URL_NON_POOLING||process.env.POSTGRES_URL;
if(!connection)throw Error('Connect Supabase to the Vercel project before deploying account support.');
const ca=await readFile(new URL('../db/supabase-ca.crt',import.meta.url),'utf8');
const sql=postgres(connection,{max:1,prepare:false,ssl:{rejectUnauthorized:true,ca},connect_timeout:20});
try{
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;const [exists]=await tx`select to_regclass('public.study_entries') as entries`;if(!exists.entries)await tx.unsafe(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;const [exists]=await tx`select to_regclass('public.reading_plan_studies') as plans`;if(!exists.plans)await tx.unsafe(await readFile(new URL('../supabase/migrations/20261118221916_reading_plans_foundation.sql',import.meta.url),'utf8'));await tx.unsafe(await readFile(new URL('../supabase/migrations/20261118224232_reading_plan_lookup_indexes.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{const [exists]=await tx`select to_regclass('beta_private.testers') as beta`;if(!exists.beta)await tx.unsafe(await readFile(new URL('../db/beta-access.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;const [exists]=await tx`select exists(select 1 from information_schema.columns where table_schema='public' and table_name='reading_plan_runs' and column_name='is_active') as activity`;if(!exists.activity)await tx.unsafe(await readFile(new URL('../supabase/migrations/20261121170515_personal_plan_activity.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;await tx.unsafe(await readFile(new URL('../supabase/migrations/20261130205029_quit_plan_resets_completion.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;await tx.unsafe(await readFile(new URL('../supabase/migrations/20261130210107_quit_plan_deletes_personal_data.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;await tx.unsafe(await readFile(new URL('../supabase/migrations/20261130214016_devotional_library_and_full_psalms.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;await tx.unsafe(await readFile(new URL('../supabase/migrations/20261130230609_nonretryable_edit_conflicts.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;await tx.unsafe(await readFile(new URL('../supabase/migrations/20261201230443_community_study_publishing_and_discussion.sql',import.meta.url),'utf8'));await tx.unsafe(await readFile(new URL('../supabase/migrations/20261203013014_community_variable_scope.sql',import.meta.url),'utf8'));await tx.unsafe(await readFile(new URL('../db/invited-plans.sql',import.meta.url),'utf8'));await tx.unsafe(await readFile(new URL('../db/profile-plans.sql',import.meta.url),'utf8'));await tx.unsafe(await readFile(new URL('../db/creator-studies.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;await tx.unsafe(await readFile(new URL('../db/plans-general-release.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;await tx.unsafe(await readFile(new URL('../db/memorization.sql',import.meta.url),'utf8'));});
 await sql.begin(async tx=>{await tx`select pg_advisory_xact_lock(731892144)`;await tx.unsafe(await readFile(new URL('../db/memorization-beta.sql',import.meta.url),'utf8'));});
 console.log('Account and reading plan database schemas are ready.');
}finally{await sql.end();}
