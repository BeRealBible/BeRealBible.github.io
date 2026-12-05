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
 let ticket,activePort;
 window.addEventListener('message',e=>{const req=e.data,port=e.ports[0];
   if(e.source!==frame.contentWindow||e.origin!=='null'||req?.channel!==msgType||req.kind!=='request'||!ticket||req.ticket!==ticket||!port)return;
   activePort?.close();activePort=port;
   port.onmessage=({data:d})=>{
     if(port!==activePort||d?.channel!==msgType)return;
     if(d.kind==='loaded'){document.querySelector('#boot').hidden=true;return;}
     if(d.kind==='failed'){const n=document.querySelector('#boot');n.hidden=false;n.textContent='测试版未能打开，请刷新重试。';return;}
     if(d.kind==='storage'&&Object.hasOwn(names,d.type)&&['set','remove','clear'].includes(d.op)&&typeof d.key==='string'&&d.key.length<2048&&typeof d.value==='string')write(d.type,d.key,d.value,d.op);
   };
   port.postMessage({channel:msgType,kind:'snapshot',local:read('local'),session:read('session')});
 });
 function enter(){const u=new URL('reader.html',document.baseURI);u.search=location.search;
   // A new token also ensures that a hash-only deep link mounts a fresh document.
   activePort?.close();activePort=null;ticket=Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');
   u.searchParams.set('_betaView',ticket);u.hash=location.hash;frame.src=u.href;}
 addEventListener('hashchange',enter);enter();
})();
