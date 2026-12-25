/* V25 retains its original desk, gestures and 480×704 page surface; still and
   curling faces use the same original physical ink boxes, not replaid text. */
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
    ctx.font=fontSpec;const v=ctx.measureText(word),l=v.actualBoundingBoxLeft||0,r=v.actualBoundingBoxRight||v.width||100,a=v.actualBoundingBoxAscent||80,d=v.actualBoundingBoxDescent||0;
    m=[l,Math.max(1,l+r),a,Math.max(1,a+d)];if(metrics.size>=12000)metrics.delete(metrics.keys().next().value);metrics.set(key,m);return m;
  }
  // Two OCR frames are actually strokes of the hatching in the original print.
  // Whole-frame guards deliberately fail open if another edition ever reuses the index.
  const hatchResidue=(i,j,w)=>(i===959&&j===419&&w[0]===1552&&w[1]===163&&w[2]===24&&w[3]===69&&w[4]==='彡')||
    (i===1154&&j===263&&w[0]===8&&w[1]===1296&&w[2]===7&&w[3]===9&&w[4]==='，');
  // The source pack stores thin rules as separate physical rectangles, not
  // as a property of a word. Suppress those rules in both drawing paths;
  // keep the raw source and the unrelated non-horizontal ink untouched.
  const sameTuple=(a,b)=>!!a&&!!b&&a.length===b.length&&a.every((x,j)=>x===b[j]);
  const retainedInk=(p,skips=none)=>(p[4]||none).filter(a=>{
    const [, ,w,h]=a;return !(h>0&&w>=4*h)&&!skips.some(b=>sameTuple(a,b));
  });
  function patchFor(store,i,p){
    const table=root.V25PaperErrata;
    const slot=table&&store.sha===table.source?table.pages[i]:null;
    const fix=new Map(),add=new Map();
    if(slot){
      for(const [j,expected,box,next] of slot.words)if(sameTuple(p[3][j],expected))fix.set(j,[box,next]);
      for(const [l,a,r,b,box] of slot.add){
        // A guarded normalisation of the right double quote preserves its old box.
        if(r!==l+1||!sameTuple(p[3][l],a)||!sameTuple(p[3][r],b)||fix.has(l))continue;
        const next=fix.get(r);
        if(next&&(next[0]!==null||next[1]!=='”'))continue;
        const list=add.get(r)||[];list.push(box);add.set(r,list);
      }
    }
    return {fix,add,skip:slot?.ink||none};
  }
  // Running page numbers read directly from the reference PDF, not OCR
  // guesses. Keep the original physical rectangles and printed header.
  const proofedFolio={
    354:[346,5,805,109,39,35,'\u8a13','34'],
    355:[347,0,718,95,39,35,'\u8a13','34'],
    368:[360,6,794,113,60,36,'36C','360'],
    385:[377,529,711,99,41,35,'\u5200','77'],
    1244:[292,3,776,119,40,35,'\u56db','29']
  };
  function folioWord(store,i,n,w,t){
    const fix=proofedFolio[i];
    if(!fix||n!==fix[1]||t.role!=='other'||store.pages[i].displayPage!==fix[0]||
      store.sha!=='d0879f1d68d147f910c8f6d741ed8ebdb3f5677b057526ededc4d1620e7e7380'||
      !w.every((v,j)=>v===fix[j+2]))return w;
    return [...w.slice(0,4),fix[7]];
  }
  const stock=i=>i%2?[[0,'#dcd5bf'],[.09,'#fffdf1'],[.9,'#fffef5'],[1,'#f9f6eb']]:[[0,'#f9f6eb'],[.1,'#fffef5'],[.91,'#fffdf1'],[1,'#dcd5bf']];
  function fit(w,h){const s=Math.min(W/w,H/h);return {s,ox:(W-w*s)/2,oy:(H-h*s)/2}}
  function word(w,f,heading){
    const [x,y,width,height,text]=w,family=font(text,heading),weight=family===HEADING_FAMILY?600:400,fontSpec=(weight===600?'600 ':'')+'100px '+family;
    const [l,iw,a,ih]=metricsFor(text,fontSpec),sx=width/iw*f.s,sy=height/ih*f.s,xx=f.ox+x*f.s,yy=f.oy+y*f.s;
    return {text,x:xx,y:yy,w:width*f.s,h:height*f.s,sx,sy,tx:xx+l*sx,ty:yy+a*sy,family,weight,fontSpec,box:w};
  }
  // Warm only the measured LETTER advances of the neighbouring leaf while
  // the reader is idle. No DOM, page image, layout or secondary book model.
  // The caller advances this iterator in bounded idle slices and abandons
  // it when the reader moves to a different spread.
  function* warmLeafMetrics(indices){
    const store=db();if(!store)return;
    for(const i of indices){
      const p=store.get(i);if(!p||models.has(i))continue;
      const tags=store.tags?.(i)||none;
      for(let j=0;j<p[3].length;j++){
        const raw=p[3][j],t=tags[j]||store.metaFor?.(i,j)||{},w=folioWord(store,i,j,raw,t)[4];
        const heading=root.V25HeadingFrames?.classify(store.sha,i,j,raw)??(t.role==='heading'),family=font(w,heading);
        metricsFor(w,(family===HEADING_FAMILY?'600 ':'')+'100px '+family);yield;
      }
    }
  }
  // Page/column/row membership is taken from the release's existing ink order.
  // Ordinary Song body Han shares one isotropic em. Position, not scale,
  // absorbs fitting, and only within short runs of adjacent source slots.
  const BODY_EM=.118,HAN=/^\p{Unified_Ideograph}$/u,GAP=.30,SEMANTIC_GAP=5.5;
  function typesetBody(words,p){
    const raw=p[3];
    const rows=root.V25LiveRows?.infer(raw,words).rows||[];
    for(const row of rows){
      const list=row.members.map(j=>words[j]);
      const placed=list.map(c=>{
        if(c.role!=='body'||c.weight!==400||!HAN.test(c.text)||c.family!==FAMILY||c.hideHatch)return null;
        const [l,iw,a,ih]=metricsFor(c.text,c.fontSpec);
        return {c,l,a,w:iw*BODY_EM,h:ih*BODY_EM};
      });
      const estimates=placed.filter(Boolean).filter(z=>z.c.h>=7).map(z=>z.c.y+z.a*BODY_EM).sort((a,b)=>a-b);
      if(!estimates.length)continue;
      const baseline=estimates[estimates.length>>1];
      for(let j=0;j<list.length;){
        if(!placed[j]){j++;continue;}
        const start=j++;
        while(j<list.length&&placed[j]&&list[j].x-(list[j-1].x+list[j-1].w)<SEMANTIC_GAP)j++;
        const run=placed.slice(start,j),first=list[start],last=list[j-1],next=list[j];
        const originalRight=last.x+last.w,total=run.reduce((n,z)=>n+z.w,0);
        // Leave genuine gaps, verse markers and punctuation in their places.
        const ceiling=next?Math.min(originalRight+1.2,Math.max(originalRight,next.x-GAP)):originalRight+1.2;
        const startX=first.x,end=Math.min(ceiling,Math.max(originalRight,startX+total+GAP*(run.length-1)));
        // A compact caption, congested punctuation or ambiguous slot remains
        // in its accepted source pose rather than introducing an overlap.
        if(end-startX+1e-7<total)continue;
        const gap=run.length>1?Math.max(0,(end-startX-total)/(run.length-1)):0;
        let x=startX;
        for(const z of run){
          const c=z.c;
          c.x=x;c.y=baseline-z.a*BODY_EM;c.w=z.w;c.h=z.h;
          c.sx=c.sy=BODY_EM;c.tx=x+z.l*BODY_EM;c.ty=baseline;
          x+=z.w+gap;
        }
      }
    }
  }
  // Final ink pass, AFTER layout and all guarded text corrections. Never feed
  // this back into row inference, selection rectangles or neighbouring glyphs.
  // Measuring the small ink of 。 at a larger em avoids integer rounding in
  // some engines' 100px TextMetrics. Preserve genuine zero ascent and bearings.
  function stopProfile(spec){
    if(stopMetrics.has(spec))return stopMetrics.get(spec);
    const fallback=metricsFor('。',spec);ctx.font=spec;
    const advance=ctx.measureText('。').width;
    ctx.font=spec.replace('100px','1000px');const m=ctx.measureText('。');
    const l=m.actualBoundingBoxLeft,r=m.actualBoundingBoxRight,a=m.actualBoundingBoxAscent,b=m.actualBoundingBoxDescent;
    const prof=[l,(l+r),a,(a+b)].map(v=>v/10);
    const good=advance>0&&Math.abs(m.width/advance-10)<.2&&prof.every(Number.isFinite)&&prof[1]>0&&prof[3]>0;
    const result=good?prof:fallback;stopMetrics.set(spec,result);return result;
  }
  const roundSource='d0879f1d68d147f910c8f6d741ed8ebdb3f5677b057526ededc4d1620e7e7380';
  const roundOutliers={
    108:[1061,[1174,2113,16,39,'。'],1183.5,2145.5,13],
    384:[719,[1310,907,16,44,'。'],1319.5,945,13]
  };
  function finishStops(store,i,p,f,words,extras){
    // One scan-proven zero at the page end is punctuation. Page identity,
    // sealed slot, preceding verse/character and end of stream must all match.
    if(store.sha===roundSource&&i===545&&words.length===687&&words[686].text==='0'&&
       words[685].ref==='39:13'&&sameTuple(p[3][685],[905,2268,40,38,'原'])&&
       sameTuple(p[3][686],[947,2292,15,13,'0'])){
      Object.assign(words[686],word([947,2292,15,13,'。'],f,false));
    }
    function apply(c){
      if(c.hideHatch||c.text!=='。')return;
      let d=Math.min(c.w,c.h),cx=c.x+c.w/2,cy=c.y+c.h/2;
      const ex=roundOutliers[i];
      if(ex&&store.sha===roundSource&&c.index===ex[0]&&sameTuple(c.box,ex[1])){
        cx=f.ox+ex[2]*f.s;cy=f.oy+ex[3]*f.s;d=ex[4]*f.s;
      }
      const [l,w,a,h]=stopProfile(c.fontSpec);
      c.sx=d/w;c.sy=d/h;c.tx=cx-d/2+l*c.sx;c.ty=cy-d/2+a*c.sy;
      // c.x/y/w/h, c.box, index, ref and all adjacent transforms are unmodified.
    }
    words.forEach(apply);
    for(const m of extras)for(const list of m.values())list.forEach(apply);
  }
  // An OCR quote may be a straight ASCII mark, one component of a double mark,
  // or missing on the far side of a physical line break. Correct only reviewed
  // slots AFTER body typesetting; never use a string replacement or wrap text.
  function reviewedInk(proof,store,i,p,f,words,pre,post){
    const prior=root.V25PunctuationProof;
    const q=proof&&proof.source===store.sha&&proof.canonical===prior?.canonical&&prior?.source===store.sha&&proof.canonical===root.V25PaperErrata?.canonical?proof.pages[i]:null;
    if(!q)return;
    if(!q.g.every(([j,orig,txt,b])=>words[j]&&!words[j].hideHatch&&sameTuple(p[3][j],orig)&&words[j].text===txt&&sameTuple(words[j].box.slice(0,4),b)))return;
    const inserts=[];
    for(const c of words){for(const z of pre.get(c.index)||none)inserts.push(z.box);for(const z of post.get(c.index)||none)inserts.push(z.box)}
    if(inserts.length!==q.i.length||!q.i.every((b,j)=>sameTuple(inserts[j],b)))return;
    for(const [j,to,box] of q.e){
      const c=words[j];if(!to){c.hideHatch=true;continue;}
      Object.assign(c,word([...box,to],f,c.weight===600));
    }
    for(const b of q.r)for(const map of [pre,post])for(const [j,list] of map){
      if(list.some(z=>sameTuple(z.box,b)))map.set(j,list.filter(z=>!sameTuple(z.box,b)));
    }
    for(const [j,side,box,,apparatus] of q.a){
      const m=side==='before'?pre:post,list=m.get(j)||[];list.push({...word(box,f,q.heading===true),errataInserted:true,paperApparatus:apparatus===true});m.set(j,list);
    }
  }
  // This is the last ink pass. Keep the exact page, line, slot IDs, verse
  // association, and full-size prose punctuation used by selection and curl.
  function finishRanges(store,i,p,f,words,extraText,extraAfter){
    const proof=root.V25RunningTitles;
    if(!proof||store.sha!==roundSource||proof.source!==store.sha)return;
    const insert=(map,j,box)=>{
      const list=map.get(j)||[];
      list.push({...word(box,f,false),errataInserted:true});map.set(j,list);
    };
    const title=proof.pages[i];
    if(title&&title.every(([,j,old])=>sameTuple(p[3][j],old)&&sameTuple(words[j]?.box,old)&&!words[j].hideHatch)){
      for(const [op,j,,boxes] of title){
        if(op==='edit')Object.assign(words[j],word(boxes[0],f,false));
        else for(const b of boxes)insert(op==='pre'?extraText:extraAfter,j,b);
      }
    }
    // Two OCR slots conflate the entire rule with 11. Fit digits independently
    // before sizing the rule, not as a stretched three-character string.
    for(const [page,j,source] of [[1020,981,[1332,2103,60,22,'—11']],[1055,657,[1261,1278,61,21,'—11']]]){
      if(i!==page||!sameTuple(words[j]?.box,source)||!sameTuple(p[3][j],source))continue;
      const [x,y,w,h]=source;
      Object.assign(words[j],word([x,y+9,w-28,3,'—'],f,false));
      insert(extraAfter,j,[x+w-27,y,27,h,'11']);
    }
    // Include previous rounds' corrected or inserted numbers, never erased
    // OCR. Headers sometimes encode the divider as the Han character 一.
    if(!title&&!words.some(c=>c.text==='—'||(c.box[1]<170&&c.text==='一'))&&
       ![...extraText.values(),...extraAfter.values()].some(list=>list.some(c=>c.text==='—')))return;
    const visible=[];
    for(const c of displayWords({words,extraText,extraAfter})){
      if(c.hideHatch)continue;
      visible.push(c);
    }
    const number=c=>c&&/^\d+$/.test(c.text);
    for(let j=0;j<visible.length;j++){
      const c=visible[j],l=visible[j-1],r=visible[j+1];
      const [x,y,w,h]=c.box;
      const header=c.text==='一'&&c.role==='other'&&y<170&&number(l)&&number(r);
      if(!header&&(c.text!=='—'||(!number(l)&&!number(r))))continue;
      const side=(other,left)=>{
        if(!number(other))return null;
        const [a,b,d,e]=other.box,space=left?x-a-d:a-x-w;
        if(Math.abs(b+e/2-y-h/2)>e*.64||space< -5||space>27)return null;
        return {edge:left?a+d:a,y:b+e/2,h:e};
      };
      const before=side(l,true),after=side(r,false);
      if(!before&&!after)continue;
      const sides=[before,after].filter(Boolean);
      const height=sides.reduce((n,z)=>n+z.h,0)/sides.length;
      const mid=sides.reduce((n,z)=>n+z.y,0)/sides.length;
      const available=before&&after?after.edge-before.edge:w;
      const cx=before&&after?(after.edge+before.edge)/2:x+w/2;
      const width=Math.min(height*.73,Math.max(1,available-4)),stroke=height*.073;
      const glyph=word([cx-width/2,mid-stroke/2,width,stroke,'-'],f,false);
      // The original slot still owns the link hit area and OCR coordinates.
      const slot=c.box.slice();slot[4]='-';
      Object.assign(c,glyph,{box:slot,rangeDash:header?'header':'reference'});
    }
  }
  function model(i){
    const store=db(),p=store.get(i);if(!p)return null;
    if(p[0]!==i)throw Error('Physical page identity mismatch: '+i);
    const tags=store.tags?.(i)||none,cached=models.get(i);if(cached&&cached.version===version&&cached.tags===tags&&cached.p===p){models.delete(i);models.set(i,cached);return cached}
    const f=fit(p[1],p[2]),patch=patchFor(store,i,p),words=p[3].map((w,n)=>{
      const t=tags[n]||store.metaFor?.(i,n)||{};
      const heading=root.V25HeadingFrames?.classify(store.sha,i,n,w)??(t.role==='heading');
      return {...word(folioWord(store,i,n,w,t),f,heading),role:t.role||'other',ref:t.ref||'',group:t.group??'',column:t.column??'',row:t.row??'',physicalInk:true,index:n,hideHatch:hatchResidue(i,n,w)};
    });
    typesetBody(words,p);
    // The original rows and fits are already resolved. A correction changes the
    // ink in its slot, not the position or fitting of any neighbouring letter.
    for(const [j,[coords,next]] of patch.fix){
      const c=words[j];
      if(!next){c.hideHatch=true;continue;}
      const corrected=word([...(coords||p[3][j].slice(0,4)),next],f,c.weight===600);
      if(!coords){
        const [l,iw,a,ih]=metricsFor(next,corrected.fontSpec),sx=c.w/iw,sy=c.h/ih;
        Object.assign(corrected,{x:c.x,y:c.y,w:c.w,h:c.h,sx,sy,tx:c.x+l*sx,ty:c.y+a*sy});
      }
      Object.assign(c,corrected);
    }
    const extraText=new Map([...patch.add].map(([j,boxes])=>[j,boxes.map(box=>({...word(box,f,false),errataInserted:true}))]));
    // Corpus proof is based on the effective display AFTER the original errata.
    // Other editions, changed raw slots and changed previous corrections fail closed.
    const extraAfter=new Map(),proof=root.V25PunctuationProof;
    const delta=proof&&proof.source===store.sha&&proof.canonical===root.V25PaperErrata?.canonical?proof.pages[i]:null;
    if(delta){
      // Seal both ink anchors and any historical insertions at those anchors
      // BEFORE changing any slot (several independent edits may adjoin).
      const oldAdd=(n,expected)=>Array.isArray(expected)&&(extraText.get(n)||none).length===expected.length&&
        expected.every((b,q)=>sameTuple(extraText.get(n)[q].box,b));
      const validAdds=delta.add.filter(([j,a,k,b,side,box,g])=>
        g&&sameTuple(p[3][j],a)&&sameTuple(p[3][k],b)&&
        !words[j].hideHatch&&!words[k].hideHatch&&words[j].text===g[0]&&words[k].text===g[1]&&
        oldAdd(j,g[2])&&oldAdd(k,g[3]));
      const ok=validAdds.length===delta.add.length&&delta.edit.every(([j,expected,from])=>
        words[j]&&!words[j].hideHatch&&words[j].text===from&&sameTuple(p[3][j],expected));
      for(const [j,expected,from,to,box] of ok?delta.edit:none){
        const c=words[j];
        if(!to){c.hideHatch=true;continue;}
        Object.assign(c,word([...box,to],f,c.weight===600));
      }
      for(const addition of ok?validAdds:none){
        const j=addition[0],side=addition[4],box=addition[5];
        const map=side==='after'?extraAfter:extraText;
        const list=map.get(j)||[];list.push({...word(box,f,false),errataInserted:true});map.set(j,list);
      }
    }
    reviewedInk(root.V25QuoteInkProof,store,i,p,f,words,extraText,extraAfter);
    reviewedInk(root.V25OcrSymbolProof,store,i,p,f,words,extraText,extraAfter);
    reviewedInk(root.V25EnclosureProof,store,i,p,f,words,extraText,extraAfter);
    finishStops(store,i,p,f,words,[extraText,extraAfter]);
    finishRanges(store,i,p,f,words,extraText,extraAfter);
    // Bind selection to the final corrected ink, never to the input of a typesetting pass.
    root.V25VerseInk?.link(store,i,p[3],words,extraText,extraAfter);
    const v={version,p,tags,words,f,extraText,extraAfter,extraInk:retainedInk(p,patch.skip)};models.set(i,v);if(models.size>8)models.delete(models.keys().next().value);return v;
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
    const fontSpec='100px '+face,[l,iw,a,ih]=metricsFor(c.text,fontSpec);
    const sx=c.w/iw,sy=c.h/ih;
    const word={...c,family:face,fontSpec,sx,sy,tx:c.x+l*sx,ty:c.y+a*sy,printHan:true};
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
    const [x,y,w,h]=c.box;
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
  const titleXs=[153,211,269,327],titleY=302,titleSize=48;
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
    const tags=store.tags?.(i)||none,patch=patchFor(store,i,p);
    const entry=box=>({box,text:box[4]});
    const words=p[3].map((raw,j)=>{
      const tag=tags[j]||{},c=entry(folioWord(store,i,j,raw,tag));
      c.index=j;c.hideHatch=hatchResidue(i,j,raw);
      c.weight=(root.V25HeadingFrames?.classify(store.sha,i,j,raw)??(tag.role==='heading'))?600:400;
      c.role=tag.role;c.ref=tag.ref;return c;
    });
    for(const [j,[box,to]] of patch.fix){
      if(!to)words[j].hideHatch=true;
      else Object.assign(words[j],entry([...(box||p[3][j].slice(0,4)),to]));
    }
    const pre=new Map([...patch.add].map(([j,v])=>[j,v.map(entry)])),post=new Map(),proof=root.V25PunctuationProof;
    const delta=proof&&proof.source===store.sha&&proof.canonical===root.V25PaperErrata?.canonical?proof.pages[i]:null;
    if(delta){
      const oldAdd=(j,list)=>Array.isArray(list)&&list.length===(pre.get(j)||none).length&&list.every((b,k)=>sameTuple(b,pre.get(j)[k].box));
      const ok=delta.edit.every(([j,raw,from])=>words[j]&&!words[j].hideHatch&&words[j].text===from&&sameTuple(p[3][j],raw))&&
        delta.add.every(([j,a,k,b,side,box,g])=>g&&sameTuple(p[3][j],a)&&sameTuple(p[3][k],b)&&!words[j].hideHatch&&!words[k].hideHatch&&
          words[j].text===g[0]&&words[k].text===g[1]&&oldAdd(j,g[2])&&oldAdd(k,g[3]));
      if(ok){
        for(const [j,raw,from,to,b] of delta.edit){if(to)Object.assign(words[j],entry([...b,to]));else words[j].hideHatch=true;}
        for(const [j,a,k,b,side,box] of delta.add){
          const m=side==='after'?post:pre,list=m.get(j)||[];list.push(entry(box));m.set(j,list);
        }
      }
    }
    // Rare reviewed insertions can use their usual guarded slot operations;
    // only those few corrected marks ever need a glyph measurement here.
    reviewedInk(root.V25QuoteInkProof,store,i,p,f,words,pre,post);
    reviewedInk(root.V25OcrSymbolProof,store,i,p,f,words,pre,post);
    reviewedInk(root.V25EnclosureProof,store,i,p,f,words,pre,post);
    if(store.sha===roundSource&&i===545&&words.length===687&&words[686].text==='0'&&words[685].ref==='39:13'&&
      sameTuple(p[3][685],[905,2268,40,38,'原'])&&sameTuple(p[3][686],[947,2292,15,13,'0'])){
      Object.assign(words[686],entry([947,2292,15,13,'。']));
    }
    finishRanges(store,i,p,f,words,pre,post);
    return {words,pre,post,ink:retainedInk(p,patch.skip)};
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
        const a=word([...z.box.slice(0,4),z.text],f,z.weight===600);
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
    const rows=root.V25LiveRows.infer(v.p[3],v.tags);
    const print=c=>text(c,i);
    return {words,rows,fit:v.f,slot:c=>
      (v.extraText.get(c.index)||none).map(print).join('')+print(c)+
      (v.extraAfter.get(c.index)||none).map(print).join('')};
  }
  root.PaperPage={...old,excerptInk,svg,paint,paintImpression,titleForFace,preparePhysicalFonts,warmLeafMetrics,clearPhysicalMetrics:invalidate,commands:(p,i,bs)=>physical(p,i)?(model(i)?.words||[]):old.commands(p,i,bs)};
})();
