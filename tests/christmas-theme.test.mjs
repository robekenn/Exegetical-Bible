import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const source=await readFile(new URL('../theme.js',import.meta.url),'utf8');
function fixture(when,{saved,blocked=false}={}){
 const dom=new JSDOM('<body><section id="christmasSetting"><input id="christmasTheme" type="checkbox"></section></body>',{url:'https://example.test',runScripts:'outside-only'}),w=dom.window;
 let now=new Date(when).getTime(),scheduled;
 w.Date=class extends Date{constructor(...args){super(...(args.length?args:[now]));}};
 w.setTimeout=fn=>{scheduled=fn;return 1;};w.clearTimeout=()=>{};
 Object.defineProperty(w.document,'currentScript',{value:{hasAttribute:()=>false}});
 if(saved!==undefined)w.localStorage.setItem('exegetical-christmas-theme',JSON.stringify(saved));
 if(blocked)Object.defineProperty(w,'localStorage',{get(){throw Error('Storage blocked');}});
 w.eval(source);
 return {dom,w,active:()=>w.document.body.classList.contains('christmas'),season:()=>w.document.body.dataset.christmasSeason==='true',toggle:value=>w.document.dispatchEvent(new w.CustomEvent('christmas-theme-change',{detail:value})),advance(when){now=new Date(when).getTime();scheduled();}};
}
test('Christmas starts the day after US Thanksgiving and ends at local midnight December 26',()=>{
 for(const [year,start]of [[2025,28],[2026,27],[2027,26],[2028,24],[2030,29]]){
  for(const [date,expected]of [[`${year}-11-${start-1}T23:59:59`,false],[`${year}-11-${start}T00:00:00`,true],[`${year}-12-25T23:59:59`,true],[`${year}-12-26T00:00:00`,false],[`${year+1}-01-01T12:00:00`,false]]){
   const f=fixture(date);assert.equal(f.active(),expected,date);assert.equal(f.season(),expected,date);f.dom.window.close();
  }
 }
});
test('the seasonal switch persists off, can turn back on, and stays hidden out of season',()=>{
 const f=fixture('2026-12-01T12:00:00');
 assert.equal(f.active(),true);f.toggle(false);assert.equal(f.active(),false);assert.equal(f.w.localStorage.getItem('exegetical-christmas-theme'),'false');
 const reload=fixture('2026-12-01T12:00:00',{saved:false});assert.equal(reload.active(),false);assert.equal(reload.w.document.getElementById('christmasTheme').checked,false);reload.toggle(true);assert.equal(reload.active(),true);
 reload.advance('2026-12-26T00:00:00');assert.equal(reload.active(),false);assert.equal(reload.w.document.getElementById('christmasSetting').hidden,true);reload.toggle(true);assert.equal(reload.active(),false);
 f.dom.window.close();reload.dom.window.close();
});
test('an open page updates at both date boundaries and does not reset a previous opt-out',()=>{
 const f=fixture('2026-11-26T23:59:00',{saved:false});assert.equal(f.season(),false);
 f.advance('2026-11-27T00:00:00');assert.equal(f.season(),true);assert.equal(f.active(),false);assert.equal(f.w.document.getElementById('christmasSetting').hidden,false);
 f.toggle(true);assert.equal(f.active(),true);f.advance('2026-12-26T00:00:00');assert.equal(f.active(),false);f.dom.window.close();
});
test('the Christmas setting survives dark mode, cross-tab changes and unavailable storage',()=>{
 const f=fixture('2026-12-01T12:00:00');f.w.document.body.classList.add('dark');f.toggle(false);assert.equal(f.w.document.body.classList.contains('dark'),true);
 f.w.localStorage.setItem('exegetical-christmas-theme','true');f.w.dispatchEvent(new f.w.StorageEvent('storage',{key:'exegetical-christmas-theme'}));assert.equal(f.active(),true);f.dom.window.close();
 const blocked=fixture('2026-12-01T12:00:00',{blocked:true});assert.equal(blocked.active(),true);assert.doesNotThrow(()=>blocked.toggle(false));assert.equal(blocked.active(),false);blocked.dom.window.close();
});
