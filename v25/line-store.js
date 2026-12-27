(function install(root, revision) {
 'use strict';
 const index=root.V25OriginalData;
 const epoch=index.epoch,layoutHash=index.layoutHash;
 function active(){
   if(root.V25OriginalData!==index||epoch!==index.epoch||layoutHash!==index.layoutHash||
      !/^[a-f0-9]{64}$/.test(layoutHash)||!index.current())
     throw Error('印页代次或版式已失效');
   const s=root.BIBLE_SOURCE;
   if(!s||s.edition!==index.contentEdition||s.contentHash!==index.contentHash||
      !/^[a-f0-9]{64}$/.test(index.projectionHash)||s.projectionHash!==index.projectionHash||
      s.verseTextHash!==index.verseTextHash||s.canonHash!==index.canonHash)
     throw Error('经文与印页投影不一致');
 }
 const raw=new Map(),cache=new Map(),pending=new Map(),installed=new Set();
 const printed=n=>index.pages[n]?.b>=0, limit=8;
 let decoded=0,hits=0;
 const packURL=k=>'./paper-pages/'+index.packs[k]+'?layout=PAPER1-'+revision[k];
 const inks=['display','body','verse','chapter','superscription'];
 const labels=new Set(['header','folio','chapter','verse']);
 function installPack(k,data){
   active();
   k=String(k);
   if(!Object.hasOwn(revision,k))throw Error('未知印页包 '+k);
   if(installed.has(k))return;
   const buffer=[];
   for(let n=k*32;n<(+k+1)*32;n++){
     if(!printed(n))continue;
     const p=data[n&~1]?.[n&1];
     if(p?.n!==n||p.v!=='PAPER1'||p.code!==index.books[index.pages[n].b].code||
        !Array.isArray(p.lines)||!p.lines.length||!Array.isArray(p.chapters))
       throw Error('印页版本或编排错误 '+n);
     buffer.push([n,p]);
   }
   for(const [n,p] of buffer)raw.set(n,p);
   installed.add(k);
 }
 // Only whole local verses and semantic publication units are addressable.
 // Slice code points within the current edition; never infer an owner.
 function unpack(p){
   const source=root.BIBLE_SOURCE;
   if(!source||source.edition!==index.contentEdition||source.contentHash!==index.contentHash)
     throw Error('经文与印页版本不一致');
   const book=source.books[index.pages[p.n].b],units=new Map();
   function read(line){
     return line.runs.map(([entry,start,length,flags])=>{
       if(entry===0)return {role:'hairspace',text:''};
       const [role,id,ref,noteId]=p.units[entry-1];
       const label=labels.has(role);
       let text=id;
       if(!label){
         let chars=units.get(id);
         if(!chars){
           let value;
           if(role==='body'){
             const [c,v]=ref.split(':'),lo=parseInt(v,10),slot=book.chapters[+c-1];
             // A sparse chapter list is keyed by USJ chapter number, not position.
             const ch=slot?.chapter===+c?slot:book.chapters.find(x=>x.chapter===+c);
             if(id!==book.code+'.'+c+':'+lo)throw Error('印页经节标识不符 '+id);
             const entry=ch?.verses[lo-1];
             if(entry?.[0]!==lo||entry[1]==='-')throw Error('未收录经节 '+id);
             value=lo===1&&ch.firstBody!=null?ch.firstBody:entry[1];
           }else value=source.extras[id];
           if(!value)throw Error('缺少内容单元 '+id);
           chars=Array.from(value);units.set(id,chars);
         }
         if(start<0||length<=0||start+length>chars.length)throw Error('印刷行范围越界 '+id);
         text=chars.slice(start,start+length).join('');
       }
       const group=role==='body'||role==='verse'||role==='chapter'?'verse:'+ref:label?null:role+':'+id;
       const run={role,text,ref,group,unit:label?null:id,start,end:start+length,inkStyle:inks[flags&7],
         bold:!!(flags&8),raised:!!(flags&16),ligature:!!(flags&32),hang:flags&64?-1:flags&128?1:0};
       if(role==='superscription')run.superscription=true;
       if(noteId)run.noteId=noteId;
       if(flags&256)run.paperApparatus=true;
       if(flags&512)run.dashFace='reference';
       if(flags&3072)run.rangeDash=(flags&1024)?'reference':'header';
       return run;
     });
   }
   const lines=p.lines.map(([col,row,left,right,centerY,style,from,to,cy,hh,runs])=>
     ({col,row,left,right,centerY,style,from,to,cy,hh,runs}));
   const chapters=p.chapters.map(([col,line,mode,runs])=>({col,line,mode,runs}));
   return root.V25LineLayout.decode({...p,lines,chapters},read);
 }
 function get(n){
   active();
   n=Number(n);
   if(!printed(n))return null;
   if(cache.has(n)){
     const hit=cache.get(n);cache.delete(n);cache.set(n,hit);hits++;return hit;
   }
   if(!raw.has(n)&&root.PAPER_ANDROID===true){
     const k=Math.floor(n/32),xhr=new XMLHttpRequest();
     xhr.open('GET',packURL(k),false);xhr.send();
     if(xhr.status!==200)throw Error('本地印页包缺失 '+k);
     installPack(k,JSON.parse(xhr.responseText));
   }
   if(!raw.has(n))return;
   const p=unpack(raw.get(n));decoded++;cache.set(n,p);
   if(cache.size>limit)cache.delete(cache.keys().next().value);
   return p;
 }
 async function load(n){
   active();
   n=Number(n);
   if(!printed(n)||raw.has(n))return get(n);
   const k=Math.floor(n/32);
   if(!pending.has(k))pending.set(k,fetch(packURL(k)).then(r=>{
     active();
     if(!r.ok)throw Error('加载纸本失败');return r.json();
   }).then(data=>installPack(k,data)).finally(()=>pending.delete(k)));
   await pending.get(k);return get(n);
 }
 function finalize(){
   active();
   if(installed.size!==Object.keys(index.packs).length||index.pages.some((p,n)=>p.b>=0&&!raw.has(n)))
     throw Error('原纸经文数据未加载完整');
   return index.meta;
 }
 Object.assign(index,{get,load,installPack,finalize,packURL});
 Object.defineProperties(index,{
   lineVersion:{enumerable:true,get:()=>raw.size?'PAPER1':null},
   lineDecodeCount:{enumerable:true,get:()=>decoded},
   lineStats:{enumerable:true,get:()=>Object.freeze({version:index.lineVersion,stored:raw.size,decoded,
     cacheHits:hits,cacheSize:cache.size,cacheLimit:limit,contentBooks:0})}
 });
})(window,{"0":"a8edf1d2688e8e","1":"b3a7e90254f8fd","2":"d3201a60b47b5d","3":"4d04c06def8d59","4":"fba3a98990e0dc","5":"bf75db9b013583","6":"1c384de1e4fefb","7":"0bdf4425923de0","8":"48c81d689754f0","9":"c3f18b65d68eeb","10":"801fde0a8faa8e","11":"0488751725beef","12":"60c41b4420ddd1","13":"7fcdd385d11ebf","14":"fc896a64eff41a","15":"145d11a81c9836","16":"22b459a8cbd324","17":"91588a90eb609c","18":"6bc1f0d2e06c14","19":"297b189d2cf250","20":"a48a5592e386aa","21":"c69b059dfa392b","22":"9d740e6362b28c","23":"e41051c9348529","24":"bff4b90bc4f3d8","25":"f18241ee567db3","26":"5a439611983d59","27":"ca2766fef16c15","28":"72b42339f1f31c","29":"e5d09a42b7feae","30":"f79146715c533c","31":"b5c7bcd28c99e5","32":"64c9848e69779b","33":"7161f6b3c806c8","34":"4f43c82882d68f","35":"6225ba8e915b0f","36":"07ae6065dd1b0a","37":"0799aa95a91310","38":"7d369cfaa4899d"});
