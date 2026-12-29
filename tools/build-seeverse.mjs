// Static browser profile of the paired AIO reader. The Android tree owns the
// article engine, UI, book coordinates and chooser. No native bridge or main
// book code is copied across hosts. Run after tools/import-seeverse.mjs.
// node tools/build-seeverse.mjs --web-core <SeeVerse checkout> [--check]
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {parseArgs} from 'node:util';

const web=fileURLToPath(new URL('../',import.meta.url));
const android=resolve(web,'../android/v25');
const {values:{check,'web-core':core}}=parseArgs({options:{
  check:{type:'boolean',default:false},'web-core':{type:'string'}
}});
assert(core||check,'Pass --web-core <SeeVerse checkout> when generating');
const read=name=>readFileSync(name,'utf8').replace(/\r\n/g,'\n');
const hash=s=>createHash('sha256').update(s).digest('hex');
const assets=new Map();
const inputs={};
function committed(dir,name,base='v25/'){
  // Hash repository bytes, NOT workstation-specific LF/CRLF conventions.
  const data=execFileSync('git',['-C',dir,'show','HEAD:'+base+name],
    {windowsHide:true,maxBuffer:32*1024*1024});
  assert(data.equals(Buffer.from(read(join(dir,name)))),'Uncommitted pair change: '+name);
  return data;
}
// The two websites use the same transport bytes. The iframe CSP permits
// only the two read endpoints, not arbitrary web pages or the AIO origin.
const transport='web-7marks.mjs',moduleFile='seeverse-web-7marks.js';
function transportSource(){
  if(core)return committed(core,transport,'');
  // A web-only checkout can verify the pinned snapshot without a checkout
  // of the standalone site. Pass --web-core on releases for a Git byte check.
  const header=read(join(web,'seeverse-web.js')).split('\n',1)[0];
  const inputs=JSON.parse(header.slice(header.indexOf('{')));
  const source=Buffer.from(read(join(web,moduleFile)));
  assert.equal(inputs[transport],hash(source),'Unpaired SeeVerse web transport');
  return source;
}
const source=transportSource();
inputs[transport]=hash(source);
// Preserve the deployment path. Authorising the Supabase origin alone would
// also allow connections to unrelated functions, auth and data routes.
const match=/^export const SERVICE_BASE='(https:\/\/[a-z0-9.-]+(?:\/[A-Za-z0-9_-]+)*)';$/m.exec(source.toString());
assert(match,'Expected an HTTPS service base without credentials, query or fragment');
const endpoints=[match[1]+'/v1/7marks/',match[1]+'/v1/article'];
assets.set(moduleFile,source.toString());
function browserArticle(text){
  // Fail on upstream changes rather than silently dropping a platform rule.
  function adapt(from,to){
    assert.equal(text.split(from).length,2,'Review reader hook: '+from);
    text=text.replace(from,()=>to);
  }
  adapt('在网页上选中并复制文章正文，再点下方「粘贴」确认阅读。',
    '粘贴文章网址，确认后直接阅读。也可以粘贴文章正文。');
  adapt('只读一段？选中文字，复制后点「粘贴」。',
    '只用公开链接。确认后才会发送给取文服务。读取失败会保留原文，可改粘正文。');
  adapt('复制文章正文，再点「粘贴」。','复制文章网址或正文，再点「粘贴」。');
  adapt(' 请在下方长按粘贴，确认后再替换当前文章。',' 在下方长按粘贴或按 Ctrl / ⌘ + V，再确认阅读。');
  // Android's articleAddress() intentionally normalizes web addresses. The
  // browser allowlist needs the original item, before any such normalization.
  adapt("  if(browser&&url){promptForPaste('网页版请粘贴文章正文，不能直接读取网址。');return;}",
    "  if(browser&&!sensitive&&offerArticle(text,when,url))return;");
  adapt("  box.querySelector('#sv-url-accept').onclick=submit;",
    "  if(browser)configureArticle(box,value);\n  else box.querySelector('#sv-url-accept').onclick=submit;");
  return "import { canonical7Marks, canonicalArticle, fetchArticle } from './"+url('sv-7marks.js')+"';\n"+
    text+'\n'+read(join(web,'tools','seeverse-article.js'));
}
function shared(name) {
  const data=committed(android,name);
  inputs[name]=hash(data);
  return data;
}
// The page module runs once in the desk on first entry, NOT in its article
// iframe. Use the paired controller and layout without its app-wide bootstrap
// (which also changes search, notes and every other scripture window).
function browserSlipType(){
  const js=shared('slip-font.js').toString(),css=shared('slip-font.css').toString();
  const parts=js.split('  win.V25SlipType={attach,');
  assert(parts.length===2&&parts[1].includes("doc.getElementById('verse-finder')"));
  const guard='if(panel.hidden&&!finder)return;';
  assert.equal(parts[0].split(guard).length,2,'Review slip refresh ownership');
  const controller=parts[0].replace(guard,"if(panel.hidden||panel.dataset.kind!=='seeverse')return;");
  // Scope the original CSS, including its container rules. Only fixed,
  // committed CSS is installed here; no article or user styles are used.
  const sheet='#seeverse-reader[data-browser] {\n'+css+'\n}';
  return '\n'+controller+'  win.V25SeeVerse.attachSlipType=attach;\n})(window);\n'+
    'document.head.appendChild(document.createElement("style")).textContent='+JSON.stringify(sheet)+';\n';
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
    text=text.replace("connect-src 'none'","connect-src "+endpoints.join(' '));
    text=text.replace(/v25\/(sv-reader\.(?:js|css))\?v=sv\d+/g,(_,file)=>url(file));
    text+=browserSlipType();
  }else if(name.endsWith('.js')){
    text=text.replace(/\.\/((?:words|seeverse-page|sv-[a-z-]+)\.js)\?v=sv\d+/g,
      (_,file)=>'./'+url(file));
  }
  assert(!text.includes('?v=sv'),'Unmapped asset in '+name);
  if(name==='sv-reader.js')text=browserArticle(text);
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
  else if(!existsSync(dest)||read(dest)!==text)writeFileSync(dest,text);
}
console.log('SeeVerse web:',initial.length,'entry files,',lazy.length,'on demand;',
  Object.keys(inputs).length,'paired inputs',check?'verified':'projected',
  core?'(web transport: Git)':'(web transport: pinned snapshot)');
