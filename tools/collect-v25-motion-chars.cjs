'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),R=path.resolve(__dirname,'..');
const env={window:{},atob};for(const f of ['v25-original-data.js','v25-heading-frames.js','v25-paper-errata.js'])vm.runInNewContext(fs.readFileSync(path.join(R,f),'utf8'),env);
const w=env.window,d=w.V25OriginalData,body=new Set(),titles=new Set();
for(const [k,file] of Object.entries(d.packs))d.installPack(k,JSON.parse(fs.readFileSync(path.join(R,'paper-pages',file))));
for(let i=0;i<=d.count;i++){const p=d.get(i);if(!p)continue;const tags=d.tags(i);
 p[3].forEach((z,j)=>{const h=w.V25HeadingFrames?.classify(d.sha,i,j,z)??(tags[j]?.role==='heading');for(const ch of z[4]){body.add(ch);if(h)titles.add(ch);}});
}
function collect(v){if(typeof v==='string'){for(const ch of v)if(ch.codePointAt(0)>=128)body.add(ch);}else if(v&&typeof v==='object')Object.values(v).forEach(collect);}
for(const name of ['V25PaperErrata','V25PunctuationProof','V25QuoteInkProof','V25OcrSymbolProof'])collect(w[name]);
process.stdout.write(JSON.stringify({body:[...body].sort().join(''),titles:[...titles].sort().join('')}));
