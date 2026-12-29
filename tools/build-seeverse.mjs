// Static browser profile of the paired AIO reader. The Android tree owns the
// article engine, UI, book coordinates and chooser. No native bridge or main
// book code is copied across hosts. Run after tools/import-seeverse.mjs.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';

const web=fileURLToPath(new URL('../',import.meta.url));
const android=resolve(web,'../android/v25');
const check=process.argv.includes('--check');
const read=name=>readFileSync(name,'utf8').replace(/\r\n/g,'\n');
const hash=s=>createHash('sha256').update(s).digest('hex');
const assets=new Map();
const inputs={};
function committed(dir,name){
  // Hash repository bytes, NOT workstation-specific LF/CRLF conventions.
  const data=execFileSync('git',['-C',dir,'show','HEAD:v25/'+name],
    {windowsHide:true,maxBuffer:32*1024*1024});
  assert(data.equals(Buffer.from(read(join(dir,name)))),'Uncommitted pair change: '+name);
  return data;
}
function shared(name) {
  const data=committed(android,name);
  inputs[name]=hash(data);
  return data;
}
for(const name of ['words.js','compare.js','compare.css','scripture.js','slip-core.js',
    'memory-web.js','memory-web.css','overlay-back.js']){
  assert(shared(name).equals(committed(join(web,'v25'),name)),'Unpaired reader asset: '+name);
}
const output=name=>'seeverse-web'+(name.startsWith('seeverse-host.')?name.slice('seeverse-host'.length):
  '-'+name.replace(/^(?:sv|seeverse)-/,''));
const stamp=(name,text)=>name+'?v=index-25&h='+hash(text).slice(0,12);
function url(name){
  if(name==='words.js')return stamp('v25/words.js',read(join(web,'v25/words.js')));
  assert(assets.has(output(name)),'Review unexpected dependency: '+name);
  return stamp(output(name),assets.get(output(name)));
}
// Leaf modules first: a change to any child invalidates every parent that
// imports it, even when GitHub Pages serves an earlier response from cache.
for(const name of ['sv-reader.css','sv-lengths.js','sv-markdown-it.js','sv-cuv.js',
    'sv-references.js','sv-document.js','sv-reader.js','seeverse-page.js',
    'seeverse-host.css','seeverse-host.js']){
  let text=shared(name).toString('utf8');
  // Blank lines in the prefixed license notices are "// " upstream.
  if(name==='sv-cuv.js'||name==='sv-markdown-it.js')text=text.replace(/^\/\/ +$/gm,'//');
  if(name==='seeverse-page.js'){
    assert(text.includes("connect-src 'none'")&&text.includes("form-action 'none'"));
    text=text.replace(/v25\/(sv-reader\.(?:js|css))\?v=sv\d+/g,(_,file)=>url(file));
  }else if(name.endsWith('.js')){
    text=text.replace(/\.\/((?:words|seeverse-page|sv-[a-z-]+)\.js)\?v=sv\d+/g,
      (_,file)=>'./'+url(file));
  }
  assert(!text.includes('?v=sv'),'Unmapped asset in '+name);
  if(name==='seeverse-host.js'){
    assert(text.includes('dialog.dataset.browser')&&text.includes('window.SeeVersePicker='));
    text='// Browser build: tools/build-seeverse.mjs; source SHA-256 '+JSON.stringify(inputs)+'\n'+text;
  }
  if(name.startsWith('seeverse-host.'))
    text+='\n'+read(join(web,'tools','seeverse-browser.'+name.split('.').at(-1)));
  assert(!assets.has(output(name)));
  assets.set(output(name),text);
}
const markup=name=>{
  const path=stamp(name,assets.get(name));
  return name.endsWith('.css')?'<link rel="stylesheet" href="'+path+'">':
    '<script '+(name==='seeverse-web.js'?'defer':'type="module"')+' src="'+path+'"></script>';
};
const initial=['seeverse-web.css','seeverse-web.js'];
const lazy=[...assets.keys()].filter(n=>!initial.includes(n));
// A template declares the entire lazy dependency graph for the guest snapshot
// and release checks. Unlike preload tags, it does not start a network request.
const index=read(join(web,'index.html'));
function block(open,close,contents){
  assert.equal(index.split(open).length,2);
  assert.equal(index.split(close).length,2);
  const a=index.indexOf(open),b=index.indexOf(close);
  assert(a<b);
  return [index.slice(a,b),open+'\n'+contents.map(markup).join('\n')+'\n'];
}
const page=[block('<!-- SeeVerse host -->','<!-- End SeeVerse host -->',initial),
  block('<template id="seeverse-assets">','<!-- End SeeVerse assets -->',lazy)]
  .reduce((doc,[prev,next])=>doc.replace(prev,()=>next),index);
for(const name of readdirSync(web).filter(s=>/^seeverse-web.*\.(?:js|css)$/.test(s)))
  assert(assets.has(name),'Stale SeeVerse browser asset: '+name);
for(const [name,text] of [...assets,['index.html',page]]){
  const dest=join(web,name);
  if(check)assert(read(dest)===text,'Stale '+name+': run node tools/build-seeverse.mjs');
  else writeFileSync(dest,text);
}
console.log('SeeVerse web:',initial.length,'entry files,',lazy.length,'on demand;',
  Object.keys(inputs).length,'paired inputs',check?'verified':'projected');
