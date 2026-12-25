'use strict';
// node test-v25-reading-units.cjs — no network, browser or saved user state.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const text=require('./data/bible-source.js'),api=require('./v25/scripture.js');
const bare=api.create(text);
assert.equal(bare.resolve({code:'GEN',ref:'24:30'})[0]?.id,'GEN.24:29',
  'a text-only reader must not lose the tail of a joined verse');
assert.equal(bare.resolve({code:'PSA',ref:'8:8'})[0]?.display,'8:6–8');
const window={};
vm.runInNewContext(fs.readFileSync(require.resolve('./v25-original-data.js'),'utf8'),{window,atob});
const paper=window.V25OriginalData;
paper.get=()=>{throw Error('layout bytes accessed');};
const book=api.create(text,paper);
const hash=createHash('sha256');
const add=x=>hash.update(JSON.stringify(x)+'\n');
let n=0,aliases=0,titles=0;
for(const {code,chapters} of text.books){
  const {rows,byRef,chunks}=book.index(code);
  const plain=bare.index(code);
  assert.equal(plain.rows.length,rows.length);
  for(const r of rows){
    assert.deepEqual(plain.byRef.get(r.ref),{...r,page:null});
    add([r.code,r.name,r.short,r.ch,r.lo,r.hi,r.ref,r.id,r.text,r.page,r.display,r.order,r.bookOrder,r.titles,r.paragraph,r.chunk]);
    add([book.quote([r]),book.quote([r],{bodyOnly:true})]);
    n++;titles+=r.titles.length;
  }
  for(const {chapter,verses} of chapters)for(const [v] of verses){
    const ref=chapter+':'+v;
    const row=book.resolve({code,ref})[0];
    assert.equal(row,byRef.get(ref));assert(row);
    assert.equal(plain.byRef.get(ref)?.id,row.id);
    assert.equal(row.page,paper.lookup(code,row.ref));
    add([ref,row.id]);if(ref!==row.ref)aliases++;
  }
  for(const c of chunks)add([c.chapter,c.index,c.rows.map(r=>r.id)]);
}
// Golden produced using the original reader, including lookup, all 31,102
// addresses, row order, titles, by-chapter boundaries and both copy policies.
assert.deepEqual([n,aliases,titles],[31032,70,2652]);
assert.equal(hash.digest('hex'),'a0f392e3814d03e81b9f92bf59e3b3d394f82959da574008fbc6c45367e058da');

// A dash is not a join declaration. A printer can put 1 and 2 together
// without changing either body, its titles, the address or the copy policy.
const sample={edition:'demo',joined:{GEN:{1003:4}},books:[
  {code:'GEN',name:'创世记',chapters:[{chapter:1,verses:[[1,'甲。'],[2,'乙。'],[3,'丙丁。'],[4,'-'],[5,'戊。'],[6,'-']],
    titles:[[1,'开头'],[2,'一题'],[2,'二题'],[4,'合节前']]}]},
  {code:'EXO',name:'出埃及记',chapters:[{chapter:1,verses:[[1,'另卷']]}]}
]};
const origin=api.createContent(sample);
const ref=n=>({code:'GEN',ref:'1:'+n});
const ids=xs=>xs.map(x=>x.id);
const first=origin.resolve(ref(1))[0],second=origin.resolve(ref(2))[0];
// A second independent reader must recognize the same scoped identity,
// without a new key leaking into old JSON storage.
delete require.cache[require.resolve('./v25/scripture.js')];
const sibling=require('./v25/scripture.js').createContent(sample);
assert.deepEqual(sibling.resolve(ref(1)),[first]);
assert(!JSON.stringify(first).includes('demo'));
assert.deepEqual(first.titles,['开头']);
assert.deepEqual(second.titles,['一题','二题']);
assert.deepEqual(origin.resolve(ref(4))[0].titles,['合节前']);
assert.deepEqual(origin.resolve(ref(6)),[]);
const heads=origin.headings(second);
assert.deepEqual(heads.map(h=>h.text),second.titles);
assert.equal(new Set(ids(heads)).size,2);
assert.equal(origin.quote(heads),'');
assert.equal(origin.resolve(heads[0]).length,0);
const chapters=bare.headings({code:'PSA',ref:'3:1'});
assert(chapters.some(h=>h.kind==='superscription'));
assert.equal(bare.headings({code:'1SA',ref:'25:1'}).filter(h=>h.kind==='heading').length,2);

let lookups=0;
const normal=origin.bind({edition:'A',books:[{code:'GEN',joined:{1001:2,1005:6}}],pages:[,{b:0,start:'1:1'}],
  lookup(code,addr){lookups++;return code==='GEN'&&addr==='1:1'?1:null;}});
assert.equal(lookups,0);
assert.deepEqual(ids(normal.resolve({page:1})),[first.id]);
assert.deepEqual(normal.resolve(ref(6)),[]);
assert.deepEqual(normal.resolve(ref(2))[0].titles,second.titles);
assert.equal(normal.resolve(first)[0].page,1);
assert.equal(normal.resolve(first)[0],normal.index('GEN').rows[0]);
assert.deepEqual(normal.index('GEN').rows.map(r=>r.lo),[1,2,3,5]);
assert.equal(lookups,4,'a volume is projected once, not on every selection');

const spread={edition:'B',contentEdition:'demo',fragments:{
  GEN:[{id:'heading',page:19,units:[heads[0].id],text:'措辞不同'},
       {id:'folio',page:20,units:[],text:'纸本独有'},
       {id:'left',page:20,units:[first.id]},
       {id:'right',page:21,units:[first.id,second.id]}],
  get EXO(){throw Error('must not index another book');}
}};
const wide=origin.bind(spread);
assert.equal(wide.resolve(normal.resolve(first)[0])[0].page,20);
assert.equal(wide.resolve(second)[0].page,21);
assert.equal(wide.resolve(ref(4))[0].page,null);
assert.equal(first.page,null);
assert.equal(normal.resolve(first)[0].page,1);
assert.deepEqual(ids(wide.fragments(first)),['left','right']);
assert.deepEqual(ids(wide.fragments(heads[0])),['heading']);
assert.equal(wide.fragments(heads[0])[0].page,19,'a heading can fall on the preceding page');
assert.equal(wide.fragmentAt(fragment('right')).page,21);
assert.deepEqual(wide.fragments(heads[1]),[]);
function fragment(id){return {code:'GEN',fragment:id,edition:'B',contentEdition:'demo'};}
assert.deepEqual(ids(wide.unitsAt(fragment('heading'))),[heads[0].id]);
assert.deepEqual(wide.unitsAt(fragment('folio')),[]);
assert.equal(wide.fragmentAt(fragment('folio')).text,'纸本独有');
assert.equal(wide.fragmentAt(fragment('heading')).text,'措辞不同');
assert.equal(wide.unitsAt(fragment('heading'))[0].text,'一题');
assert.deepEqual(wide.resolve(fragment('heading')),[]);
assert.deepEqual(wide.resolve({...fragment('missing'),page:20,ref:'1:1'}),[]);
assert.deepEqual(ids(wide.resolve(fragment('right'))),[first.id,second.id]);
assert.equal(wide.quote([fragment('left'),fragment('right')]),origin.quote([first,second]));
assert.equal(wide.quote([fragment('heading'),fragment('folio')]),'');
assert.deepEqual(ids(wide.resolve(wide.fragments(first)[1])),[first.id,second.id]);
const foreign=api.createContent({...sample,edition:'other'});
const other=foreign.bind({...spread,contentEdition:'other'});
for(const item of [first,heads[0],fragment('left')]){
  assert.deepEqual(other.resolve(item),[]);
  assert.deepEqual(other.fragments(item),[]);
}
const wrongPage=origin.bind({edition:'C',contentEdition:'demo',
  fragments:{GEN:[{id:'left',page:20,units:[second.id]}]}});
assert.deepEqual(wrongPage.resolve(fragment('left')),[]);
assert.deepEqual(wide.resolve({code:'GEN',fragment:'left'}),[]);
assert.deepEqual(wrongPage.resolve(wide.fragments(first)[0]),[]);
assert.deepEqual(wrongPage.fragments(first),[]);
assert.equal(wrongPage.fragments(second)[0].page,20);
assert.throws(()=>{wide.fragments(first)[0].page=99;},TypeError);
assert.throws(()=>{wide.fragments(first)[0].units.pop();},TypeError);
assert.equal(wide.resolve(first)[0].page,20);
assert.throws(()=>origin.bind({...spread,contentEdition:'other'}));
for(const bad of [
  [{id:'a',page:1,units:['GEN.9:9']}],
  [{id:'a',page:1,units:['EXO.1:1']}],
  [{id:'a',page:1,units:[]},{id:'a',page:2,units:[]}],
  [{id:'a',page:-1,units:[first.id]}]
])assert.throws(()=>origin.bind({...spread,fragments:{GEN:bad}}).index('GEN'));
assert.equal(wide.resolve(first)[0].page,20);
// A real passage, a second layout and a legacy saved reference. Page numbers
// are local, but the search target and both copy operations must agree.
const e=book.resolve({page:1169,ref:'3:15'})[0];
assert.equal(e.id,'EPH.3:15');
const alt=book.bind({edition:'fixture',contentEdition:text.edition,fragments:{
  EPH:[{page:8,id:'last-line',units:[e.id]},{page:9,id:'continued',units:[e.id]}]}});
assert.equal(alt.resolve(e)[0].page,8);
assert.equal(alt.quote(alt.fragments(e)),book.quote([e]));
assert.equal(book.resolve(alt.resolve(e)[0])[0].page,1169);
assert.equal(alt.resolve({code:'EPH',ref:'3:16'})[0].page,null);
const search=require('./v25/search.js').catalogue(text,null,alt);
assert.equal(search('弗 3:15')[0].page,8);
// The second numbered address resolves to the same body, not a second
// quote. Its physical continuation still has a different local destination.
const tail={code:'GEN',ref:'24:30'},joined=bare.resolve(tail)[0];
const split=bare.bind({edition:'split',contentEdition:text.edition,fragments:{GEN:[
  {id:'a',page:16,units:[joined.id]},{id:'b',page:17,units:[joined.id]}]}});
const parts=split.fragments(split.resolve(tail)[0]);
assert.deepEqual(parts.map(p=>p.page),[16,17]);
assert.equal(split.fragmentAt(parts[1]).page,17);
assert.equal(split.quote([...parts,tail]),book.quote([tail]));
assert.equal(split.pinSelection(parts).length,1);
assert.equal(split.unitsAt(parts[0])[0],split.unitsAt(parts[1])[0]);
console.log('PASS no layout, two independent layouts, headings, joins, split & shared fragments; 31032 old rows and 31102 addresses');
