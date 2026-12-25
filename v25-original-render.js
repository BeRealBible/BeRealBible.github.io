/* V25 retains its original desk, gestures and 480×704 page surface; still and
   curling faces use the same fixed printed lines, without stored glyph coordinates. */
(() => {
  'use strict';
  const root=window,old=root.PaperPage,W=480,H=704;
  if(!old)throw Error('Install the physical adapter after PaperPage');
  root.V25LegacyPage=old;
  const special=new Map([['𬸊','PaperGlyph2CE0A'],['𣎴','PaperGlyph233B4'],['𮙋','PaperGlyph2E64B']]);
  const FAMILY='"SimSun","Songti SC","Noto Serif CJK SC","PaperSerif","PaperRares",serif',ink='#29251f';
  // A moving face must match the live SVG. Only read CSS when changing
  // palette, never per glyph. Leave the original ink/stock pipeline intact.
  let palette;
  function canvasTheme(){
    const html=document.documentElement,id=html?.dataset?.readingTheme;
    if(!id)return null;
    if(id===palette?.id)return palette;
    const style=root.getComputedStyle(html);
    const bg=style.getPropertyValue('--read-bg').trim(),fg=style.getPropertyValue('--read-ink').trim();
    if(![bg,fg].every(value=>/^#[0-9a-f]{6}$/i.test(value)))return null;
    const channels=value=>value.slice(1).match(/../g).map(v=>parseInt(v,16));
    palette={id,bg,fg,paper:channels(bg),ink:channels(fg)};
    return palette;
  }
  function paintStock(c,i,theme){
    if(theme)c.fillStyle=theme.bg;
    else {
      const grd=c.createLinearGradient(0,0,W,0);
      for(const [n,col] of stock(i))grd.addColorStop(n,col);
      c.fillStyle=grd;
    }
    c.fillRect(0,0,W,H);
  }
  // Raw print data deliberately remains resident for synchronous turns. Bound
  // derived layout objects separately: a WeakMap would never release models
  // while the corresponding page arrays are held by the physical repository.
  const ctx=document.createElement('canvas').getContext('2d'),metrics=new Map(),models=new Map(),none=[];
  let version=0;
  const stopMetrics=new Map();
  const invalidate=()=>{version++;metrics.clear();stopMetrics.clear();models.clear()};
  document.fonts?.addEventListener?.('loadingdone',invalidate);
  const esc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const db=()=>root.V25OriginalData||root.OriginalPaperData;
  const physical=(p,i)=>!!db()&&((root.BIBLE_DATA?.pages===db().pages)||(root.BIBLE_DATA?.physicalOriginal===true)||(db().pages&&db().pages[i]===p)||typeof p?.pdfPage==='number');
  const HEADING_FAMILY='"PaperHeading","SimHei","Heiti SC","Noto Sans CJK SC","Microsoft YaHei","PingFang SC",sans-serif';
  const font=(w,heading)=>special.get(w)||(/^[①-⑫]$/.test(w)?'PaperRares':heading?HEADING_FAMILY:FAMILY);
  function metricsFor(word,fontSpec){
    const key=fontSpec+'\0'+word;
    let m=metrics.get(key);if(m)return m;
    ctx.font=fontSpec;const v=ctx.measureText(word),l=v.actualBoundingBoxLeft||0,r=v.actualBoundingBoxRight||v.width||100,a=v.actualBoundingBoxAscent??80,d=v.actualBoundingBoxDescent||0;
    m=[l,Math.max(1,l+r),a,Math.max(1,a+d),v.width||Math.max(1,l+r)];if(metrics.size>=12000)metrics.delete(metrics.keys().next().value);metrics.set(key,m);return m;
  }
  // Two OCR frames are actually strokes of the hatching in the original print.
  // Whole-frame guards deliberately fail open if another edition ever reuses the index.
  // A LINE11 slot is an advance, not a tight ink box. The same font's
  // reference glyph establishes the baseline: never grow a dot or a single
  // horizontal stroke to the full height of a line. Fit the *advance* too,
  // as the SVG hit region includes bearings that the canvas ink omits.
  function slotInk(text,fontSpec,x,y,w,h){
    const [l,iw,a,ih,advance]=metricsFor(text,fontSpec);
    const numeric=/^[0-9]+$/.test(text);
    const [, ,top,body]=metricsFor(numeric?'0':'国',fontSpec);
    const sy=h/Math.max(numeric?68:88,body,ih);
    const sx=Math.min(w/Math.max(iw,advance),sy*1.06);
    const tx=x+(w-advance*sx)/2;
    const ty=y+Math.max(a*sy,Math.min(h+(a-ih)*sy,h/2+(top-body/2)*sy));
    return {sx,sy,tx,ty,inkX:tx-l*sx,inkY:ty-a*sy,inkW:iw*sx,inkH:ih*sy};
  }
  const stock=i=>i%2?[[0,'#dcd5bf'],[.09,'#fffdf1'],[.9,'#fffef5'],[1,'#f9f6eb']]:[[0,'#f9f6eb'],[.1,'#fffef5'],[.91,'#fffdf1'],[1,'#dcd5bf']];
  function fit(w,h){const s=Math.min(W/w,H/h);return {s,ox:(W-w*s)/2,oy:(H-h*s)/2}}
  function word(w,f,heading){
    const [x,y,width,height,text]=w,family=font(text,heading),weight=family===HEADING_FAMILY?600:400,fontSpec=(weight===600?'600 ':'')+'100px '+family;
    const xx=f.ox+x*f.s,yy=f.oy+y*f.s;
    const {sx,sy,tx,ty,inkX,inkY,inkW,inkH}=slotInk(text,fontSpec,xx,yy,width*f.s,height*f.s);
    const box=[(inkX-f.ox)/f.s,(inkY-f.oy)/f.s,inkW/f.s,inkH/f.s,text];
    return {text,x:xx,y:yy,w:width*f.s,h:height*f.s,sx,sy,tx,ty,family,weight,fontSpec,box};
  }
  // Warm only the measured LETTER advances of the neighbouring leaf while
  // the reader is idle. No DOM, page image, layout or secondary book model.
  // The caller advances this iterator in bounded idle slices and abandons
  // it when the reader moves to a different spread.
  function* warmLeafMetrics(indices){
    const store=db();if(!store)return;
    let step=0;
    for(const i of indices){
      const p=typeof store.get==='function'?store.get(i):null;
      if(!p||typeof p.then==='function'||!p.line11)continue;
      const f=fit(p[1],p[2]),items=p.line11.words||[];
      for(let j=0;j<items.length;j++){
        const lw=items[j];if(!lw||lw.hideHatch||!lw.text)continue;
        word(lw.box,f,Boolean(lw.bold));
        if((++step&31)===0)yield;
      }
      yield;
    }
  }
  // Page/column/row membership is taken from the release's existing ink order.
  // Ordinary Song body Han shares one isotropic em. Position, not scale,
  // absorbs fitting, and only within short runs of adjacent source slots.
  const HAN=/^\p{Unified_Ideograph}$/u;
  const roundSource='d0879f1d68d147f910c8f6d741ed8ebdb3f5677b057526ededc4d1620e7e7380';
  const __emptyTag=Object.freeze({});
  function __readLoadedPage(store,i){
    if(!store)return null;
    const fn=store.get||store.peek||store.page||store.getSync||store.get;
    if(typeof fn!=='function')return null;
    const p=fn.call(store,i);
    return (!p||typeof p.then==='function')?null:p;
  }
  function __makeLineWord(lw,t,index,inserted,owner,f){
    const role=t.role||(inserted?'body':'other');
    const heading=Boolean(lw.bold);
    const rawBox=lw.box;
    const text=lw.text!==undefined?lw.text:(rawBox[4]??'');
    const hideHatch=Boolean(lw.hideHatch||!text);
    const tuple=text?(rawBox[4]===text?rawBox:[rawBox[0],rawBox[1],rawBox[2],rawBox[3],text]):[rawBox[0],rawBox[1],rawBox[2],rawBox[3],' '];
    const base=word(tuple,f,heading);
    const out=Object.assign({},base,{
      text,
      role,
      ref:t.ref||'',
      group:t.group??'',
      column:t.column??'',
      row:t.row??'',
      slot:rawBox,
      physicalInk:true,
      hideHatch
    });
    if(!text&&Array.isArray(out.box)&&out.box.length>4)out.box=[out.box[0],out.box[1],out.box[2],out.box[3],""];
    if(inserted){
      out.errataInserted=true;
      if(Number.isInteger(lw.inkOwner))out.inkOwner=lw.inkOwner;
    }else{
      out.index=index;
      if(lw.inkOwner!==undefined)out.inkOwner=lw.inkOwner;
    }
    if(lw.paperApparatus)out.paperApparatus=true;
    if(lw.rangeDash!==undefined)out.rangeDash=lw.rangeDash;
    return out;
  }
  function __buildLineInk(p,tags,f){
    const line=p.line11;
    const srcWords=line.words||[];
    const words=new Array(srcWords.length);
    for(let n=0;n<srcWords.length;n++){
      const lw=srcWords[n];
      const t=tags[n]||__emptyTag;
      words[n]=__makeLineWord(lw,t,n,false,n,f);
    }
    const extraText=new Map();
    if(line.pre&&typeof line.pre.forEach==='function'){
      line.pre.forEach((arr,anchor)=>{
        if(!Array.isArray(arr)||!arr.length)return;
        extraText.set(anchor,arr.map(ins=>{
          const owner=typeof ins.inkOwner==='number'?ins.inkOwner:anchor;
          const ot=tags[owner]||tags[anchor]||__emptyTag;
          return __makeLineWord(ins,ot,anchor,true,owner,f);
        }));
      });
    }
    const extraAfter=new Map();
    if(line.post&&typeof line.post.forEach==='function'){
      line.post.forEach((arr,anchor)=>{
        if(!Array.isArray(arr)||!arr.length)return;
        extraAfter.set(anchor,arr.map(ins=>{
          const owner=typeof ins.inkOwner==='number'?ins.inkOwner:anchor;
          const ot=tags[owner]||tags[anchor]||__emptyTag;
          return __makeLineWord(ins,ot,anchor,true,owner,f);
        }));
      });
    }
    // Keep the reverse association used by text-selection hit tests.
    // Insertions have no physical index and must never shift old IDs.
    for(const extra of [extraText,extraAfter])for(const items of extra.values()){
      for(const c of items){
        if(c.inkOwner==null)continue;
        const anchor=words[c.inkOwner];
        if(!anchor||anchor.role!=='body'||!anchor.ref||anchor.hideHatch||c.hideHatch||c.paperApparatus)throw Error('Invalid inserted ink owner');
        (anchor.inkExtras??=[]).push(c);
      }
    }
    return {words,extraText,extraAfter};
  }
  function model(i){
    const store=db();if(!store)return null;
    const p=__readLoadedPage(store,i);if(!p||!p.line11)return null;
    const hit=models.get(i);
    if(hit&&hit.version===version&&hit.p===p){
      models.delete(i);models.set(i,hit);
      return hit;
    }
    const tags=(typeof store.tags==='function'?store.tags(i):null)||[],f=fit(p[1],p[2]);
    const {words,extraText,extraAfter}=__buildLineInk(p,tags,f);
    const v={version,p,tags,words,f,extraText,extraAfter,extraInk:[]};
    models.delete(i);models.set(i,v);
    if(models.size>8)models.delete(models.keys().next().value);
    return v;
  }
  // Project only the already corrected body ink. The edition's row solver,
  // hit rectangles, excerpts and glyph exceptions keep their original model.
  const projected=new WeakMap();
  const bodyHan=c=>c.role==='body'&&!c.hideHatch&&c.weight===400&&
    /^[\u3400-\u4dbf\u4e00-\u9fff]$/u.test(c.text)&&HAN.test(c.text);
  function printInk(c,face){
    if(!bodyHan(c)||c.family!==FAMILY||!(c.w>0&&c.h>0))return c;
    const cached=projected.get(c);
    if(cached?.family===face)return cached;
    const fontSpec='100px '+face;
    const {sx,sy,tx,ty}=slotInk(c.text,fontSpec,c.x,c.y,c.w,c.h);
    const word={...c,family:face,fontSpec,sx,sy,tx,ty,printHan:true};
    projected.set(c,word);
    return word;
  }
  const printFace=()=>{const stack=root.V25PrintFonts?.family;return stack?stack+','+FAMILY:'';};
  function* displayWords(v){
    const face=printFace();
    for(const c of v.words){
      yield* v.extraText.get(c.index)||none;
      yield face?printInk(c,face):c;
      yield* v.extraAfter.get(c.index)||none;
    }
  }
  function text(c){
    const [x,y,w,h]=c.slot;
    const hit=c.inkOwner==null?' pointer-events="none"':' data-verse-ink="'+c.inkOwner+'" pointer-events="visiblePainted"';
    const meta=c.errataInserted?' data-errata-inserted="true"'+hit+' data-print-slot="'+[x,y,w,h].join(' ')+'"':(' data-role="'+esc(c.role)+'" data-physical-idx="'+c.index+'" data-x="'+x+'" data-y="'+y+'" data-w="'+w+'" data-h="'+h+'"'+(c.ref?' data-ref="'+esc(c.ref)+'"':''));
    const clip=[Math.floor(c.x)-1,Math.ceil(c.x+c.w)+1,Math.floor(c.y)-1,Math.ceil(c.y+c.h)+1];
    return '<text'+meta+(c.printHan?' data-print-han=""':'')+(c.rangeDash?' data-range-dash="'+c.rangeDash+'"':'')+(c.paperApparatus?' data-proof-apparatus="true"':'')+(c.hideHatch?' visibility="hidden" pointer-events="none" aria-hidden="true"':'')+' data-clip="'+clip.join(' ')+'" transform="matrix('+[c.sx,0,0,c.sy,c.tx,c.ty].join(' ')+')" font-family="'+esc(c.family)+'"'+(c.weight===600?' font-weight="600"':'')+' font-size="100" fill="'+ink+'" style="fill:'+ink+'">'+esc(c.text)+'</text>';
  }
  // These are the two empty versos facing the actual opening rectos in
  // this edition. Do not turn all blank leaves into title pages or paint
  // over newly recovered source ink in another edition.
  function titleForFace(page,i,books){
    if((i!==8&&i!==952)||page?.pdfPage!==i||!page.blank||page.b!==-1)return '';
    const store=db(),right=store?.pages?.[i+1],code=i===8?'GEN':'MAT';
    if(store?.sha!==roundSource||!store.pages[i]?.blank||store.get(i)!=null||
      !right?.firstOfBook||right.start!=='1:1'||books?.[right.b]?.code!==code)return '';
    return i===8?'旧约全书':'新约全书';
  }
  // Quiet, generously spaced Song-style ink at optical centre above the
  // fold. One geometry in 480 × 704 paper coordinates for all three paints.
  const titleXs=Array.from({length:4},(_,k)=>153+k*58),titleY=302,titleSize=48;
  const titleFamily='"PaperSerif","Songti SC","SimSun",serif';
  function titleSvg(title){
    // Give vector curl its own geometric clip, not a verse/selection slot.
    return '<text data-v25-title-leaf="" data-clip="127 353 253 309" x="'+titleXs.join(' ')+'" y="'+titleY+'" text-anchor="middle" font-size="'+titleSize+
      '" font-family="'+esc(titleFamily)+'" fill="'+ink+'" style="fill:'+ink+';user-select:none" pointer-events="none" aria-hidden="true">'+title+'</text>';
  }
  function paintTitle(c,title){
    if(!title)return;
    c.save();c.font=titleSize+'px '+titleFamily;c.fillStyle=canvasTheme()?.fg||ink;c.textBaseline='alphabetic';c.textAlign='center';
    [...title].forEach((ch,j)=>c.fillText(ch,titleXs[j],titleY));c.restore();
  }
  function svg(page,i,books){
    if(!physical(page,i))return old.svg(page,i,books);
    const title=titleForFace(page,i,books),name=title?title+'扉页':page?.b>=0&&books[page.b]?books[page.b].name:'原书',v=model(i),f=v?.f||{s:1,ox:0,oy:0};
    const a=['<svg viewBox="0 0 480 704" role="img" data-pdf="'+i+'" data-scale="'+f.s+'" data-offset-x="'+f.ox+'" data-offset-y="'+f.oy+'" aria-label="'+esc(name+' · 原 PDF 第 '+i+' 页')+'">','<defs><linearGradient id="paper-'+i+'">'+stock(i).map(([o,c])=>'<stop offset="'+o+'" stop-color="'+c+'"/>').join('')+'</linearGradient></defs><rect width="480" height="704" fill="url(#paper-'+i+')"/>'];
    if(v){
      for(const c of displayWords(v))a.push(text(c));
      if(v.extraInk.length){
        a.push('<g transform="matrix('+[f.s,0,0,f.s,f.ox,f.oy].join(' ')+')" fill="'+ink+'" aria-hidden="true" pointer-events="none">');
        for(const [x,y,w,h] of v.extraInk)a.push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/>');
        a.push('</g>');
      }
    }
    if(title)a.push(titleSvg(title));
    a.push('</svg>');return a.join('');
  }
  function paint(canvas,page,i,books,ratio=2,layers){
    if(!physical(page,i))return old.paint(canvas,page,i,books,ratio);
    const c=canvas.getContext('2d'),v=model(i),box=layers?.sourceWindow;c.save();c.setTransform(ratio,0,0,ratio,box?-box.x*ratio:0,box?-box.y*ratio:0);
    const theme=canvasTheme();
    paintStock(c,i,theme);layers?.beforeInk?.(c);c.fillStyle=theme?.fg||ink;
    if(v){
      const {f,extraInk}=v;
      if(box){
        // The moving bands own their context. Adjacent glyphs generally use
        // the same font: don't parse it or save + restore state per glyph.
        c.save();c.textBaseline='alphabetic';c.textAlign='left';let last='';
        for(const w of displayWords(v)){
          if(w.hideHatch||w.x+w.w<box.x-4||w.x>box.x+box.w+4||w.y+w.h<box.y-4||w.y>box.y+box.h+4)continue;
          if(w.fontSpec!==last){last=w.fontSpec;c.font=last;}
          c.setTransform(ratio*w.sx,0,0,ratio*w.sy,ratio*(w.tx-box.x),ratio*(w.ty-box.y));c.fillText(w.text,0,0);
        }
        c.restore();
      }else{
        for(const t of displayWords(v))if(!t.hideHatch){c.save();c.transform(t.sx,0,0,t.sy,t.tx,t.ty);c.font=t.fontSpec;c.textBaseline='alphabetic';c.textAlign='left';c.fillText(t.text,0,0);c.restore();}
      }
      if(extraInk.length){c.save();c.transform(f.s,0,0,f.s,f.ox,f.oy);for(const rect of extraInk)c.fillRect(...rect);c.restore();}
    }else paintTitle(c,titleForFace(page,i,books));
    layers?.afterInk?.(c);c.restore();
  }
  // Motion-only impressions: expose the *same* source print slots and
  // guarded corrections, but do not solve individual font metrics, typeset
  // the spread, or evict the actual reader's model from its small cache.
  function motionInk(store,i,p,f){
    const s=store||db();
    const page=p||__readLoadedPage(s,i);
    if(!page||!page.line11)return {words:[],pre:new Map(),post:new Map(),ink:[]};
    const fitBox=f||fit(page[1],page[2]);
    const hit=models.get(i);
    if(hit&&hit.version===version&&hit.p===page&&hit.f.s===fitBox.s&&hit.f.ox===fitBox.ox&&hit.f.oy===fitBox.oy){
      return {words:hit.words,pre:hit.extraText,post:hit.extraAfter,ink:[]};
    }
    const tags=(s&&typeof s.tags==='function'?s.tags(i):null)||[];
    const built=__buildLineInk(page,tags,fitBox);
    return {words:built.words,pre:built.extraText,post:built.extraAfter,ink:[]};
  }
  // Consecutive words may share a draw call, but never move ink to a
  // different printed line, across a column gutter, or over a real gap.
  // Normal body, verse numbers, headings and inset notes keep distinct ink sizes.
  function paintImpression(canvas,page,i,books,ratio=1){
    if(!physical(page,i))return old.paint(canvas,page,i,books,ratio);
    const c=canvas.getContext('2d'),store=db(),p=store.get(i);
    if(p&&p[0]!==i)throw Error('Physical page identity mismatch: '+i);
    c.save();try{
      c.setTransform(ratio,0,0,ratio,0,0);
      const theme=canvasTheme(),fg=theme?.fg||ink,face=printFace();
      paintStock(c,i,theme);
      if(!p){paintTitle(c,titleForFace(page,i,books));return;}
      const f=fit(p[1],p[2]),v=motionInk(store,i,p,f),s=ratio*f.s,ox=ratio*f.ox,oy=ratio*f.oy;
      // The motion atlas contains only the original Song cut. For user-
      // selected system faces use the existing physical-row fallback.
      if(!face&&root.V25MotionAtlas?.paint(c,v,i,s,ox,oy,z=>{
        // Preserve the actual printed token when a glyph is not in the
        // redistributable atlas (including our three pre-existing PaperGlyph
        // faces). Never draw a lookalike or drop an unknown character.
        const a=z;
        c.save();c.setTransform(ratio*a.sx,0,0,ratio*a.sy,ratio*a.tx,ratio*a.ty);
        c.textAlign='left';c.textBaseline='alphabetic';c.font=a.fontSpec;c.fillStyle=fg;c.fillText(z.text,0,0);c.restore();
      },theme)){
        c.setTransform(s,0,0,s,ox,oy);c.fillStyle=fg;for(const a of v.ink)c.fillRect(...a);return;
      }
      let row=null,lastFont='';
      c.textBaseline='middle';c.textAlign='left';c.fillStyle=fg;
      function flush(){
        if(!row)return;
        const size=row.samples?row.height/row.samples:Math.max(8,row.bottom-row.top);
        const middle=row.samples?row.centres/row.samples:(row.top+row.bottom)/2;
        // Quantise only transient ink sizes to the actual thumbnail pixel
        // grid. A different fractional font transform for every printed row
        // forces software rasterisers to build hundreds of CJK glyph caches.
        const height=s*size*1.10,width=(row.right-row.left)*s;
        const px=Math.max(3,Math.round(Math.max(height*.84,Math.min(height*1.16,width/row.units))));
        const fontName=(row.bold?'600 ':'')+px+'px '+row.family;
        if(fontName!==lastFont){c.font=lastFont=fontName;}
        c.setTransform(1,0,0,1,ox+row.left*s,oy+middle*s);
        c.fillText(row.text,0,0,width);row=null;
      }
      function put(z){
        if(z.hideHatch)return;
        const [x,y,w,h]=z.box,t=z.text;if(!t||!(w>0&&h>0))return;
        const cy=y+h/2,bold=z.weight===600,family=face&&bodyHan(z)?face:font(t,bold);
        // Numbers printed higher/smaller than body and oversized chapter
        // initials have a different baseline. Keep them in their own runs.
        const kind=z.role==='verse'||z.role==='chapter'?z.role:bold?'heading':'type';
        const anchor=/[\p{L}\p{N}]/u.test(t)&&h>=12&&h>=w*.36&&h<=w*2.6;
        if(row&&(row.family!==family||row.bold!==bold||row.kind!==kind||x<row.prevX-2||
          x>row.right+Math.max(18,.64*(row.samples?row.height/row.samples:h))||
          Math.abs(cy-(row.samples?row.centres/row.samples:(row.top+row.bottom)/2))>Math.max(15,row.samples?row.height/row.samples*.64:22)||
          (anchor&&row.samples&&(h>row.height/row.samples*1.58||h<row.height/row.samples*.60))))flush();
        if(!row)row={left:x,prevX:x,right:x+w,top:y,bottom:y+h,text:'',units:0,height:0,centres:0,samples:0,bold,family,kind};
        row.prevX=x;row.right=Math.max(row.right,x+w);row.top=Math.min(row.top,y);row.bottom=Math.max(row.bottom,y+h);row.text+=t;
        for(const ch of t)row.units+=ch.codePointAt(0)<128?.52:1;
        if(anchor){row.samples++;row.height+=h;row.centres+=cy;}
      }
      for(const z of v.words){for(const a of v.pre.get(z.index)||none)put(a);put(z);for(const a of v.post.get(z.index)||none)put(a);}
      flush();c.setTransform(s,0,0,s,ox,oy);for(const a of v.ink)c.fillRect(...a);
    }finally{c.restore();}
  }
  async function preparePhysicalFonts(indices,inkReady=Promise.resolve()){
    root.V25PrintFonts?.restore();
    if(!document.fonts)return;
    // The desk's following turns are synchronous. Loading only the first spread's
    // charset would measure a later rare glyph with a fallback face for one frame
    // (or the lifetime of that static spread). All webfont subsets together are
    // ~1.3 MB; settle the declared book faces once before the first interactive turn.
    const allowed=new Set(['PaperSerif','PaperRares','PaperHeading',...special.values()]);
    const jobs=Array.from(document.fonts).filter(face=>allowed.has(face.family.replace(/["']/g,''))).map(face=>face.load());
    if(!jobs.length){
      await inkReady;
      const chars=new Set();
      for(const i of indices){const p=db()?.get(i);if(p)for(const w of p[3])for(const ch of w[4])chars.add(ch);}
      if(chars.size){const txt=Array.from(chars).join('');jobs.push(document.fonts.load('100px PaperSerif',txt),document.fonts.load('100px PaperRares',txt),document.fonts.load('600 100px PaperHeading',txt));}
    }
    await Promise.all(jobs);invalidate();
  }
  // Excerpt readers reuse the corrected ink (including inserted punctuation)
  // without changing the page model or rebuilding words from OCR.
  function excerptInk(i){
    const v=model(i);if(!v)return null;
    // Iterate visible ink only: an erased mark in the margin can widen a
    // whole column (2 Cor 5). Indexed lookups must still see the physical
    // neighbours: compacting the array changes which punctuation belongs
    // to a verse, and would invalidate rowFor and correction slot IDs.
    const words=v.words.slice();
    words[Symbol.iterator]=function* visibleInk(){
      for(const c of v.words){
        if(!c.hideHatch||v.extraText.get(c.index)?.length||v.extraAfter.get(c.index)?.length)yield c;
      }
    };
    const rows=v.p.line11.rows;
    const print=c=>text(c,i);
    return {words,rows,fit:v.f,slot:c=>
      (v.extraText.get(c.index)||none).map(print).join('')+print(c)+
      (v.extraAfter.get(c.index)||none).map(print).join('')};
  }
  root.PaperPage={...old,excerptInk,svg,paint,paintImpression,titleForFace,preparePhysicalFonts,warmLeafMetrics,clearPhysicalMetrics:invalidate,commands:(p,i,bs)=>physical(p,i)?(model(i)?.words||[]):old.commands(p,i,bs)};
})();
