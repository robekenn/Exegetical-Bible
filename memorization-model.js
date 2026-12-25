// No Scripture text is stored in a memorization target or progress record.
export const normalize=value=>String(value).normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function parts(text){return String(text).split(/([\p{L}\p{N}\p{M}]+(?:[’'\-][\p{L}\p{N}\p{M}]+)*)/gu).map((text,i)=>({text,word:i%2===1}));}
export function words(text){return String(text).match(/[\p{L}\p{N}\p{M}]+(?:[’'\-][\p{L}\p{N}\p{M}]+)*/gu)||[];}
export function answerFor(text,stage){const tokens=words(text);return stage===3?tokens.map(normalize).join(''):tokens.map(w=>normalize(w)[Symbol.iterator]().next().value).join('');}
export function hiddenWord(index,stage,attempt){return stage===3||stage===2&&(index+attempt)%2===0;}
export function checkAnswer(text,stage,value){const expected=Array.from(answerFor(text,stage)),typed=Array.from(normalize(value));const wrong=typed.findIndex((c,i)=>c!==expected[i]);return {correct:wrong<0&&typed.length===expected.length,matched:wrong<0?typed.length:wrong,total:expected.length,wrong:wrong>=0};}
export function validTarget(t){return t&&/^[a-f0-9-]{36}$/.test(t.id)&&/^[A-Z0-9]{3}$/.test(t.book)&&/^[A-Za-z0-9_-]{1,100}$/.test(t.translation)&&['verses','chapter','book'].includes(t.scope)&&Number.isInteger(t.chapter)&&t.chapter>0&&t.chapter<=999&&Number.isInteger(t.first)&&t.first>0&&Number.isInteger(t.last)&&t.last>=t.first&&t.last<=999&&Number.isInteger(t.chapters)&&t.chapters>0&&t.chapters<=999&&typeof t.name==='string'&&t.name.length<=120&&t.progress&&typeof t.progress==='object'&&JSON.stringify(t).length<100000;}
export function sections(verses,size=5){const result=[];for(let i=0;i<verses.length;i+=size)result.push(verses.slice(i,i+size));return result;}
export function practiceKey(chapter,part){return `${chapter}:${part}`;}
