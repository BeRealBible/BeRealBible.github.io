/* The live site and historical previews never read these two beta-only buckets. */
(()=>{
 'use strict';
 const frame=document.querySelector('iframe'),msgType='paper:beta:v1';
 const names={local:'paper-bible:online-beta:v1:guest',session:'paper-bible:online-beta:v1:tab'};
 const memory={local:Object.create(null),session:Object.create(null)};
 function store(t){return t==='local'?localStorage:sessionStorage;}
 function read(t){try{const x=store(t).getItem(names[t]);if(x)return JSON.parse(x);}catch{}return memory[t];}
 function write(t,k,v,op){const values=Object.assign(Object.create(null),read(t));if(op==='clear'){for(const key of Object.keys(values))delete values[key];}
   else if(op==='remove')delete values[k];else values[k]=v;
   memory[t]=values;try{store(t).setItem(names[t],JSON.stringify(values));}catch{/* browser privacy mode or quota: continue in RAM */}}
 const boot=document.querySelector('#boot'),failure=document.querySelector('#failure'),face=document.querySelector('#v25-cold-cover');
 // The first thing the reader sees is already the book. Pass the painted pixels
 // through the private port, so loading fonts or a late texture cannot re-skin it.
 async function copyBoard(){
   if(face.style.visibility!=='visible')await new Promise(ok=>{
     const done=()=>{observer.disconnect();clearTimeout(watchdog);ok();};
     const observer=new MutationObserver(()=>{if(face.style.visibility==='visible')done();});
     observer.observe(face,{attributes:true,attributeFilter:['style']});const watchdog=setTimeout(done,260);
   });
   if(!window.V25OpeningCover?.face())return null;
   if(typeof createImageBitmap==='function')try{return await createImageBitmap(face);}catch{}
   try{return face.getContext('2d').getImageData(0,0,face.width,face.height);}catch{return null;}
 }
 let ticket,activePort;
 window.addEventListener('message',async e=>{const req=e.data,port=e.ports[0];
   if(e.source!==frame.contentWindow||e.origin!=='null'||req?.channel!==msgType||req.kind!=='request'||!ticket||req.ticket!==ticket||!port)return;
   activePort?.close();activePort=port;
   port.onmessage=({data:d})=>{
     if(port!==activePort||d?.channel!==msgType)return;
     if(d.kind==='loaded'){boot.hidden=true;return;}
     if(d.kind==='failed'){failure.hidden=false;boot.hidden=false;return;}
     if(d.kind==='storage'&&Object.hasOwn(names,d.type)&&['set','remove','clear'].includes(d.op)&&typeof d.key==='string'&&d.key.length<2048&&typeof d.value==='string')write(d.type,d.key,d.value,d.op);
   };
   let board=null;try{board=await copyBoard();}catch{}
   if(port!==activePort){board?.close?.();return;}
   const snapshot={channel:msgType,kind:'snapshot',local:read('local'),session:read('session')};
   try{port.postMessage({...snapshot,board},board?.close?[board]:[]);}
   catch{board?.close?.();port.postMessage(snapshot);}
 });
 function enter(){const u=new URL('reader.html',document.baseURI);u.search=location.search;
   // A new token also ensures that a hash-only deep link mounts a fresh document.
   activePort?.close();activePort=null;ticket=Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');
   failure.hidden=true;boot.hidden=false;
   u.searchParams.set('_betaView',ticket);u.hash=location.hash;frame.src=u.href;}
 addEventListener('hashchange',enter);enter();
})();
