(async()=>{
 'use strict';
 // This small page is the ONLY directly accessible frame endpoint. Do not
 // even fetch/mount the reader until running in an actual opaque-origin frame.
 const url=new URL(location.href),owner=url.origin,channel='paper:beta:v1';
 if(top===self||window.origin!=='null'){url.searchParams.delete('_betaView');location.replace(new URL('./',url).href+url.search+url.hash);return;}
 const ticket=url.searchParams.get('_betaView'),bridge=new MessageChannel(),port=bridge.port1;
 const tell=kind=>port.postMessage({channel,kind});
 try{
   const seed=new Promise((ok,fail)=>{
     const to=setTimeout(()=>fail(Error('Missing test host')),9000);
     port.onmessage=({data:d})=>{if(d?.channel!==channel||d.kind!=='snapshot')return;clearTimeout(to);ok(d);};
     parent.postMessage({channel,kind:'request',ticket},owner,[bridge.port2]);
   });
   // Carried as inert JSON in this sandbox entry. Do not run a byte of the
   // reader before both the opaque-frame check and private host handshake.
   const embedded=document.getElementById('beta-reader-template');
   const [state,html]=await Promise.all([seed,embedded?JSON.parse(embedded.textContent):fetch('./reader-template.json?r=__TEMPLATE_TAG__',{credentials:'omit'}).then(r=>{if(!r.ok)throw Error('Template missing');return r.json();})]);
   for(const [type,name] of [['local','localStorage'],['session','sessionStorage']]){
     const map=new Map(Object.entries(state[type]||{}));
     function persist(op,key='',value=''){port.postMessage({channel,kind:'storage',type,op,key,value});}
     Object.defineProperty(window,name,{configurable:false,value:Object.freeze({
       get length(){return map.size},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(String(k))??null,
       setItem(k,v){k=String(k);v=String(v);if(map.get(k)===v)return;map.set(k,v);persist('set',k,v);},
       removeItem(k){k=String(k);map.delete(k);persist('remove',k);},clear(){map.clear();persist('clear');}
     })});
   }
   let board=state.board,shown=false;
   // Keep the parent board in place until the real board is painted (not merely parsed).
   function reveal(){if(shown)return;shown=true;observer?.disconnect();requestAnimationFrame(()=>tell('loaded'));}
   let observer;
   Object.defineProperty(window,'__betaOpeningBoard',{value:{
     seeded:!!board,take(){const image=board;board=null;return image;},shown:reveal
   }});
   document.open();document.write(html.replaceAll('__BETA_PUBLIC_ORIGIN__',owner));document.close();
   for(const link of document.querySelectorAll('a[href="/beta/reader.html"]'))link.href=url.href;
   const settled=()=>{if(['ready','unavailable'].includes(document.documentElement.dataset.ruleLayout))reveal();};
   if(!shown){observer=new MutationObserver(settled);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-rule-layout']});settled();}
 }catch(e){document.body.textContent='测试版未能载入，请刷新重试。';tell('failed');console.error('Beta bootstrap:',e.message);}
})();
