/* One inline, paragraph-preserving passage reader for both address inputs. */
(function(root){
  'use strict';
  // Entry options apply to the finder and the note reference editor alike.
  // A tab that already shows the count must not repeat it on every arrow key.
  const entry=root.document?.currentScript;
  const trackVerse=entry?.hasAttribute('data-anchor-by-verse')===true;
  const countInTab=entry?.hasAttribute('data-count-in-tab')===true;
  function create({viewport,host=viewport,renderVerse,renderChapter,onExtend=()=>{}}){
    const doc=viewport.ownerDocument,make=(tag,cls,text)=>{
      const el=doc.createElement(tag);el.className=cls;if(text)el.textContent=text;return el;
    };
    let stream=null,request=null,last=null;
    const boundary=(rows,i)=>i===0||rows[i].ch!==rows[i-1].ch||rows[i].paragraph||rows[i].titles.length>0;
    function left(rows,i){while(!boundary(rows,i))i--;return i;}
    function right(rows,i){while(i<rows.length&&!boundary(rows,i))i++;return i;}
    const element=index=>host.querySelector(`[data-address-index="${index}"]`);
    function part(lo,hi){
      const {rows,at}=stream,fragment=doc.createDocumentFragment();let paragraph;
      for(let i=lo;i<hi;i++){
        const row=rows[i];
        if(!i||rows[i-1].ch!==row.ch){
          const heading=renderChapter?.(row)||make('h2','compare-slip__chapter-title','第 '+row.ch+' 章');
          heading.dataset.addressChapterIndex=i;fragment.append(heading);
        }
        for(const title of row.titles)fragment.append(make('h3','compare-slip__section-title',title));
        if(!paragraph||boundary(rows,i)){paragraph=make('p','compare-slip__paragraph');fragment.append(paragraph);}
        else paragraph.append(doc.createTextNode(' '));
        const verse=renderVerse(row,i===at);verse.dataset.addressIndex=i;paragraph.append(verse);
      }
      return fragment;
    }
    function loadAround(index){
      const {rows}=stream;
      stream.lo=left(rows,Math.max(0,index-12));stream.hi=right(rows,Math.min(rows.length,index+18));
      host.replaceChildren(part(stream.lo,stream.hi));
    }
    function layout(){
      if(!request||!viewport.clientHeight)return;
      const {index,dy,chapter}=request,el=chapter?host.querySelector(`[data-address-chapter-index="${index}"]`):element(index);
      if(el){
        // Unfolding can shorten a wrapped verse past its old negative offset.
        // Keep the anchored verse visible even when that exact line is gone.
        const offset=dy==null?5:trackVerse?Math.max(2-el.offsetHeight,dy):dy;
        viewport.scrollTop=index===0&&dy==null?0:Math.max(0,el.offsetTop-offset);
        request=null;snapshot();
      }
    }
    function start(rows,at){
      if(!rows?.[at])return false;
      // A clickable chapter heading must be visible when we land at verse 1.
      const chapter=!!renderChapter&&(!at||rows[at-1].ch!==rows[at].ch);
      stream={rows,at};request={index:at,chapter};last=null;loadAround(at);return true;
    }
    function snapshot(){
      if(!stream)return null;
      if(!viewport.clientHeight)return last||request;
      if(request)return request;
      const top=viewport.scrollTop,nodes=host.querySelectorAll('[data-address-index]');
      let lo=0,hi=nodes.length-1;
      while(lo<hi){const mid=(lo+hi)>>1,node=nodes[mid];if(node.offsetTop+node.offsetHeight<=top)lo=mid+1;else hi=mid;}
      const el=nodes[lo];
      if(!el)return last;
      const index=+el.dataset.addressIndex;
      last={index,dy:el.offsetTop-top};
      if(trackVerse)last.id=stream.rows[index].id;
      return last;
    }
    function restore(spot){
      if(trackVerse&&spot?.id&&stream&&stream.rows[spot.index]?.id!==spot.id)
        spot={...spot,index:stream.rows.findIndex(row=>row.id===spot.id)};
      if(!spot||!stream?.rows[spot.index])return false;
      if(spot.index<stream.lo||spot.index>=stream.hi)loadAround(spot.index);
      request=spot;layout();return true;
    }
    viewport.addEventListener('scroll',()=>{
      if(!stream||!viewport.clientHeight||request)return;
      const {lo,hi,rows}=stream,threshold=64;
      if(lo>0&&viewport.scrollTop<threshold){
        const hold=host.firstElementChild,top=hold.offsetTop;
        stream.lo=left(rows,Math.max(0,lo-20));host.prepend(part(stream.lo,lo));
        viewport.scrollTop+=hold.offsetTop-top;onExtend();
      }else if(hi<rows.length&&viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight<threshold){
        stream.hi=right(rows,Math.min(rows.length,hi+20));host.append(part(hi,stream.hi));onExtend();
      }
    },{passive:true});
    return {get active(){return !!stream;},start,layout,snapshot,restore,element,
      clear(){if(stream)host.replaceChildren();stream=null;last=null;request=null;}};
  }
  // Both inputs keep the caret while the reader browses suggestions. Enter
  // can accept a highlighted address; only the caller decides what an Enter
  // without a choice means (read, search, stage or replace).
  function bindInput({input,form,list,viewport=list,status,composing,candidates,heading,more,choose,enter}){
    let cursor=-1;
    const ime=e=>composing()||e.isComposing||e.keyCode===229;
    const step=e=>e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;
    function submit(e){
      // Never navigate via the enclosing HTML form, but do not consume the
      // IME's own keydown while it is committing a character.
      if(ime(e)){
        if(e.type==='submit')e.preventDefault();
        return;
      }
      e.preventDefault();
      if(e.repeat||e.shiftKey||input.readOnly||!input.value.trim())return;
      if(cursor>=0&&candidates()[cursor])choose(cursor);
      else enter();
    }
    form?.addEventListener('submit',submit);
    input.addEventListener('beforeinput',e=>{
      if(e.inputType==='insertLineBreak'||e.inputType==='insertParagraph')submit(e);
    });
    input.addEventListener('keydown',e=>{
      if(e.key==='Enter')return submit(e);
      const delta=step(e);
      if(!delta||ime(e))return;
      const rows=candidates(),n=rows.length;
      if(!n)return;
      e.preventDefault();
      cursor=delta>0?(cursor+1)%n:(cursor<=0?n-1:cursor-1);
      while(cursor>=list.children.length&&more){
        const before=list.children.length;more();
        if(list.children.length===before)break;
      }
      const button=list.children[cursor];if(!button)return;
      for(const [i,el] of [...list.children].entries())el.toggleAttribute('data-address-active',i===cursor);
      status.textContent=(countInTab?'':n+' 个候选地址 · ')+heading(rows[cursor]);
      if(button.offsetTop<viewport.scrollTop||button.offsetTop+button.offsetHeight>viewport.scrollTop+viewport.clientHeight)
        viewport.scrollTop=button.offsetTop;
    });
    list.addEventListener('mousedown',e=>{
      if(input.ownerDocument.activeElement===input&&candidates().length&&e.target.closest('button[data-i]'))e.preventDefault();
    });
    list.addEventListener('keydown',e=>{
      const delta=step(e),button=e.target.closest('button[data-i]');
      if(!button||!delta||ime(e)||!candidates().length)return;
      e.preventDefault();
      const n=list.children.length;
      list.children[(+button.dataset.i+delta+n)%n].focus();
    });
    return {ime,submit,reset(){cursor=-1;}};
  }
  root.V25AddressStream={create,bindInput};
})(window);
