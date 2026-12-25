'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={measureText:()=>({width:100,actualBoundingBoxAscent:82,actualBoundingBoxDescent:18})};
const env={window:{PaperPage:{}},atob,document:{createElement:()=>({getContext:()=>ctx})}};
vm.runInNewContext(fs.readFileSync('v25/verse-ink.js','utf8'),env);
for(const f of ['data/bible-source.js','v25-original-data.js','v25-heading-frames.js','v25-live-rows.js','v25-paper-errata.js','v25-original-render.js'])vm.runInNewContext(fs.readFileSync(f,'utf8'),env,{filename:f});
const win=env.window,d=win.V25OriginalData,g=win.PaperPage,S=require('./v25/scripture.js').create(win.BIBLE_SOURCE,d),sel=require('./text-selection.js');

const html=fs.readFileSync('index.html','utf8');
assert.match(html,/<script [^>]*src="v25\/verse-ink\.js\?[^"]+"[^>]*>[\s\S]*?src="v25-original-render\.js/);
const n=d.lookup('EPH','3:15'),page=d.pages[n],k=Math.floor(n/32);
d.installPack(k,JSON.parse(fs.readFileSync('paper-pages/'+d.packs[k])));
const c=g.commands(page,n,d.books),x=sel.indexFace(page,c);
const v=x.lookup[39][0],expected='（天上地上的各（或作“全”）家都是从他得名），';
assert.equal(v.id,'verse:3:15@0:1hn9bwv','old highlight key');
assert.equal(S.quote([{code:'EPH',ref:'3:15'}]).split('\n')[0],expected);
assert.deepEqual([c[40].text,c[49].text],['”','），']);
for(const j of [40,49]){
  assert.equal(c[j].role,'other','do not retypeset the original slot');
  assert.equal(c[j].ref,'');
  assert.equal(x.lookup[j][0]?.id,v.id,'corrected punctuation belongs to verse, slot '+j);
  assert.ok(x.lookup[j].every(u=>u===v));
}
assert.notEqual(x.lookup[50][0],v);
assert.equal((v.inkParts||v.parts).filter(p=>!['verse','chapter'].includes(c[p.i].role)).map(p=>c[p.i].text).join(''),expected);
console.log('EPH 3:15: full visible verse, preserved mark ID and canonical quote');

// A change to any one input invalidates the whole page proof; not even a
// neighboring unchanged alias should be applied in that case.
const link=win.V25VerseInk.link;
for(const drift of ['source','raw','ref','role','corrected','insertion']){
  const raw=d.get(n)[3].slice(),pre=new Map(),clean=c.map(({inkOwner,inkExtras,...word})=>word);
  if(drift==='raw')raw[40]=[...raw[40].slice(0,4),'?'];
  if(drift==='ref')clean[39].ref='3:16';
  if(drift==='role')clean[39].role='heading';
  if(drift==='corrected')clean[40].text='’';
  if(drift==='insertion')pre.set(40,[{box:[0,0,1,1,'，']}]);
  assert.equal(link(drift==='source'?{sha:'other'}:d,n,raw,clean,pre,new Map()),false);
  assert.ok(!clean.some(c=>c.inkOwner!=null||c.inkExtras));
}
// Double insertions must stay out of text[data-role], but borrow one and
// the same body anchor for the saved band, emphasis and hit testing.
const extra=g.commands(d.pages[1170],1170,d.books);
assert.equal(extra[184].ref,'4:31');
assert.equal(extra[184].inkExtras.map(c=>c.text).join(''),'），');
const markup=g.svg(d.pages[1170],1170,d.books);
assert.equal(markup.match(/data-verse-ink="184"/g)?.length,2);
assert.equal(markup.match(/data-physical-idx="/g)?.length,extra.length);

if(process.argv.includes('--all')){
  const ids=require('node:crypto').createHash('sha256');
  let pages=0,links=0,inserts=0;
  g.clearPhysicalMetrics();
  for(const [key,file] of Object.entries(d.packs))d.installPack(key,JSON.parse(fs.readFileSync('paper-pages/'+file)));
  win.V25VerseInk.link=(store,i,raw,words,pre,post)=>{
    const pg=d.pages[i],before=sel.indexFace(pg,words);
    const linked=link(store,i,raw,words,pre,post);
    const {units,lookup}=sel.indexFace(pg,words);
    assert.equal(units.length,before.units.length);
    for(let k=0;k<units.length;k++){
      const u=units[k],old=before.units[k];
      assert.ok(u.id===old.id&&u.text===old.text&&u.order===old.order&&u.group===old.group);
    }
    ids.update(JSON.stringify([i,units.map(u=>[u.id,u.text])]));pages++;
    if(!linked)return;
    for(let j=0;j<words.length;j++){
      const z=words[j],u=lookup[j]?.[0];
      if(z.inkOwner!=null){
        assert.equal(z.role,'other');assert(!z.ref&&!z.hideHatch);
        assert.equal(u,lookup[z.inkOwner][0]);
        assert.equal(u.group,'verse:'+words[z.inkOwner].ref);
        assert.ok(u.inkParts.some(p=>p.i===j)&&lookup[j].every(t=>t===u));
        links++;
      }else{
        assert.equal(u?.id,before.lookup[j]?.[0]?.id);
      }
      if(z.inkExtras){
        assert.equal(z.role,'body');assert.equal(u.group,'verse:'+z.ref);
        for(const added of z.inkExtras){
          assert(added.errataInserted&&!added.paperApparatus&&!added.hideHatch);
          assert.equal(added.inkOwner,j);inserts++;
        }
      }
    }
  };
  for(let i=0;i<d.pages.length;i++)if(d.pages[i]?.b>=0&&d.get(i))g.commands(d.pages[i],i,d.books);
  // The original group/ID/text digest was taken before applying the aliases.
  assert.equal(ids.digest('hex'),'acf9eb777335bcebd8433b5c0b5b84cd4618cdd4ccb2d097f38017c0d7c4e5b1');
  assert.deepEqual([pages,links,inserts],[1233,2577,2206]);
  console.log({pages,links,inserts,legacyIds:'unchanged'});
}
