/* Select the ink on the physical paper. The original SVG remains the only text layer. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./v25/preferences.js'));
  else root.PaperTextSelection=factory(root.V25Preferences);
})(typeof window!=='undefined'?window:globalThis,function(preferences){
  'use strict';
  const SVG='http://www.w3.org/2000/svg';
  const EMPHASIS='data-paper-emphasis';
  let inkClip=0;
  const FLOAT_ICON='M15 4H5a2 2 0 0 0-2 2v8m7-6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm-2 4h13m-10 4h6';

  // Source references, not line numbers: a verse may wrap or cross the gutter
  // between columns. Selection and highlighting stay on this face.
  function indexFace(page,commands){
    const groups=new Map(),lookup=commands.map(()=>[]),units=[];
    let rowKey='',ref=page.start||'1:1';
    function group(key){if(!groups.has(key))groups.set(key,{key,chars:[],marks:[]});return groups.get(key);}
    commands.forEach((c,i)=>{
      const text=String(c.text||'');if(!text||c.role==='blank-mark')return;
      // A sealed paper word carries its own reviewed verse association.
      // Unknown / auxiliary printing remains selectable without a false citation.
      if(c.physicalInk){
        const key=c.ref&&['body','chapter','verse'].includes(c.role)?'verse:'+c.ref:
          c.role==='heading'&&c.ref?'heading:'+c.ref:'physical-'+c.role+':'+(c.group||i);
        const g=group(key);
        if(c.ref&&(c.role==='chapter'||c.role==='verse')){g.marks.push(i);return;}
        let offset=0;for(const ch of text){g.chars.push({ch,i,offset});offset+=ch.length;}
        return;
      }
      const row=page.cols?.[c.column]?.[c.row],key=c.column+':'+c.row;
      if(row&&key!==rowKey){ref=row.start||ref;rowKey=key;}
      const run=row?.runs?.[c.run];
      if(c.role==='verse'||c.role==='chapter'){
        if(run?.ref)ref=run.ref;
        else if(c.role==='chapter')ref=text+':1';
        else ref=ref.split(':')[0]+':'+text;
        group('verse:'+ref).marks.push(i);return;
      }
      const groupKey=c.role==='body'?'verse:'+ref:
        String(c.role).startsWith('heading')?'heading:'+key:c.role+':'+i;
      const g=group(groupKey);
      // SVGTextContentElement character offsets are UTF-16; retain both source
      // offsets and the original printable characters (including CJK spacing).
      let offset=0;for(const ch of text){g.chars.push({ch,i,offset});offset+=ch.length;}
    });
    for(const g of groups.values()){
      if(!g.chars.length)continue;
      const original=g.chars.map(p=>p.ch).join('');
      // Words on English lines are independently selectable, including internal
      // apostrophes and hyphens. Ordinary Chinese scripture is one verse.
      const pattern=/[A-Za-z]+(?:['’\-][A-Za-z]+)*|[^A-Za-z]+/gu;
      const withWords=/[A-Za-z]/.test(original);
      const slices=withWords?[...original.matchAll(pattern)].map(m=>m[0]):[original];
      let offset=0;
      for(const slice of slices){
        const count=[...slice].length,parts=g.chars.slice(offset,offset+count);offset+=count;
        const text=slice.trim();if(!text)continue;
        const unit={text,word:withWords&&/^[A-Za-z]/.test(slice),group:g.key,parts:[],order:parts[0].i+parts[0].offset/(commands[parts[0].i].text.length+1)};
        // The address describes the passage; the fingerprint prevents an
        // annotation migrating to different words if pagination is revised.
        let hash=2166136261;for(const ch of slice)hash=Math.imul(hash^ch.codePointAt(0),16777619);
        unit.id=g.key+'@'+(offset-count)+':'+(hash>>>0).toString(36);
        for(const {ch,i,offset:start} of parts){
          if(!ch.trim())continue;
          const end=start+ch.length,prior=unit.parts.at(-1);
          if(prior?.i===i&&prior.end===start)prior.end=end;else unit.parts.push({i,start,end});
          for(let n=start;n<end;n++)lookup[i][n]=unit;
        }
        units.push(unit);
        if(g.marks.length){for(const i of g.marks){const end=commands[i].text.length;
          unit.parts.push({i,start:0,end});lookup[i]=Array(end).fill(unit);
        }g.marks.length=0;}
      }
    }
    // Existing IDs, text, order and parts belong to historical annotations.
    // Expand the view only AFTER indexing, and route taps to the same unit.
    const expanded=new Set();
    commands.forEach((c,i)=>{
      const a=c.inkOwner??c.selectionOwner;
      if(a==null||!c.physicalInk||c.role!=='other'||c.index!==i)return;
      const owner=lookup[a]?.[0];
      if(!owner||owner.word||!verseOf(owner)||commands[a].index!==a||
          !lookup[a].every(u=>u===owner))return;
      (owner.inkParts??=owner.parts.slice()).push({i,start:0,end:c.text.length});
      expanded.add(owner);lookup[i]=Array(c.text.length).fill(owner);
    });
    for(const u of expanded)u.inkParts.sort((a,b)=>a.i-b.i||a.start-b.start);
    return {units,lookup};
  }
  // Presentation spaces are not part of the copied Chinese text. Keep actual
  // Latin/numeric word separators; never alter ink, annotation IDs or citations.
  const cjk=/\p{Script=Han}/u,wordEdge=/[A-Za-z0-9]/;
  function clipboardText(t){
    if(!cjk.test(t))return t;
    return t.replace(/[\s\u200B\u2060]+/gu,(gap,i,value)=>{
      const before=value[i-1],after=value[i+gap.length];
      return before&&after&&wordEdge.test(before)&&wordEdge.test(after)?' ':'';
    });
  }
  function copyText(items,textFor=u=>u.text){
    return Array.from(items).sort((a,b)=>a.order-b.order).reduce((state,unit)=>{
      const join=!state.prev?'':state.prev.word&&unit.word&&state.prev.group===unit.group?' ':'\n';
      state.text+=join+textFor(unit);state.prev=unit;return state;
    },{text:'',prev:null}).text;
  }
  function verseOf(unit){
    const m=/^verse:(\d+):(\d+)(?:[-–](\d+))?$/.exec(unit.group);
    return m?{ch:+m[1],v:+m[2],end:+(m[3]||m[2])}:null;
  }
  function formatQuote(items,bookName,faceUnits=[],textFor=u=>u.text,chapterBoundary){
    const list=Array.from(items).sort((a,b)=>a.order-b.order);
    if(!bookName||!list.some(verseOf))return copyText(list,textFor);
    const refs=[...new Set(faceUnits.slice().sort((a,b)=>a.order-b.order).filter(verseOf).map(u=>u.group))];
    const blocks=[];let passages=[],other=[];
    function scripture(){
      if(!passages.length)return;
      const spans=[];let body='',prev=null;
      for(const u of passages){
        const r=verseOf(u),same=prev?.group===u.group,p=prev&&verseOf(prev);
        // A cross-chapter boundary is only consecutive when these are
        // neighbouring verses on the actual page, not merely a chapter apart.
        const consecutive=p&&((r.ch===p.ch&&r.v===p.end+1)||
          (r.ch===p.ch+1&&r.v===1&&(chapterBoundary?chapterBoundary(p):
            refs.includes(prev.group)&&refs.indexOf(u.group)===refs.indexOf(prev.group)+1)));
        if(prev&&!same&&!consecutive)body+='……';
        if(same&&prev.word&&u.word)body+=' ';
        body+=textFor(u);
        if(!same){if(consecutive)spans.at(-1).end=r;else spans.push({start:r,end:r});}
        prev=u;
      }
      const address=spans.map(({start:a,end:b},i)=>{
        const begin=(i&&spans[i-1].end.ch===a.ch?'':a.ch+':')+a.v;
        return begin+(a.ch===b.ch&&a.v===b.end?'':'-'+(a.ch===b.ch?'':b.ch+':')+b.end);
      }).join(',');
      blocks.push(body+'\n( '+bookName+' '+address+' 和合本 )');passages=[];
    }
    function plain(){if(other.length){blocks.push(copyText(other,textFor));other=[];}}
    for(const u of list){if(verseOf(u)){plain();passages.push(u);}else{scripture();other.push(u);}}
    scripture();plain();return blocks.join('\n');
  }
  function clipboardQuote(items,bookName,faceUnits){
    return formatQuote(items,bookName,faceUnits,u=>clipboardText(u.text));
  }
  // The reviewed ink and tags are the same source the renderer uses. Never
  // infer continuation from an adjacent page's text or substitute another edition.
  function physicalClipboardQuote(items,bookName,faceUnits,db,index){
    const local=()=>clipboardQuote(items,bookName,faceUnits),page=db?.pages[index];
    if(!page||page.b<0)return local();
    const selected=new Map(),neighbors=[];
    for(const unit of items){
      if(!verseOf(unit))continue;
      if(!selected.has(unit.group))selected.set(unit.group,[]);
      selected.get(unit.group).push(unit);
    }
    for(const step of [-1,1]){
      let groups=new Set(selected.keys());
      for(let n=index+step;groups.size&&db.pages[n]?.b===page.b;n+=step){
        const tags=db.tags(n);
        groups=new Set(tags.filter(t=>t.role==='body'&&groups.has(t.group)).map(t=>t.group));
        if(groups.size)neighbors.push({n,tags,groups});
      }
    }
    if(!neighbors.length)return local();
    const additions=new Map();
    for(const {n,tags,groups} of neighbors.sort((a,b)=>a.n-b.n)){
      const ink=db.get(n)?.[3];
      if(!ink)throw Error('Missing continuation page');
      tags.forEach((t,j)=>{
        if(t.role!=='body'||!groups.has(t.group))return;
        if(!additions.has(t.group))additions.set(t.group,['','']);
        additions.get(t.group)[n<index?0:1]+=ink[j][4];
      });
    }
    const prefix=new Map(),suffix=new Map();
    for(const [group,[before,after]] of additions){
      const units=selected.get(group).sort((a,b)=>a.order-b.order);
      prefix.set(units[0],before);suffix.set(units.at(-1),after);
    }
    return formatQuote(items,bookName,faceUnits,u=>clipboardText((prefix.get(u)||'')+u.text+(suffix.get(u)||'')));
  }
  function pagesClipboardQuote(faces,db){
    const pages=[...faces].sort((a,b)=>a.index-b.index),blocks=[];
    for(let i=0;i<pages.length;){
      const a=pages[i],physical=db?.pages[a.index]===a.page;
      if(!physical||a.page.b<0){
        blocks.push(clipboardQuote(a.selected.values(),a.bookName,a.units));i++;continue;
      }
      let j=i+1;while(j<pages.length&&db.pages[pages[j].index]===pages[j].page&&pages[j].page.b===a.page.b)j++;
      if(j===i+1){blocks.push(physicalClipboardQuote([...a.selected.values()],a.bookName,a.units,db,a.index));i=j;continue;}
      const selected=[],refs=new Map(),tagCache=new Map(),stride=1000000;
      function fragments(n){
        if(!tagCache.has(n)){
          const groups=new Map();
          db.tags(n).forEach((tag,k)=>{
            if(tag.role!=='body'||!tag.group)return;
            if(!groups.has(tag.group))groups.set(tag.group,[]);
            groups.get(tag.group).push(k);
          });
          tagCache.set(n,groups);
        }
        return tagCache.get(n);
      }
      for(const face of pages.slice(i,j))for(const u of face.selected.values()){
        selected.push({...u,order:face.index*stride+u.order});
        if(verseOf(u)){
          if(!refs.has(u.group))refs.set(u.group,new Set());
          refs.get(u.group).add(face.index);
        }
      }
      // Preserve the entire split verse, without repeating already selected ink.
      for(const [group,seeds] of refs){
        const seen=new Set(seeds);
        for(const seed of seeds)for(const step of [-1,1]){
          for(let n=seed+step;!seen.has(n)&&db.pages[n]?.b===a.page.b;n+=step){
            const indices=fragments(n).get(group);if(!indices?.length)break;
            const ink=db.get(n)?.[3];if(!ink)throw Error('Missing continuation page');
            seen.add(n);selected.push({group,order:n*stride+indices[0],text:indices.map(k=>ink[k][4]).join('')});
          }
        }
      }
      const book=db.books[a.page.b];
      blocks.push(formatQuote(selected,a.bookName,[],u=>clipboardText(u.text),p=>book.versePages[p.ch-1]?.length===p.end));
      i=j;
    }
    return blocks.filter(Boolean).join('\n');
  }
  // Each provider owns only query construction. No network work until submit.
  const defaultEngine=preferences?.defaultEngine??'metaso';
  const searchProviders=preferences?.providers||{metaso:['秘塔 AI 搜索','https://metaso.cn/','q']};
  function buildSearchURL(quote,question,provider=defaultEngine){
    if(!quote?.trim()||!question?.trim()||!Object.hasOwn(searchProviders,provider))return null;
    const [,base,key]=searchProviders[provider],url=new URL(base);
    url.searchParams.set(key,quote.trim()+'\n\n'+question.trim());return url.href;
  }
  // A small page-owned menu, never a native Android select or fullscreen sheet.
  function makeEnginePicker(doc,win,{compact=false,change=()=>{}}={}){
    const prefs=win.V25Preferences,trigger=doc.createElement('button');
    let menu=null,unregister,options=[],listening=false;
    const keys=Object.keys(searchProviders),current=()=>prefs?.get('engine')??defaultEngine;
    trigger.type='button';trigger.className='paper-engine-trigger';trigger.setAttribute('aria-haspopup','menu');
    trigger.setAttribute('aria-expanded','false');
    function update(){
      const id=current(),name=searchProviders[id][0];
      trigger.textContent=compact?'':name;actionLabel(trigger,'选择提问引擎，当前：'+name);
      options.forEach((b,i)=>b.setAttribute('aria-checked',String(keys[i]===id)));
      change(name);
    }
    function place(){
      if(!menu)return;
      if(!trigger.isConnected){close(false);return;}
      const r=trigger.getBoundingClientRect(),v=win.visualViewport,left=v?.offsetLeft||0,top=v?.offsetTop||0,
        right=left+(v?.width||win.innerWidth),bottom=top+(v?.height||win.innerHeight);
      const down=bottom-r.bottom-8,up=r.top-top-8,below=down>=menu.scrollHeight+6||down>=up;
      menu.style.maxHeight=Math.max(40,below?down-4:up-4)+'px';
      menu.style.left=Math.max(left+4,Math.min(r.right-menu.offsetWidth,right-menu.offsetWidth-4))+'px';
      menu.style.top=(below?r.bottom+3:Math.max(top+4,r.top-menu.offsetHeight-3))+'px';
    }
    function outside(e){if(!menu?.contains(e.target)&&!trigger.contains(e.target))close(false);}
    function close(focus=true){
      if(!menu)return;
      unregister?.();unregister=null;doc.removeEventListener('pointerdown',outside,true);
      doc.removeEventListener('focusin',outside,true);
      win.removeEventListener('resize',place);win.visualViewport?.removeEventListener('resize',place);win.visualViewport?.removeEventListener('scroll',place);
      menu.remove();menu=null;options=[];trigger.setAttribute('aria-expanded','false');
      if(focus&&trigger.isConnected)trigger.focus({preventScroll:true});
    }
    function open(){
      if(menu){close();return;}
      menu=doc.createElement('div');menu.className='paper-engine-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','提问引擎');
      options=keys.map(k=>{const b=doc.createElement('button');b.type='button';b.textContent=searchProviders[k][0];
        b.dataset.engine=k;b.setAttribute('role','menuitemradio');b.tabIndex=-1;
        b.addEventListener('click',()=>{prefs?.set('engine',k);close();});menu.append(b);return b;});
      (trigger.closest('dialog[open]')||doc.body).append(menu);trigger.setAttribute('aria-expanded','true');update();place();
      menu.addEventListener('keydown',e=>{
        const i=options.indexOf(doc.activeElement);
        if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();
          options[e.key==='Home'?0:e.key==='End'?keys.length-1:(i+(e.key==='ArrowDown'?1:-1)+keys.length)%keys.length].focus();}
        else if(e.key==='Escape'){e.preventDefault();close();}
        else if(e.key==='Tab'){close();}
      });
      unregister=win.V25OverlayBack?.register(menu,{layer:20000,dismiss:()=>close()});
      doc.addEventListener('pointerdown',outside,true);doc.addEventListener('focusin',outside,true);
      win.addEventListener('resize',place);win.visualViewport?.addEventListener('resize',place);win.visualViewport?.addEventListener('scroll',place);
      options[keys.indexOf(current())].focus({preventScroll:true});
    }
    trigger.addEventListener('click',open);trigger.addEventListener('keydown',e=>{
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!menu)open();}
    });
    if(prefs){win.addEventListener('paper-preferences-changed',update);listening=true;}update();
    return {trigger,dispose(){close(false);if(listening)win.removeEventListener('paper-preferences-changed',update);}};
  }
  function searchWindowFeatures(win){
    const safe='noopener,noreferrer',nav=win.navigator;
    const touchOnly=win.matchMedia?.('(pointer: coarse) and (hover: none)').matches;
    if(nav?.userAgentData?.mobile||/Android|iPhone|iPad|iPod|Mobile/i.test(nav?.userAgent||'')||touchOnly)return safe;
    const size=(available,preferred,margin)=>Number.isFinite(available)&&available>0?Math.min(preferred,Math.max(100,Math.floor(available-margin))):preferred;
    const width=size(win.screen?.availWidth,860,48),height=size(win.screen?.availHeight,740,72);
    return `${safe},popup=yes,width=${width},height=${height}`;
  }
  const captions={'网页搜索':'搜索','在浮窗阅读':'浮窗','另开对照':'对照','加入背经卡片':'背经',
    '写笔记':'笔记','查看资料':'资料','经文问答':'问答','取消高亮':'取消'};
  function actionLabel(button,text){
    button.setAttribute('aria-label',text);button.setAttribute('title',text);
    const caption=button.querySelector?.('[data-action-caption]');
    if(caption)caption.textContent=captions[text]||text;
  }
  function setStudyAvailable(button,available){
    button.disabled=!available;
    const label=button.getAttribute?.('aria-label')||'经文问答';
    button.title=available?label:label==='查看资料'?'所选位置没有笔记或问答':'所选位置没有关联问答';
  }
  function makeToolbar(doc,actions,label,floatLabel='在浮窗阅读'){
    const bar=doc.createElement('div');bar.className='paper-selection-tools';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',label);
    const items=[
      ['复制','copy','M8 6V4.5A1.5 1.5 0 0 1 9.5 3h9A1.5 1.5 0 0 1 20 4.5v12M5.5 7h9a1.5 1.5 0 0 1 1.5 1.5v11a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 19.5v-11A1.5 1.5 0 0 1 5.5 7Z'],
      ['网页搜索','search','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z'],
      ['高亮','highlight','m10 10 6-7 4 3.5-6 7zM10 10l-.4 2.3-1.1 1.4 2.6 2.2 1.2-1.4 2.1-.9','M4 20h11M5.5 12l-1.3-1.1M5 15H3m3.4 2.1-1.3 1.3'],
      [floatLabel,'float',FLOAT_ICON],
      ['加入背经卡片','memorize','M5 6V3h14v3M3 8h18v13H3zM12 11v7m-3.5-3.5h7'],
      ['写笔记','note','M13 4H5v16h14v-8M9 15l1-4 7.8-7.8a1.5 1.5 0 0 1 2.1 2.1L12 13l-3 2Zm-1 2h7'],
      [actions.note?'查看资料':'经文问答','study','M4 5h16v11H9l-5 4V5Zm5 4a3 3 0 0 1 5.6 1.4c0 1.3-2.6 1.5-2.6 2.8m0 1.5h.01'],
      ['退出','exit','m6 6 12 12m0-12L6 18']
    ];
    for(const [name,key,d,glow] of items){
      if(!actions[key])continue;
      const b=doc.createElement('button');b.type='button';b.setAttribute('data-'+key,'');
      const icon=doc.createElementNS(SVG,'svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');icon.setAttribute('focusable','false');
      const line=doc.createElementNS(SVG,'path');line.setAttribute('d',d);icon.appendChild(line);b.appendChild(icon);
      if(glow){const light=doc.createElementNS(SVG,'path');light.setAttribute('d',glow);light.setAttribute('data-pen-glow','');icon.appendChild(light);}
      const caption=doc.createElement('span');caption.setAttribute('data-action-caption','');caption.setAttribute('aria-hidden','true');
      b.appendChild(caption);actionLabel(b,name);
      if(key==='memorize')b.disabled=true;
      if(key==='search')b.setAttribute('aria-expanded','false');
      b.addEventListener('click',actions[key]);bar.appendChild(b);
    }
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel','click','wheel'])bar.addEventListener(type,e=>e.stopPropagation());
    return bar;
  }
  function makeSearchForm(doc,win,quote,{valid,cancel,resize=()=>{}}){
    const form=doc.createElement('form'),label=doc.createElement('label'),field=doc.createElement('textarea');
    const actions=doc.createElement('div'),back=doc.createElement('button'),submit=doc.createElement('button');
    const inbox=win.V25QuestionInbox;
    form.className='paper-search-form';form.setAttribute('role','search');form.setAttribute('aria-label','搜索所选经文');
    if(inbox)form.dataset.questionInbox='';
    label.textContent='想问这段经文什么？';
    field.rows=2;if(!inbox)field.name='question';field.required=true;field.autocomplete='off';field.enterKeyHint='enter';field.placeholder='输入你的问题';
    function grow(){
      field.style.height='auto';field.style.height=(field.scrollHeight+2)+'px';resize();
    }
    field.addEventListener('input',grow);
    let composing=false;
    field.addEventListener('compositionstart',()=>{composing=true;});
    field.addEventListener('compositionend',()=>{composing=false;});
    const caution=doc.createElement('small');caution.className='paper-search-caution';
    caution.textContent='AI搜索引擎的回答可能偏向广义福音派观点，并有可能出现错误，请谨慎参考。';
    back.type='button';back.textContent='取消';back.addEventListener('click',cancel);
    submit.type='submit';
    const split=doc.createElement('div');split.className='paper-engine-split';
    const picker=makeEnginePicker(doc,win,{compact:true,change(name){
      submit.textContent=name.endsWith('搜索')?name:name+' 搜索';
    }});
    split.append(submit,picker.trigger);actions.className='paper-search-actions';actions.append(back,split);
    label.appendChild(field);form.append(label,actions,caution);
    field.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing&&!composing){
      e.preventDefault();if(siteControl)return siteControl.shortcut(e);form.requestSubmit(submit);
    }});
    function prepare(){
      if(composing||!valid(form))return null;
      const url=buildSearchURL(quote,field.value,win.V25Preferences?.get('engine'));
      if(!url)field.focus({preventScroll:true});return url;
    }
    const open=url=>win.open(url,'_blank',searchWindowFeatures(win));
    let siteControl;if(inbox){
      const status=doc.createElement('small');status.className='paper-inbox-status';status.setAttribute('role','status');status.hidden=true;
      form.insertBefore(status,caution);siteControl=inbox.bind({button:submit,field,status,prepare,open});
    }
    form.dispose=()=>{picker.dispose();siteControl?.dispose();};
    // The live inbox handles the original gesture, not submit/requestSubmit:
    // programmatic submissions cannot send drafts or open an extra window.
    form.addEventListener('submit',event=>{event.preventDefault();if(!inbox){const url=prepare();if(url)open(url);}});
    return {form,field};
  }
  async function writeText(win,text){
    try{if(win.navigator?.clipboard?.writeText){await win.navigator.clipboard.writeText(text);return true;}}catch{}
    return false;
  }
  function fallbackCopy(doc,bar,text){
    const field=doc.createElement('textarea');field.className='paper-copy-field';
    field.value=text;field.readOnly=true;field.setAttribute('aria-label','已选文字，可手动复制');
    bar.querySelector('.paper-copy-field')?.remove();bar.appendChild(field);field.focus({preventScroll:true});field.select();
    let ok=false;try{ok=doc.execCommand('copy');}catch{}
    if(ok)field.remove();
    else{field.classList.add('manual');field.focus({preventScroll:true});field.select();}
    return ok;
  }
  function localPoint(svg,x,y){
    try{const p=svg.createSVGPoint();p.x=x;p.y=y;return p.matrixTransform(svg.getScreenCTM().inverse());}catch{return null;}
  }
  function mergeRects(boxes){
    const out=[];
    for(const b of boxes){
      if(!(b.width>0&&b.height>0))continue;
      const p=out.at(-1);
      if(p&&p.line===b.line&&Math.abs(p.y-b.y)<1&&Math.abs(p.height-b.height)<1&&b.x>=p.x&&b.x<=p.x+p.width+.48*p.height){
        p.width=Math.max(p.width,b.x+b.width-p.x);
      }else out.push({...b});
    }
    return out;
  }
  function median(a){return a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];}
  // The sealed OCR tags on some editions lack line metadata. Derive stable
  // row anchors from all body glyphs on the physical face, not from the
  // selected glyphs: punctuation and small verse labels are not baselines.
  function physicalRows(commands){
    const anchors=[[],[]],center=c=>c.y+c.h/2,column=c=>c.x+c.w/2<240?0:1;
    const body=commands.filter(c=>c.physicalInk&&c.role==='body'&&cjk.test(c.text)&&c.h>0&&c.w>0);
    if(!body.length)return new Map();
    const typical=median(body.map(c=>c.h));
    for(const c of body.slice().sort((a,b)=>center(a)-center(b))){
      if(c.h<typical*.62)continue;
      const rows=anchors[column(c)],last=rows.at(-1),y=center(c);
      if(last&&Math.abs(y-last.center)<=typical*.40){
        last.center=(last.center*last.n+y)/++last.n;
      }else rows.push({center:y,n:1});
    }
    const inferred=new Map();
    commands.forEach((c,i)=>{
      if(!c.physicalInk||c.role!=='body')return;
      const col=column(c),rows=anchors[col],y=center(c);
      let nearest=-1,distance=Infinity;
      for(let j=0;j<rows.length;j++){
        const d=Math.abs(y-rows[j].center);if(d<distance){distance=d;nearest=j;}
      }
      if(distance<=typical*.66)inferred.set(i,{key:'ink/'+col+'/'+nearest,center:rows[nearest].center,height:typical});
    });
    return inferred;
  }
  // Paint one even band from first to last selected ink on each physical
  // row. Gaps inside the verse (punctuation and deity spacing) belong to it.
  function verseBands(boxes){
    const rows=new Map(),unknown=[];
    for(const b of boxes){
      if(!(b.width>0&&b.height>0))continue;
      if(b.row==null){unknown.push(b);continue;}
      const row=rows.get(b.row)||[];row.push(b);rows.set(b.row,row);
    }
    return [...Array.from(rows.values(),row=>{
      const x=Math.min(...row.map(b=>b.x)),right=Math.max(...row.map(b=>b.x+b.width));
      const height=row[0].rowHeight??median(row.map(b=>b.height));
      const center=row[0].rowCenter??median(row.map(b=>b.y+b.height/2));
      return {x,y:center-height/2,width:right-x,height};
    }),...mergeRects(unknown)];
  }
  const bandBounds=b=>({x:b.x-.7,y:b.y-.18*b.height,width:b.width+1.4,height:1.36*b.height,rx:1.3});
  function savedBands(words,rows){
    return verseBands(words.map(c=>{
      const r=rows.get(c.index);
      return {x:c.x,y:c.y,width:c.w,height:c.h,row:r?.key??'line',rowCenter:r?.center,rowHeight:r?.height};
    })).map(bandBounds);
  }
  function create({stage,papers,getPage,commands,storage,feedback=()=>{},storageWarning=feedback,crossPage=false,onFloat,onBegin,onMarksChange,scripture,memory,onStudy,hasStudy,onWriteNote}){
    const doc=stage.ownerDocument,win=doc.defaultView,cache=new WeakMap(),session=new Map(),painted=new Map(),focusMarks=new Set();
    const inkNodes={focus:new Set(),selected:new Set()};
    let detachBar=null,flow=null;
    const surface=()=>flow?.host||stage;
    const focusSurface=()=>surface().focus({preventScroll:true});
    // Both views share one selection, one toolbar and one set of mark IDs.
    // A detached view must not own clipboard events or unfinished actions.
    function attachFlow(view){
      reset();flow?.host.removeEventListener('copy',keyboardCopy);flow=view;
      view.host.addEventListener('copy',keyboardCopy);
      return ()=>{
        if(flow!==view)return;
        reset();view.host.removeEventListener('copy',keyboardCopy);flow=null;
      };
    }
    let active=null,bar=null,searchForm=null,focus=null,serial=0,observer=null,refreshFrame=null,suspended=false;
    const recordKey=(page,index,book)=>['paper-bible-highlights-v1',book?.code||page.frontmatter||'cover',index,page.start||'',page.end||''].join(':');
    // The old format is a page-wide array. Keep it as a read-only baseline;
    // independent per-passage overrides prevent two tabs from overwriting
    // unrelated edits, even when their writes land before either storage event.
    // A cheap shared flag avoids mapping every glyph on unannotated pages.
    const unitKey=(key,id)=>key+'~mark~'+id;
    function pageMarks(key){
      let legacy=[],used=false;
      try{legacy=JSON.parse(storage?.getItem(key)||'[]');used=storage?.getItem(key+'~used')==='1';}catch{}
      const baseline=new Set(Array.isArray(legacy)?legacy:[]),local=session.get(key);
      return {possible:used||!!baseline.size||!!local?.size,has(id){
        if(local?.has(id))return local.get(id);
        let v;try{v=storage?.getItem(unitKey(key,id));}catch{}
        return v==='1'||v!=='0'&&baseline.has(id);
      }};
    }
    function model(side,svg){
      const {page,index,books}=getPage(side),prior=cache.get(svg);
      if(prior?.index===index)return prior;
      const nodes=Array.from(svg.querySelectorAll('text[data-role]'));
      const list=commands(page,index,books).filter(c=>c.role!=='footer-rule');
      if(nodes.length!==list.length)return null; // Never select a stale curl face.
      const book=books[page.b],key=recordKey(page,index,book);
      const chapters=new Map(),chapterByInk=new Map();
      if(onStudy&&book?.code)list.forEach((c,i)=>{
        const ch=c.physicalInk&&win.V25StudyQA.chapterOf(c.role,c.ref);
        if(!ch)return;
        const id='chapter:'+book.code+'.'+ch;
        if(!chapters.has(id))chapters.set(id,{id,group:id,text:'',parts:[],object:{code:book.code,ch}});
        const unit=chapters.get(id);unit.parts.push({i,start:0,end:c.text.length});chapterByInk.set(i,unit);
      });
      const entry={svg,index,side,nodes,list,mapping:new WeakMap(),bookName:book?.name,key,page,chapters,chapterByInk,...indexFace(page,list)};
      nodes.forEach((el,i)=>entry.mapping.set(el,i));
      // Independent correction boxes stay outside text[data-role]; physical
      // indices (including erased slots) must never shift by one.
      if(list.some(c=>c.inkExtras||c.selectionExtras)){
        entry.added=new Map();
        for(const el of svg.querySelectorAll('text[data-verse-ink]')){
          const i=Number(el.getAttribute('data-verse-ink')),c=list[i];
          if(c?.index!==i||!(c.inkExtras||c.selectionExtras)||!entry.lookup[i]?.length)continue;
          if(!entry.added.has(i))entry.added.set(i,[]);
          entry.added.get(i).push(el);entry.mapping.set(el,i);
        }
      }
      cache.set(svg,entry);return entry;
    }
    function hit(x,y,target){
      // Do not snap the column, row or paper margin to its nearest verse.
      // Pointer capture is taken at the stage; use the down target when present.
      const ink=el=>el?.closest?.('text[data-role]')||el?.closest?.('text[data-verse-ink]');
      const node=ink(target)||ink(doc.elementFromPoint?.(x,y));
      if(!node)return null;
      const side=papers.findIndex(p=>p.contains(node)),svg=node.ownerSVGElement;
      if(side<0||!svg||svg!==papers[side].querySelector('svg'))return null;
      const entry=model(side,svg),point=localPoint(svg,x,y);
      if(!entry||!point)return null;
      const i=entry.mapping.get(node);if(i===undefined)return null;
      if(entry.nodes[i]!==node){
        const unit=entry.lookup[i][0];
        return unit&&verseOf(unit)&&!unit.word?{entry,unit,point:{x:point.x,y:point.y}}:null;
      }
      if(scripture&&entry.list[i].physicalInk&&entry.list[i].role==='heading')return null;
      let n;
      try{
        let probe=point;
        if(entry.list[i].physicalInk){
          // getCharNumAtPosition consumes the word's own untransformed user space,
          // not the book's 480 x 704 root nor the original PDF pixel rectangle.
          const screen=node.getScreenCTM();if(!screen)return null;
          const q=svg.createSVGPoint();q.x=x;q.y=y;probe=q.matrixTransform(screen.inverse());
        }
        n=node.getCharNumAtPosition(probe);
        if(n<0&&entry.list[i].physicalInk){
          const c=entry.list[i];
          if(point.x>=c.x&&point.x<=c.x+c.w&&point.y>=c.y&&point.y<=c.y+c.h&&
             (entry.chapterByInk.has(i)||entry.lookup[i]?.length&&entry.lookup[i].every(v=>v===entry.lookup[i][0])))n=0;
        }
      }catch{return null;}
      const chapter=entry.chapterByInk.get(i);
      if(chapter&&n>=0)return {entry,unit:chapter,chapter:chapter.object,point:{x:point.x,y:point.y}};
      const unit=entry.lookup[i]?.[n];return unit?{entry,unit,point:{x:point.x,y:point.y}}:null;
    }
    function setGeometry(node,attributes){
      for(const [k,v] of Object.entries(attributes))node.setAttribute(k,String(v));
      return node;
    }
    function tintFragment(group,node,rects,mode){
      if(!rects.length)return;
      // A frontmatter word may share one <text> with several other words.
      // Paint its existing glyph shape in place, clipped to just its letters.
      const id='paper-emphasis-clip-'+(++inkClip),clip=setGeometry(doc.createElementNS(SVG,'clipPath'),{id});
      for(const {x,y,width,height} of mergeRects(rects.map(r=>({x:r.x,y:r.y,width:r.width,height:r.height}))))
        clip.appendChild(setGeometry(doc.createElementNS(SVG,'rect'),{x,y:y-height*.2,width,height:height*1.4}));
      const overlay=node.cloneNode(true);
      for(const attr of ['id','data-role','data-ref','data-qap-mark'])overlay.removeAttribute(attr);
      overlay.setAttribute(EMPHASIS,mode);overlay.setAttribute('clip-path','url(#'+id+')');
      group.append(clip,overlay);
    }
    function draw(token,mode){
      const {entry,unit}=token,svg=entry.svg,boxes=[],verse=!!verseOf(unit)&&!unit.word;
      const body=verse&&unit.parts.some(({i})=>entry.list[i].role==='body');
      const g=doc.createElementNS(SVG,'g');
      g.setAttribute('class','paper-ink-mark paper-ink-mark--'+mode);g.setAttribute('aria-hidden','true');g.setAttribute('pointer-events','none');
      const geometry=mode==='selected'?doc.createElementNS(SVG,'g'):g;
      if(geometry!==g){geometry.setAttribute('data-selection-geometry','');g.appendChild(geometry);}
      if(verse&&entry.rows===undefined)entry.rows=physicalRows(entry.list);
      for(const {i,start,end} of unit.inkParts||unit.parts){
        const node=entry.nodes[i],c=entry.list[i],line=[c.column,c.row,c.y].join('/');
        if(body&&(c.role==='chapter'||c.role==='verse'))continue; // labels are not verse text
        const fallback=entry.rows?.get(i);
        const row=c.column!==''&&c.row!==''&&c.column!=null&&c.row!=null?c.column+'/'+c.row:fallback?.key;
        const rowCenter=fallback?.center,rowHeight=fallback?.height;
        const entire=start===0&&end===c.text.length;
        if(mode!=='saved'&&entire){node.setAttribute(EMPHASIS,mode);inkNodes[mode].add(node);}
        let rects=[];
        try{
          if(c.physicalInk&&entire){
            // Aliases can start on the next line (Gen 44:22). Extend
            // emphasis, never the old band's bounds or toolbar geometry.
            if(body&&(c.inkOwner??c.selectionOwner)!=null)continue;
            if(body&&mode!=='saved'&&(c.inkExtras||c.selectionExtras))for(const el of entry.added?.get(i)||[]){
              el.setAttribute(EMPHASIS,mode);inkNodes[mode].add(el);
            }
            // Use measured ink, not the much larger em-square.
            boxes.push({x:c.x,y:c.y,width:c.w,height:c.h,line,row,rowCenter,rowHeight});continue;
          }
          if(entire)rects=[node.getBBox()];
          else for(let j=start;j<end;j++)rects.push(node.getExtentOfChar(j));
        }catch{continue;}
        if(mode!=='saved'&&!entire)tintFragment(g,node,rects,mode);
        for(const r of rects){
          // The physical word transform is diagonal, including page adaptation.
          if(c.physicalInk)boxes.push({x:r.x*c.sx+c.tx,y:r.y*c.sy+c.ty,width:r.width*c.sx,height:r.height*c.sy,line,row,rowCenter,rowHeight});
          else boxes.push({x:r.x,y:r.y,width:r.width,height:r.height,line,row,rowCenter,rowHeight});
        }
      }
      // Keep optional art beneath the letters, separate from the invisible
      // toolbar geometry and the durable marker.
      const effect=doc.documentElement?.dataset?.bookInk;
      const decorate=body&&mode!=='saved'&&(effect==='line'||effect==='wash'&&!pageMarks(entry.key).has(unit.id));
      if(mode!=='focus'||decorate)for(const b of verse?verseBands(boxes):mergeRects(boxes)){
        const bounds=bandBounds(b);
        if(mode!=='focus')geometry.appendChild(setGeometry(doc.createElementNS(SVG,'rect'),bounds));
        if(decorate){
          const accent=effect==='line'?{x:b.x,y:b.y+1.077*b.height,width:b.width,height:.06*b.height,rx:.025*b.height}:bounds;
          g.appendChild(setGeometry(doc.createElementNS(SVG,'rect'),{...accent,'data-ink-art':effect}));
        }
      }
      if(mode==='saved'||decorate)svg.insertBefore(g,entry.nodes[0]);else svg.appendChild(g);
      return g;
    }
    const markKey=(index,id)=>index+'|'+id;
    function clearEmphasis(mode){
      for(const node of inkNodes[mode])if(node.getAttribute(EMPHASIS)===mode)node.removeAttribute(EMPHASIS);
      inkNodes[mode].clear();
    }
    function clearPaint(){for(const mark of painted.values())mark.remove();painted.clear();clearEmphasis('selected');}
    const location=(page,u)=>u.row?{page,code:u.row.code,ref:u.row.ref}:{page,ref:verseOf(u)?u.group.slice(6):null};
    function verseKey(index,unit){
      if(unit.row)return unit.row.chapter?'':unit.row.id;
      const loc=location(index,unit);
      return loc.ref?scripture.resolve(loc).map(r=>r.id).join('+'):'';
    }
    function paintSelection(){
      clearPaint();
      if(flow){flow.paint(active,focus);return;}
      if(!active?.count)return;
      papers.forEach((paper,side)=>{
        const svg=paper.querySelector('svg'),{index}=getPage(side);
        if(!svg||(!scripture&&!active.faces.has(index)))return;
        const entry=model(side,svg);if(!entry)return;
        const face=active.faces.get(index);
        for(const unit of entry.units){
          const selected=scripture?active.refs.has(verseKey(index,unit)):face?.selected.has(unit.id);
          if(selected)painted.set(markKey(index,unit.id),draw({entry,unit},'selected'));
        }
        for(const [id,unit] of entry.chapters)if(active.chapters.has(id)){
          painted.set(markKey(index,id),draw({entry,unit},'selected'));
        }
      });
    }
    function paintFocus(entry){
      // The same canonical identity used by selection covers both faces,
      // even though the printed fragments have different unit IDs.
      const units=focus.ref?entry.units.filter(unit=>verseKey(entry.index,unit)===focus.ref):
        [entry.chapters.get(focus.unitId)??entry.units.find(unit=>unit.id===focus.unitId)];
      for(const unit of units)if(unit)focusMarks.add(draw({entry,unit},'focus'));
    }
    function refresh(){
      clearPaint();
      clearFocusPaint();
      papers.forEach((paper,side)=>{
        const svg=paper.querySelector('svg');if(!svg)return;
        // A cancelled curl can restore a serialized SVG already containing
        // these groups or emphasis attributes. Rebuild only the current cues.
        for(const kind of ['saved','focus','selected'])for(const g of svg.querySelectorAll('.paper-ink-mark--'+kind))g.remove();
        for(const el of svg.querySelectorAll('text['+EMPHASIS+']'))el.removeAttribute(EMPHASIS);
        const {page,index,books}=getPage(side),key=recordKey(page,index,books[page.b]),saved=pageMarks(key);
        const focused=!flow&&focus&&(focus.ref||focus.key===key);
        if(!saved.possible&&!focused)return;
        const entry=model(side,svg);if(!entry)return;
        if(saved.possible)for(const unit of entry.units)if(saved.has(unit.id))draw({entry,unit},'saved');
        if(focused)paintFocus(entry);
      });
      paintSelection();
      suspended=false;if(bar){bar.hidden=false;anchorBar();}
    }
    function clearFocusPaint(){
      for(const mark of focusMarks)mark.remove();focusMarks.clear();
      clearEmphasis('focus');
    }
    function clearFocus(){clearFocusPaint();focus=null;}
    function isCurrent(t){
      if(t?.unit.row)return !!flow?.host.contains(t.node);
      return !flow&&t&&getPage(t.entry.side).index===t.entry.index&&papers[t.entry.side].querySelector('svg')===t.entry.svg;
    }
    function reset({keepFocus=false}={}){
      serial++;if(!keepFocus)clearFocus();if(refreshFrame!==null)win.cancelAnimationFrame(refreshFrame);refreshFrame=null;observer?.disconnect();observer=null;
      clearPaint();active=null;suspended=false;
      detachBar?.();detachBar=null;searchForm?.dispose?.();bar?.remove();bar=null;searchForm=null;delete surface().dataset.textSelection;
      flow?.paint(null,focus);
    }
    function suspend(){
      if(searchForm){reset({keepFocus:true});return;}
      if(!active)return;
      suspended=true;if(bar)bar.hidden=true;
    }
    function anchorBar(){
      if(!bar||!active||suspended)return;
      const {side,index,point,svg:old}=active.anchor,r=surface().getBoundingClientRect(),svg=flow?null:papers[side].querySelector('svg');
      const sheet=flow?r:svg?.getBoundingClientRect(),scale=flow?1:sheet?.width/480;
      if(!flow&&!crossPage&&(getPage(side).index!==index||svg!==old)){reset();return;}
      if(!scale||!r.width||!r.height)return;
      const px=sheet.left-r.left+point.x*scale,py=sheet.top-r.top+point.y*scale;
      // A reflowed page has no paper zoom to scale controls with the book.
      const compact=crossPage&&!searchForm&&(!!flow||r.width<560||win.matchMedia?.('(pointer: coarse)')?.matches);
      if(compact)bar.dataset.compact='';else delete bar.dataset.compact;
      const inlinePad=6,clear=flow?.safe?.getBoundingClientRect()||r,minY=inlinePad+Math.max(0,clear.top-r.top);
      const availableWidth=r.width-2*inlinePad;
      // A clipped word can share its underlying SVG node with other words;
      // don't let that full node participate in toolbar positioning.
      const picks=flow?flow.rects(searchForm&&active.anchor.key):
        [...painted].map(([key,m])=>({key,box:(m.firstElementChild||m).getBoundingClientRect()}));
      const visible=picks.filter(({box:b})=>
        b.width&&b.height&&Number.isFinite(b.right)&&b.right>r.left&&b.left<r.right&&b.bottom>clear.top&&b.top<clear.bottom);
      // Keep cross-page actions available even when none of the picked ink
      // is on screen. As soon as selected ink returns, use that as the anchor.
      if(crossPage&&!searchForm&&!visible.length){
        active.selectionBox=null;
        bar.dataset.docked='';bar.style.maxWidth=Math.max(1,availableWidth)+'px';
        bar.style.setProperty('--ink-hit-pad','0px');bar.style.left='50%';
        bar.style.top=flow?'calc('+inlinePad+'px + var(--flow-clear-top,0px))':minY+'px';
        bar.style.transform='translateX(-50%)';return;
      }
      delete bar.dataset.docked;
      const displayScale=searchForm||compact?1:scale;
      bar.style.maxWidth=Math.max(1,availableWidth/displayScale)+'px';bar.style.transform='scale('+displayScale+')';
      bar.style.setProperty('--ink-hit-pad',compact?'0px':Math.max(0,(40/scale-28)/2)+'px');
      const bounds=bar.getBoundingClientRect(),pad=6,gap=14*displayScale;
      const within=(v,a,b)=>Math.max(a,Math.min(v,Math.max(a,b)));
      const atAnchor=(flow?visible.some(m=>m.key===active.anchor.key):getPage(side).index===index)&&px>=0&&px<=r.width&&py>=clear.top-r.top&&py<=clear.bottom-r.top;
      let rects=visible.map(({box})=>box);
      if(compact&&rects.length){
        // Widely separated picks should not send the toolbar to the edge of
        // the screen. Use the last selected verse, or the nearest visible one.
        const distance=b=>Math.hypot(px-within(px,b.left-r.left,b.right-r.left),py-within(py,b.top-r.top,b.bottom-r.top));
        rects=[visible.find(m=>m.key===active.anchor.key)?.box||
          rects.reduce((nearest,b)=>distance(b)<distance(nearest)?b:nearest)];
      }
      // Reuse the measured ink instead of scanning the paper again at activation.
      active.selectionBox=compact?rects[0]:visible.find(m=>m.key===active.anchor.key)?.box||rects[0];
      const top=rects.length?Math.min(...rects.map(b=>b.top-r.top)):py;
      const bottom=rects.length?Math.max(...rects.map(b=>b.bottom-r.top)):py;
      const left=rects.length?Math.min(...rects.map(b=>b.left-r.left)):px;
      const right=rects.length?Math.max(...rects.map(b=>b.right-r.left)):px;
      const anchorX=rects.length?within(atAnchor?px:(left+right)/2,Math.max(0,left),Math.min(r.width,right)):px;
      const centered=within(anchorX-bounds.width*.5,inlinePad,r.width-bounds.width-inlinePad);
      const upper=top-gap-bounds.height,lower=bottom+gap,maxY=clear.bottom-r.top-bounds.height-pad;
      let x=centered,y=upper>=minY?upper:lower;
      if(flow&&y===upper){
        const links=visible.find(m=>m.box===rects[0])?.parallel;
        if(links&&links.getBoundingClientRect().bottom>r.top+upper){
          const heading=links.previousElementSibling;
          const above=(heading?.matches('.ft-title')?heading:links).getBoundingClientRect().top-r.top-bounds.height-6;
          if(lower<=maxY)y=lower;
          else if(above>=minY)y=above;
        }
      }
      // In the whole-book view, prefer the desk over covering more body text.
      if(compact&&lower<=maxY&&lower>=sheet.bottom-r.top&&upper+bounds.height>sheet.top-r.top)y=lower;
      if(upper<minY&&lower>maxY){
        if(right+gap+bounds.width<=r.width-inlinePad){x=right+gap;y=py-bounds.height*.5;}
        else if(left-gap-bounds.width>=inlinePad){x=left-gap-bounds.width;y=py-bounds.height*.5;}
        else y=top-(clear.top-r.top)>clear.bottom-r.top-bottom?minY:maxY;
      }
      bar.style.left=x+'px';bar.style.top=within(y,Math.min(minY,Math.max(pad,maxY)),maxY)+'px';
    }
    function schedule(){if(active&&refreshFrame===null)refreshFrame=win.requestAnimationFrame(()=>{refreshFrame=null;anchorBar();});}
    const print=scripture&&win.V25OriginalData,printedUnits=new Map();
    const fallbackTarget=row=>({key:'paper-bible-highlights-v1:library:'+row.id,id:'verse'});
    function printedPage(index,code){
      const page=print?.pages[index],book=print?.books[page?.b];
      return book?.code===code?{page,book,key:recordKey(page,index,book)}:null;
    }
    function printedTargets(index,code,id){
      const face=printedPage(index,code);
      if(!face)return [];
      let byVerse=printedUnits.get(index);
      if(!byVerse){
        byVerse=new Map();
        const list=commands(face.page,index,print.books).filter(c=>c.role!=='footer-rule');
        for(const u of indexFace(face.page,list).units){
          if(!verseOf(u))continue;
          for(const row of scripture.resolve(location(index,u))){
            if(!byVerse.has(row.id))byVerse.set(row.id,[]);
            byVerse.get(row.id).push({key:face.key,id:u.id});
          }
        }
        if(printedUnits.size>=24)printedUnits.delete(printedUnits.keys().next().value);
        printedUnits.set(index,byVerse);
      }
      return byVerse.get(id)||[];
    }
    function targetsFor(row){
      // The physical key remains the interoperable annotation store. Walk
      // both directions from the verse's first leaf for any split fragments.
      const hits=Number.isInteger(row.page)?[...printedTargets(row.page,row.code,row.id)]:[];
      if(Number.isInteger(row.page))for(const dir of [-1,1]){
        for(let n=row.page+dir;;n+=dir){
          const part=printedTargets(n,row.code,row.id);
          if(!part.length)break;
          hits.push(...part);
        }
      }
      return hits.length?hits:[fallbackTarget(row)];
    }
    // Ordinary text is available without the page images. Probe only a page
    // with existing marks or an explicit pen action. targetsFor also reads
    // the first blank neighbour beyond each end of a split verse.
    const delivery=win.V25PaperDelivery,loadingInk=new Map();
    function inkPages(rows){
      const ids=new Set();
      for(const row of rows)if(Number.isInteger(row.page)){
        const group=delivery.pagesFor(row.page&~1);
        group.forEach(n=>ids.add(n));ids.add(Math.min(...group)-1);ids.add(Math.max(...group)+1);
      }
      return [...ids];
    }
    function inkReady(row){
      if(!delivery||!flow)return true;
      const pages=inkPages([row]);
      if(delivery.ready(pages))return true;
      const key=pages.join(','),view=flow;
      if(loadingInk.get(key)!==view){
        loadingInk.set(key,view);
        const done=()=>{if(loadingInk.get(key)===view)loadingInk.delete(key);};
        delivery.ensure(pages).then(()=>{
          done();if(flow!==view)return;
          onMarksChange?.();if(active)syncPen();
        },done); // An explicit pen action retries and reports load failures.
      }
      return false;
    }
    function verseMarksReader(){
      const memo=new Map();
      const marks=key=>{if(!memo.has(key))memo.set(key,pageMarks(key));return memo.get(key);};
      return row=>{
        const fallback=fallbackTarget(row);
        if(marks(fallback.key).has(fallback.id))return true;
        // Most pages have no marks; avoid reconstructing their print units
        // simply because a floating chapter is scrolled into view.
        const possible=Number.isInteger(row.page)&&[-1,0,1].some(offset=>{
          const p=printedPage(row.page+offset,row.code);return p&&marks(p.key).possible;
        });
        return possible&&inkReady(row)&&targetsFor(row).every(({key,id})=>marks(key).has(id));
      };
    }
    function writeMarks(entries,value,receipt){
      let durable=true;
      for(const {key,id} of entries){
        try{
          const k=unitKey(key,id),old=storage.getItem(k);
          // Unknown styles belong to another writer, not our binary gold pen.
          if(old!=null&&old!=='0'&&old!=='1'){durable=false;continue;}
          // Never leave a persisted mark without its page flag. A failed
          // flag may read as "1" from RAM and still needs a retry.
          const flag=key+'~used',ready=storage.getItem(flag)==='1'&&!storage.isPending?.(flag);
          // A signed-in profile writes the whole record and can queue this
          // mark with its volatile page flag. Guest RAM alone cannot do so.
          if(ready||storage.setItem(flag,'1')!==false||storage.profileRetains?.(flag,'1')){
            const bit=value?'1':'0',saved=storage.setItem(k,bit)!==false;
            if(saved||storage.profileRetains?.(k,bit)){
              if(!saved||storage.isPending?.(flag)||storage.isPending?.(k))durable=false;
              else if(receipt)receipt.saved=true;
              session.get(key)?.delete(id);continue;
            }
          }
        }catch{/* A plain Storage implementation throws instead of returning false. */}
        durable=false;
        if(!session.has(key))session.set(key,new Map());
        session.get(key).set(id,value);
      }
      return durable;
    }
    function changedMarks(){
      // The exposed under-sheet during a turn may be a destination face.
      // Never refresh that SVG with marks from the current spread.
      if(stage.dataset.foldProgress===undefined&&stage.dataset.jumpState!=='running'&&stage.dataset.foldState!=='dragging')refresh();
      onMarksChange?.();
    }
    // The list is a projection of the reader's durable marks, not the
    // transient focus, selection or failed writes in pageMarks(). Resolve
    // legacy page arrays and independent overrides before loading any ink.
    function inkIndex(){
      const ink=storage.persistedInk(),pages=new Map();
      for(const [k,v] of ink){
        const sep=k.indexOf('~mark~'),key=sep<0?k:k.slice(0,sep);
        if(k.endsWith('~used')||sep>=0&&v!=='1')continue;
        let ids;
        if(sep>=0)ids=[k.slice(sep+6)];
        else try{ids=JSON.parse(v);}catch{continue;}
        if(!Array.isArray(ids))continue;
        for(const id of ids){
          if(typeof id!=='string')continue;
          const override=ink.get(unitKey(key,id));
          if(override!=null&&override!=='1')continue;
          if(!pages.has(key))pages.set(key,new Set());
          pages.get(key).add(id);
        }
      }
      return pages;
    }
    function physicalPages(index){
      const ids=new Set();
      for(const key of index.keys()){
        const match=/^paper-bible-highlights-v1:([A-Z0-9]{3}):(\d+):/.exec(key);
        if(match&&printedPage(+match[2],match[1])?.key===key)ids.add(+match[2]);
      }
      return [...ids];
    }
    // Called only on explicit entry to the highlights desk. Paper packs are
    // shared with the reader. Loading doesn't create any temporary marks.
    async function prepareHighlights(){
      const delivery=win.V25PaperDelivery;
      if(delivery)await delivery.ensure(physicalPages(inkIndex()));
    }
    function savedFragments(wanted){
      const pages=inkIndex(),fragments=[];
      if(win.V25PaperDelivery&&!win.V25PaperDelivery.ready(physicalPages(pages)))
        throw Error('高亮已更新，请重新读取。');
      for(const [key,ids] of pages){
        const fallback=/^paper-bible-highlights-v1:library:([A-Z0-9]{3})\.(\d{1,3}:\d{1,3})$/.exec(key);
        if(fallback){
          const [row]=scripture.resolve({code:fallback[1],ref:fallback[2]});
          if(row&&ids.has('verse')&&fallbackTarget(row).key===key&&(!wanted||wanted.has(row.id)))
            fragments.push({...fallbackTarget(row),row});
          continue;
        }
        const m=/^paper-bible-highlights-v1:([A-Z0-9]{3}):(\d+):/.exec(key);
        if(!m||printedPage(+m[2],m[1])?.key!==key)continue;
        // Check the actual unit fingerprint, not just its verse number:
        // superseded OCR identifiers may still coexist with a newer removal.
        for(const id of ids){
          const ref=/^verse:(\d{1,3}:\d{1,3}(?:[-–]\d{1,3})?)@\d+:[a-z0-9]+$/.exec(id)?.[1];
          if(!ref)continue;
          for(const row of scripture.resolve({code:m[1],ref})){
            if(wanted&&!wanted.has(row.id))continue;
            if(printedTargets(+m[2],m[1],row.id).some(u=>u.id===id))fragments.push({key,id,row});
          }
        }
      }
      return fragments;
    }
    // Build runs only after resolving the actual print units and duplicate
    // fragments. Neither page boundaries nor the five-verse card rule apply.
    function savedRows(){
      const runs=[];
      for(const row of scripture.from(savedFragments().map(f=>f.row),true)){
        const run=runs.at(-1),last=run?.at(-1);
        if(last?.code===row.code&&last.ch===row.ch&&last.hi+1===row.lo)run.push(row);
        else runs.push([row]);
      }
      return runs.map(rows=>{
        const a=rows[0],b=rows.at(-1),ref=scripture.label(a,b);
        return {id:a.code+'.'+ref,code:a.code,ref,ch:a.ch,lo:a.lo,hi:b.hi,label:a.name+' '+ref,rows};
      });
    }
    function inkSelection(locations,chapters){
      const whole=chapters.flatMap(({code,ch})=>scripture.index(code)?.chunks.find(c=>c.chapter===ch)?.rows||[]);
      return scripture.from([...locations,...whole],true);
    }
    const verseHighlights=scripture&&{
      reader:verseMarksReader,prepare:prepareHighlights,selection:inkSelection,savedRows,
      // A sync may already have removed all or some of a verse. Never
      // toggle it back on; clear only live fragments, including library ink.
      remove(rows){
        if(!rows.length)return null;
        try{
          const found=savedFragments(new Set(rows.flatMap(item=>item.rows||[item]).map(row=>row.id)));
          if(!found.length)return {remove:true,durable:true};
          const written=writeMarks(found,false),ink=storage.persistedInk();
          changedMarks();
          return {remove:true,durable:written&&found.every(({key,id})=>ink.get(unitKey(key,id))==='0')};
        }catch{return {remove:true,durable:false};}
      },
      toggle(rows,remove=rows.every(verseMarksReader()),receipt){
        if(!rows.length)return null;
        // Respect the visible pen intent, even if the other view or a sync
        // has changed a mark while its print units were loading.
        const entries=new Map(),pages=new Map();
        for(const row of rows){
          const targets=targetsFor(row);
          if(remove)targets.push(fallbackTarget(row));
          for(const item of targets){
            const {key,id}=item,k=unitKey(key,id);
            if(!pages.has(key))pages.set(key,pageMarks(key));
            if(pages.get(key).has(id)===remove||session.get(key)?.has(id)||storage?.isPending?.(k))entries.set(k,item);
          }
        }
        const durable=writeMarks(entries.values(),!remove,receipt);changedMarks();
        return {remove,durable};
      }
    };
    function highlightEntries(){
      const result=new Map(),add=(key,id)=>result.set(key+'|'+id,{key,id});
      const db=scripture&&win.V25OriginalData;
      for(const face of active.faces.values())for(const unit of face.selected.values()){
        add(face.key,unit.id);
        if(!db)continue;
        // Keep existing print annotation IDs, including both fragments of a
        // single logical verse. They are not the source of its copied text.
        const book=db.books[face.page.b],ref=verseKey(face.index,unit);
        for(const step of [-1,1])for(let n=face.index+step;db.pages[n]?.b===face.page.b;n+=step){
          if(!db.tags(n).some(t=>t.role==='body'&&t.ref===unit.group.slice(6)))break;
          const p=db.pages[n],key=recordKey(p,n,book),list=commands(p,n,db.books).filter(c=>c.role!=='footer-rule');
          for(const u of indexFace(p,list).units)if(verseKey(n,u)===ref)add(key,u.id);
        }
      }
      return [...result.values()];
    }
    const selectedInk=()=>active.highlights??=inkSelection(pickedLocations(),[...active.chapters.values()]);
    function allSaved(){
      if(!active.count)return false;
      if(flow)return !!selectedInk().length&&selectedInk().every(verseMarksReader());
      return !active.chapters.size&&(active.highlights??=highlightEntries()).every(({key,id})=>pageMarks(key).has(id));
    }
    let penJob=0;
    async function highlight(){
      if(!active?.count||active.chapters.size&&!flow)return;
      const receipt={},remove=flow?bar.querySelector('[data-highlight]').getAttribute('aria-pressed')==='true':allSaved();
      let durable;
      if(flow){
        const rows=selectedInk(),ids=delivery&&inkPages(rows);
        if(!rows.length)return;
        if(delivery&&!delivery.ready(ids)){
          const ticket=++penJob,version=serial;
          const live=()=>ticket===penJob&&version===serial&&!!active;
          try{await delivery.ensure(ids);}
          catch{if(live())storageWarning('书页未能载入，请再试一次');return;}
          if(!live())return;
        }
        durable=verseHighlights.toggle(rows,remove,receipt).durable;
        reset();
      }else{
        durable=writeMarks(active.highlights,!remove,receipt);
        reset();changedMarks();
      }
      const message=remove?'已取消高亮':'已高亮';
      if(durable)feedback(message);
      else storageWarning(message+(receipt.saved?'（部分仅本次阅读有效）':'（仅本次阅读）'));
    }
    function toggle(t){
      serial++;
      const {index,side,key,bookName,page,units,svg}=t.entry,id=t.unit.id,k=markKey(index,id);
      if(t.chapter){
        active.highlights=null;
        if(active.chapters.delete(id))active.count--;
        else{active.chapters.set(id,t.chapter);active.count++;}
        active.anchor={index,side,key:k,point:t.point};
        paintSelection();syncPen();anchorBar();return;
      }
      const ref=scripture?verseKey(index,t.unit):null;
      if(scripture&&!ref){feedback('请选择有经文节号的正文');return;}
      const picked=ref?active.refs.get(ref):null,previous=picked||{index,id};
      const old=active.faces.get(previous.index);
      if(old?.selected.delete(previous.id)){
        const oldKey=markKey(previous.index,previous.id);
        painted.get(oldKey)?.remove();painted.delete(oldKey);active.count--;
        if(ref)active.refs.delete(ref);
        if(!old.selected.size)active.faces.delete(previous.index);
      }else{
        let face=active.faces.get(index);
        if(!face){face={index,key,bookName,page,units,selected:new Map()};active.faces.set(index,face);}
        face.selected.set(id,t.unit);active.count++;
        if(ref)active.refs.set(ref,{index,id});
        else painted.set(k,draw(t,'selected'));
      }
      if(scripture)paintSelection();
      active.highlights=null;
      active.anchor={index,side,key:k,point:t.point,...(!crossPage&&{svg})};
      bar.querySelector('.paper-copy-field')?.remove();syncPen();anchorBar();
    }
    function syncPen(){
      const size=active.count,chapterCount=active.chapters.size,verseOnly=!!size&&!chapterCount;
      for(const key of ['copy','search','float','highlight']){
        const action=bar.querySelector('[data-'+key+']');if(action)action.disabled=!verseOnly;
      }
      if(memory)bar.querySelector('[data-memorize]').disabled=!verseOnly||!memory.accepts(pickedLocations());
      if(onStudy)setStudyAvailable(bar.querySelector('[data-study]'),!!size&&hasStudy(pickedLocations(),[...active.chapters.values()]));
      if(onWriteNote)bar.querySelector('[data-note]').disabled=!size;
      if(crossPage){
        bar.dataset.pages=String(active.faces.size);
        bar.setAttribute('aria-label',size?'经文选区，已选 '+size+' 项':'经文选区');
      }
      const pen=bar.querySelector('[data-highlight]'),marked=allSaved();
      if(flow)pen.disabled=!size||!selectedInk().length;
      pen.setAttribute('aria-pressed',String(marked));actionLabel(pen,marked?'取消高亮':'高亮');
    }
    // Clipboard event for Ctrl/Cmd+C on the focused paper reader. Inputs
    // (including the search box and manual-copy fallback) keep normal Copy.
    function selectionQuote(){
      if(scripture)return scripture.quote(pickedLocations());
      return pagesClipboardQuote(active.faces.values(),win.V25OriginalData);
    }
    function keyboardCopy(e){
      if(!active?.count||active.chapters.size||searchForm&&crossPage||suspended||!e.clipboardData||
        e.target?.closest?.('textarea,input,[contenteditable]'))return;
      let text;
      try{text=selectionQuote();}catch{e.preventDefault();feedback('未能读取完整经文，请重试');return;}
      try{e.clipboardData.setData('text/plain',text);}
      catch{return;}
      e.preventDefault();reset();feedback('\u5df2\u590d\u5236\u9009\u4e2d\u6587\u5b57');
    }
    stage.addEventListener('copy',keyboardCopy);
    async function copy(){
      if(!active?.count||active.chapters.size||suspended)return;
      const version=serial;
      let text;
      try{text=selectionQuote();}catch{feedback('未能读取完整经文，请重试');return;}
      const ok=await writeText(win,text);
      if(version!==serial||!active)return;
      if(!ok&&!fallbackCopy(doc,bar,text)){feedback('浏览器未允许自动复制，请手动复制已选文字');anchorBar();return;}
      reset();feedback('已复制选中文字');
    }
    function closeSearch(){
      if(!searchForm)return;
      if(crossPage){reset();focusSurface();return;}
      searchForm.dispose?.();searchForm.remove();searchForm=null;delete bar.dataset.searchOpen;
      const search=bar.querySelector('[data-search]');
      search.setAttribute('aria-expanded','false');anchorBar();search.focus({preventScroll:true});
    }
    function openSearch(){
      if(searchForm||!active?.count||active.chapters.size)return;
      let quote;try{quote=selectionQuote();}catch{feedback('未能读取完整经文，请重试');return;}
      if(!quote.trim())return;
      const {form,field}=makeSearchForm(doc,win,quote,{valid:form=>searchForm===form&&!!active,cancel:closeSearch,resize:anchorBar});
      searchForm=form;bar.dataset.searchOpen='true';
      if(crossPage){serial++;active.faces.clear();active.refs.clear();active.count=0;clearPaint();delete surface().dataset.textSelection;flow?.paint(null,focus);}
      bar.querySelector('[data-search]').setAttribute('aria-expanded','true');
      bar.appendChild(form);anchorBar();field.focus({preventScroll:true});
    }
    const pickedLocations=()=>[...active.faces.values()].flatMap(face=>[...face.selected.values()].map(unit=>location(face.index,unit)));
    function floatSelection(){if(active?.count&&!active.chapters.size&&onFloat(pickedLocations()))reset();}
    function studySelection(){
      if(active?.count&&onStudy(pickedLocations(),[...active.chapters.values()],surface()))reset();
    }
    function noteSelection(){
      if(active?.count&&onWriteNote(pickedLocations(),[...active.chapters.values()],surface()))reset();
    }
    function initBar(){
      bar=makeToolbar(doc,{copy,search:openSearch,highlight,
        memorize:memory&&(()=>{if(active&&!active.chapters.size&&memory.add(pickedLocations(),feedback))reset();}),
        float:onFloat&&floatSelection,note:onWriteNote&&noteSelection,study:onStudy&&studySelection,
        exit:()=>{reset();focusSurface();}},crossPage?'经文选区':'本页选文');
      surface().appendChild(bar);
      detachBar=win.V25OverlayBack?.register(bar,{layer:50,
        dismiss:()=>{if(searchForm)closeSearch();else{reset();focusSurface();}}});
      if(crossPage){
        // A compatibility click from a verse must not activate tools that
        // appeared under the finger. Require a real press on that button.
        let pressed=null;
        bar.addEventListener('pointerdown',e=>{
          const button=e.target.closest('button');
          // Chromium can snap a touch to a nearby control even on pointerdown.
          pressed=button&&(e.pointerType!=='touch'||button.contains(doc.elementFromPoint(e.clientX,e.clientY)))?button:null;
        },true);
        bar.addEventListener('pointercancel',()=>{pressed=null;});
        bar.addEventListener('click',e=>{
          const button=e.target.closest('button'),previous=pressed;pressed=null;
          if(button&&e.detail!==0&&button!==previous){e.preventDefault();e.stopImmediatePropagation();}
        },true);
      }
      bar.addEventListener('keydown',e=>{
        if(searchForm)e.stopPropagation(); // Editing keys must not turn/zoom the book.
        if(e.key==='Escape'){e.stopPropagation();e.preventDefault();if(searchForm)closeSearch();else{reset();focusSurface();}}
      });
      if(!flow&&win.MutationObserver){observer=new win.MutationObserver(schedule);observer.observe(stage,{attributes:true,attributeFilter:['data-scale','data-x','data-y']});}
    }
    function sameFace(t){if(crossPage||t.entry.svg===active.anchor.svg)return true;feedback('只能选择同一页的文字；请先复制或退出');return false;}
    function tap(t){
      if(!isCurrent(t))return false;
      if(searchForm&&crossPage)reset();
      if(active){if(!searchForm&&sameFace(t))toggle(t);return true;}
      clearFocus();
      const ref=scripture&&crossPage&&!t.chapter?verseKey(t.entry.index,t.unit):'';
      focus={key:t.entry.key,unitId:t.unit.id,ref};
      if(flow){flow.paint(null,focus);return true;}
      if(!ref)focusMarks.add(draw(t,'focus'));
      else papers.forEach((paper,side)=>{
        const svg=paper.querySelector('svg'),entry=svg&&model(side,svg);
        if(entry)paintFocus(entry);
      });
      return true;
    }
    function hold(t){
      if(!isCurrent(t))return false;
      if(searchForm&&crossPage)reset();
      const ref=scripture&&(t.chapter?t.unit.id:verseKey(t.entry.index,t.unit));
      if(scripture&&!ref){feedback('请选择有经文节号的正文');return false;}
      if(active){
        const already=t.chapter?active.chapters.has(ref):ref?active.refs.has(ref):active.faces.get(t.entry.index)?.selected.has(t.unit.id);
        if(!searchForm&&sameFace(t)&&!already)toggle(t);return true;
      }
      onBegin?.();clearFocus();active={faces:new Map(),refs:new Map(),chapters:new Map(),count:0,anchor:null};surface().dataset.textSelection='active';initBar();toggle(t);focusSurface();return true;
    }
    stage.addEventListener('contextmenu',e=>{
      if(e.target?.closest?.('.paper-selection-tools'))return;
      // iOS can send contextmenu before a synthetic click after a touch hold.
      if((e.pointerType!=='mouse'||active)&&hit(e.clientX,e.clientY,e.target))e.preventDefault();
    });
    let syncFrame=null;
    function changed(e){
      if(e.key!=null&&!e.key.startsWith('paper-bible-highlights-v1:'))return;
      if(syncFrame!==null)return;
      const sync=()=>{syncFrame=null;
        // A turning surface temporarily contains the *destination* SVG.
        // Normal finish/return already restores its marks after the handoff.
        changedMarks();if(active)syncPen();
      };
      if(win.requestAnimationFrame)syncFrame=win.requestAnimationFrame(sync);else sync();
    }
    win.addEventListener?.('storage',changed);
    const accountChanged=e=>changed(e.detail||{});
    win.addEventListener?.('paper-account-data',accountChanged);
    // A failed write belongs to the old reader, never to a new identity.
    const changeScope=()=>{session.clear();reset();};
    win.addEventListener?.('paper-note-scope-changed',changeScope);
    win.addEventListener?.('v25-ink-change',refresh);
    return {selectionBox:()=>active?.selectionBox,hit,tap,hold,reset,refresh,suspend,verseHighlights,attachFlow,reanchor:schedule,
      repaintFlow(){if(flow){flow.paint(active,focus);schedule();}},
      isActive:()=>!!active&&(!crossPage||!searchForm),destroy(){
        reset();flow?.host.removeEventListener('copy',keyboardCopy);flow=null;
        stage.removeEventListener?.('copy',keyboardCopy);if(syncFrame!==null)win.cancelAnimationFrame(syncFrame);
        win.removeEventListener?.('storage',changed);win.removeEventListener?.('paper-account-data',accountChanged);
        win.removeEventListener?.('paper-note-scope-changed',changeScope);win.removeEventListener?.('v25-ink-change',refresh);
      }};
  }
  return {create,indexFace,copyText,formatQuote,clipboardQuote,physicalClipboardQuote,pagesClipboardQuote,clipboardText,buildSearchURL,searchWindowFeatures,makeToolbar,makeSearchForm,makeEnginePicker,writeText,fallbackCopy,actionLabel,setStudyAvailable,mergeRects,verseBands,physicalRows,savedBands,FLOAT_ICON};
});
