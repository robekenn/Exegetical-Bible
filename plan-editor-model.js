// Reference metadata only. Devotionals and questions are always supplied by a human editor.
const metadata='GEN|Genesis|50;EXO|Exodus|40;LEV|Leviticus|27;NUM|Numbers|36;DEU|Deuteronomy|34;JOS|Joshua|24;JDG|Judges|21;RUT|Ruth|4;1SA|1 Samuel|31;2SA|2 Samuel|24;1KI|1 Kings|22;2KI|2 Kings|25;1CH|1 Chronicles|29;2CH|2 Chronicles|36;EZR|Ezra|10;NEH|Nehemiah|13;EST|Esther|10;JOB|Job|42;PSA|Psalms|150;PRO|Proverbs|31;ECC|Ecclesiastes|12;SNG|Song of Songs|8;ISA|Isaiah|66;JER|Jeremiah|52;LAM|Lamentations|5;EZK|Ezekiel|48;DAN|Daniel|12;HOS|Hosea|14;JOL|Joel|3;AMO|Amos|9;OBA|Obadiah|1;JON|Jonah|4;MIC|Micah|7;NAM|Nahum|3;HAB|Habakkuk|3;ZEP|Zephaniah|3;HAG|Haggai|2;ZEC|Zechariah|14;MAL|Malachi|4;MAT|Matthew|28;MRK|Mark|16;LUK|Luke|24;JHN|John|21;ACT|Acts|28;ROM|Romans|16;1CO|1 Corinthians|16;2CO|2 Corinthians|13;GAL|Galatians|6;EPH|Ephesians|6;PHP|Philippians|4;COL|Colossians|4;1TH|1 Thessalonians|5;2TH|2 Thessalonians|3;1TI|1 Timothy|6;2TI|2 Timothy|4;TIT|Titus|3;PHM|Philemon|1;HEB|Hebrews|13;JAS|James|5;1PE|1 Peter|5;2PE|2 Peter|3;1JN|1 John|5;2JN|2 John|1;3JN|3 John|1;JUD|Jude|1;REV|Revelation|22;TOB|Tobit|14;JDT|Judith|16;WIS|Wisdom|19;SIR|Sirach|51;BAR|Baruch|6;1MA|1 Maccabees|16;2MA|2 Maccabees|15';
export const studyBooks=metadata.split(';').map(row=>{const [id,name,chapters]=row.split('|');return {id,name,chapters:Number(chapters)};});
export function parsePlanPassages(value){
 const parts=value.split(';').map(x=>x.trim()).filter(Boolean);
 if(!parts.length||parts.length>20)throw Error('Add 1–20 passages, separated by semicolons.');
 return parts.map(text=>{
  const match=text.match(/^(.+?)\s+(\d+)(?::(\d+)(?:[-–](\d+))?)?$/);
  if(!match)throw Error('Use a book and chapter, such as John 3:16–18 or Psalm 23.');
  const label=match[1].toLowerCase().replace(/\./g,'').trim();
  const book=studyBooks.find(b=>[b.id.toLowerCase(),b.name.toLowerCase(),b.id==='PSA'?'psalm':'',b.id==='SNG'?'song of solomon':''].includes(label));
  const chapter=Number(match[2]),verse=match[3]?Number(match[3]):null,endVerse=match[4]?Number(match[4]):null;
  if(!book||chapter<1||chapter>book.chapters||verse!==null&&(verse<1||verse>200)||endVerse!==null&&(endVerse<verse||endVerse>200))throw Error('Check the book, chapter and verse range in '+text+'.');
  return {book:book.id,bookName:book.name,chapter,...(verse?{verse}:{}),...(endVerse?{endVerse}:{})};
 });
}
export function formatPlanPassages(passages){return (passages||[]).map(p=>`${p.bookName||studyBooks.find(b=>b.id===p.book)?.name||p.book} ${p.chapter}${p.verse?':'+p.verse+(p.endVerse?'–'+p.endVerse:''):''}`).join('; ');}
export function blankStudyDay(){return {title:'',passages:[],devotional:'',questions:[],practice:'',credits:''};}
export function blankStudy(){return {title:'',description:'',author:'',minutes:'',credits:'',sourceUrl:'',rights_approved:false,sessions:[blankStudyDay()]};}
export function validateStudy(document){
 if(!document.title?.trim()||!document.author?.trim()||document.description?.trim().length<10||document.credits?.trim().length<5)throw Error('Add the study title, purpose, human author and source credits.');
 if(!document.sessions?.length||document.sessions.length>366)throw Error('A study needs 1–366 days.');
 for(const [i,s]of document.sessions.entries()){
  if(!s.title?.trim())throw Error('Add a title for day '+(i+1)+'.');
  parsePlanPassages(s.passageText??formatPlanPassages(s.passages));
 }
 if(!document.rights_approved)throw Error('Review the content and confirm permission to publish it.');
 return true;
}
export function prepareStudy(document){
 return {...document,sessions:document.sessions.map(({passageText,...s})=>({...s,passages:parsePlanPassages(passageText??formatPlanPassages(s.passages)),questions:Array.isArray(s.questions)?s.questions:String(s.questions||'').split('\n').map(q=>q.trim()).filter(Boolean)}))};
}
