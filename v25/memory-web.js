/* Shared web and host card view. Sources and edits are keyed by scripture
   references; the card renderer needs no printed pages or layout pack. */
(()=>{
  'use strict';
  const {selection,walk}=window.V25MemoryCards;
  const peers=window.V25PeerMotion;
  const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
  const focus=node=>node?.focus({preventScroll:true});
  const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
  const floatIcon=icon(window.PaperTextSelection.FLOAT_ICON);
  const scope=()=>window.V25Account?.notesScope||'guest';
  // This device's view, separate from the card journal and synced settings.
  const limits=[3,5,10,0];

  const {records,save}=window.V25MemorySync;

  // A lightweight chapter proof in the existing card frame. Never build
  // card text from page shapes. Its temporary letters support the same
  // range editor and list-to-card transition as the desktop paper.
  function strip(scripture){
    const cache=new Map(),pitch=12.1,measure=16*pitch,width=measure+12,step=18;
    const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    const fonts=new Map([['𬸊','PaperGlyph2CE0A'],['𣎴','PaperGlyph233B4'],['𮙋','PaperGlyph2E64B']]);
    const serif='SimSun,Songti SC,Noto Serif CJK SC,PaperSerif,PaperRares,serif';
    function glyph(text,x,size,role,ref){
      const font=fonts.get(text)||(role==='heading'?'PaperHeading,'+serif:serif);
      return '<text data-role="'+role+'"'+(ref?' data-ref="'+esc(ref)+'"':'')+
        ' font-size="100" font-family="'+font+'" transform="translate('+x+' 4) scale('+(size/100)+')">'+esc(text)+'</text>';
    }
    function fragments({code,ch}){
      const chapter=scripture.index(code)?.chunks.find(v=>v.chapter===ch);
      if(!chapter)throw Error('未找到经文上下文');
      const result=[];
      function append(row,value,heading=false,continuation=false){
        // Two half-width digits share a single em. Keep the original
        // Unicode text in one cluster, including at a card line break.
        const cs=heading?Array.from(value):value.match(/[0-9]{1,2}|./gsu)||[];
        const size=heading?10.2:11.8;
        const label=row.lo===row.hi?String(row.lo):row.lo+'–'+row.hi;
        for(let offset=0;offset<cs.length;){
          const first=offset===0,marker=!heading&&!continuation&&first?label:'';
          const left=marker?4.8*marker.length+2:0;
          let count=Math.min(cs.length-offset,Math.floor((measure-left)/pitch));
          // Keep a closing mark with its preceding word, and an opening
          // quote with its following word. This affects no source offsets.
          while(count>1&&offset+count<cs.length&&
            (/[，、。？！；：）”’》】]/u.test(cs[offset+count])||/[（“‘《【]/u.test(cs[offset+count-1])))count--;
          const begin=heading?(width-count*pitch)/2:6;
          const x=begin+left,ref=heading?'':row.ref+(row.hi>row.lo?'-'+row.hi:'');
          const ink=cs.slice(offset,offset+count).map((c,i)=>glyph(c,x+i*pitch,size,heading?'heading':'body',ref)).join('');
          result.push({row:heading?null:row,marker:marker?glyph(marker,begin,7.8,'verse',ref):'',ink,x,w:count*pitch});
          offset+=count;
        }
      }
      for(const row of chapter.rows){
        const titles=scripture.headings(row),body=scripture.quote([row],{bodyOnly:true});
        for(const title of titles)if(!title.at)append(row,title.text,true);
        if(!titles.some(t=>t.at)){append(row,body);continue;}
        const chars=Array.from(body);
        let start=0;
        for(const title of titles)if(title.at){
          if(title.at<start||title.at>chars.length)throw Error('Invalid heading offset: '+title.id);
          append(row,chars.slice(start,title.at).join(''),false,start>0);
          append(row,title.text,true);start=title.at;
        }
        append(row,chars.slice(start).join(''),false,true);
      }
      return result;
    }
    // Keep the highlight reader's previous typesetting separate. Memory
    // uses the widths of its own scroll surface, not printed rows, columns
    // or a fixed number of characters. The same text nodes still carry the
    // edit targets and can fly from a live list into the card.
    const flows=new Map();
    function flow(card,width,size){
      const id=[card.code,card.ch,width,size].join(':');
      if(!flows.has(id)){
        const index=scripture.index(card.code),chunk=index?.chunks.find(c=>c.chapter===card.ch);
        if(!chunk)throw Error('未找到经文上下文');
        const meta=index.book.chapters.find(c=>+c.chapter===card.ch);
        const lines=[],step=size*1.58;
        let y=0,line=null,position=0;
        const advance=(text,em)=>/^[0-9-]+$/.test(text)?text.length*.57*em:em*1.015;
        function next(indent=0){
          line={top:y,at:position,x:indent,runs:[]};
          lines.push(line);y+=step;
        }
        function append(text,row,label,indent,hanging){
          const heading=!row,em=heading?size*.88:size;
          const ref=row?row.ref+(row.hi>row.lo?'-'+row.hi:''):'';
          // Break at a CJK character or a short digit group. Keep opening
          // quotes with what follows, closing marks with what precedes them
          // and the verse number with the first word, even at 36px.
          const words=text.match(/[（“‘《【]*(?:[0-9]{1,2}|.)[，、。？！；：）”’》】]*/gsu)||[];
          for(const word of words){
            const letters=word.match(/[0-9]{1,2}|./gsu);
            const lead=label?size*(.42*label.length+.16):0;
            const extent=letters.reduce((n,s)=>n+advance(s,em),lead);
            let gap=label&&line?size*.2:0;
            if(line&&line.x+gap+extent>width){line=null;gap=0;indent=hanging;}
            if(!line)next(Math.min(indent,Math.max(0,width-extent)));
            // Extremely narrow windows may not even fit one indivisible
            // cluster. Fit that cluster alone; never scale a whole chapter.
            const scale=Math.min(1,width/extent);
            let run=line.runs.at(-1);
            if(!run||run.row!==row){run={row,ink:''};line.runs.push(run);}
            line.x+=gap;
            if(label){
              run.ink+=glyph(label,line.x,size*.66*scale,'verse',ref);
              line.x+=lead*scale;label='';
            }
            for(const s of letters){
              run.ink+=glyph(s,line.x,em*scale,heading?'heading':'body',ref);
              line.x+=advance(s,em)*scale;
            }
            position++;
          }
        }
        for(const row of chunk.rows){
          const chars=Array.from(scripture.quote([row],{bodyOnly:true})),titles=scripture.headings(row);
          const paragraphs=new Map(),stanzas=new Set();
          for(const p of meta.paragraphBreaks||[])if(p.verse===row.lo)paragraphs.set(p.offset,p.marker);
          for(const p of meta.stanzaBreaks||[])if(p.verse===row.lo)stanzas.add(p.offset);
          const poetry=(meta.poetryRuns||[]).filter(p=>p[0]===row.lo);
          const cuts=new Set([0,chars.length,...paragraphs.keys(),...stanzas]);
          for(const [,at,n] of poetry){cuts.add(at);cuts.add(at+n);}
          for(const h of titles)cuts.add(h.at||0);
          const offsets=[...cuts].sort((a,b)=>a-b);
          for(const [i,at] of offsets.entries()){
            if(at<0||at>chars.length)throw Error('Invalid text boundary: '+row.id);
            for(const h of titles)if((h.at||0)===at){
              line=null;
              if(lines.length)y+=size*.45;
              append(h.text,null,'',0,0);line=null;y+=size*.18;
            }
            if(at===chars.length)break;
            const run=poetry.find(([,start,n])=>at>=start&&at<start+n);
            const level=Number(/^q(\d+)$/.exec(run?.[3])?.[1]||0);
            const indent=Math.min(width*.25,size*(run?Math.max(0,level-1)*.9:1.2));
            if(stanzas.has(at))y+=size*.45;
            if(stanzas.has(at)||paragraphs.has(at)||!at&&row.paragraph||run&&run[1]===at)line=null;
            append(chars.slice(at,offsets[i+1]).join(''),row,at?'':row.lo===row.hi?String(row.lo):row.lo+'–'+row.hi,
              indent,run?Math.min(width*.28,indent+size*1.25):0);
          }
        }
        flows.set(id,{lines,height:y,step});
        if(flows.size>5)flows.delete(flows.keys().next().value);
      }
      const {lines,height,step}=flows.get(id),selected=new Set(card.rows.map(r=>r.id));
      let start=Infinity,end=0;
      const svg=lines.map(({top,x,runs},i)=>{
        const offset=runs[0].row?0:(width-x)/2;
        const text=runs.map(({row,ink})=>{
          if(!row||!selected.has(row.id))return ink;
          start=Math.min(start,top);end=top+step;
          return '<g class="mc-red">'+ink+'</g>';
        }).join('');
        return '<g data-line="'+i+'" transform="translate('+offset+' '+(top+size*1.14-4)+')">'+text+'</g>';
      }).join('');
      if(!Number.isFinite(start))throw Error('未找到经文');
      return {width,size,height,lines,top:start/height,bottom:end/height,
        svg:'<svg aria-hidden="true" fill="#29251f" viewBox="0 0 '+width+' '+height+'">'+svg+'</svg>'};
    }
    return (card,ink=false,availableWidth,size)=>{
      // Only the fluid deck supplies a viewport width. The unchanged
      // highlight SVG must keep the fixed width of its own coordinate system.
      if(!ink)return flow(card,availableWidth,size);
      const key=card.code+':'+card.ch;
      if(!cache.has(key)){
        cache.set(key,fragments(card));
        if(cache.size>5)cache.delete(cache.keys().next().value);
      }
      const lines=cache.get(key),selected=new Set(card.rows.map(r=>r.id));
      let start=-1,end=-1;
      const body=lines.map((line,i)=>{
        let fragment=line.marker+line.ink;
        if(line.row&&selected.has(line.row.id)){
          if(start<0)start=i;end=i;
          const band='<g class="paper-ink-mark paper-ink-mark--saved"><rect x="'+(line.x-.6)+'" y="-8.3" width="'+(line.w+1.2)+'" height="14.5" rx="1.3"/></g>';
          fragment='<g class="'+(ink?'mc-ink':'mc-red')+'">'+(ink?band:'')+fragment+'</g>';
        }
        return '<g data-line="'+i+'" transform="translate(0 '+(step*i+10)+')">'+fragment+'</g>';
      });
      if(start<0)throw Error('未找到经文');
      const height=lines.length*step+2;
      return {top:start*step/height,bottom:((end+1)*step+2)/height,
        svg:'<svg aria-hidden="true" fill="#29251f" viewBox="0 0 '+width+' '+height+'">'+body.join('')+'</svg>'};
    };
  }

  // All three anchors share one draft. The active deck and persisted view
  // only change on completion, so choosing order and size costs one deal.
  function menu(shell,deal,again,wake,notes=null){
    const highlights=()=>shell.parentElement.hasAttribute('data-highlights');
    const viewKey=()=>'paper:v25:'+(highlights()?'highlight':'memory')+'-view:1:'+scope();
    const popup=document.createElement('div'),trigger=notes?.trigger||shell.querySelector('[data-order]');
    const anchors=notes?[trigger,notes.count]:[trigger,shell.querySelector('[data-total]'),shell.querySelector('[data-mw-counter]')];
    popup.className=notes?'nl-menu':'mw-menu';popup.id=notes?'nl-options':'mw-options';popup.hidden=true;
    popup.setAttribute('role','menu');popup.setAttribute('aria-label',notes?'笔记顺序与数量':'背经顺序与数量');
    shell.append(popup);
    let limit=0,draft,anchor;
    const orders=notes?.orders||[['recent','最新'],['walk','随机']];
    const label=value=>highlights()&&value==='recent'?'经文':orders.find(([id])=>id===value)[1];
    function set(value,n){
      limit=n;trigger.value=value;
      trigger.querySelector('span').textContent=label(value)+(n?'·'+n:'');
      trigger.setAttribute('aria-label',label(value)+'，'+(n?n+(notes?' 篇':highlights()?' 组':' 张'):'不限'));
    }
    function mark(){
      if(notes)refresh.disabled=!notes.canDeal(draft);
      for(const item of choices){
        const selected=item.hasAttribute('data-limit')?+item.dataset.limit===draft.limit:item.dataset.value===draft.order;
        item.setAttribute('aria-checked',String(selected));
      }
    }
    function close(restore=false){
      if(popup.hidden)return;
      popup.hidden=true;anchor.setAttribute('aria-expanded','false');
      if(restore)focus(anchor);
    }
    function finish(redraw=false){
      const {order,limit:n}=draft,changed=order!==trigger.value||n!==limit;
      close(true);
      if(changed){
        set(order,n);
        if(!notes)try{localStorage.setItem(viewKey(),JSON.stringify(draft));}catch{}
        deal();
      }else if(redraw)again();
      wake();
    }
    const sizes=document.createElement('div');sizes.className='mw-sizes';
    sizes.setAttribute('role','group');sizes.setAttribute('aria-label','显示数量');
    for(const [value] of orders){
      const item=document.createElement('button');item.dataset.value=value;
      item.textContent=label(value);popup.append(item);
    }
    popup.append(sizes);
    for(const n of limits){
      const item=document.createElement('button');item.dataset.limit=n;
      item.textContent=n||'不限';sizes.append(item);
    }
    const choices=[...popup.querySelectorAll('button')];
    for(const item of choices){
      item.setAttribute('role','menuitemradio');
      item.onclick=()=>{
        if(item.dataset.value)draft.order=item.dataset.value;
        else draft.limit=Number(item.dataset.limit);
        mark();
      };
    }
    const refresh=document.createElement('button'),done=document.createElement('button');
    refresh.dataset.again='';done.dataset.done='';
    refresh.setAttribute('role','menuitem');done.setAttribute('role','menuitem');
    refresh.innerHTML='换一组'+icon('M3 10a9 9 0 0 1 15-4l2 3M20 3v6h-6M21 14a9 9 0 0 1-15 4l-2-3M4 21v-6h6');
    done.textContent='完成';popup.append(refresh,done);
    refresh.onclick=()=>finish(true);done.onclick=()=>finish();
    const items=[...choices,refresh,done];
    for(const button of anchors){
      button.setAttribute('aria-expanded','false');button.setAttribute('aria-haspopup','menu');
      button.setAttribute('aria-controls',popup.id);
      button.onclick=()=>{
        if(!popup.hidden)return finish();
        wake();anchor=button;draft={order:trigger.value,limit};mark();
        anchor.setAttribute('aria-expanded','true');popup.hidden=false;
        const r=anchor.getBoundingClientRect(),b=shell.getBoundingClientRect();
        const y=anchor===trigger?r.top-b.top-popup.offsetHeight-5:r.bottom-b.top+5;
        popup.style.top=clamp(y,6,b.height-popup.offsetHeight-6)+'px';
        popup.style.left=clamp(r.left+r.width/2-b.left-popup.offsetWidth/2,6,b.width-popup.offsetWidth-6)+'px';
        focus(popup.querySelector('[data-value][aria-checked=true]'));
      };
    }
    popup.onkeydown=e=>{
      const n=items.indexOf(e.target);
      if(e.key==='Tab')return finish();
      if(!['ArrowDown','ArrowUp','ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      const delta=e.key==='ArrowDown'||e.key==='ArrowRight'?1:-1;
      focus(e.key==='Home'?items[0]:e.key==='End'?items.at(-1):items[(n+delta+items.length)%items.length]);
    };
    // Consume the outside tap: it may replace the card under the pointer.
    const outside=e=>!popup.hidden&&!popup.contains(e.target)&&!anchors.some(b=>b.contains(e.target));
    shell.addEventListener('pointerdown',e=>{if(outside(e))e.stopImmediatePropagation();},true);
    shell.addEventListener('click',e=>{
      if(!outside(e))return;
      e.preventDefault();e.stopImmediatePropagation();finish();
    },true);
    window.addEventListener('resize',()=>close());
    window.V25OverlayBack.register(popup,{layer:3,dismiss:()=>close(true)});
    function restore(){
      close();
      popup.setAttribute('aria-label',highlights()?'高亮顺序与数量':'背经顺序与数量');
      popup.querySelector('[data-value="recent"]').textContent=label('recent');
      let view;
      try{view=JSON.parse(localStorage.getItem(viewKey()));}catch{}
      set(view?.order==='walk'?'walk':'recent',limits.includes(view?.limit)?view.limit:0);
      draft={order:trigger.value,limit};mark();
    }
    return {close,restore,set,get limit(){return limit;},get open(){return !popup.hidden;}};
  }

  function mount({stage,paper,scripture,openPreview,closePreview,read,current,openSettings,highlights,onWriteEntry,noteLibrary,
      openHighlightSettings,
      addedMessage='已加入背经卡片 · 从「更多」查看'}){
    const print=strip(scripture),verified=new Set();
    window.V25MemorySync.connect(row=>{
      const id=row.code+'.'+row.ref;
      if(verified.has(id))return true;
      if(selection(scripture,[row])?.id!==id)return false;
      verified.add(id);return true;
    });
    const more=document.createElement('dialog'),dialog=document.createElement('dialog'),back=document.createElement('button');
    more.id='memory-more';more.setAttribute('aria-label','更多');
    const cardsIcon=icon('M6 3h12M4 6h16M2 9h20v12H2zM9 9v7l3-2 3 2V9');
    more.innerHTML='<button aria-controls="memory-deck">'+cardsIcon+'背经卡片<span aria-hidden="true">›</span></button>';
    dialog.id='memory-deck';dialog.className='mw';dialog.setAttribute('aria-label','背经卡片');
    dialog.innerHTML=[
      '<div class="mc-shell">',
        '<div class="mc-top"><h2>背经卡片</h2><div class="mw-scope"></div>',
          '<button data-pick-current aria-pressed="false" hidden>选中本张</button>',
          '<button data-total title="选择顺序和数量"></button>',
          '<button data-mw-counter aria-live="polite" title="选择顺序和数量" hidden></button>',
          '<button data-batch-add title="批量新增" aria-label="批量新增" aria-haspopup="dialog">'+icon('M12 5v14M5 12h14')+'批量</button>',
          '<button data-deck-settings title="背经设置" aria-label="背经设置" aria-haspopup="dialog">'+
            icon('M10 2h4l.6 2.6 2.3 1.3 2.6-.8 2 3.5-2 1.9v3l2 1.9-2 3.5-2.6-.8-2.3 1.3L14 22h-4l-.6-2.6-2.3-1.3-2.6.8-2-3.5 2-1.9v-3l-2-1.9 2-3.5 2.6.8 2.3-1.3zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0')+'</button>',
          '<button data-deck-multi hidden>多选</button>',
          '<button data-pick-all hidden>全选</button></div>',
        '<div class="mw-browse">',
          '<div class="mc-list" role="list" aria-label="背经卡片列表"></div>',
          '<div class="mw-choices" hidden></div>',
        '</div>',
        '<div class="mc-study" aria-label="背经卡片" role="group" hidden></div>',
        '<dialog data-deck-preferences aria-labelledby="mw-preferences-title">',
          '<header><h3 id="mw-preferences-title">背经设置</h3><button data-deck-done>完成</button></header>',
          ...[['list','列表'],['card','卡片']].map(([mode,label])=>
            '<div data-font-mode="'+mode+'" role="group" aria-label="'+label+'字号">'+
              '<span>'+label+'字号</span><button data-memory-font="smaller" aria-label="减小'+label+'字号">A−</button>'+
              '<output role="status" aria-live="polite"></output><button data-memory-font="larger" aria-label="增大'+label+'字号">A+</button></div>'),
        '</dialog>',
        '<nav class="mw-nav" aria-label="背经工具栏">',
          '<button data-cards>'+cardsIcon+'卡片</button>',
          '<button data-list hidden>'+icon('M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11')+'列表</button>',
          '<button data-order aria-expanded="false" aria-haspopup="menu" aria-controls="mw-options">'+icon('M5 6h15M5 12h10M5 18h5M17 16l3 3 3-3M20 11v8')+'<span>最新</span></button>',
          '<button data-edit disabled>'+icon('M15 5l4 4M4 20l4.5-1L21 6.5a1.4 1.4 0 0 0 0-2L19.5 3a1.4 1.4 0 0 0-2 0L5 15.5 4 20Z')+'编辑</button>',
          '<button data-related disabled aria-expanded="false" aria-haspopup="menu" aria-controls="mw-related">'+
            icon('M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2')+'<span>相关</span></button>',
          '<button data-copy title="复制经文" disabled>'+icon('M8 6V3h12v13h-3M4 7h12v14H4z')+'复制</button>',
          '<button data-float title="在小窗打开" disabled>'+floatIcon+'小窗</button>',
          '<button data-more aria-haspopup="menu" aria-controls="mw-more" aria-expanded="false">'+icon('M5 12h.2m6.7 0h.2m6.7 0h.2')+'更多</button></nav>',
        '<div class="mw-related" id="mw-related" hidden role="menu" aria-label="相关">',
          '<button role="menuitem" data-go-reader>'+icon('M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14')+'去读经</button>',
          '<button role="menuitem" data-write-note>'+icon('M17 14v6H4V5h8M10 15l1-4 8-8 3 3-8 8z')+'记笔记</button>',
          '<button role="menuitem" data-related-notes disabled>'+icon('M5 3h14v18H5zM3 8h4M3 13h4M3 18h4M10 8h6M10 12h6M10 16h3')+
            '<span>看已有笔记<span aria-live="polite"></span></span></button></div>',
        '<div class="mw-related-away" aria-hidden="true"></div>',
        '<div class="mw-more" id="mw-more" hidden role="menu" aria-label="背经更多选项">',
          '<button role="menuitem" data-settings>全局设置</button>',
          '<button role="menuitem" data-close-deck>返回读经</button></div>',
        '<div class="mw-manage" hidden role="group" aria-label="管理背经卡片">',
          '<button data-cancel-manage>取消</button><span data-picked aria-live="polite"></span>',
          '<button data-pin>置顶</button><button data-delete>删除</button><button data-save-range hidden disabled>保存</button></div>',
        '<dialog id="mw-confirm" aria-labelledby="mw-question" aria-describedby="mw-details">',
          '<h3 id="mw-question"></h3><p id="mw-details"></p>',
          '<div><button data-cancel-delete>取消</button><button data-confirm-delete>确认删除</button></div></dialog>',
        '<dialog id="mw-discard" aria-labelledby="mw-discard-title" aria-describedby="mw-discard-info">',
          '<h3 id="mw-discard-title">放弃修改？</h3><p id="mw-discard-info">经文范围已更改，放弃后将保留原卡片。</p>',
          '<div><button data-keep-editing>继续编辑</button><button data-discard>放弃修改</button></div></dialog>',
        '<div class="mc-toast" role="status" hidden><span></span><button data-undo>撤销</button></div>',
      '</div>'
    ].join('');
    back.id='memory-return';back.hidden=true;back.textContent='‹ 返回背经';
    document.body.append(more,dialog,back);
    const $=s=>dialog.querySelector(s),shell=$('.mc-shell'),list=$('.mc-list'),stageCards=$('.mc-study');
    const order=$('[data-order]'),toast=$('.mc-toast'),filters=menu(shell,()=>deal(studying()),nextGroup,showTools);
    const nav=$('.mw-nav'),extra=$('.mw-more'),moreButton=$('[data-more]'),small=$('[data-float]'),copyButton=$('[data-copy]');
    const related=$('.mw-related'),relatedButton=$('[data-related]'),existing=$('[data-related-notes]');
    const manage=$('.mw-manage'),confirmBox=$('#mw-confirm'),picked=new Set();
    const edit=$('[data-edit]'),discard=$('#mw-discard'),saveRange=$('[data-save-range]');
    const editor=window.V25MemoryRange.mount(dialog,scripture,message=>notice(message,null,2300),savedRange);
    const deckMore=document.documentElement.hasAttribute('data-deck-more');
    const switcher=!!highlights&&!deckMore;
    $('[data-write-note]').hidden=!onWriteEntry;
    // Two sources share the list, print rail, toolbar and Back layers. Only
    // the deck is a writable card journal. Highlights expose chapter runs.
    let marked=false;
    const unit=()=>marked?' 组':' 张';
    const source=()=>marked?'highlights':'deck';
    // The reader can register this capability after the deck has mounted.
    const markerSettings=()=>openHighlightSettings??window.V25ReadingMode?.openMarkerSettings;
    function useSource(name){
      listTop=0;
      if(name===source())return;
      marked=name==='highlights';
      const title=marked?'高亮管理':'背经卡片',label=marked?'高亮':'背经';
      dialog.toggleAttribute('data-highlights',marked);
      dialog.setAttribute('aria-label',title);
      $('.mc-top h2').textContent=title;
      settings.title=label+'设置';
      settings.setAttribute('aria-label',settings.title);
      settings.hidden=marked&&!markerSettings();
      list.setAttribute('aria-label',marked?'高亮列表':'背经卡片列表');
      stageCards.setAttribute('aria-label',title);
      nav.setAttribute('aria-label',label+'工具栏');
      extra.setAttribute('aria-label',label+'更多选项');
      manage.setAttribute('aria-label',marked?'管理高亮':'管理背经卡片');
      $('[data-cards]').lastChild.textContent=marked?'展开':'卡片';
      edit.lastChild.textContent=marked?'管理':'编辑';
      $('[data-pin]').hidden=marked;
      $('[data-delete]').textContent=marked?'取消高亮':'删除';
      $('[data-confirm-delete]').textContent=marked?'确认取消高亮':'确认删除';
    }
    let deck=[],total=0,at=0,session=null,anchor=null,resume=null,listReturn=null,undo=null,timer,selected=null;
    // A fresh entry from More starts a new batch, unlike a quick return or
    // restoring an Android destination.
    let batchStart=0,bookScope='all',editingList=false,multi=false;
    const bar=$('.mw-scope'),panel=$('.mw-choices');
    const books=window.V25BookFilter.mount({
      bar,panel,parent:dialog,
      onToggle(open){
        shell.toggleAttribute('data-choosing',open);
        list.inert=open;
        if(open){finishFlight();hideExtra();notice();cancelHold();}
        if(studying())list.parentElement.hidden=!open;
        showTools();
      },
      onChange(next){
        bookScope=next;
        deal(studying()||(!deck.length&&preferCards()),false,(active()?.card||selected)?.id);
      }
    });
    shell.addEventListener('click',e=>{
      if(books.open&&!bar.contains(e.target)&&!e.target.closest('.v25-book-grid'))books.close();
    },true);
    const studying=()=>dialog.open&&!stageCards.hidden&&!stageCards.inert;
    const managing=()=>!manage.hidden;
    const settings=$('[data-deck-settings]'),textSize=$('[data-deck-preferences]');
    const sizeGroups=textSize.querySelectorAll('[data-font-mode]');
    const sizeKey=()=> 'paper:v25:memory-font:1:'+scope();
    const sizes={list:16,card:18};
    function restoreSize(){
      let data;
      try{data=JSON.parse(localStorage.getItem(sizeKey()));}catch{}
      const valid=n=>Number.isInteger(n)&&n>=12&&n<=36&&!(n%2);
      sizes.list=valid(data?.list)?data.list:16;
      sizes.card=valid(data?.card)?data.card:18;
    }
    function updateSize(){
      if(marked)return;
      dialog.style.setProperty('--mw-list-size',sizes.list+'px');
      for(const group of sizeGroups){
        const size=sizes[group.dataset.fontMode];
        group.querySelector('[data-memory-font=smaller]').disabled=size===12;
        group.querySelector('[data-memory-font=larger]').disabled=size===36;
        group.querySelector('output').value=String(size);
      }
    }
    function resizeText(key,delta){
      if(!textSize.open||session!==scope()||marked)return;
      const cards=studying();
      const size=clamp(sizes[key]+delta,12,36);
      if(sizes[key]===size)return;
      const top=list.getBoundingClientRect().top;
      const item=!cards&&key==='list'&&Array.from(list.children).find(row=>row.getBoundingClientRect().bottom>top);
      const before=item?.getBoundingClientRect?.();
      sizes[key]=size;updateSize();
      if(cards&&key==='card'){
        for(const sheet of slides)if(sheet.height)align(sheet);
      }else if(before){
        const now=item.getBoundingClientRect();
        list.scrollTop+=now.top-top-(before.top-top)*now.height/before.height;
      }
      try{localStorage.setItem(sizeKey(),JSON.stringify(sizes));}
      catch{notice('字号已调整，本机未能保存');}
      handoff?.changed();
    }
    for(const group of sizeGroups){
      group.querySelector('[data-memory-font=smaller]').onclick=()=>resizeText(group.dataset.fontMode,-2);
      group.querySelector('[data-memory-font=larger]').onclick=()=>resizeText(group.dataset.fontMode,2);
    }
    settings.onclick=()=>{
      if(!dialog.open||session!==scope()||managing()||motion||drag)return;
      finishFlight();filters.close();books.close();hideExtra();showTools();
      if(marked)return markerSettings()?.();
      textSize.showModal();
    };
    $('[data-deck-done]').onclick=()=>textSize.close();
    textSize.onclose=showTools;
    textSize.onclick=e=>{
      if(e.target!==textSize)return;
      const r=textSize.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)textSize.close();
    };
    const position=loc=>[loc.bookCode,parseInt(loc.ref,10),loc.page].join('|');
    // A single, page-bound shortcut for both reading surfaces. Never persist
    // a note query or reopen a stale session after moving to another chapter.
    let resumeNotes=null,directReturn=false;
    const forget=()=>{back.hidden=true;anchor=null;resumeNotes=null;directReturn=false;};
    function offerReturn(loc=current(),resume=null,direct=false){
      forget();
      if(!resume&&(session!==scope()||!deck.length))return;
      resumeNotes=resume;directReturn=direct;
      back.textContent=resume?'‹ 返回笔记':marked?'‹ 返回高亮':'‹ 返回背经';
      anchor=position(loc);back.hidden=false;
    }
    more.addEventListener('click',e=>{if(e.target.closest('[aria-controls=note-library]'))forget();});
    function notice(message='',card=null,delay=3500){
      clearTimeout(timer);undo=card;toast.hidden=!message;
      toast.firstChild.textContent=message;$('[data-undo]').hidden=!card;
      if(message)timer=setTimeout(()=>notice(),delay);
    }
    function add(locs,tell){
      const card=selection(scripture,locs);if(!card)return false;
      try{
        const rows=records(),{code,ref}=card;
        if(rows.some(r=>r.code===code&&r.ref===ref)){tell('已在背经卡片中');return true;}
        save([{code,ref,count:0},...rows]);
        // A preview may add a card while the round is limited. Reuse the
        // same projection as a sync; a closed deck rechecks on quick return.
        if(dialog.open&&!marked)reconcileDeck();
      }catch{tell('未能保存背经卡片，请检查本机存储');return false;}
      tell(addedMessage);return true;
    }
    function hideExtra(restore=false){
      hideRelated();
      extra.hidden=true;moreButton.setAttribute('aria-expanded','false');
      if(restore)focus(moreButton);
    }
    // As in the reader, input prolongs an already visible toolbar. Only
    // explicit taps, keyboard access and desktop bottom hover can reveal it.
    let hideTimer,pressed=null,keyboard=false;
    function scheduleHide(delay=5000){
      clearTimeout(hideTimer);
      if(!dialog.open||!dialog.hasAttribute('data-tools')||studying()&&managing())return;
      hideTimer=setTimeout(()=>{
        if(!dialog.open)return;
        const focused=keyboard&&(nav.contains(document.activeElement)||manage.contains(document.activeElement)||$('.mc-top').contains(document.activeElement));
        if(pressed!==null||focused||filters.open||books.open||!extra.hidden||!related.hidden||confirmBox.open||
           dialog.querySelector('.compare-slip:not([data-local-pin])')||document.querySelector('dialog[open]:not(#memory-deck)')){
          scheduleHide(1000);return;
        }
        dialog.removeAttribute('data-tools');
        nav.inert=manage.inert=true;
      },delay);
    }
    function showTools(){
      if(!dialog.open)return;
      dialog.setAttribute('data-tools','');
      nav.inert=manage.inert=false;
      scheduleHide();
    }
    dialog.addEventListener('pointerdown',e=>{
      keyboard=false;
      if(e.isPrimary)pressed=e.pointerId;
      scheduleHide();
    },true);
    function release(e){
      if(pressed===null||e.type!=='blur'&&pressed!==e.pointerId)return;
      pressed=null;scheduleHide();
    }
    window.addEventListener('blur',release);
    for(const type of ['pointerup','pointercancel'])window.addEventListener(type,release,true);
    dialog.addEventListener('keydown',e=>{
      keyboard=true;
      if(e.key==='Tab'&&!confirmBox.open&&shell.contains(e.target))showTools();
      else scheduleHide();
    },true);
    dialog.addEventListener('scroll',()=>scheduleHide(),{capture:true,passive:true});
    dialog.addEventListener('wheel',()=>scheduleHide(),{passive:true});
    const edgeMouse=matchMedia('(min-width:800px) and (any-hover:hover) and (any-pointer:fine)');
    shell.addEventListener('pointermove',e=>{
      if(e.pointerType!=='mouse'||e.buttons||!edgeMouse.matches)return;
      if(e.clientY>=innerHeight-8&&!motion&&!drag&&!confirmBox.open)showTools();
      else if(nav.contains(e.target)||manage.contains(e.target))scheduleHide();
    },{passive:true});
    window.addEventListener('resize',()=>hideExtra());
    moreButton.onclick=()=>{
      filters.close();
      if(!extra.hidden)return hideExtra(true);
      extra.hidden=false;moreButton.setAttribute('aria-expanded','true');
      const b=moreButton.getBoundingClientRect(),box=shell.getBoundingClientRect();
      extra.style.right=Math.max(10,box.right-b.right)+'px';
      focus(extra.querySelector('button:not([hidden]):not(:disabled)'));
    };
    shell.addEventListener('pointerdown',e=>{
      if(!extra.hidden&&!extra.contains(e.target)&&!moreButton.contains(e.target))hideExtra();
    },true);
    window.V25OverlayBack.register(extra,{layer:4,dismiss:()=>hideExtra(true)});
    $('[data-settings]').onclick=()=>{hideExtra();openSettings();};
    function counter(){
      handoff?.changed();
      const library='共 '+total+unit(),progress=(at+1)+' / '+deck.length;
      const random=order.value==='walk',mode=random?'随机':marked?'经文':'最新';
      const limited=total>0&&(filters.limit>0||deck.length!==total);
      if(batchStart){
        const range=deck.length===1?String(batchStart+1):(batchStart+1)+'–'+(batchStart+deck.length);
        const group=library+' · 第 '+range+unit();
        $('[data-total]').textContent=group;
        $('[data-mw-counter]').textContent=group+' · '+progress;
        return;
      }
      const prefix=library+' · '+mode+' ';
      $('[data-total]').textContent=limited?prefix+deck.length+unit():library+(random?' · 随机':'');
      $('[data-mw-counter]').textContent=limited?prefix+progress:progress;
    }
    let listed=null,parked=null;
    // Re-entering from More starts a fresh round, not a fresh preference.
    // Keep highlights separate. Empty filters must not erase the last mode.
    const modeKey=()=> 'paper:v25:layout:1:'+source()+':'+scope();
    function preferCards(){
      try{return localStorage.getItem(modeKey())==='card';}catch{return false;}
    }
    function mode(cards,keepList=false,folding=false){
      if(!editingList&&deck.length&&dialog.open&&session===scope()&&cards!==preferCards()){
        try{localStorage.setItem(modeKey(),cards?'card':'list');}catch{}
      }
      books.close();filters.close();notice();cancelHold();leaveManage();
      updateSize();
      // Keep the real scrollers attached through the return trip. Moving
      // them into a duplicate rail would lay out three chapters all over again.
      if(folding){slides=[];stageCards.inert=true;}
      else if(cards&&keepList&&parked?.card===deck[at]){
        // A prepared sheet is the actual scroll surface, not a thumbnail.
        // Never reuse one across a new draw or a library identity change.
        stageCards.inert=false;stageCards.style.removeProperty('visibility');
        place(parked,0);slides=[parked];parked=null;
      }
      else clearSlides();
      if(!keepList){listed=null;list.replaceChildren();}
      dialog.toggleAttribute('data-study-mode',cards);
      hideExtra();showTools();
      $('.mw-browse').hidden=list.hidden=cards&&!keepList;
      $('[data-total]').hidden=cards;
      $('[data-cards]').hidden=cards;
      stageCards.hidden=!cards&&!folding;
      $('[data-list]').hidden=$('[data-mw-counter]').hidden=!cards;
      $('[data-cards]').disabled=true;
      edit.disabled=small.disabled=relatedButton.disabled=copyButton.disabled=!cards;
      counter();window.V25OverlayBack.sync();
    }
    const pinIcon=icon('M8 3h8l-1 6 4 5H5l4-5zM12 14v7');
    const rowAt=i=>list.children[i]?.firstChild;
    function markRows(){
      handoff?.changed();
      if(listed===deck)for(const entry of list.children){
        const item=entry.firstChild;
        if(!item?.matches('.mc-item'))continue;
        const card=deck[+item.dataset.index];
        const pressed=String(managing()?picked.has(card.id):selected===card);
        if(item.getAttribute('aria-pressed')!==pressed)item.setAttribute('aria-pressed',pressed);
      }
      $('[data-cards]').disabled=managing()||!deck.length;
      edit.disabled=small.disabled=relatedButton.disabled=copyButton.disabled=managing()||(!studying()&&!selected);
    }
    // Select on the first click without waiting. A second tap on the same
    // row opens that specific card, even on touch browsers without dblclick.
    let lastTap=null;
    function choose(index,e){
      const previous=lastTap;
      lastTap=null;
      if(!managing()&&e.detail>0){
        const type=e.pointerType||'mouse';
        if(previous?.item===e.currentTarget&&previous.type===type&&
           (e.detail===2||e.timeStamp-previous.time<=350)&&
           Math.hypot(e.clientX-previous.x,e.clientY-previous.y)<=(type==='mouse'?12:30)){
          expand(index);return;
        }
        lastTap={item:e.currentTarget,type,time:e.timeStamp,x:e.clientX,y:e.clientY};
      }
      const card=deck[index],wasVisible=dialog.hasAttribute('data-tools');
      showTools();
      if(managing()){
        if(picked.has(card.id))picked.delete(card.id);else picked.add(card.id);
        if(!picked.size)leaveManage();else manageInfo();
      }else{
        selected=selected===card&&wasVisible?null:card;
        at=selected?index:0;
        if(selected)prepareSelected(selected);
      }
      markRows();
      if(!wasVisible)rowAt(index)?.scrollIntoView({block:'nearest'});
    }
    function renderList(keep=false){
      listed=deck;list.replaceChildren();
      if(!deck.length){
        if(marked){
          const empty=total?'本组已没有高亮':bookScope!=='all'?'这个范围还没有高亮':'还没有高亮';
          const hint=total?'点「换一组」重新抽取。':bookScope!=='all'?'清除书卷筛选即可查看全部。':'在书页或浮窗长按经文，点「高亮」保存。';
          list.innerHTML='<div class="mc-empty"><strong>'+empty+'</strong><p>'+hint+'</p></div>';
          return;
        }
        list.innerHTML=total?
          '<div class="mc-empty"><strong>本轮已没有卡片</strong><p>点「换一组」重新抽取，或选「不限」查看全部。</p></div>':
          bookScope!=='all'?
          '<div class="mc-empty"><strong>这个范围还没有卡片</strong><p>清除书卷筛选即可查看所有背经卡片。</p></div>':
          '<div class="mc-empty"><strong>还没有背经卡片</strong><p>在书页或浮窗长按经文，点「背经」加入。<br>每张可选同一章内连续的 1 至 5 节。</p></div>';
        return;
      }
      const fragment=document.createDocumentFragment();
      for(const [index,card] of deck.entries()){
        const entry=document.createElement('div'),item=document.createElement('button');
        entry.setAttribute('role','listitem');item.className='mc-item';item.dataset.index=index;
        item.innerHTML='<span class="mc-caption"><strong></strong></span><span class="mc-mini"></span>';
        const label=item.querySelector('strong');
        label.textContent=card.label;
        if(card.pinned){
          item.setAttribute('data-pinned','');label.insertAdjacentHTML('beforeend',pinIcon);
        }
        const verse=marked?card.rows.map(r=>r.text).join(''):scripture.quote(card.rows,{bodyOnly:true});
        item.querySelector('.mc-mini').textContent=verse;
        item.setAttribute('aria-label',card.label+'，'+(card.pinned?'已置顶，':'')+verse);
        item.onclick=e=>choose(index,e);
        const corner=document.createElement('button');
        corner.type='button';corner.dataset.expand='';corner.className='mw-corner';
        corner.setAttribute('aria-label','展开'+card.label);corner.title=marked?'展开高亮':'展开卡片';
        corner.innerHTML=icon('M14 4h6v6m0-6-6.5 6.5M10 20H4v-6m0 6 6.5-6.5');
        corner.onclick=()=>expand(index);
        entry.append(item,corner);fragment.append(entry);
      }
      list.append(fragment);positionList(keep);
    }
    function positionList(keep){
      markRows();
      if(keep){
        list.scrollTop=listTop;
        const item=rowAt(at);item.scrollIntoView({block:'nearest'});focus(item);
      }else list.scrollTop=0;
    }
    function showList(keep=false,folding=false){
      // The displayed draw is replaced by edits, sync or filters. Reuse
      // rows only for the same draw, including a turn to a different card.
      const reuse=keep&&listed===deck&&deck.length===list.childElementCount;
      mode(false,reuse,folding);selected=keep?deck[at]:null;
      if(reuse)positionList(keep);else renderList(keep);
    }
    function readDeck(rows=marked?highlights().savedRows():records()){
      // Scope the projection, never the journal passed to save(). This also
      // keeps random draws, batch counts and post-sync refreshes in scope.
      const visible=bookScope==='all'?rows:rows.filter(r=>window.V25BookFilter.matches(bookScope,r.code));
      // The ink projection already carries every verse in each run; never
      // pass it through the card validator (whose five-verse limit stays).
      if(marked)return visible;
      return visible.map(r=>{
        const c=selection(scripture,[r]);if(!c)throw Error('Unknown citation');
        // Legacy counts stay in storage. Until statistics resume, give every
        // card the same weight in the shared walk sampler.
        return {...c,count:0,pinned:r.pinned===true};
      });
    }
    // Old highlight cursors point at individual verses. When ink merges or
    // splits, follow the group's first verse, never an unrelated neighbour.
    function lookup(all){
      const byId=new Map(all.map(c=>[c.id,c]));
      if(marked)for(const c of all)for(const row of c.rows)byId.set(row.id,c);
      return id=>byId.get(id)??(marked&&typeof id==='string'?byId.get(id.replace(/[-–]\d{1,3}$/,'')):undefined);
    }
    function restoreDraw(ids,find){
      // Several entries in the old draw may now belong to a single run.
      return [...new Set(ids.map(find).filter(Boolean))];
    }
    // Page the newest-first records before sorting pins within a batch.
    // Pinning must not pull a card out of a later batch or repeat it.
    function project(all,fresh=false,find=null){
      if(order.value!=='walk'){
        // A deletion or sync may have removed the entire last batch.
        if(batchStart>=all.length)batchStart=0;
        const shown=filters.limit?all.slice(batchStart,batchStart+filters.limit):all;
        return marked?shown:shown.sort((a,b)=>Number(b.pinned)-Number(a.pinned));
      }
      if(fresh||!total)return marked?
        walk(all.map(row=>({row,count:0})),filters.limit).map(item=>item.row):walk(all,filters.limit);
      // Sync, pin and deletion update this draw, never reshuffle it.
      return restoreDraw(deck.map(c=>c.id),find||lookup(all));
    }
    function deal(cards=false,advance=false,keepId){
      at=0;selected=null;
      try{
        const all=readDeck();
        batchStart=advance&&order.value==='recent'?batchStart+filters.limit:0;
        deck=project(all,true);total=all.length;
      }catch{deck=[];total=0;batchStart=0;showList();notice(marked?'无法读取高亮':'无法读取本机背经卡片');return;}
      const kept=keepId?deck.findIndex(c=>c.id===keepId):-1;
      if(cards&&deck.length)return openCard(Math.max(0,kept));
      if(kept>=0){at=kept;listTop=0;}
      showList(kept>=0);
    }

    const multiButton=$('[data-deck-multi]'),pickCurrent=$('[data-pick-current]'),pickAll=$('[data-pick-all]');
    function manageInfo(){
      $('[data-picked]').textContent='已选 '+picked.size+unit();
      $('[data-pin]').textContent=picked.size&&deck.every(c=>!picked.has(c.id)||c.pinned)?'取消置顶':'置顶';
      if(multi){
        const chosen=picked.has(deck[at].id);
        pickCurrent.setAttribute('aria-pressed',String(chosen));
        pickCurrent.textContent=chosen?'✓ 已选':marked?'选中本组':'选中本张';
        pickAll.textContent=picked.size===deck.length?'取消全选':'全选';
        $('[data-delete]').disabled=$('[data-pin]').disabled=!picked.size;
      }
      markRows();
    }
    function selectCards(){
      if(!managing()||!studying()||editingList||motion||drag)return;
      if(editor.dirty)return notice('请先保存或取消经文范围的修改');
      editor.stop();saveRange.hidden=multiButton.hidden=true;
      multi=true;dialog.setAttribute('data-card-multi','');
      pickCurrent.hidden=pickAll.hidden=false;
      manageInfo();focus(pickCurrent);
    }
    multiButton.onclick=selectCards;
    pickCurrent.onclick=()=>{
      if(!multi||motion||drag)return;
      const id=deck[at].id;
      if(picked.has(id))picked.delete(id);else picked.add(id);
      manageInfo();
    };
    pickAll.onclick=()=>{
      if(!multi||motion||drag)return;
      if(picked.size===deck.length)picked.clear();else for(const card of deck)picked.add(card.id);
      manageInfo();
    };
    function savedRange(next){
      if(marked)return;
      const fromList=editingList;
      leaveManage();
      if(order.value==='walk'){
        // Replace just the edited card in this draw; don't reshuffle the others.
        listed=null;
        deck[at]={...next,count:0,pinned:false};
      }else{
        batchStart=0;
        const all=readDeck(records());
        deck=project(all);total=all.length;
        at=Math.max(0,deck.findIndex(c=>c.id===next.id));
      }
      if(fromList)showList(true);else openCard(at);
      notice('已保存 · '+next.label);
    }
    function leaveManage(){
      if(confirmBox.open)confirmBox.close();
      if(!managing())return;
      if(discard.open)discard.close();
      editor.stop();
      editingList=multi=false;dialog.removeAttribute('data-card-multi');
      saveRange.hidden=multiButton.hidden=pickCurrent.hidden=pickAll.hidden=true;
      $('[data-delete]').disabled=$('[data-pin]').disabled=false;
      $('[data-total]').disabled=$('[data-mw-counter]').disabled=false;
      bar.inert=false;picked.clear();manage.hidden=true;nav.hidden=false;
      dialog.removeAttribute('data-managing');
      showTools();markRows();primeTurns();
    }
    function startManage(card,choose=false){
      if(!card||managing()||motion||!dialog.open)return;
      books.close();bar.inert=true;filters.close();hideExtra();notice();selected=null;
      picked.add(card.id);dialog.setAttribute('data-managing','');
      manage.hidden=false;nav.hidden=true;showTools();manageInfo();
      $('[data-total]').disabled=$('[data-mw-counter]').disabled=true;
      if(studying()){
        if(marked||choose)return selectCards();
        multiButton.hidden=editingList||deck.length<2;
        saveRange.hidden=false;
        editor.start(active());
      }
    }
    function finishEdit(){
      const fromList=editingList;
      leaveManage();
      if(fromList)showList(true);
      else if(studying())focus(active().scroll);
    }
    function cancelManage(){
      if(!editor.dirty)return finishEdit();
      discard.showModal();focus($('[data-keep-editing]'));
    }
    window.V25OverlayBack.register(manage,{layer:2,active:()=>dialog.open&&managing(),dismiss:cancelManage});
    $('[data-cancel-manage]').onclick=cancelManage;
    $('[data-keep-editing]').onclick=()=>discard.close();
    $('[data-discard]').onclick=finishEdit;
    // The real list and the visible sheets remain in place during the
    // handoff. Only a row caption, a text run and one shared line travel.
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let listTop=0,flight=null;
    const finishFlight=()=>flight?.finish();
    for(const event of ['resize','pagehide'])window.addEventListener(event,finishFlight);
    reduced.addEventListener('change',finishFlight);
    shell.addEventListener('pointerdown',e=>{
      if(!e.target.closest('[data-expand],[data-collapse],[data-list],[data-cards]'))finishFlight();
    },true);
    for(const event of ['keydown','wheel'])shell.addEventListener(event,finishFlight,true);
    const mix=(a,b,p)=>a+(b-a)*p;
    function curve(p,a,b){
      const f=clamp((p-a)/(b-a),0,1);return f*f*(3-2*f);
    }
    const travelFrames=[0,.06,.12,.18,.23,.29,.35,.42,.48,.54,.60,.65,.70,.76,.81,.84,.88,.935,1];
    function morph(sheet,item,rail,closing=false,progress=closing?1:0){
      const layer=document.createElement('div'),entry=item.parentElement;
      const edge=document.createElement('div'),desk=document.createElement('div');
      edge.className='mw-flight-edge';desk.className='mw-flight-desk';
      const browse=list.parentElement,head=$('.mc-top');
      const animations=[],covered=[],duration=closing?285:340;
      layer.dataset.mwFlight=closing?'close':'open';layer.inert=true;
      layer.setAttribute('aria-hidden','true');
      const turn=flight={sheet,finish(){
        if(flight!==turn)return;
        flight=null;
        for(const a of animations)a.cancel();
        for(const group of covered)group.classList.remove('mw-flight-covered');
        layer.remove();edge.remove();desk.remove();entry.style.removeProperty('opacity');
        delete rail.dataset.unfolding;
        if(closing){
          // Keep only the current chapter warm while its own list is open.
          // Re-parenting it, or hiding it with display:none, loses layout.
          rail.style.visibility='hidden';
          for(const child of [...rail.children])if(child!==sheet.node)child.remove();
          place(sheet,'parked');sheet.saved=null;parked=sheet;
        }else{
          rail.style.removeProperty('visibility');
          head.inert=browse.inert=false;
          browse.hidden=list.hidden=true;
          sheet.unfolded();
        }
      }};
      function play(node,frames){
        const a=node.animate(frames,{duration,direction:closing?'reverse':'normal',fill:'both'});
        const skip=closing?1-progress:progress;
        if(skip>0)a.currentTime=duration*skip;
        animations.push(a);return a;
      }
      function start(){
        if(flight!==turn)return;
        if(!sheet.height||!dialog.open||!item.isConnected){turn.finish();return;}
        // Read geometry once. Build a detached, immutable copy of just the
        // visible ink, not a new DOM animation and style flush per character.
        const box=sheet.node.getBoundingClientRect(),root=shell.getBoundingClientRect();
        const row=item.getBoundingClientRect(),area=list.getBoundingClientRect();
        const top=Math.max(area.top,row.top),bottom=Math.min(area.bottom,row.bottom,nav.getBoundingClientRect().top);
        if(bottom<=top||!box.width||!box.height){turn.finish();return;}
        const mini=item.querySelector('.mc-mini'),quote=mini.getBoundingClientRect();
        const scroll=sheet.scroll.getBoundingClientRect();
        const groups=[...sheet.scroll.querySelectorAll('g.mc-red,g.mc-ink')];
        const first=groups[0]?.getBoundingClientRect(),last=groups.at(-1)?.getBoundingClientRect();
        const onScreen=first&&first.top>=scroll.top&&first.bottom<=scroll.bottom;
        const text=mini.firstChild,range=document.createRange(),pairs=[];
        const normal=s=>s.replace(/[“”]/g,'"').replace(/：/g,':');
        let cursor=0;
        if(onScreen&&quote.top>=top-1)for(const glyph of groups[0].querySelectorAll('text[data-role=body]')){
          const ch=glyph.textContent;
          if(!ch.trim())continue;
          while(cursor<text.length&&!text.data[cursor].trim())cursor++;
          if(normal(ch)!==normal(text.data.slice(cursor,cursor+ch.length)))break;
          range.setStart(text,cursor);range.setEnd(text,cursor+ch.length);
          const from=range.getBoundingClientRect();
          if(!from.width||from.bottom>bottom||pairs.length&&from.top-pairs[0].from.top>6)break;
          const to=glyph.getBoundingClientRect();
          if(!to.width)break;
          pairs.push({glyph,from,to});cursor+=ch.length;
        }
        // The first carried baseline, not the centre of a multi-verse
        // passage, is the anchor for *all* printed lines. This keeps the
        // second line below the first even while the two layouts reflow.
        const cx=r=>r.left+r.width/2,cy=r=>r.top+r.height/2;
        const source=pairs.length?cy(pairs[0].from):(Math.max(top,quote.top)+Math.min(bottom,quote.bottom))/2;
        const dest=pairs.length?cy(pairs[0].to):onScreen?
          (first.top+Math.min(last.bottom,scroll.bottom))/2:cy(box);
        const frames=travelFrames.map(offset=>{
          const t=curve(offset,0,.82),rise=curve(offset,0,.23)*(1-curve(offset,.23,.65));
          const x=mix(row.left,box.left,t)-3*rise,y=mix(top,box.top,t)-5*rise;
          const w=mix(row.width,box.width,t)+6*rise,h=mix(bottom-top,box.height,t)+7*rise;
          const center=mix(source,dest,curve(offset,0,.88))-2*rise;
          const dx=x+w/2-box.left-box.width/2,dy=y+h/2-box.top-box.height/2;
          const sx=w/box.width,sy=h/box.height;
          const drift=3*rise+Math.max(0,x-row.left-9)*(1-curve(offset,.35,.68));
          return {offset,x,y,w,h,drift,t,center,dy,sx,sy,
            transform:'translate3d('+dx+'px,'+dy+'px,0) scale('+sx+','+sy+')'};
        });
        const caption=item.querySelector('.mc-caption'),corner=entry.querySelector('[data-expand] svg');
        const copyText=(n,b)=>{
          const copy=n.cloneNode(true);
          Object.assign(copy.style,{left:b.left-root.left+'px',top:b.top-root.top+'px',width:b.width+'px'});
          layer.append(copy);return copy;
        };
        const title=copyText(caption,caption.getBoundingClientRect()),tail=copyText(mini,quote);
        // A very long highlight may extend over several screens. Crop once,
        // locally, instead of interpolating a full-window mask every frame.
        if(quote.top<top||quote.bottom>bottom){
          tail.style.overflow='hidden';
          tail.style.height=Math.max(0,bottom-quote.top)+'px';
          if(quote.top<top)tail.style.clipPath='inset('+(top-quote.top)+'px 0 0)';
        }
        const ghost=document.createElement('span');ghost.className='mw-corner';
        if(corner&&!managing()&&row.bottom<=bottom+1){
          ghost.append(corner.cloneNode(true));layer.append(ghost);
        }
        // The short first line moves as ONE rigid typographic run, with
        // first-letter and advance anchors from the actual source and print.
        // Two static ink layers crossfade; no per-frame SVG raster edits.
        let line,pencil,ink,rest,labels,path;
        if(pairs.length){
          const print=getComputedStyle(pairs[0].glyph);
          const size=parseFloat(getComputedStyle(mini).fontSize)/100;
          const original=getComputedStyle(mini).color,red=print.fill;
          const stroke=marked?0:parseFloat(print.strokeWidth)||0;
          const paper=(name,parent,color=red,weight=stroke)=>{
            const node=document.createElement('div');
            node.className='mw-flight-'+name;
            const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
            svg.setAttribute('fill',color);svg.setAttribute('stroke',color);
            svg.setAttribute('stroke-width',weight);
            node.append(svg);parent.append(node);return node;
          };
          const letter=(node,glyph,x=root.x,y=root.y)=>{
            const m=glyph.getScreenCTM(),svg=node.firstChild;
            const copy=document.createElementNS(svg.namespaceURI,'text');
            copy.textContent=glyph.textContent;
            for(const key of ['font-family','font-size','font-weight','visibility'])
              if(glyph.hasAttribute(key))copy.setAttribute(key,glyph.getAttribute(key));
            copy.setAttribute('transform','matrix('+[m.a,0,0,m.d,m.e-x,m.f-y].join(' ')+')');
            svg.append(copy);return copy;
          };
          const a=pairs[0],b=pairs.at(-1);
          const x0=cx(a.from),x1=cx(a.to);
          const scale=size/a.glyph.getScreenCTM().d;
          const width=cx(b.to)-x1;
          const advance=width>0?clamp((cx(b.from)-x0)/width,.9*scale,1.12*scale):scale;
          line=document.createElement('div');line.className='mw-flight-line';layer.append(line);
          pencil=paper('pencil',line,original,0);ink=paper('ink',line);
          for(const {glyph} of pairs){
            const copy=letter(pencil,glyph,x1,dest);
            ink.firstChild.append(copy.cloneNode(true));copy.dataset.carry='';
          }
          path=frames.map(({offset,drift,center})=>{
            // Keep the shared text and the tail on one baseline and advance
            // until the tail is gone, even on a wide list with a short card.
            const k=curve(offset,.35,.81);
            const x=mix(x0,x1,k)+drift-root.left,y=center-root.top;
            return {offset,transform:'translate3d('+x+'px,'+y+'px,0) scale('+
              mix(advance,1,k)+','+mix(scale,1,k)+')'};
          });
          range.setStart(tail.firstChild,0);range.setEnd(tail.firstChild,cursor);
          const gap=document.createElement('span');gap.style.visibility='hidden';range.surroundContents(gap);

          // Keep the verse number behind the first word until it clears
          // the indent. Never replicate offscreen lines of a long passage.
          rest=paper('rest',layer);labels=paper('labels',layer);
          const carried=new Set(pairs.map(p=>p.glyph));
          for(const group of groups){
            const bounds=group.getBoundingClientRect();
            if(bounds.top>=scroll.bottom)break;
            if(bounds.top<scroll.top||bounds.bottom>scroll.bottom)continue;
            covered.push(group);
            for(const glyph of group.querySelectorAll('text')){
              if(carried.has(glyph))continue;
              // If the narrower source wrapped early, its continuation
              // belongs at the printed offset, not on top of a moving word.
              letter(group!==groups[0]&&glyph.dataset.role==='body'?rest:labels,glyph);
            }
            if(marked)break;
          }
        }

        // From here to the end of the flight everything is transform/opacity.
        // The real sheet provides the rounded clip. Counter-scale its text
        // only during the reveal, not a giant, squashed bitmap at take-off.
        Object.assign(edge.style,{left:box.left-root.x+'px',top:box.top-root.y+'px',
          width:box.width+'px',height:box.height+'px'});
        shell.prepend(desk);shell.append(edge,layer);
        for(const group of covered)group.classList.add('mw-flight-covered');
        entry.style.opacity='0';rail.dataset.unfolding='';rail.style.removeProperty('visibility');
        const fade=(node,a,b,end=1)=>play(node,frames.map(({offset})=>({offset,opacity:end*curve(offset,a,b)})));
        const lift=(node,a,b)=>play(node,frames.map(({offset,drift,center})=>({
          offset,transform:'translate3d('+drift+'px,'+(center-source)+'px,0)',opacity:1-curve(offset,a,b)
        })));
        lift(title,.14,.35);lift(tail,.18,line ? .35 : .60);
        if(ghost.parentNode)play(ghost,frames.map(({offset,x,y,w,h,t})=>({offset,opacity:1-curve(offset,.42,.78),
          transform:'translate('+(x+w-root.x-43)+'px,'+(y+h-root.y-43)+'px) rotate('+80*t+'deg)'})));
        if(line){
          play(line,path);fade(ink,.08,.54);fade(pencil,.58,.35);
          const reveal=(node,a,b)=>play(node,frames.map(({offset,center})=>({
            offset,opacity:curve(offset,a,b),transform:'translateY('+(center-dest)+'px)'
          })));
          const tall=Math.min(last.bottom,scroll.bottom)-first.top>box.height*.5;
          if(tall)reveal(rest,.54,.72);else reveal(rest,.38,.58);
          reveal(labels,.81,.935);
        }
        const dim=frames.map(({offset})=>({offset,opacity:1-curve(offset,.08,.79)}));
        play(browse,dim);
        if(!closing)play(desk,dim);
        else fade(desk,.08,.79);
        play(edge,frames.map(({offset,transform,t})=>({offset,transform,opacity:1-.65*t})));
        for(const side of rail.children)if(side!==sheet.node)fade(side,.7,1,+side.style.opacity);
        const inset=scroll.top+scroll.height/2-box.top-box.height/2;
        play(sheet.scroll,frames.map(({offset,center,dy,sx,sy})=>{
          const y=(center-dest-dy+inset*(1-sy))/Math.max(.8,sy);
          const opacity=line?curve(offset,.60,.935):curve(offset,.44,.74);
          return {offset,opacity,transform:'translateY('+y+'px) scale('+
            (1/sx)+','+1/Math.max(.8,sy)+')'};
        }));
        fade(sheet.node.querySelector('.mw-foot'),.72,.99);
        fade(sheet.node.querySelector('.mw-corner'),.72,.99);
        const master=turn.master=play(sheet.node,frames.map(({offset,transform})=>({offset,transform})));
        master.onfinish=master.oncancel=turn.finish;
      }
      // On a cold tap, lift the actual row immediately while its chapter
      // loads. start() reads the current visual position of that same row;
      // a late response cannot restart a dismissed or replaced sheet.
      if(closing)start();
      else{
        rail.style.visibility='hidden';head.inert=browse.inert=true;
        if(!sheet.height&&!progress)animations.push(entry.animate([
          {transform:'translateY(0)'},{transform:'translateY(-7px)'}
        ],{duration:185,easing:'cubic-bezier(.2,.65,.32,1)',fill:'forwards'}));
        sheet.filled.then(start);
      }
    }
    function expand(index){
      if(studying()||managing()||!deck[index])return;
      lastTap=null;
      const progress=flight?.sheet.card===deck[index]?1-flight.master.currentTime/285:0;
      finishFlight();
      const item=rowAt(index),bounds=list.getBoundingClientRect(),from=item.getBoundingClientRect();
      if(from.bottom<=bounds.top||from.top>=Math.min(bounds.bottom,nav.getBoundingClientRect().top))
        item.scrollIntoView({block:'nearest',behavior:'instant'});
      listTop=list.scrollTop;
      const animate=!editingList&&!reduced.matches;
      openCard(index,false,animate);
      if(animate)morph(active(),item,stageCards,false,progress);
    }
    function collapse(){
      if(!studying()||managing())return;
      const sheet=active(),animate=sheet?.height&&!motion&&!drag&&!reduced.matches;
      const progress=flight?(flight.master?.currentTime||0)/340:1;
      finishFlight();
      const folding=animate&&progress>0;
      showList(true,folding);
      if(!folding)return;
      sheet.node.dataset.place='folding';
      morph(sheet,rowAt(at),stageCards,true,progress);
    }
    edit.onclick=()=>{
      if(managing()||motion||drag)return;
      if(marked)return startManage(studying()?active()?.card:selected);
      if(!studying()){
        if(!selected||deck[at]!==selected)return;
        // Expand the existing editor temporarily. It is not a mode change.
        editingList=true;
        expand(at);
      }
      startManage(active().card);
    };
    // Mutate only picked IDs in a fresh copy of all records, never save a
    // filtered round as the user's library. Commit before changing the UI.
    function updatePicked(remove){
      if(!managing()||!picked.size||session!==scope()||motion||drag)return;
      if(marked){
        if(!remove)return;
        const groups=deck.filter(c=>picked.has(c.id));
        leaveManage();
        let ok=false;
        try{ok=highlights().remove(groups.flatMap(c=>c.rows))?.durable;}catch{}
        reconcileDeck();
        notice(ok?'已取消 '+groups.length+' 组高亮':'未能完全取消高亮，请重新检查');
        return;
      }
      const oldStart=batchStart,fromList=editingList;
      const cards=studying(),current=deck[at],pin=deck.some(c=>picked.has(c.id)&&!c.pinned);
      let updated,remaining;
      try{
        const all=records(),chosen=r=>picked.has(r.code+'.'+r.ref);
        const targets=all.filter(chosen);
        if(targets.length!==picked.size)throw Error('Deck changed');
        if(!remove)for(const r of targets){
          if(pin)r.pinned=true;else delete r.pinned;
        }
        const rows=remove?all.filter(r=>!chosen(r)):all;
        const full=readDeck(rows);remaining=full.length;
        updated=project(full);
        save(rows);
      }catch{
        batchStart=oldStart;
        if(confirmBox.open)confirmBox.close();
        notice('未能保存，请刷新列表后重试');return;
      }
      const count=picked.size,oldTop=list.scrollTop;
      leaveManage();deck=updated;total=remaining;
      const i=deck.findIndex(c=>c.id===current.id);
      at=i<0?Math.min(at,deck.length-1):i;
      if(!deck.length){
        at=0;
        if(cards&&remaining)deal(true);else showList();
      }else if(fromList){
        showList(true);
      }else if(cards){
        if(!remove&&i>=0){
          active().card=deck[at];refreshSides();counter();focus(active().scroll);
        }else openCard(at);
      }else{
        showList();list.scrollTop=!remove&&pin&&order.value==='recent'?0:oldTop;
      }
      notice((remove?'已删除 ':pin?'已置顶 ':'已取消置顶 ')+count+' 张');
    }
    $('[data-pin]').onclick=()=>updatePicked(false);
    $('[data-delete]').onclick=()=>{
      if(!picked.size||!managing()||motion||drag)return;
      const one=picked.size===1?deck.find(c=>picked.has(c.id)):null;
      $('#mw-question').textContent=marked?'取消选中的 '+picked.size+' 组高亮？':
        one?'删除这张背经卡片？':'删除选中的 '+picked.size+' 张卡片？';
      $('#mw-details').textContent=(one?one.label+' · ':'')+(marked?'书页和浮窗中的高亮也将取消。':'删除后无法恢复。');
      confirmBox.showModal();focus($('[data-cancel-delete]'));
    };
    $('[data-cancel-delete]').onclick=()=>confirmBox.close();
    $('[data-confirm-delete]').onclick=()=>updatePicked(true);

    // Long-press is cancelled as soon as a reading/turning gesture starts.
    // The click synthesized on release must not deselect the first item.
    let hold=null,held=false;
    function cancelHold(){if(hold)clearTimeout(hold.timer);hold=null;}
    shell.addEventListener('pointerdown',e=>{
      cancelHold();
      if(!e.isPrimary||e.button!==0||!lastTap?.item.contains(e.target))lastTap=null;
      if(!e.isPrimary||e.button!==0)return;
      held=false;
      if(motion||managing()||e.target.closest('.mw-scroll button,.mw-corner'))return;
      const item=e.target.closest('.mc-item'),paper=e.target.closest('.mw-leaf[data-place="0"]');
      if(!item&&!paper)return;
      const card=item?deck[+item.dataset.index]:active()?.card;
      hold={id:e.pointerId,x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
        hold=null;held=true;drag=null;
        startManage(card);
      },510)};
    },true);
    window.addEventListener('pointermove',e=>{
      if(hold?.id===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>=7)cancelHold();
    },{capture:true,passive:true});
    window.addEventListener('blur',cancelHold);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])
      window.addEventListener(type,cancelHold,true);
    shell.addEventListener('scroll',cancelHold,true);
    list.addEventListener('scroll',()=>{lastTap=null;},{passive:true});
    list.addEventListener('pointercancel',()=>{lastTap=null;});
    shell.addEventListener('click',e=>{
      if(held&&e.detail&&e.target.closest('.mc-item,.mw-leaf')){
        held=false;e.preventDefault();e.stopImmediatePropagation();
      }
    },true);
    shell.addEventListener('contextmenu',e=>{
      if(e.target.closest('.mc-item,.mw-leaf'))e.preventDefault();
    });
    shell.addEventListener('keydown',e=>{
      if(e.key!=='ContextMenu'&&!(e.shiftKey&&e.key==='F10'))return;
      const item=e.target.closest('.mc-item');
      if(!item&&!stageCards.contains(e.target))return;
      e.preventDefault();startManage(item?deck[+item.dataset.index]:active()?.card);
      focus($('[data-cancel-manage]'));
    });

    // Keep the actual sheets alive through the entire gesture. Only the
    // offscreen neighbour is recycled when the next sheet takes centre.
    let slides=[],drag=null,motion=0,step=0,dragFrame=0,primeTimer=0,lastTurn=1;
    const waiting=new Set();
    const afterPaint=run=>requestAnimationFrame(()=>setTimeout(run,0));
    function resumePrint(){
      for(const resolve of waiting)resolve();
      waiting.clear();
    }
    const active=()=>slides.find(s=>s.place===0);
    const cycle=n=>(n%deck.length+deck.length)%deck.length;
    // Only the two translucent edge strips blur. Cache red ink geometry on
    // layout / edits so scrolling never has to measure the chapter's glyphs.
    function shade(s){
      if(!s.height||!s.node.isConnected)return;
      const {scroll,pad}=s,y=scroll.scrollTop,end=y+scroll.clientHeight;
      let top=Math.min(pad-6,y),bottom=Math.min(pad-6,scroll.scrollHeight-end);
      for(const band of s.red){
        if(band.end<=y||band.start>=end)continue;
        top=Math.min(top,band.start-y-4);
        bottom=Math.min(bottom,end-band.end-4);
      }
      s.node.style.setProperty('--veil-top',Math.max(0,Math.floor(top))+'px');
      s.node.style.setProperty('--veil-bottom',Math.max(0,Math.floor(bottom))+'px');
    }
    function inkBands(s){
      if(!s.height||!s.node.isConnected)return;
      const svg=s.scroll.firstElementChild,paper=svg.getBoundingClientRect();
      if(!paper.height)return;
      const relative=y=>s.pad+(y-paper.top)*s.height/paper.height;
      s.red=Array.from(svg.querySelectorAll('g.mc-red,g.mc-ink'),g=>{
        const box=g.getBoundingClientRect();
        return {start:relative(box.top),end:relative(box.bottom)};
      });
      shade(s);
    }
    function textWidth(scroll){
      const style=getComputedStyle(scroll);
      return Math.max(1,scroll.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight));
    }
    function rememberText(s){
      // During a fold the browser briefly fits the OLD SVG into its new
      // width, clamping scrollTop before ResizeObserver runs. That is not a
      // user scroll. Only capture a reading anchor on a settled layout.
      const {scroll,view}=s;
      if(!view?.lines||!s.height||scroll.clientWidth!==s.layoutWidth||
         scroll.clientHeight!==s.layoutHeight||scroll.firstElementChild.clientHeight!==s.height)return;
      const top=scroll.scrollTop;
      if(s.lastTop===top)return;
      s.lastTop=top;
      s.centered=Math.abs(top-s.target)<2;
      s.saved=s.centered?null:top/s.height;
      if(s.centered){s.anchor=null;return;}
      const y=top*view.height/s.height;
      const row=view.lines.findLast(l=>l.top<=y)||view.lines[0];
      s.anchor={at:row.at,offset:(y-row.top)/view.size};
    }
    function reflow(s){
      const width=textWidth(s.scroll),old=s.view;
      if(old.size===sizes.card&&Math.abs(old.width-width)<.1)return;
      const draft=s===active()&&managing()&&editor.refs;
      if(draft){editor.stop();s.draft=draft;}
      const view=print(s.card,false,width,sizes.card);
      // Keep a manually scrolled passage in view by its text cluster, not
      // the old row number. An untouched card re-centres the whole target.
      if(s.height&&s.anchor){
        const next=view.lines.findLast(l=>l.at<=s.anchor.at)||view.lines[0];
        s.saved=(next.top+s.anchor.offset*view.size)/view.height;
      }
      s.view=view;s.scroll.innerHTML=view.svg;
      return draft;
    }
    function align(s){
      if(!s.view||!s.node.isConnected)return;
      if(!marked)rememberText(s);
      const restart=!marked&&reflow(s);
      const {scroll,view}=s,height=scroll.firstElementChild.clientHeight;
      if(!height||!scroll.clientHeight)return;
      s.pad=parseFloat(getComputedStyle(scroll).paddingTop);
      const center=(view.top+view.bottom)*height/2;
      const target=(view.bottom-view.top)*height>scroll.clientHeight-2*s.pad?
        view.top*height:s.pad+center-scroll.clientHeight/2;
      scroll.scrollTop=s.saved==null?Math.max(0,target):s.saved*height;
      s.height=height;s.initial=scroll.scrollTop;
      if(!marked){
        s.target=clamp(target,0,scroll.scrollHeight-scroll.clientHeight);
        s.layoutWidth=scroll.clientWidth;s.layoutHeight=scroll.clientHeight;
        s.lastTop=s.initial;
        if(!s.anchor||s.saved==null){s.lastTop=null;rememberText(s);}
      }
      if(restart)editor.start(s);
      inkBands(s);
    }
    function place(s,n){
      if(n!==0&&s.node.contains(document.activeElement))document.activeElement.blur();
      s.place=n;s.node.dataset.place=n;
      // Inert on an entire printed chapter invalidates every SVG glyph on
      // promotion. The side papers only have these few interactive controls.
      s.node.setAttribute('aria-hidden',String(n!==0));
      s.scroll.tabIndex=n===0?0:-1;
      s.shrinkButton.tabIndex=n===0?0:-1;
      if(!marked)s.foot.tabIndex=n===0?0:-1;
      if(s.retry)s.retry.tabIndex=n===0?0:-1;
    }
    function prepareSelected(card){
      if(!window.requestIdleCallback||parked?.card===card||reduced.matches)return;
      // An idle single selection is a much better predictor than parsing
      // every visible row. Scrolling, another tap or sync invalidates it.
      requestIdleCallback(()=>{
        if(!dialog.open||studying()||managing()||flight||pressed!==null||session!==scope()||
          selected!==card||deck[at]!==card||parked?.card===card||reduced.matches)return;
        clearSlides();
        stageCards.inert=true;stageCards.hidden=false;stageCards.style.visibility='hidden';
        parked=sheet(0,null,card);
      });
    }
    function sheet(n,after,prepare=null){
      const card=prepare||deck[cycle(at+n)],node=document.createElement('article');
      node.className='mw-leaf';
      node.innerHTML='<div class="mw-scroll" tabindex="0" role="region"></div>'+
        (marked?'<div class="mw-foot">':'<div class="mw-foot" tabindex="0" role="group" aria-keyshortcuts="Shift+ArrowUp" title="从这里上滑标记背会">')+
          '<strong></strong></div>'+
        '<button type="button" class="mw-corner" data-collapse title="收起卡片" aria-label="收起到列表">'+
          icon('M20 10h-6V4m0 6 6.5-6.5M4 14h6v6m0-6-6.5 6.5')+'</button>';
      const scroll=node.firstChild,foot=node.querySelector('.mw-foot');
      const shrinkButton=node.querySelector('[data-collapse]');
      if(marked)shrinkButton.title='收起高亮';
      shrinkButton.onclick=collapse;
      scroll.setAttribute('aria-label',card.label+'，'+card.rows.map(v=>v.text).join(''));
      foot.firstChild.textContent=card.label;
      if(!marked)foot.setAttribute('aria-label',card.label+'，在这里上滑标记背会，或按 Shift 加向上键');
      const s={card,node,scroll,foot,shrinkButton,place:n,saved:!prepare&&n===0?resume:null};
      s.inkChanged=()=>{inkBands(s);handoff?.changed();};
      scroll.addEventListener('scroll',()=>{rememberText(s);shade(s);},{passive:true});
      place(s,prepare?'parked':n);stageCards.append(node);if(!prepare)slides.push(s);
      async function fill(){
        try{
          const view=await print(card,marked,marked?undefined:textWidth(scroll),sizes.card);
          // A pending page pack may finish in the middle of the *next*
          // gesture. Do not parse and measure a hidden SVG on its input frame.
          // Never hold up the actual incoming neighbour on a cold turn.
          if(Math.abs(s.place)>1&&(motion||drag?.axis==='turn'))
            await new Promise(resolve=>waiting.add(resolve));
          if(!node.isConnected)return;
          s.view=view;s.retry=null;scroll.innerHTML=view.svg;
          // Extra end papers are still outside the viewport. Let the
          // browser lay out the new SVG once before measuring its bands.
          if(Math.abs(s.place)>1)await new Promise(afterPaint);
          if(!node.isConnected)return;
          align(s);
          if(!marked&&!multi&&managing()&&s===active())editor.start(s);
        }catch{
          if(!node.isConnected)return;
          const retry=document.createElement('button');retry.textContent=marked?'原纸载入失败，点此重试':'经文载入失败，点此重试';retry.onclick=fill;
          s.retry=retry;retry.tabIndex=s.place===0?0:-1;scroll.replaceChildren(retry);
        }
      }
      s.filled=after?after.then(()=>{if(node.isConnected&&slides.includes(s))return fill();}):fill();
      return s;
    }
    function clearSlides(){
      finishFlight();
      clearTimeout(primeTimer);primeTimer=0;
      cancelAnimationFrame(dragFrame);dragFrame=0;
      if(motion.cancel)motion.cancel();
      else cancelAnimationFrame(motion);
      motion=0;drag=null;slides=[];parked=null;
      resumePrint();
      stageCards.inert=false;stageCards.style.removeProperty('visibility');stageCards.replaceChildren();
      delete stageCards.dataset.moving;delete stageCards.dataset.lift;
    }
    function refreshSides(after){
      slides=slides.filter(s=>{
        if(s.place===0)return true;
        s.node.remove();return false;
      });
      if(deck.length>1){
        const sides=[sheet(-1,after),sheet(1,after)];
        Promise.all(sides.map(s=>s.filled)).then(()=>{if(slides.includes(sides[0]))primeTurns();});
      }
      paint();
    }
    function openCard(index,restore=false,keepList=false){
      if(!deck.length)return;
      at=index;mode(true,keepList);if(!restore)resume=null;
      const s=active()||sheet(0);step=spacing(s);
      if(s.height)align(s);
      // Keep both swipe targets in place, but give the restored passage
      // one paint before laying out two off-screen chapters.
      const launch=restore&&window.V25LibraryBoot;
      if(launch)launch.firstCard=s.filled;
      // Place the two side papers now, but don't parse and lay out two
      // more chapters on the tap that opens the selected one.
      const after=keepList?new Promise(resolve=>{s.unfolded=resolve;}):launch&&s.filled.then(launch.afterPaint);
      refreshSides(after);focus(s.scroll);
    }
    // The neighbour is slightly smaller. Keep a constant paper-to-paper gap.
    const shrink=.052;
    const spacing=s=>Math.round(s.node.offsetWidth*(1-shrink/2))+10;
    new ResizeObserver(()=>{
      if(!studying()||!active())return;
      const width=spacing(active());
      if(width!==step)motion.finish?.();
      step=width;
      for(const s of slides){
        if(marked&&s.height&&Math.abs(s.scroll.scrollTop-s.initial)>2)s.saved=s.scroll.scrollTop/s.height;
        align(s);
      }
      if(!motion&&!drag)paint();
    }).observe(stageCards);
    function pose(dx,dy=0){
      const depth=Math.min(1,Math.abs(dx)/step);
      return {transform:'translate3d('+dx+'px,'+dy+'px,0) rotate('+(dy*.004)+'deg) scale('+(1-shrink*depth)+')',
        opacity:1-.27*depth};
    }
    function paint(x=0,y=0,thrown=null){
      for(const s of slides){
        const fly=s===thrown,dx=fly?0:s.place*step+x,dy=fly?y:0;
        Object.assign(s.node.style,pose(dx,dy));
        s.node.style.zIndex=fly?'4':Math.abs(dx)<step*.5?'2':'1';
      }
    }
    // One extra paper at either end, built serially after the visible three.
    // Nothing is inserted when a drag crosses the old 36% preload threshold.
    function primeTurns(){
      if(primeTimer||deck.length<2||slides.length>=5||!active()||reduced.matches)return;
      primeTimer=setTimeout(()=>{
        primeTimer=0;
        if(!dialog.open||!studying()||session!==scope()||!active()||deck.length<2||reduced.matches)return;
        if(motion||drag||flight||managing())return;
        const n=[2*lastTurn,-2*lastTurn].find(place=>!slides.some(s=>s.place===place));
        if(!n)return;
        const s=sheet(n);
        Object.assign(s.node.style,pose(n*step));
        s.filled.then(()=>{if(slides.includes(s))primeTurns();});
      },48);
    }
    function settle(dir,x=0,y=0,toss=false){
      if(!studying()||motion||!active()||marked&&toss)return;
      const old=active(),card=old.card;
      if(toss&&!old.view){toss=false;dir=0;}
      if(!toss&&deck.length===1)dir=0;
      // As the old page flies past the upper edge, leave a second copy in
      // the circular rail. The original never jumps back to its start pose.
      const thrown=y||toss?old:null;
      if(toss){
        slides=slides.filter(s=>{if(s.place!==-2)return true;s.node.remove();return false;});
        old.node.dataset.place='leaving';old.place=null;old.node.inert=true;
        const copy=sheet(0);copy.node.style.visibility='hidden';
        copy.saved=null;
      }
      const end=dir*(deck.length>1?-step:0),exit=toss?-stageCards.clientHeight-110:0;
      if(!stageCards.hasAttribute('data-moving'))stageCards.dataset.moving='';
      const duration=reduced.matches?0:toss?380:dir?315:200;
      // Horizontal movement stays on one side of the centre per sheet.
      // Transform and opacity are linear in distance, so this cubic matches
      // the original ease-out exactly without running JS on every frame.
      if(duration&&!thrown&&old.node.animate){
        const animations=slides.map(s=>s.node.animate(
          [pose(s.place*step+x),pose(s.place*step+end)],
          {duration,easing:'cubic-bezier(.333333,1,.666667,1)',fill:'both'}));
        const turn=motion={
          cancel(){for(const animation of animations)animation.cancel();},
          finish(){
            if(motion!==turn)return;
            turn.cancel();complete();
          }
        };
        animations[0].onfinish=turn.finish;
        return;
      }
      const start=performance.now();
      function frame(time){
        const t=duration?clamp((time-start)/duration,0,1):1;
        const ease=1-(1-t)**3;
        const dy=y+(exit-y)*(toss?t*(2-t):ease);
        paint(x+(end-x)*ease,dy,thrown);
        if(toss){
          const copy=active();
          copy.node.style.visibility='visible';copy.node.style.opacity*=Math.min(1,t*3);
        }
        if(t<1){motion=requestAnimationFrame(frame);return;}
        complete();
      }
      function complete(){
        motion=0;delete stageCards.dataset.moving;delete stageCards.dataset.lift;
        if(dir){
          lastTurn=dir;
          at=cycle(at+dir);
          slides=slides.filter(s=>{
            const next=s.place-(deck.length>1?dir:0);
            if(s.place===null||Math.abs(next)>(reduced.matches?1:2)){s.node.remove();return false;}
            place(s,next);return true;
          });
          // A turn before idle preparation (or with reduced motion) can
          // leave an empty outer slot. Replenish only after the handoff.
          if(deck.length>1&&!slides.some(s=>s.place===dir))sheet(dir);
          counter();if(multi)manageInfo();
          const front=active();
          // Arrow navigation (including reduced motion) must keep the next
          // key inside this dialog, even before another frame is painted.
          if(!duration||keyboard)focus(front.scroll);
          else afterPaint(()=>{
            if(front===active()&&!drag&&!motion&&!managing()&&related.hidden&&extra.hidden&&
              dialog.open&&!dialog.querySelector('.compare-slip:not([hidden])'))focus(front.scroll);
          });
          if(toss)notice(card.label+' · 已背会',card);
        }
        paint();
        resumePrint();
        primeTurns();
      }
      frame(start);
    }

    function finish(e,cancel=false){
      const p=drag;if(!p||e.pointerId!==p.id)return;
      cancelAnimationFrame(dragFrame);dragFrame=0;
      drag=null;primeTurns();
      // Under load a WebView can coalesce every move between down and up.
      // Honour that final sample only for an unclaimed horizontal gesture;
      // never convert a native read, a lift, an edge or a cancel into a turn.
      const dx=e.clientX-p.x,dy=e.clientY-p.y;
      const released=!cancel&&!p.edge&&peers.horizontal(dx,dy)?peers.direction(dx,step):0;
      if(!p.axis&&released){settle(released);return;}
      if(p.axis==='read')return;
      if(p.axis==='lift'){
        const confirmed=!cancel&&p.dy<=-72;
        settle(confirmed?1:0,0,p.dy,confirmed);
      }else if(p.axis==='turn'){
        const dir=cancel?0:peers.direction(p.dx,step)||released;
        settle(dir,p.dx);
      }else if(!cancel&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<8){
        showTools();
        if(p.side)settle(p.side);
        else if(multi)pickCurrent.click();
      }
    }
    stageCards.addEventListener('pointerdown',e=>{
      if(!e.isPrimary){if(drag)finish({pointerId:drag.id},true);return;}
      if((managing()&&!multi)||e.button!==0||e.target.closest('button'))return;
      // A fresh finger takes over from an already committed horizontal
      // turn, even before its final animation event reaches the main thread.
      motion.finish?.();
      if(motion)return;
      const leaf=active(),r=deck.length>1&&!leaf.node.contains(e.target)&&leaf.node.getBoundingClientRect();
      const side=r&&e.clientY>r.top&&e.clientY<r.bottom?
        (e.clientX<r.left-6?-1:e.clientX>r.right+6?1:0):0;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0,side,axis:'',edge:peers.edge(e),
        top:e.pointerType==='touch'?0:leaf.scroll.scrollTop,footer:!!e.target.closest('.mw-foot')};
      // The exposed side papers are tap targets even in the system edge.
      // Never capture or claim an edge drag.
      if(!drag.edge)stageCards.setPointerCapture(e.pointerId);
    });
    stageCards.addEventListener('pointermove',e=>{
      const p=drag;if(p?.id!==e.pointerId)return;
      const x=e.clientX-p.x,y=e.clientY-p.y;
      if(!p.axis){
        if(Math.hypot(x,y)<7)return;
        if(p.edge){drag=null;return;}
        // Lock the starting region for the whole gesture. Reaching the bottom
        // of a chapter never hands the drag to the mastery gesture.
        p.axis=peers.horizontal(x,y)?'turn':
          !marked&&!multi&&p.footer&&Math.abs(y)>Math.abs(x)*1.35?'lift':'read';
        notice();
      }
      if(p.axis==='read'){
        if(!p.footer&&!p.side&&e.pointerType!=='touch')active().scroll.scrollTop=p.top-y;
      }else if(p.axis==='turn'){
        p.dx=clamp(x,-step,step)*(deck.length===1?.16:1);
        // Paint the first committed sample now, then coalesce bursts.
        if(!p.turning){
          p.turning=true;stageCards.dataset.moving='';
          paint(p.dx);
        }else if(!dragFrame)dragFrame=requestAnimationFrame(()=>{
          dragFrame=0;
          if(drag===p)paint(p.dx);
        });
      }else{
        p.dy=Math.min(0,y);
        stageCards.dataset.lift=p.dy<=-72?'ready':'pull';
        paint(0,p.dy,active());
      }
    });
    // Native momentum is only for the text. Do not let the browser consume
    // the next tap (e.g. Undo) as a fling cancellation after a footer swipe.
    stageCards.addEventListener('touchmove',e=>{
      if(e.cancelable&&!drag?.edge&&(drag?.footer||drag?.axis==='turn'))e.preventDefault();
    },{passive:false});
    stageCards.addEventListener('pointerup',e=>finish(e));
    for(const type of ['pointercancel','lostpointercapture'])stageCards.addEventListener(type,e=>finish(e,true));
    let wheelTime=0,wheelX=0,wheelUsed=false;
    stageCards.addEventListener('wheel',e=>{
      if((managing()&&!multi)||e.ctrlKey||e.metaKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY)*1.4)return;
      e.preventDefault();
      if(e.timeStamp-wheelTime>190){wheelX=0;wheelUsed=false;}
      wheelTime=e.timeStamp;wheelX+=e.deltaX;
      if(!wheelUsed&&!motion&&!drag&&Math.abs(wheelX)>42){
        wheelUsed=true;notice();settle(Math.sign(wheelX));
      }
    },{passive:false});
    shell.addEventListener('keydown',e=>{
      if(!studying()||(managing()&&!multi)||filters.open||books.open||textSize.open||confirmBox.open||
        e.isComposing||e.ctrlKey||e.metaKey||e.altKey||motion||drag)return;
      if(!extra.hidden||!related.hidden)return;
      if(e.key==='Enter'&&stageCards.contains(e.target)&&!e.target.closest('button')){e.preventDefault();showTools();return;}
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();notice();settle(e.key==='ArrowLeft'?-1:1);
      }else if(!marked&&!multi&&e.shiftKey&&e.key==='ArrowUp'&&e.target.matches('.mw-foot')){
        e.preventDefault();if(!e.repeat)settle(1,0,0,true);
      }
    });
    $('[data-undo]').onclick=()=>{
      const card=undo;if(!card||motion)return;
      notice();
      const index=deck.findIndex(c=>c.id===card.id);
      if(index<0||index===at)return;
      if(index===cycle(at-1))settle(-1);
      else openCard(index);
    };
    $('[data-close-deck]').onclick=()=>dialog.close();
    $('[data-float]').onclick=preview;
    const currentEntry=()=>dialog.open&&session===scope()&&!managing()&&(active()?.card||selected);
    // Resolve once per opening, against the same canonical rows as Copy.
    // The printed chapter and the list behind it are never note anchors.
    let relatedVisit=null;
    function hideRelated(restore=false){
      if(related.hidden)return;
      const visit=relatedVisit;relatedVisit=null;
      related.hidden=true;relatedButton.setAttribute('aria-expanded','false');
      visit?.stop?.();scheduleHide();
      if(restore)focus(relatedButton);
    }
    window.V25OverlayBack.register(related,{layer:4,dismiss:()=>hideRelated(true)});
    $('.mw-related-away').onclick=()=>hideRelated(true);
    relatedButton.onclick=()=>{
      if(!related.hidden)return hideRelated(true);
      const card=currentEntry();
      if(!card||motion||drag)return;
      hideExtra();filters.close();books.close();notice();showTools();
      const visit=relatedVisit={card};
      const update=({state,count})=>{
        if(visit!==relatedVisit||currentEntry()?.id!==card.id)return;
        const ready=state==='ready'&&Number.isInteger(count);
        const label=ready?count:state==='pending'?'加载中':state==='login'?'未登录':'暂不可用';
        existing.disabled=!ready||count<1;
        existing.querySelector('[aria-live]').textContent='（'+label+'）';
        existing.setAttribute('aria-busy',String(state==='pending'));
      };
      related.hidden=false;relatedButton.setAttribute('aria-expanded','true');
      update({state:'pending'});
      try{
        visit.library=noteLibrary?.();
        if(visit.library)visit.stop=visit.library.watchRelated(card.rows,update);
        else update({state:'login'});
      }catch{update({state:'unavailable'});}
      focus(related.querySelector('button'));
    };
    related.onkeydown=e=>{
      const items=[...related.querySelectorAll('button:not(:disabled):not([hidden])')];
      if(e.key==='Tab'){hideRelated(true);return;}
      if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
      e.preventDefault();
      const index=items.indexOf(e.target)+(e.key==='ArrowUp'?-1:1);
      focus(e.key==='Home'?items[0]:e.key==='End'?items.at(-1):items[(index+items.length)%items.length]);
    };
    function relatedAction(button,run){
      button.onclick=()=>{
        const visit=relatedVisit,card=currentEntry();
        hideRelated(true);
        if(!card||card.id!==visit?.card.id||motion||drag)return;
        run(card,visit.library);
      };
    }
    relatedAction($('[data-go-reader]'),card=>{
      const row=card.rows[0];
      if(!Number.isInteger(row?.page))return notice('没有找到这处经文');
      savePosition(card);dialog.close();read(row,'related');
    });
    relatedAction($('[data-write-note]'),card=>onWriteEntry(card.rows));
    relatedAction(existing,(card,library)=>{
      if(!library.openRelated(card.rows,()=>{
        if(dialog.open&&session===scope()){showTools();focus(relatedButton);}
      }))notice('关联笔记已更新，请重新查看');
    });
    const batch=window.V25VerseImport?.mount({scripture,records,save,highlights,scope,refresh:reconcileDeck});
    if(!batch)$('[data-batch-add]').hidden=true;
    $('[data-batch-add]').onclick=()=>{
      if(managing()||motion||drag||!dialog.open||session!==scope())return;
      hideExtra();filters.close();books.close();batch.open(marked);
    };
    dialog.addEventListener('close',()=>{if(!dialog.open)batch?.close();});
    copyButton.onclick=async()=>{
      const card=currentEntry();
      if(!card||motion||drag)return;
      const target=extra.hidden?copyButton:moreButton;
      if(!extra.hidden)hideExtra(true);
      // The printed sheet includes context, captions and other marks. Copy
      // only this entry's canonical range, using the reader's text edition.
      const text=scripture.quote(card.rows,{bodyOnly:true});
      const {writeText,fallbackCopy}=window.PaperTextSelection;
      let ok=!!text&&await writeText(window,text);
      if(currentEntry()!==card)return;
      if(!ok&&text){
        try{ok=fallbackCopy(document,nav,text);}catch{ok=false;}
        finally{nav.querySelector('.paper-copy-field')?.remove();focus(target);}
      }
      notice(ok?'经文已复制':'未能复制经文，请检查剪贴板权限后重试',null,ok?1600:2800);
    };
    function nextGroup(){
      if(motion||drag)return;
      if(order.value==='recent'&&deck.length===total){
        if(total)notice(marked?'已显示全部高亮':'已显示全部卡片');
        return;
      }
      deal(studying(),true);
      if(deck.length&&order.value==='walk')notice('已重新抽取');
      else if(deck.length&&!batchStart)notice('已回到第一组');
    }
    $('[data-list]').onclick=collapse;
    $('[data-cards]').onclick=()=>expand(selected?at:0);
    // Use the same tap threshold on the blank paper outside the rail.
    let marginTap=null;
    shell.addEventListener('pointerdown',e=>{
      const paper=e.target===shell||e.target.closest('.mc-top,.mc-list')&&!e.target.closest('button')||
        managing()&&stageCards.contains(e.target);
      marginTap=paper&&e.button===0&&e.isPrimary&&!motion?e:null;
    });
    shell.addEventListener('pointermove',e=>{
      if(marginTap&&Math.hypot(e.clientX-marginTap.clientX,e.clientY-marginTap.clientY)>=7)marginTap=null;
    });
    shell.addEventListener('pointerup',e=>{
      if(marginTap?.pointerId===e.pointerId&&!motion)showTools();
      marginTap=null;
    });
    window.V25OverlayBack.register(stageCards,{layer:1,active:studying,dismiss:collapse});

    function dismissPreview(){
      if(dialog.querySelector('.compare-slip'))closePreview('dismiss');
    }
    shell.addEventListener('pointerdown',dismissPreview,true);
    shell.addEventListener('keydown',e=>{if(e.key!=='Tab')dismissPreview();},true);
    function savePosition(card){
      const s=active();
      listReturn=s?null:{id:card.id,top:list.scrollTop,width:list.clientWidth};
      resume=s?.height?s.scroll.scrollTop/s.height:null;
    }
    function preview(){
      if(motion||drag||managing())return;
      const s=active(),card=s?.card||selected;
      if(!card)return;
      notice();
      savePosition(card);
      const label=marked?'高亮':'背经';
      openPreview(card.rows,{kind:'memory',label,ariaLabel:label+'经文浮窗',portal:dialog,focus:true,
        onJump:row=>{closePreview('jump');dialog.close();read(row);},
        onClose(reason){
          if(reason==='pin'){dialog.close();offerReturn(current());}
          else if(dialog.open){
            showTools();focus(s?s.scroll:rowAt(at));
            if(marked)reconcileDeck();
          }
        }});
    }
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      if(textSize.open)textSize.close();
      cancelRefresh();
      clearTimeout(hideTimer);pressed=null;keyboard=false;lastTap=null;
      cancelHold();leaveManage();hideExtra();dismissPreview();clearSlides();listed=null;list.replaceChildren();filters.close();notice();
      if(!document.activeElement?.closest('.compare-slip'))focus(stage);
    });
    function enter(fresh){
      if(!marked)window.V25MemorySync.sync().catch(()=>{});
      forget();window.PaperImmersion?.hideChrome();
      if(!marked)restoreSize();
      if(fresh){session=scope();filters.restore();bookScope=books.set('all');listReturn=null;}
      if(!dialog.open)dialog.showModal();
      if(fresh){deal(preferCards());return;}
      // The shortcut resumes the round, not the saved initial list view.
      let retained;
      try{retained=refreshDeck();}catch{deal();return;}
      if(!retained)resume=null;
      if(listReturn){
        const saved=listReturn,index=deck.indexOf(lookup(deck)(saved.id));
        at=Math.max(0,index);showList(index>=0);
        // On Android the immersion observer adds the top inset after
        // showModal. Setting scrollTop before it runs clips the last 32px.
        queueMicrotask(()=>{
          if(!dialog.open||list.hidden||saved!==listReturn||session!==scope())return;
          list.scrollTop=saved.top;
          if(index>=0&&saved.width!==list.clientWidth)rowAt(at)?.scrollIntoView({block:'nearest'});
        });
      }else if(deck.length&&(!marked||retained))openCard(at,true);
      else showList();
    }
    back.onclick=()=>{
      if(!anchor||anchor!==position(current()))return forget();
      if(resumeNotes){const resume=resumeNotes;forget();resume();return;}
      if(session===scope())enter(false);else forget();
    };
    // Only an explicit Related → Read visit owns a system-Back step.
    // A preview jump keeps its original, non-modal shortcut.
    window.V25OverlayBack.register(back,{layer:-1,active:()=>directReturn&&!back.hidden,dismiss:()=>back.click()});
    more.querySelector('[aria-controls=memory-deck]').onclick=()=>{more.close();if(highlights)useSource('deck');enter(true);};
    let cancelOpen=()=>{};
    if(highlights){
      const entry=document.createElement('button');
      entry.dataset.highlights='';entry.setAttribute('aria-haspopup','dialog');
      entry.innerHTML=icon('M10 10l6-7 4 3.5-6 7zM10 10l-2 4 3 2.5 3-3M4 20h12')+'高亮管理<span aria-hidden="true">›</span>';
      more.append(entry);
      // Web ink can live in unopened print packets. Keep the menu usable
      // while fetching only these pages, never as a startup dependency.
      const status=document.createElement('div');
      status.className='mw-ink-status';status.setAttribute('role','status');
      let ticket=0;
      cancelOpen=()=>{ticket++;status.remove();entry.disabled=false;};
      more.addEventListener('close',()=>{if(!more.open)cancelOpen();});
      entry.onclick=async()=>{
        if(entry.disabled||!more.open)return;
        const action=++ticket,reader=scope(),valid=()=>ticket===action&&reader===scope()&&more.open;
        try{
          const ink=highlights();
          if(ink.prepare){
            entry.disabled=true;status.textContent='正在读取高亮…';entry.after(status);
            await ink.prepare();
          }
        }catch{
          if(!valid())return;
          entry.disabled=false;status.textContent='未能读取高亮，请重试';entry.after(status);focus(entry);
          return;
        }
        if(!valid())return;
        // A failed or cancelled preparation must leave the previous page intact.
        if(switcher)leaveSwitchSource(entry);
        cancelOpen();more.close();useSource('highlights');enter(true);
      };
    }
    function leaveSwitchSource(item){
      const target=item.getAttribute('aria-controls');
      const reading=item.hasAttribute('data-close-deck')||item.id==='rd-switch';
      const article=document.getElementById('seeverse-reader');
      if(article?.open&&target!=='seeverse-reader')article.leaveForModule(reading);
      const notes=document.getElementById('note-library');
      if(notes?.open&&target!=='note-library')notes.close();
      // Deck and ink reuse the same shell: deal() resets the source in place.
      if(dialog.open&&(reading||target==='note-library'||target==='seeverse-reader'))dialog.close();
    }
    if(switcher){
      // Keep the original dialog and every library's own entry handler.
      // Settings and the reading shortcut now share it on Android too.
      const settings=$('[data-settings]'),reading=$('[data-close-deck]');
      for(const item of [settings,reading])item.removeAttribute('role');
      settings.innerHTML=icon('M4 7h6m4 0h6M4 17h10m4 0h2M10 4v6h4V4zM14 14v6h4v-6z')+'全局设置';
      settings.setAttribute('aria-haspopup','dialog');
      settings.setAttribute('aria-controls','study-settings');
      reading.innerHTML=icon('M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14')+'读经<span aria-hidden="true">›</span>';
      settings.onclick=()=>{more.close();openSettings();};
      reading.onclick=()=>{more.close();forget();};
      extra.remove();more.classList.add('mw-more');
      moreButton.setAttribute('aria-haspopup','dialog');
      moreButton.setAttribute('aria-controls',more.id);
      moreButton.onclick=()=>{
        if(managing()||motion||drag||dialog.querySelector('.compare-slip:not([data-local-pin])'))return;
        filters.close();books.close();moreMenu(moreButton);
      };
      more.showFor=moreMenu;
      more.addEventListener('close',()=>{
        if(!more.open){owner?.setAttribute('aria-expanded','false');owner=null;}
      });
      more.addEventListener('click',event=>{
        const item=event.target.closest('button');
        if(!item||item===settings)return;
        if(item.disabled){event.stopImmediatePropagation();return;}
        if(!item.hasAttribute('data-highlights'))leaveSwitchSource(item);
      },true);
      more.prepend(reading);more.append(settings);
    }
    let owner;
    function moreMenu(button=document.querySelector('.rh-more')){
      if(more.open)return;
      cancelOpen();
      if(switcher){
        owner=button;owner.setAttribute('aria-expanded','true');
        // Use the visible surface, not the last deck source or a saved
        // resume target. The active row is a label, never a navigation.
        const selector=document.getElementById('seeverse-reader')?.open?'[aria-controls=seeverse-reader]':
          dialog.open?(marked?'[data-highlights]':'[aria-controls=memory-deck]'):
          document.getElementById('note-library')?.open?'[aria-controls=note-library]':'[data-close-deck]';
        for(const row of more.querySelectorAll('button:not([data-settings])')){
          const here=row.matches(selector);
          row.disabled=here;
          if(here)row.setAttribute('aria-current','page');else row.removeAttribute('aria-current');
          row.querySelector('span').textContent=here?'当前':'›';
        }
      }
      const rect=button.getBoundingClientRect(),below=rect.top<innerHeight/2;
      // A seven-row menu must still scroll above the rail in landscape.
      if(switcher)more.style.maxHeight=Math.max(44,Math.floor((below?innerHeight-rect.bottom:rect.top)-14))+'px';
      more.style.right=Math.max(8,Math.min(innerWidth-(switcher?210:178),innerWidth-rect.right))+'px';
      more.style.bottom=below?'auto':Math.max(8,innerHeight-rect.top+6)+'px';
      more.style.top=below?rect.bottom+6+'px':'auto';
      more.showModal();
      more.scrollTop=0;
    }
    // Keep a live list current, but never interrupt a swipe, a selection
    // or a preview. An active random round must not be dealt again.
    let refreshTimer;
    function reconcileDeck(){
      clearTimeout(refreshTimer);
      if(!dialog.open||session!==scope())return;
      if(managing()||textSize.open||books.open||pressed!==null||motion||drag||hold||flight||dialog.querySelector('.compare-slip:not([data-local-pin])')){
        refreshTimer=setTimeout(reconcileDeck,350);return;
      }
      const top=list.scrollTop,cards=studying();
      let retained;
      try{retained=refreshDeck();}catch{notice(marked?'未能读取高亮':'未能读取背经卡片');return;}
      if(relatedVisit&&(!retained||relatedVisit.card.id!==(cards?deck[at]:selected)?.id))hideRelated();
      if(cards&&!deck.length){showList();return;}
      if(cards&&!retained){
        if(marked){showList();list.scrollTop=listTop;}else openCard(at);
        return;
      }
      if(cards&&marked&&active().card.id!==deck[at].id){
        // Neighbouring ink changed the run. Repaint the title and red
        // range without losing our place on the same printed chapter.
        const s=active();
        resume=s.height?s.scroll.scrollTop/s.height:s.saved;
        openCard(at,true);return;
      }
      // A sync/import can turn an empty list into a populated one or
      // remove the last item without a layout switch.
      updateSize();counter();
      if(cards){active().card=deck[at];refreshSides();}
      else{
        if(parked){clearSlides();stageCards.hidden=true;}
        renderList();list.scrollTop=top;markRows();
      }
    }
    function refreshDeck(){
      const all=readDeck(),find=lookup(all),current=find(deck[at]?.id);
      if(marked&&current&&filters.limit&&order.value==='recent'){
        const pos=all.indexOf(current);
        batchStart=pos-pos%filters.limit;
      }
      deck=project(all,false,find);total=all.length;
      const index=deck.indexOf(current);
      at=index>=0?index:Math.max(0,Math.min(at,deck.length-1));
      selected=find(selected?.id);
      if(!deck.includes(selected))selected=null;
      lastTap=null;
      return index>=0;
    }
    window.addEventListener('paper-memory-changed',()=>{if(!marked)reconcileDeck();});
    let prepareTimer,revision=0;
    function cancelRefresh(){
      revision++;clearTimeout(prepareTimer);clearTimeout(refreshTimer);
    }
    function refreshMarks(e){
      if(!marked||!dialog.open)return;
      const key=e.key??e.detail?.key;
      if(key&&!key.startsWith('paper-bible-highlights-v1:'))return;
      cancelRefresh();
      const request=revision,current=()=>request===revision&&dialog.open&&marked&&session===scope();
      prepareTimer=setTimeout(async()=>{
        if(!current())return;
        try{
          const ink=highlights();
          if(ink.prepare)await ink.prepare();
        }catch{if(current())notice('未能读取高亮，请重新打开');return;}
        if(current())reconcileDeck();
      },80);
    }
    if(highlights){
      window.addEventListener('paper-account-data',refreshMarks);
      window.addEventListener('storage',refreshMarks);
    }
    window.addEventListener('paper-note-scope-changed',()=>{
      cancelOpen();cancelRefresh();
      cancelHold();leaveManage();more.close();dialog.close();forget();clearSlides();session=null;deck=[];total=0;notice();
    });
    // The adapter separates the durable reading cursor from fold-only edits.
    const handoff=window.V25MemoryFold?.attach(dialog,scope,()=>{
      if(!dialog.open||session!==scope())return null;
      const page=active(),state={order:order.value,limit:filters.limit,batchStart,bookScope,
        draw:order.value==='walk'?deck.map(c=>c.id):null,
        card:editingList?undefined:page?.card.id,selected:editingList?page.card.id:selected?.id,listTop:page?listTop:list.scrollTop};
      if(page){
        state.scroll=page.height?page.scroll.scrollTop/page.height:page.saved;
        if(editingList)state.editingList=true;
        if(multi)state.picked=[...picked];
        else if(!marked&&managing())state.draft=editor.refs??page.draft??page.card.rows.map(r=>r.ref);
      }else{
        if(managing())state.picked=[...picked];
        const y=list.getBoundingClientRect().top;
        for(let i=0;i<deck.length;i++){
          const box=rowAt(i).getBoundingClientRect();
          if(box.bottom<=y)continue;
          state.first=deck[i].id;state.offset=(y-box.top)/box.height;break;
        }
      }
      return state;
    },(state,name)=>{
      if(name==='highlights'&&!highlights)return false;
      useSource(name);
      if(!marked)restoreSize();
      if(!state||!['recent','walk'].includes(state.order)||!limits.includes(state.limit))return false;
      // Restoring a round is not a new view preference. The WebView may
      // have been killed before its last preference write reached disk.
      filters.restore();filters.set(state.order,state.limit);
      bookScope=books.set(state.bookScope);
      const all=readDeck(),find=lookup(all),current=find(state.card||state.selected);
      listTop=Number.isFinite(state.listTop)?Math.max(0,state.listTop):0;
      batchStart=Number.isInteger(state.batchStart)&&state.batchStart>=0&&filters.limit&&
        state.batchStart%filters.limit===0?state.batchStart:0;
      if(order.value==='walk'){
        batchStart=0;
        if(!Array.isArray(state.draw))return false;
        deck=restoreDraw(state.draw,find);
        if(!deck.length&&all.length)deck=project(all,true);
      }else{
        // Newly synced records can push the open item into another batch.
        const pos=all.indexOf(current);
        if(pos>=0&&filters.limit)batchStart=pos-pos%filters.limit;
        deck=project(all);
      }
      total=all.length;session=scope();forget();listReturn=null;
      window.PaperImmersion?.hideChrome();dialog.showModal();
      const index=deck.indexOf(current);
      at=Math.max(0,index);
      if((state.card||state.editingList)&&index>=0){
        editingList=!!state.editingList&&!marked&&Array.isArray(state.draft);
        resume=Number.isFinite(state.scroll)?clamp(state.scroll,0,1):null;
        openCard(index,true);
        if(Array.isArray(state.picked)){
          startManage(deck[index],true);
          picked.clear();
          const ids=new Set(state.picked.map(find));
          for(const card of deck)if(ids.has(card))picked.add(card.id);
          manageInfo();
        }else if(!marked&&Array.isArray(state.draft)){
          active().draft=state.draft;
          startManage(deck[index]);
        }
      }else{
        showList(!!state.selected&&index>=0);
        if(index<0)list.scrollTop=listTop;
        const first=deck.indexOf(find(state.first));
        if(first>=0&&Number.isFinite(state.offset)){
          const box=rowAt(first).getBoundingClientRect();
          list.scrollTop+=box.top-list.getBoundingClientRect().top+box.height*clamp(state.offset,-1,1);
        }
        if(Array.isArray(state.picked)){
          const ids=new Set(state.picked),items=deck.filter(c=>ids.has(c.id));
          if(items.length){startManage(items[0]);for(const c of items)picked.add(c.id);manageInfo();}
        }
      }
      if(!marked)window.V25MemorySync.sync().catch(()=>{});
      return true;
    },source);
    queueMicrotask(()=>window.V25SeeVerse?.mount({more,deck:dialog,paper,scripture,forget}));
    return {restore:handoff?.restore,accepts:locs=>!!selection(scripture,locs),add,more:moreMenu,offerReturn,
      moved(loc){if(anchor&&position(loc)!==anchor)forget();}};
  }
  window.V25MemoryWeb={mount,menu};
})();
