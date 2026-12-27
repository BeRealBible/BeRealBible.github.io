/* A reflowable view of the existing scripture index, not another edition.
   Keep native vertical scrolling. The window follows measured chapter heights,
   not printed pages, percentage through a book or a fixed number of verses. */
(function(root){
  'use strict';
  function create({host,safe,scripture,paper,citationLinks,onLocation,onTap,onVerse,onSize,onReference,onStep}){
    const doc=host.ownerDocument,win=doc.defaultView;
    function el(tag,cls,text){
      const node=doc.createElement(tag);node.className=cls;
      if(text!=null)node.textContent=text;
      if(tag==='button')node.type='button';
      return node;
    }
    const scroller=el('div','ft-scroll'),content=el('article','ft-content');
    scroller.tabIndex=0;scroller.setAttribute('role','region');scroller.setAttribute('aria-label','普通读经正文');
    scroller.append(content);host.append(scroller);
    const config={size:20,line:1.9,gap:.65,pad:18,verses:false,font:'var(--serif, serif)'};
    const blocks=[],nodes=new Map(),rows=new WeakMap(),links=new WeakMap();
    const books=paper.books;
    const book=row=>scripture.index(row.code);
    function neighbor(row,direction){
      const local=book(row).chunks[row.chunk+direction];
      if(local)return local.rows[0];
      const next=books[row.bookOrder+direction];
      if(!next)return null;
      return scripture.index(next.code).chunks.at(direction===1?0:-1).rows[0];
    }
    function heading(section,row,line,marker,unit){
      const match=(!marker||marker==='r')&&/[（(]([^（）()]*\d[^（）()]*)[）)]$/u.exec(line);
      const title=el('h3','ft-title',match?line.slice(0,match.index):line);
      title.dataset.sourceRef=row.ref;
      if(unit)title.dataset.flowUnit=unit;
      if(title.textContent)section.append(title);
      if(!match)return;
      const block=el('div','ft-parallels'),raw=match[1];
      if(unit)block.dataset.flowUnit=unit;
      // The index spells two whole psalms as e.g. 诗18 without 篇.
      const refs=citationLinks?.scan(/^诗\d+$/.test(raw)?raw+'篇':raw,row)||[];
      // Keep punctuation with the preceding reference. Leave the source
      // characters and the individual button's accessible name unchanged.
      let run=el('span','ft-ref-run');block.append(run);
      let pos=0;
      for(const ref of refs){
        run.append(raw.slice(pos,ref.start));
        if(pos){run=el('span','ft-ref-run');block.append(run);}
        const button=el('button','ft-ref',raw.slice(ref.start,ref.end));
        button.setAttribute('aria-label','查看经文 '+ref.text);
        button.setAttribute('aria-expanded','false');
        links.set(button,ref);run.append(button);pos=ref.end;
      }
      run.append(raw.slice(pos));section.append(block);
    }
    // One navigation anchor and one verse number, even when a publication
    // heading interrupts a verse. Every continuation is a separate hit area
    // carrying the same selection key, never an ancestor of the heading.
    const continuations=new WeakMap();
    function insert(seed,prepend=false){
      const {chunks,book:volume}=book(seed),{chapter:ch,rows:list}=chunks[seed.chunk];
      const first=list[0],section=el('section','ft-chapter'),key=seed.code+'.'+ch;
      section.dataset.flowChapter=key;
      const name=seed.name+' 第 '+ch+(seed.code==='PSA'?' 篇':' 章');
      const label=el('h2','ft-heading',name);
      label.dataset.studyChapter=key;
      label.tabIndex=0;label.setAttribute('role','button');
      label.setAttribute('aria-label',name+'，整章操作');
      rows.set(label,{...first,chapter:true,id:'chapter:'+key});
      section.append(label);
      const chapter=volume.chapters[seed.chunk],rubric=chapter.superscription;
      const annotations=new Map();
      let titleIndex=0;
      for(const [marker,unit,v,at] of chapter.annotations||[]){
        if(marker==='x'||marker==='f'||marker==='d')continue;
        // The parallel arrays are compiled from the same ordered USJ nodes;
        // never match by wording, nor consult another loaded Bible.
        const title=chapter.titles[titleIndex++];
        if(title?.[0]!==v)throw Error('Invalid heading concordance: '+unit);
        if(!annotations.has(v))annotations.set(v,[]);
        annotations.get(v).push({marker,unit,at,text:title[1]});
      }
      let paragraph;
      for(const row of list){
        const entries=annotations.get(row.lo);
        if(entries){
          for(const e of entries)if(!e.at)heading(section,row,e.text,e.marker,e.unit);
        }else{
          for(const title of row.titles)for(const line of title.split(/\r?\n/))if(line)heading(section,row,line);
        }
        let text=row.text;
        if(row.lo===1&&rubric&&(chapter.firstBody!=null||text.slice(0,rubric.length)===rubric)){
          section.append(el('div','ft-rubric',rubric));
          text=chapter.firstBody??text.slice(rubric.length);
        }
        if(row.titles.length&&(!entries||entries.some(e=>!e.at)))paragraph=null;
        let firstPart;
        function appendBody(value,block){
          if(!value)return;
          if(block?.start)paragraph=null;
          if(!paragraph){
            paragraph=el('p','ft-paragraph');
            paragraph.dataset.block=block?.marker||'m';
            if(block?.stanza)paragraph.dataset.stanza='1';
            section.append(paragraph);
          }
          const verse=el('span','ft-verse');
          verse.dataset.flowVerse=verse.dataset.verseId=row.id;
          verse.dataset.ref=row.display;
          if(!firstPart){
            const number=el('button','ft-number');
            number.setAttribute('aria-label',row.name+' '+row.display+'，经节操作');
            number.append(el('sup','ft-sup',row.lo===row.hi?row.lo:row.lo+'–'+row.hi));
            verse.append(number);
            firstPart=verse;nodes.set(row.id,verse);
          }else{
            if(!continuations.has(firstPart))continuations.set(firstPart,[firstPart]);
            continuations.get(firstPart).push(verse);
          }
          verse.append(el('span','ft-text',value));paragraph.append(verse);rows.set(verse,row);
        }
        const starts=new Map(scripture.blocks(row).map(b=>[b.offset,b]));
        const glyphs=Array.from(text),cuts=new Set([0,glyphs.length,...starts.keys()]);
        for(const e of entries||[])cuts.add(e.at);
        const positions=[...cuts].sort((a,b)=>a-b);
        for(const [i,at] of positions.entries()){
          if(!Number.isInteger(at)||at<0||at>glyphs.length)throw Error('Invalid semantic offset: '+row.id);
          if(at)for(const e of entries||[])if(e.at===at){
            heading(section,row,e.text,e.marker,e.unit);paragraph=null;
          }
          if(at<glyphs.length)appendBody(glyphs.slice(at,positions[i+1]).join(''),starts.get(at));
        }
      }
      const chunk={section,first,list};
      if(prepend){blocks.unshift(chunk);content.prepend(section);}
      else{blocks.push(chunk);content.append(section);}
    }
    function remove(block){
      for(const row of block.list)nodes.delete(row.id);
      block.section.remove();
    }

    // A marker tracks the same verse and vertical offset while prepending,
    // trimming or reflowing. When a long verse fills most of the screen,
    // also track a character on its first visible line.
    let mark=null,top=0,width=0,height=0,frame=0,closed=false,notified;
    const rect=node=>node.getBoundingClientRect();
    function lastPart(row){
      const head=nodes.get(row.id);
      return continuations.get(head)?.at(-1)||head;
    }
    function firstVisible(y){
      const block=blocks.find(b=>rect(lastPart(b.list.at(-1))).bottom>y)||blocks.at(-1);
      const list=block.list;
      let low=0,high=list.length-1;
      while(low<high){
        const mid=(low+high)>>1;
        if(rect(lastPart(list[mid])).bottom<=y)low=mid+1;
        else high=mid;
      }
      const row=list[low],head=nodes.get(row.id);
      const verse=continuations.get(head)?.find(node=>rect(node).bottom>y)||head;
      return {row,node:row===block.first&&verse===head&&rect(head).top>=y?block.section:verse};
    }
    function remember(){
      if(!mark||closed||!scroller.clientHeight||!scroller.clientWidth)return;
      if(width!==scroller.clientWidth||height!==scroller.clientHeight||Math.abs(scroller.scrollTop-top)<.5)return;
      // Read from below the controls, but always store the position in
      // scrollport coordinates. Revealing a toolbar is not a scroll.
      const view=rect(scroller),clear=safe?rect(safe):view;
      const anchor=firstVisible(clear.top+Math.min(config.size*.75,clear.height*.12));
      const box=rect(anchor.node);
      if(box.top<clear.top&&box.height>config.size*config.line*2&&anchor.node.matches('.ft-verse')){
        const x=box.left+config.size*.75,y=clear.top+config.size;
        const caret=doc.caretPositionFromPoint?.(x,y);
        const range=caret?doc.createRange():doc.caretRangeFromPoint?.(x,y);
        if(caret){range.setStart(caret.offsetNode,caret.offset);range.collapse(true);}
        if(range&&range.startContainer.nodeType===3&&anchor.node.contains(range.startContainer)&&rect(range).height)
          anchor.node=range;
      }
      anchor.offset=rect(anchor.node).top-view.top;
      mark=anchor;top=scroller.scrollTop;
    }
    function align(){
      if(!mark||closed||!scroller.clientHeight||!scroller.clientWidth)return;
      width=scroller.clientWidth;height=scroller.clientHeight;
      const {node,row,offset}=mark;
      const start=blocks[0].section,end=blocks.at(-1).section;
      // Always keep a runway for a native fling, even around short psalms.
      // Only change the mounted window well outside the current viewport.
      if(rect(start).top>rect(node).top-offset-height*1.5){
        while(rect(blocks[0].section).top>rect(node).top-offset-height*2.5){
          const before=neighbor(blocks[0].first,-1);if(!before)break;
          insert(before,true);
        }
      }
      if(rect(end).bottom<rect(node).top-offset+height*2.5){
        while(rect(blocks.at(-1).section).bottom<rect(node).top-offset+height*3.5){
          const after=neighbor(blocks.at(-1).first,1);if(!after)break;
          insert(after);
        }
      }
      while(blocks.length>1&&rect(blocks[0].section).bottom<rect(node).top-offset-height*4)
        remove(blocks.shift());
      while(blocks.length>1&&rect(blocks.at(-1).section).top>rect(node).top-offset+height*5)
        remove(blocks.pop());
      const diff=rect(node).top-rect(scroller).top-offset;
      if(Math.abs(diff)>=.5)scroller.scrollTop+=diff;
      top=scroller.scrollTop;
      if(notified!==row.id){notified=row.id;onLocation?.(row);}
    }
    function refresh(){remember();align();}
    function go(loc){
      if(closed)return false;
      const row=scripture.resolve(loc)[0];if(!row)return false;
      if(!nodes.has(row.id)){
        blocks.splice(0).forEach(remove);
        insert(row);
      }
      const verse=nodes.get(row.id),first=book(row).chunks[row.chunk].rows[0]===row;
      const start=safe?rect(safe).top-rect(scroller).top:0;
      // Genesis has no previous chapter to scroll into. Reserve extra space
      // for a stacked dock only when navigating, never as controls appear.
      if(safe)content.style.setProperty('--ft-start',start+'px');
      mark={row,node:first?verse.closest('.ft-chapter'):verse,offset:start+(first?0:14)};
      align();return true;
    }
    function current(){remember();return mark?.row;}
    function focusVerse(row){
      const node=nodes.get(row.id);
      if(!node)return;
      mark={row,node,offset:rect(node).top-rect(scroller).top};
      top=scroller.scrollTop;notified=row.id;
    }
    function step(direction){
      const here=current();
      if(!here||![-1,1].includes(direction))return false;
      const next=neighbor(here,direction);
      if(!next||!go(next))return false;
      if(!win.matchMedia('(prefers-reduced-motion: reduce)').matches)
        content.animate?.([{opacity:.74,transform:'translateX('+direction*18+'px)'},{opacity:1,transform:'none'}],
          {duration:165,easing:'ease-out'});
      return true;
    }
    function style(options){
      if(closed)return;
      remember();Object.assign(config,options);
      const {size,line,gap,pad,font,verses}=config;
      scroller.style.fontSize=size+'px';scroller.style.fontFamily=font;
      scroller.dataset.face=config.face||'song';
      scroller.style.lineHeight=String(line);
      scroller.style.setProperty('--ft-gap',gap+'em');
      scroller.style.setProperty('--ft-pad',pad+'px');
      scroller.toggleAttribute('data-verses',!!verses);
      align();
    }
    const resize=new win.ResizeObserver(refresh);
    resize.observe(scroller);
    // A newly available face changes line wraps without resizing the viewport.
    // Keep the measured verse, not a percentage through a chapter.
    doc.fonts?.addEventListener?.('loadingdone',refresh);
    scroller.addEventListener('scroll',()=>{
      if(!frame)frame=win.requestAnimationFrame(()=>{frame=0;refresh();});
    },{passive:true});
    style({});

    let drag=null,hold=0,pinch=null,suppress=false;
    function zoom(size){
      size=Math.max(14,Math.min(36,Math.round(size)));
      if(size!==config.size)onSize?.(size);
    }
    const distance=touches=>Math.hypot(touches[1].clientX-touches[0].clientX,touches[1].clientY-touches[0].clientY);
    function stop(){clearTimeout(hold);drag=null;}
    function cancelPress(){
      if(drag||pinch)suppress=true;
      stop();pinch=null;
    }
    // The browser owns vertical flings. Only a two-finger gesture needs a
    // non-passive touch listener; never disable zoom on the surrounding UI.
    scroller.addEventListener('touchstart',e=>{
      if(e.touches.length<2)return;
      stop();suppress=true;
      pinch={distance:Math.max(1,distance(e.touches)),size:config.size};
    },{passive:true});
    scroller.addEventListener('touchmove',e=>{
      if(!pinch||e.touches.length<2)return;
      if(e.cancelable)e.preventDefault();
      if(e.touches.length===2)zoom(pinch.size*distance(e.touches)/pinch.distance);
    },{passive:false});
    for(const type of ['touchend','touchcancel'])scroller.addEventListener(type,e=>{
      if(e.touches.length<2)pinch=null;
    },{passive:true});
    const target=e=>e.target.closest('[data-flow-verse],[data-study-chapter]');
    scroller.addEventListener('pointerdown',e=>{
      stop();suppress=false;
      if(e.button!==0||!e.isPrimary||pinch)return;
      drag={x:e.clientX,y:e.clientY,id:e.pointerId,started:e.timeStamp,pointerType:e.pointerType};
      const hit=target(e);
      if(hit)drag.hit=hit;
      if(hit&&!host.hasAttribute('data-text-selection'))hold=setTimeout(()=>{
        const press=drag;
        stop();suppress=true;
        if(hit.isConnected)onVerse?.(rows.get(hit),hit,{...press,hold:true});
      },360);
    });
    scroller.addEventListener('pointermove',e=>{
      if(e.pointerId!==drag?.id)return;
      const dx=Math.abs(e.clientX-drag.x),dy=Math.abs(e.clientY-drag.y);
      if(Math.max(dx,dy)<9)return;
      clearTimeout(hold);suppress=true;
      if(dy>dx)stop();
    });
    scroller.addEventListener('pointerup',e=>{
      if(e.pointerId!==drag?.id)return;
      const press=drag,dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      stop();
      if(Math.abs(dx)>=Math.min(68,Math.max(38,width*.1))&&Math.abs(dx)>Math.abs(dy)*1.4){
        suppress=true;(onStep||step)(dx<0?1:-1);
      }else if(!suppress&&press.hit&&Math.max(Math.abs(dx),Math.abs(dy))<9){
        // As on paper, an active selection toggles on release. Don't rely
        // on a click that Android may retarget to the newly displayed bar.
        suppress=true;
        onVerse?.(rows.get(press.hit),press.hit,{...press,ended:e.timeStamp});
      }
    });
    scroller.addEventListener('pointercancel',stop);
    scroller.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')stop();});
    scroller.addEventListener('contextmenu',e=>e.preventDefault());
    scroller.addEventListener('click',e=>{
      if(e.defaultPrevented)return;
      if(suppress&&e.detail){e.preventDefault();e.stopPropagation();return;}
      const link=e.target.closest('.ft-ref');
      if(link)return onReference?.(links.get(link),link);
      const hit=target(e);
      if(hit)return onVerse?.(rows.get(hit),hit,{hold:!e.detail&&!host.hasAttribute('data-text-selection')});
      if(!e.target.closest('button,a,input'))onTap?.(e);
    });
    scroller.addEventListener('keydown',e=>{
      if(e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
      if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-study-chapter]')){
        e.preventDefault();onVerse?.(rows.get(e.target),e.target,{hold:!host.hasAttribute('data-text-selection')});
      }
    });
    scroller.addEventListener('wheel',e=>{
      if(e.ctrlKey&&e.deltaY){e.preventDefault();zoom(config.size-Math.sign(e.deltaY));}
    },{passive:false});
    function destroy(){
      closed=true;stop();resize.disconnect();
      doc.fonts?.removeEventListener?.('loadingdone',refresh);win.cancelAnimationFrame(frame);
      scroller.remove();blocks.length=0;nodes.clear();mark=null;
    }
    return {go,step,current,focusVerse,style,refresh,cancelPress,destroy};
  }
  root.V25FlowText={create};
})(window);
