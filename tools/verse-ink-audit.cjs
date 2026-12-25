'use strict';
// Run from the reader repo: node tools/verse-ink-audit.cjs OUTPUT_DIR [--write]
// No OCR regeneration. Inspect the LAST correction pass on every physical page.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const out=process.argv[2];assert(out);fs.mkdirSync(out);
function save(name,value){fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(value,null,2)+'\n');}
const ctx={measureText:()=>({width:100,actualBoundingBoxAscent:82,actualBoundingBoxDescent:18})};
const env={window:{PaperPage:{}},atob,document:{createElement:()=>({getContext:()=>ctx})}};
for(const f of ['data/bible-source.js','v25-original-data.js','v25-heading-frames.js','v25-live-rows.js','v25-paper-errata.js','v25-original-render.js'])
  vm.runInNewContext(fs.readFileSync(f,'utf8'),env,{filename:f});
const win=env.window,d=win.V25OriginalData,g=win.PaperPage,source=win.BIBLE_SOURCE;
const S=require('../v25/scripture.js').create(source,d),selection=require('../text-selection.js');
const binding=require('../v25/verse-ink.js');
assert.equal(d.sha,binding.source);assert.equal(win.V25PaperErrata.canonical,binding.canonical);
const norm=t=>t.replace(/[\s\u200b\u2060]/gu,'');
const verses=new Map(),other=[],insertions=[],guards=new Map(),stats={pages:0,roles:{},hidden:0,inserted:0};
for(const b of source.books)for(const row of S.index(b.code).rows){
  const ref=row.ch+':'+row.lo+(row.hi>row.lo?'-'+row.hi:'');
  const id=b.code+'.'+ref;
  const title=row.lo===1&&b.chapters.find(c=>Number(c.chapter)===row.ch)?.superscription;
  const prefix=title&&row.text.startsWith(title)?norm(title):'';
  assert(!verses.has(id));
  verses.set(id,{id,ref,next:S.index(b.code).rows[row.order+1]?.ref,canonical:norm(row.text),prefix,pages:new Set(),columns:new Set(),
    body:'',effective:'',withGaps:'',probes:[],added:[],labels:0});
}
const symbol=/^[，。、；：？！“”‘’（）《》〈〉—…·]+$/u;
const opened=/^[“‘（《〈]+$/u,closed=/^[，。、；：？！”’）》〉…]+$/u;
const seal=crypto.createHash('sha256'),oldIds=crypto.createHash('sha256');
function collect(store,n,raw,words,pre,post){
  guards.set(n,binding.fingerprint(n,raw,words,pre,post));
  const page=d.pages[n],code=d.books[page.b].code,rows=win.V25LiveRows.infer(raw,d.tags(n));
  const errata=new Map((win.V25PaperErrata.pages[n]?.words||[]).map(a=>[a[0],a[4]]));
  const column=j=>rows.rowFor[j]?.column??(rows.gutter==null?null:+(raw[j][0]>rows.gutter));
  const stream=[],digest=[];
  function emit(j,c,which){
    if(!which)stats.roles[c.role]=(stats.roles[c.role]||0)+1;
    if(c.hideHatch){stats.hidden++;return;}
    const text=norm(c.text);
    const role=which?'insertion':c.role,ref=c.ref||'';
    const node={j,which,text,role,ref};
    stream.push(node);
    if(role==='body'){
      node.owner=code+'.'+ref;
      const v=verses.get(node.owner);assert(v,'unknown body '+node.owner);
      v.pages.add(n);
      if(column(j)!=null)v.columns.add(n+':'+column(j));
    }else if(role==='verse'||role==='chapter'){
      const v=verses.get(code+'.'+ref);if(v)v.labels++;
    }else if(role==='other'||which){
      const item={n,j,which,text,raw:raw[j][4],reason:errata.get(j)||'',kind:'unplaced'};
      if(which){insertions.push(item);stats.inserted++;}
      else other.push(item);
      if(c.paperApparatus)item.kind='apparatus';
      else if(!symbol.test(text))item.kind='otherPrint';
      else if(!ref&&(which||raw[j][4]!==c.text))node.candidate=item;
    }
  }
  stats.pages++;
  for(let j=0;j<words.length;j++){
    const c=words[j];assert.equal(c.index,j);
    digest.push([c.role,c.ref,c.text,!!c.hideHatch,pre.get(j)?.map(z=>z.box),post.get(j)?.map(z=>z.box)]);
    pre.get(j)?.forEach((z,k)=>emit(j,z,-k-1));
    emit(j,c,0);
    post.get(j)?.forEach((z,k)=>emit(j,z,k+1));
  }
  seal.update(JSON.stringify([n,digest]));
  const units=selection.indexFace(page,words).units;
  oldIds.update(JSON.stringify([n,units.map(u=>[u.id,u.text])]));
  // A gap is a run of visible corrected punctuation, not a run of raw slots.
  // Erased slots do not break it. A heading, label or apparatus always does.
  for(let k=0;k<stream.length;){
    const s=stream[k];
    if(s.owner){
      const v=verses.get(s.owner);
      v.body+=s.text;v.effective+=s.text;v.withGaps+=s.text;
    }
    if(!s.candidate){k++;continue;}
    const start=k;
    while(k<stream.length&&stream[k].candidate)k++;
    const gap=stream.slice(start,k),l=stream[start-1],r=stream[k];
    const text=gap.map(z=>z.text).join('');
    let owner,kind;
    if(l?.owner&&l.owner===r?.owner){owner=l.owner;kind='inner';}
    else if(l?.owner&&closed.test(text)){owner=l.owner;kind='end';}
    else if(r?.owner&&opened.test(text)){owner=r.owner;kind='start';}
    if(!owner)continue;
    const v=verses.get(owner),anchor=kind==='start'?r.j:l.j;
    const desc=c=>c?[c.role,c.ref,c.text]:null;
    for(const {j,which,candidate:item} of gap){
      if(which){v.effective+=item.text;v.added.push([n,j,which,item.text]);}
      v.withGaps+=item.text;
      Object.assign(item,{owner,kind,anchor,left:desc(l),right:desc(r),run:text,
        sameColumn:column(j)!=null&&column(j)===column(anchor),
        sameLine:Math.abs(raw[anchor][1]-raw[j][1])<55,
        authority:!which&&item.reason==='pairs:electronic:'+owner});
      v.probes.push(item);
    }
  }
}
win.V25VerseInk={link:collect};
for(const [k,file] of Object.entries(d.packs))d.installPack(k,JSON.parse(fs.readFileSync('paper-pages/'+file,'utf8')));
for(let i=0;i<d.pages.length;i++)if(d.pages[i]?.b>=0&&d.get(i))g.commands(d.pages[i],i,d.books);
stats.oldIds=oldIds.digest('hex');stats.ink=seal.digest('hex');
for(const v of verses.values()){v.pages=[...v.pages];v.columns=[...v.columns];assert(v.body,v.id);}

// Require complete equality (punctuation included). At boundaries only use
// reviewed forms AND an explicit printed verse number verified against both
// canonical rows. A facing heading, folio or missing number cannot substitute.
const tails=new Set(['”','’','’”','。”','。’','？”','！”','。','）','），','”。','”。’','）。','”）。','”），','。’”']);
const heads=new Set(['“','‘','“‘']);
const exact=v=>v&&v.canonical===v.withGaps;
function decision(v,p){
  if(!exact(v))return 'text-review';
  if(v.pages.length!==1)return 'page-break';
  if(v.columns.length!==1||!p.sameColumn)return 'column-break';
  if(!p.sameLine)return 'row-review';
  if(p.kind==='inner')return 'inside';
  if(p.kind==='start'&&p.left?.[0]==='verse'&&p.left[1]===v.ref&&
     heads.has(p.run)&&v.canonical.startsWith(p.run))return 'numbered-start';
  const next=verses.get(v.id.split('.')[0]+'.'+v.next);
  if(p.kind==='end'&&p.right?.[0]==='verse'&&next&&p.right[1]===next.ref&&
     tails.has(p.run)&&v.canonical.endsWith(p.run)&&exact(next)&&!closed.test(next.canonical[0])&&
     (p.run!=='），'||p.authority||p.which))return 'numbered-end';
  return 'boundary-review';
}
const counts={},accepted={},held={},pages={},records=[],fixes=[];
const bump=(t,k)=>t[k]=(t[k]||0)+1;
function classify(v){
  if(v.body===v.canonical)return 'original-exact';
  if(exact(v))return v.effective===v.canonical?'insertions-exact':'restored-exact';
  if(v.prefix&&v.prefix.startsWith('（')&&v.prefix.endsWith('）')&&
      v.withGaps===v.prefix.slice(1,-1)+v.canonical.slice(v.prefix.length))return 'psalm-heading';
  if(v.withGaps.replace(/\p{P}/gu,'')===v.canonical.replace(/\p{P}/gu,''))return 'punctuation-review';
  return 'text-review';
}
const acceptedRules=new Set(['inside','numbered-start','numbered-end']);
for(const v of verses.values()){
  const status=classify(v);bump(counts,status);
  for(const p of v.probes){
    p.rule=decision(v,p);
    if(acceptedRules.has(p.rule)){
      (pages[p.n]??=[guards.get(p.n)]).push(p.j,p.which,p.anchor);
      fixes.push(p);
      bump(accepted,p.rule);
    }else bump(held,p.rule);
  }
  const resolved=v.probes.filter(p=>acceptedRules.has(p.rule)).length;
  records.push({...v,status,resolved});
}
const joined=records.filter(v=>v.ref.includes('-')).length;
Object.assign(stats,{books:source.books.length,chapters:source.books.reduce((n,b)=>n+b.chapters.length,0),
  verses:records.length,joined,crossPage:records.filter(v=>v.pages.length>1).length,
  crossColumn:records.filter(v=>v.columns.length>v.pages.length).length,
  withoutNumber:records.filter(v=>!v.labels).length,counts,accepted,held,
  insertedMapped:fixes.filter(p=>p.which).length,originalMapped:fixes.filter(p=>!p.which).length,
  slots:fixes.length,affected:records.filter(v=>v.resolved).length,
  fullyRestored:records.filter(v=>v.resolved&&v.resolved===v.probes.length).length,
  unresolvedInsertions:insertions.filter(p=>!p.owner).length,
  auxiliaryPunctuation:other.filter(p=>p.kind==='unplaced').length,affectedPages:Object.keys(pages).length});
save('verses',records);save('insertions',insertions);save('auxiliary',other);save('mapped',fixes);
save('review',records.filter(v=>v.status.endsWith('review')||v.resolved!==v.probes.length));
assert.equal(records.length,31032);assert.equal(stats.pages,1233);
const data='{\n'+Object.keys(pages).map(n=>'    '+n+':'+JSON.stringify(pages[n])).join(',\n')+'\n  }';
const file='v25/verse-ink.js',current=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const built=current.replace(/(\/\* BEGIN VERIFIED INK \*\/)[\s\S]*?(\/\* END VERIFIED INK \*\/)/,'$1'+data+'$2');
assert(built.includes(data));stats.mapBytes=Buffer.byteLength(data);
if(process.argv.includes('--write'))fs.writeFileSync(file,built);
else assert(built===current,'Stale selection proof: review output before --write');
save('stats',stats);console.log(JSON.stringify(stats));
