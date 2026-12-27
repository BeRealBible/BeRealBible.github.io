/* Private ink is a short-lived part of one physical face. The glyph atlas,
   precached paper strips and idle SVGs are always annotation-free. */
(function(win){
  'use strict';
  const doc=win.document,ns='http://www.w3.org/2000/svg';
  function node(tag,attrs={}){
    const el=doc.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
    return el;
  }
  const quiet=()=>doc.documentElement.hasAttribute('data-quiet-marks');
  const goldOff=()=>doc.documentElement.hasAttribute('data-no-gold');
  const blank=()=>node('g',{'aria-hidden':'true','pointer-events':'none'});
  const value=(el,key,alt=0)=>el.hasAttribute(key)?Number(el.getAttribute(key)):alt;
  function transform(c,el){
    const list=el.transform?.baseVal;
    for(let i=0;i<(list?.numberOfItems||0);i++){
      const m=list.getItem(i).matrix;c.transform(m.a,m.b,m.c,m.d,m.e,m.f);
    }
  }
  // Only the original vector shapes, never a hit area, user text or a
  // screenshot. Detached faces use explicit styles, real SVGs inherit CSS.
  function draw(c,group,live=false){
    if(!group)return;
    for(const el of group.querySelectorAll('path,line,rect,text,circle')){
      if(el.closest('defs,clipPath,[data-chapter-badge-hit],[data-selection-geometry]'))continue;
      const chain=[];
      for(let p=el;p&&p!==group;p=p.parentElement)chain.push(p);
      const style=live?win.getComputedStyle(el):null;
      if(style&&(style.visibility==='hidden'||chain.some(p=>win.getComputedStyle(p).display==='none')))continue;
      const attr=(k,f)=>el.getAttribute(k)||f;
      const color=el.closest('[color]')?.getAttribute('color')||'#343434';
      const resolve=v=>v==='currentColor'?color:v;
      const fill=style?.fill||resolve(attr('fill',el.localName==='line'?'none':'#000'));
      const stroke=style?.stroke||resolve(attr('stroke','none'));
      const alpha=chain.reduce((v,n)=>v*(live?+win.getComputedStyle(n).opacity:value(n,'opacity',1)),1);
      if(!alpha)continue;
      c.save();
      try{
        for(const parent of chain.reverse())transform(c,parent);
        c.globalAlpha=alpha;
        if(fill!=='none')c.fillStyle=fill;
        if(stroke!=='none')c.strokeStyle=stroke;
        c.lineWidth=parseFloat(style?.strokeWidth||attr('stroke-width','1'))||1;
        c.lineCap=style?.strokeLinecap||attr('stroke-linecap','butt');
        c.lineJoin=style?.strokeLinejoin||attr('stroke-linejoin','round');
        if(el.hasAttribute('stroke-dasharray'))c.setLineDash(attr('stroke-dasharray','').split(/[ ,]+/).map(Number));
        const at=k=>value(el,k);
        if(el.localName==='text'){
          c.textBaseline='alphabetic';c.textAlign='left';
          c.font=(style?.fontWeight||'600')+' '+(style?.fontSize||at('font-size')+'px')+' '+(style?.fontFamily||'system-ui');
          if(el.hasAttribute('textLength'))c.fillText(el.textContent,at('x'),at('y'),at('textLength'));
          else c.fillText(el.textContent,at('x'),at('y'));
          continue;
        }
        const path=el.localName==='path'?new win.Path2D(attr('d','')):null;
        if(!path)c.beginPath();
        if(el.localName==='line'){c.moveTo(at('x1'),at('y1'));c.lineTo(at('x2'),at('y2'));}
        if(el.localName==='circle')c.arc(at('cx'),at('cy'),at('r'),0,Math.PI*2);
        if(el.localName==='rect'){
          if(c.roundRect)c.roundRect(at('x'),at('y'),at('width'),at('height'),at('rx'));
          else c.rect(at('x'),at('y'),at('width'),at('height'));
        }
        if(fill!=='none'){c.globalAlpha=alpha*(style?+style.fillOpacity:value(el,'fill-opacity',1));if(path)c.fill(path);else c.fill();}
        if(stroke!=='none'){c.globalAlpha=alpha*(style?+style.strokeOpacity:value(el,'stroke-opacity',1));if(path)c.stroke(path);else c.stroke();}
      }finally{c.restore();}
    }
  }
  function drawLive(c,svg,top){
    if(!svg||quiet())return;
    const selector=top?'[data-qap-paper-cues],[data-chapter-counts],[data-reader-note-layer],[data-reader-strokes]':
      '.paper-ink-mark,.vf-word-layer';
    for(const group of svg.querySelectorAll(selector)){
      if(group.matches('.paper-ink-mark--saved')&&goldOff())continue;
      if(group.matches('[data-qap-paper-cues],[data-reader-note-layer]')&&!doc.documentElement.hasAttribute('data-study-marks'))continue;
      if(win.getComputedStyle(group).display==='none')continue;
      draw(c,group,true);
    }
  }
  function create({stage,book,data,selected,hand,study}){
    const root=doc.documentElement;
    const saved=n=>quiet()||goldOff()?null:selected()?.motionSaved?.(data.pages[n],n,data.books);
    function expose(el,n){
      const svg=el.querySelector('svg[data-pdf]');
      if(!svg||+svg.dataset.pdf!==n)return;
      const bg=saved(n);
      if(bg)svg.insertBefore(bg,svg.querySelector('text'));
    }
    let counter=0;
    function face(n,retained=false){
      if(!Number.isInteger(n)||quiet()||doc.hidden||root.dataset.readingMode==='flow')return null;
      const base=blank(),top=blank(),ink=hand(),groups=saved(n);
      if(groups)base.append(groups);
      if(ink){
        ink.motionMarks(base,n);
        const strokes=base.querySelector('[data-reader-strokes]');
        if(strokes)top.append(strokes);
      }
      const studyInk=study()?.motionMarks?.(n);
      if(studyInk)top.append(...studyInk.children);
      // Retained touch already has a per-strip, clipped note layer which
      // also enforces account changes. Other renderers use its whole face.
      const note=!retained&&win.V25ReaderNoteInk?.turnFace(book,n)?.(0,0,480,704);
      if(note){
        const body=blank();body.setAttribute('color',note.getAttribute('color'));
        body.append(...note.children);top.append(body);
      }
      if(!base.childElementCount&&!top.childElementCount)return null;
      // Touch strips inherit variables from the live book. Reading styles
      // after attaching the sheet forces the browser to lay out both beds.
      // Only raster impressions require resolved colours ahead of painting.
      const style=retained?null:win.getComputedStyle(root);
      const css=(k,f)=>retained?'var('+k+','+f+')':style.getPropertyValue(k).trim()||f;
      const themed=!!root.dataset.readingTheme;
      const dark=['dim','black'].includes(root.dataset.readingTheme);
      const gold=css('--book-mark',css('--read-highlight','#f5d99a'));
      for(const group of base.querySelectorAll('.paper-ink-mark--saved')){
        const brush=group.querySelector('[data-live-gold]');
        for(const el of [...group.children]){
          if(brush&&el.localName==='rect'){el.remove();continue;}
          el.setAttribute('fill',gold);
          if(brush)el.setAttribute('fill-opacity','.91');
        }
        group.removeAttribute('class');
      }
      for(const el of top.querySelectorAll('[data-card-wave]'))el.setAttribute('fill',css('--v25-recall','#245e98'));
      for(const el of top.querySelectorAll('[data-selection-dash],[data-search-line]'))el.setAttribute('stroke',css('--v25-locate','#bc322a'));
      // The <use> instance has no html ancestor. Resolve the same switch
      // here instead of leaving the stylesheet's display:none default.
      for(const cues of top.querySelectorAll('[data-qap-paper-cues]'))cues.style.display='inline';
      for(const el of top.querySelectorAll('[data-qap-paper-cues] line')){
        const privateCue=el.hasAttribute('data-note-cue');
        const color=privateCue?'#9b624770':'#a0804f63';
        el.setAttribute('stroke',themed?css(privateCue?'--rt-ring':'--rt-outline',color):color);
        el.setAttribute('stroke-width',stage.style.getPropertyValue('--qap-cue-width')||'.9');
        el.setAttribute('stroke-linecap','round');if(themed)el.setAttribute('stroke-opacity','.64');
      }
      for(const el of top.querySelectorAll('[data-chapter-counts] path,[data-chapter-counts] text')){
        const color=themed?css('--read-muted','#796952'):'#796952';
        if(el.localName==='path'){
          el.setAttribute('stroke',color);el.setAttribute('stroke-width','.91');el.setAttribute('fill','none');
          el.setAttribute('stroke-linecap','round');el.setAttribute('stroke-linejoin','round');
        }else{el.setAttribute('fill',color);el.setAttribute('font-weight','600');}
      }
      const beforeInk=c=>{if(!quiet()&&!goldOff())draw(c,base);};
      const afterInk=c=>{if(!quiet())draw(c,top);};
      function compose(canvas,r,tile={x:0,y:0}){
        const c=canvas.getContext('2d');
        c.save();c.setTransform(r,0,0,r,-tile.x*r,-tile.y*r);
        // On an already printed (opaque) atlas, darken only the paper in
        // daylight, lighten only the paper at night. Do not wash out text.
        c.save();c.globalCompositeOperation=dark?'screen':'multiply';beforeInk(c);c.restore();
        afterInk(c);c.restore();
      }
      // One immutable set of paths per face, referenced through clipped
      // viewBoxes. A strip changes only its transform while the finger moves.
      function bands(container){
        const id='v25-motion-'+(++counter);
        const store=node('svg',{width:0,height:0,'aria-hidden':'true','data-motion-ink':n});
        store.style.cssText='position:absolute;width:0;height:0;pointer-events:none';
        const defs=node('defs'),group=node('g',{id});
        // Blend the strip with the actual printed canvas below it, not a
        // transparent SVG resource. Inner SVG groups are isolated by <use>.
        const blend=base.childElementCount?(dark?'screen':'multiply'):null;
        group.append(base,top);defs.append(group);store.append(defs);container.append(store);
        return (x,y,w,h)=>{
          const part=node('svg',{viewBox:[x,y,w,h].join(' '),preserveAspectRatio:'none',overflow:'hidden',
            'aria-hidden':'true','pointer-events':'none','data-motion-ink':n});
          if(blend)part.style.mixBlendMode=blend;
          part.append(node('use',{href:'#'+id}));return part;
        };
      }
      return {base,top,beforeInk,afterInk,compose,bands};
    }
    return {face,expose};
  }
  win.V25PaperMarks={create,drawLive};
})(window);
