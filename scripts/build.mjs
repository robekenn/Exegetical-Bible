import {build} from 'esbuild';
import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('dist/vendor',{recursive:true});
await build({stdin:{contents:"export {createClient} from '@supabase/supabase-js'; export {createBrowserClient,parseCookieHeader,serializeCookieHeader} from '@supabase/ssr';",resolveDir:process.cwd()},outfile:'dist/vendor/supabase.js',bundle:true,format:'esm',minify:true,platform:'browser',target:'es2022'});
await build({entryPoints:['telemetry.js'],outfile:'dist/vendor/telemetry.js',bundle:true,format:'esm',minify:true,platform:'browser',target:'es2022'});
for(const p of ['memorization.js','memorization-model.js','memorization-store.js','memorization.css','index.html','style.css','reader-entry.js','password-policy.js','app.js','beta-access.js','plans.js','community-plan-client.js','community-plans.js','community-plan-editor.js','creator-model.js','study-creator.js','plan-editor-model.js','plan-store.js','plan-catalog.js','devotional-plans.js','plan-flow.js','plans.css','account.js','sync-model.js','community.js','community-model.js','messaging.js','messaging.css','session-options.js','mobile.js','chapter-navigation.js','account-avatar.js','account-access.js','polish.js','streak.js','security-model.js','account-menu.js','passage-highlights.js','foreground-scroll.js','preference-sync.js','google-auth.js','profile-photo.js','activity.js','book-navigation.js','feedback.js','theme.js','404.html'])await copyFile(p,'dist/'+p);
console.log('Built static app and bundled Supabase client.');

await import('./legal.mjs');
await import('./feedback-pages.mjs');
for(const page of ['changelog','about','reset-password']){
 await mkdir('dist/'+page,{recursive:true});
 await copyFile(page+'/index.html','dist/'+page+'/index.html');
}
await copyFile('about/creator-photo.webp','dist/about/creator-photo.webp');
await copyFile('reset-password/reset.js','dist/reset-password/reset.js');
await copyFile('reset-password/reset.css','dist/reset-password/reset.css');

await mkdir('dist/admin',{recursive:true});
await build({entryPoints:['telemetry.js'],outfile:'dist/vendor/telemetry.js',bundle:true,format:'esm',minify:true,platform:'browser',target:'es2022'});
for(const p of ['index.html','admin.js','admin.css'])await copyFile('admin/'+p,'dist/admin/'+p);
