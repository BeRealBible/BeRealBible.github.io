'use strict';
// A reviewed zero, a circled footnote, a printed full stop and a straight
// quotation mark are not interchangeable. Run on original OCR AND visible ink.
const assert=require('node:assert/strict'),sha=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
const han=/^\p{Unified_Ideograph}$/u,digit=/^[0-9]$/,normal=new Set([...'，。；：“”‘’、？！—（）〔〕①②③④⑤⑥⑦⑧⑨⑩⑪⑫']);
function valid(s){return [...s].every(c=>han.test(c)||digit.test(c)||normal.has(c))}
function signature(page,raw,frames,rawCounts){
 for(const word of raw)for(const c of word[4])if(!han.test(c))rawCounts[c]=(rawCounts[c]||0)+1;
 const marks=[];for(const frame of frames){const {s,b}=frame;
  // A short ASCII dash is legal ONLY in one of the separately proven range
  // slots. Anonymous hyphens in prose must still fail the ordinary whitelist.
  const range=s==='-'&&['reference','header'].includes(frame.range);
  assert.ok(range||valid(s),'Unexpected visible OCR character: PDF '+page+' '+JSON.stringify(s)+' @ '+b.join(','));
  if(range||[...s].some(c=>normal.has(c))||s==='0')marks.push(range?[...b,s,frame.range]:[...b,s]);
 }
 return [page,marks.length,sha(JSON.stringify(marks))];
}
module.exports={signature,valid};
