/* Two views of one edition. Only the active view writes the shared bookmark.
   Display preferences are local to this device, independent of account data. */
(function(win){
  'use strict';
  const doc=win.document,root=doc.documentElement,$=id=>doc.getElementById(id);
  // This is an optional view. Never hide the paper if any of the layout,
  // gesture, or theme resources failed to arrive (also for saved flow mode).
  const style=win.getComputedStyle(root);
  if(!win.V25FlowText?.create||!win.V25FlowActions?.create||!win.V25PrintFonts?.panel||
     ['--v25-flow-layout','--v25-flow-text','--v25-flow-actions','--read-bg'].some(k=>!style.getPropertyValue(k).trim()))return;
  const key='paper:v25:reading-display:1',mq=win.matchMedia('(prefers-color-scheme: dark)');
  const defaults={mode:'paper',theme:'paper',font:'song',size:20,line:1.9,gap:.65,pad:18,verses:false};
  const fonts={song:'var(--serif, PaperSerif, serif)',sans:'var(--ui, system-ui, sans-serif)',system:'serif'};
  const themes={paper:'纸本',white:'纯白',dim:'深灰',black:'纯黑',auto:'系统'};
  const limits={size:[14,36],line:[1.4,2.5],gap:[0,1.8],pad:[8,48]};
  const prefs={...defaults};
  // Paper-only: resetting the flow layout must not reset the navigation choice.
  const edgeNavigation=root.hasAttribute('data-edge-navigation');
  if(edgeNavigation)prefs.columnNav='map';
  // These control display only. Neither changing presets nor switching modes
  // writes an annotation or a chapter preference.
  const inkKey='paper:v25:ink-style:1';
  const inks={warm:'暖棕红',wine:'深酒红',red:'朱砂红',wash:'淡红底',shadow:'轻投影',line:'细底线'};
  const markers={gold:'浅金',mint:'薄荷绿',sky:'天蓝'};
  let ink='red',marker='gold';
  try{
    const saved=JSON.parse(localStorage.getItem(inkKey)||'{}');
    if(Object.hasOwn(inks,saved.ink))ink=saved.ink;
    if(Object.hasOwn(markers,saved.marker))marker=saved.marker;
  }catch{}
  function inkStyle(){
    root.dataset.bookInk=ink;root.dataset.bookMarker=marker;
  }
  inkStyle();
  try{
    const saved=JSON.parse(localStorage.getItem(key)||'{}');
    if(edgeNavigation&&saved.columnNav==='icon')prefs.columnNav='icon';
    if(saved.mode==='flow')prefs.mode='flow';
    if(Object.hasOwn(fonts,saved.font))prefs.font=saved.font;
    if(Object.hasOwn(themes,saved.theme))prefs.theme=saved.theme;
    prefs.verses=saved.verses===true;
    for(const [k,[min,max]] of Object.entries(limits))if(Number.isFinite(saved[k])&&saved[k]>=min&&saved[k]<=max)prefs[k]=saved[k];
  }catch{}
  if(edgeNavigation)root.dataset.columnNav=prefs.columnNav;
  function color(){
    const theme=prefs.theme==='auto'?(mq.matches?'dim':'paper'):prefs.theme;
    if(theme==='paper')delete root.dataset.readingTheme;
    else root.dataset.readingTheme=theme;
    win.dispatchEvent(new Event('v25-theme-change'));
  }
  color();
  // This is a wake-up signal only. The host checks the local top frame
  // itself; neither a URL nor user data is passed across this boundary.
  if(win.BRBReadingBars){
    const syncBars=()=>win.BRBReadingBars.refresh();
    new MutationObserver(syncBars).observe(root,{attributes:true,
      attributeFilter:['data-reading-mode','data-reader-chrome','data-reading-theme']});
    win.addEventListener('pageshow',syncBars);
    syncBars();
  }
  mq.addEventListener?.('change',()=>{if(prefs.theme==='auto')color();});
  const icon=d=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
  const left='M15 5l-7 7 7 7',right='M9 5l7 7-7 7';
  const bookIcon='M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14';
  const lines='M4 5h16M4 10h16M4 15h16M4 20h10';
  const gear='M10 2h4l.6 2.6 2.3 1.3 2.6-.8 2 3.5-2 1.9v3l2 1.9-2 3.5-2.6-.8-2.3 1.3L14 22h-4l-.6-2.6-2.3-1.3-2.6.8-2-3.5 2-1.9v-3l-2-1.9 2-3.5 2.6.8 2.3-1.3zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0';
  const button=(id,label,content)=>'<button type="button" id="'+id+'" aria-label="'+label+'">'+content+'</button>';
  function mount(api){
    const {stage,scripture,paper,selection,compare,memory,study,feedback,citationLinks,storage}=api;
    if(!selection?.attachFlow||!selection?.verseHighlights)return;
    const settings=$('study-settings'),more=$('memory-more');
    let engine,actions,last,writeTimer,recorded,restoring=false,retryPosition=false;
    const section=doc.createElement('section');
    section.id='flow-reader';section.hidden=true;
    section.setAttribute('aria-label','普通读经');
    section.innerHTML='<header class="flow-head">'+button('flow-books','选择书卷',icon(bookIcon))+
      '<div>'+button('flow-prev','上一章',icon(left))+
      '<button id="flow-location" type="button" aria-haspopup="dialog"><span></span>'+icon('M6 9l6 6 6-6')+'</button>'+
      button('flow-next','下一章',icon(right))+'</div>'+button('flow-style','读经设置',icon(gear))+
      '</header><div id="flow-paper" tabindex="-1"></div><div class="flow-safe" aria-hidden="true"></div>';
    stage.after(section);
    section.insertAdjacentHTML('afterend',button('paper-style','读经设置',icon(gear)));
    for(const id of ['paper-style','flow-style']){
      const entry=$(id);
      entry.title='读经设置';entry.setAttribute('aria-haspopup','dialog');entry.setAttribute('aria-controls','rd-sheet');
    }
    const host=$('flow-paper'),safe=section.querySelector('.flow-safe');
    const nav=$('flow-location');
    host.addEventListener('pointercancel',api.resetTap,{passive:true});
    // The second release can put a chapter arrow or history tab directly
    // under the finger. Consume only its compatibility click, never a new tap.
    let revealed=null;
    win.addEventListener('pointerdown',()=>{revealed=null;},true);
    win.addEventListener('click',e=>{
      const last=revealed;revealed=null;
      if(!last||!e.detail||performance.now()>last.until)return;
      if(e.pointerId===last.id||Math.hypot(e.clientX-last.x,e.clientY-last.y)<12){
        e.preventDefault();e.stopImmediatePropagation();
      }
    },true);
    const show=()=>win.PaperImmersion?.showChrome();
    const display=()=>({...prefs,face:prefs.font,font:fonts[prefs.font]});
    const actionsOff=()=>actions?.close();
    function locate(row){
      if(!row)return null;
      const page=row.page??paper.lookup(row.code,row.ref);
      if(!Number.isInteger(page))return null;
      return {page,bookCode:row.code,bookName:row.name,ref:row.ref};
    }
    function location(){return locate(last);}
    // The verse wins, not a stale camera. A neutral double-page pose keeps
    // the portable backup compatible with readers that predate reflow.
    function flush(kind='advance',entryId){
      clearTimeout(writeTimer);
      const loc=location();
      if(!engine||!loc||restoring)return;
      const record=kind==='jump'||recorded!==last.id;
      if(!record&&!retryPosition)return;
      // A quota failure retains the verse in memory. Retry on the next
      // lifecycle flush, without creating another navigation/history event.
      try{
        retryPosition=storage?.setItem('paper-bible-position-v1',JSON.stringify({...loc,spread:loc.page&~1,
          zoom:1,centerX:480,centerY:352,focus:'fit',layout:'flow',
          explicitRef:true,edition:win.BIBLE_DATA.edition}))===false;
      }catch{
        if(!retryPosition)feedback('未能保存阅读位置，重新打开时可能回到之前的位置');
        retryPosition=true;
      }
      if(record){recorded=last.id;api.onRecord(loc,kind,entryId);}
    }
    function changed(row){
      if(!row||row===last)return;
      const chapter=last?.code!==row.code||last.ch!==row.ch;
      last=row;
      if(chapter){
        nav.firstElementChild.textContent=row.name+' '+row.ch;
        nav.setAttribute('aria-label',row.name+' 第'+row.ch+(row.code==='PSA'?'篇':'章')+'，选择章节');
        $('flow-prev').disabled=!row.bookOrder&&!row.chunk;
        $('flow-next').disabled=row.bookOrder===paper.books.length-1&&row.chunk===scripture.index(row.code).chunks.length-1;
      }
      if(!restoring){clearTimeout(writeTimer);writeTimer=setTimeout(flush,220);}
    }
    function navigate(where,entryId){
      actionsOff();
      if(!engine)return false;
      show();
      newIntent();
      if(!engine.go(where))return false;
      changed(engine.current());flush('jump',entryId);
      return true;
    }
    function step(n){
      if(!engine)return;
      // An explicit chapter button keeps its shelf. A reading gesture or
      // keyboard turn must never wake hidden controls.
      newIntent();api.resetTap();engine.step(n);changed(engine.current());flush();
      if(root.dataset.readerChrome==='visible')show();
    }
    function tap(e){
      if(api.textTap(false,{x:e.clientX,y:e.clientY,pointerType:e.pointerType,started:e.timeStamp,ended:e.timeStamp}))return;
      win.dispatchEvent(new Event('paper-reader-tap'));
    }
    // For a free pan use the first visible line in the column under the
    // middle of the screen. A selected, searched or linked verse is stronger.
    function atPaper(loc,{precise,spread}){
      const selected={code:loc.bookCode,ref:loc.ref};
      if(precise)return selected;
      const box=stage.getBoundingClientRect(),mid=box.left+box.width/2;
      let best,score=Infinity;
      for(const [i,id] of ['left-paper','right-paper'].entries()){
        const code=paper.books[paper.pages[spread+i]?.b]?.code;if(!code)continue;
        for(const node of $(id).querySelectorAll('[data-role="body"][data-ref]')){
          const r=node.getBoundingClientRect();
          if(!r.width||r.top<box.top||r.top>=box.bottom||r.right<=box.left||r.left>=box.right)continue;
          const weight=r.top+Math.abs(r.left-mid)*.5;
          if(weight<score){score=weight;best={code,ref:node.dataset.ref};}
        }
      }
      return best||selected;
    }
    function enter(initial=false,silent=false){
      if(engine)return;
      const state=api.beforeEnter(),loc=api.readingLocation();
      const start=initial?{code:loc.bookCode,ref:loc.ref}:atPaper(loc,state);
      restoring=true;
      section.hidden=false;root.dataset.readingMode='flow';stage.inert=true;
      if(!silent)show();
      engine=win.V25FlowText.create({host,safe,scripture,paper,citationLinks,onLocation:changed,onTap:tap,onStep:step,
        onVerse:(row,el,press)=>{
          if(!api.textTap(true,press))actions?.verse(row,el,press);
          else if(press.id!=null)revealed={id:press.id,x:press.x,y:press.y,until:performance.now()+600};
        },onSize:size=>update({size}),
        onReference:(ref,anchor)=>{actionsOff();compare.openCitation(ref,{anchor});}});
      engine.style(display());
      if(!engine.go(start)&&!engine.go({code:loc.bookCode,ref:loc.ref}))engine.go({code:loc.bookCode||'GEN',ref:'1:1'});
      changed(engine.current());
      actions=win.V25FlowActions.create({host,safe,scripture,selection,
        getCurrent:()=>engine?.current(),onPick:row=>{
          newIntent();engine.focusVerse(row);changed(row);flush('pick');
        }});
      restoring=false;
      if(initial&&(silent||!win.PAPER_INITIAL_REF||win.V25Account?.usingProfile))recorded=last?.id;
      else flush();
    }
    function leave(){
      if(!engine)return;
      changed(engine.current());flush();
      const loc=location();
      actions?.destroy();actions=null;
      api.resetTap();
      engine.destroy();engine=null;last=recorded=null;retryPosition=false;
      section.hidden=true;stage.inert=false;delete root.dataset.readingMode;
      if(loc)api.showPaper(loc);
      show();
    }
    // A Web reader may hold text for the whole book but only some physical
    // page bundles. Do not surrender the current view before its page is ready.
    const transfer=api.preparePaper?api.handoff():null;
    function returnMessage(message,loading=false){
      $('rd-status').textContent=sheet.open?message:'';
      if(!sheet.open&&message&&!loading)feedback(message);
    }
    function cancelSwitch(){
      transfer?.cancel();returnMessage('');
    }
    function newIntent(){
      if(transfer?.cancel())returnMessage('');
    }
    function choose(mode){
      newIntent();
      if(mode==='paper'&&engine&&api.preparePaper){
        changed(engine.current());flush();
        const from=last,job=api.preparePaper(location());
        if(job){
          const open=sheet.open?sheet:null;
          const claim=transfer.begin();
          const live=()=>claim()&&engine&&!doc.hidden&&(!open||open.open);
          returnMessage('正在载入纸页…',true);
          Promise.resolve(job).then(()=>{
            if(!live())return;
            if(engine.current()!==from){cancelSwitch();return;}
            choose(mode);
          },()=>{if(live())returnMessage('纸页未能载入，已保留普通读经。请联网后重试。');});
          return;
        }
      }
      if(api.preparePaper)returnMessage('');
      if(mode==='flow')enter();else leave();
      prefs.mode=panelMode=mode;persist();sync();
      if(sheet.open&&sheet.dataset.scope==='reader'){sheet.close();show();}
    }
    const picker=doc.createElement('dialog');
    picker.id='flow-picker';picker.setAttribute('aria-labelledby','flow-picker-title');
    picker.innerHTML='<header>'+button('flow-picker-books','重选书卷',icon(bookIcon))+
      '<h2 id="flow-picker-title"></h2>'+button('flow-picker-close','关闭章节选择','×')+'</header><div></div>';
    doc.body.append(picker);
    function chapters(index){
      const b=paper.books[index];if(!b||!engine)return;
      const chunks=scripture.index(b.code).chunks,body=picker.lastElementChild;
      actionsOff();
      $('flow-picker-title').textContent=b.name;
      body.replaceChildren(...chunks.map(c=>{
        const el=doc.createElement('button');el.type='button';el.textContent=c.chapter;
        el.setAttribute('aria-label',b.name+' 第'+c.chapter+(b.code==='PSA'?'篇':'章'));
        if(last?.code===b.code&&last.ch===c.chapter)el.setAttribute('aria-current','true');
        el.onclick=()=>{picker.close();navigate(c.rows[0]);};
        return el;
      }));
      picker.showModal();body.scrollTop=0;
      body.querySelector('[aria-current]')?.scrollIntoView({block:'center'});
    }
    $('flow-picker-close').onclick=()=>picker.close();
    $('flow-picker-books').onclick=()=>{picker.close();api.openBookDirectory();};
    $('flow-books').onclick=()=>{actionsOff();api.openBookDirectory();};
    nav.onclick=()=>chapters(last.bookOrder);
    $('flow-prev').onclick=()=>step(-1);$('flow-next').onclick=()=>step(1);
    section.addEventListener('keydown',e=>{
      if(!engine||e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1);}
    });
    function persistView(){
      if(engine){engine.cancelPress();changed(engine.current());flush();}
    }
    win.addEventListener('pagehide',persistView);
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden)persistView();});
    function retireInput(){
      engine?.cancelPress();api.resetTap();revealed=null;actionsOff();
      clearTimeout(writeTimer);retryPosition=false;
    }
    win.addEventListener('paper-note-scope-changed',retireInput);
    win.addEventListener('paper-reader-paused',retireInput);
    // Preview either layout's settings without changing the active bookmark owner.
    let panelMode=prefs.mode;
    const modes='<div class="rd-modes" role="group" aria-label="选择要调整的版式">'+
      '<button type="button" data-mode="paper">'+icon(bookIcon)+'纸质圣经</button>'+
      '<button type="button" data-mode="flow">'+icon(lines)+'普通读经</button></div>';
    const settingsRow=doc.createElement('div');
    settingsRow.id='rd-choice';
    settingsRow.innerHTML='<button class="rd-display" type="button" aria-haspopup="dialog" aria-controls="rd-sheet">外观与标记<span></span>'+icon(right)+'</button>';
    const group=settings.querySelector('.study-qa__settings section h3');
    if(group){group.textContent='通用偏好';group.after(settingsRow);}
    else settings.querySelector('.study-qa__settings').prepend(settingsRow);
    $('study-settings-heading').textContent='全局设置';
    const globalKey=doc.querySelector('#reading-history .rh-settings');
    if(globalKey){
      globalKey.setAttribute('aria-label','全局设置');globalKey.title='全局设置';
      globalKey.setAttribute('aria-haspopup','dialog');globalKey.setAttribute('aria-controls','study-settings');
      globalKey.querySelector('svg').innerHTML='<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/>'+
        '<circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>';
      globalKey.querySelector('.rh-tool-label').textContent='全局';
    }
    const shortcut=doc.createElement('button');
    shortcut.id='rd-switch';shortcut.type='button';
    const closeDeck=more.querySelector('[data-close-deck]');
    if(closeDeck)closeDeck.after(shortcut);else more.prepend(shortcut);
    shortcut.onclick=()=>{
      more.close();
      if($('memory-deck')?.open)$('memory-deck').close();
      choose(engine?'paper':'flow');
    };
    const sheet=doc.createElement('dialog');
    sheet.id='rd-sheet';sheet.setAttribute('aria-labelledby','rd-title');
    const labels={size:'字号',line:'行距',gap:'段距',pad:'边距'};
    const sliders=Object.entries(limits).map(([k,[min,max]])=>{
      const step={size:1,line:.1,gap:.05,pad:2}[k];
      return '<label class="rd-range">'+labels[k]+'<input aria-label="'+labels[k]+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" data-option="'+k+'"><output></output></label>';
    }).join('');
    const choices=(kind,map,title)=>'<div class="rd-ink-choices" role="group" aria-label="'+title+'">'+
      Object.entries(map).map(([k,label])=>'<button type="button" data-'+kind+'="'+k+'"><span>'+label+'</span></button>').join('')+'</div>';
    sheet.innerHTML='<header><h2 id="rd-title">读经设置</h2><button type="button" id="rd-done">完成</button></header>'+
      '<div class="rd-body">'+modes+
      '<div id="rd-apply"><span></span><button id="rd-use" type="button"></button></div>'+
      '<p id="rd-status" role="status" data-return></p>'+
      '<section id="rd-print" aria-label="纸质正文">'+
      (edgeNavigation?'<div class="rd-row">换栏<div role="group" aria-label="换栏">'+
      '<button type="button" data-column-nav="map">小窗导航</button><button type="button" data-column-nav="icon">四栏图标</button></div></div>':'')+
      '<div class="rd-print-example" aria-label="字体示例">他使我的灵魂苏醒，<br>为自己的名引导我走义路。</div>'+
      '<div class="rd-print-options" role="group" aria-label="纸质正文字体"></div>'+
      '<p id="rd-print-status" role="status"></p>'+
      '<p id="rd-hint">换字体保留原书分页和断行，双指可缩放。</p>'+
      '<details><summary>字体与许可</summary><p></p></details></section>'+
      '<div id="rd-typeset"><div class="rd-example"></div>'+
      '<div class="rd-row">字体<div role="group" aria-label="字体">'+
      '<button type="button" data-font="song">宋体</button><button type="button" data-font="sans">黑体</button><button type="button" data-font="system">系统</button></div></div>'+
      '<div class="rd-row">分段<div role="group" aria-label="分段">'+
      '<button type="button" data-break="paragraph">自然分段</button><button type="button" data-break="verse">每节一行</button></div></div>'+
      sliders+'<button type="button" id="rd-reset">恢复默认排版</button></div>'+
      '<section id="rd-local" class="study-qa__settings"><h3 class="rd-caption">两种读经模式通用</h3></section>'+
      '<h3 class="rd-caption">全局主题</h3>'+
      '<div class="rd-themes" role="group" aria-label="全局主题">'+Object.entries(themes).map(([k,name])=>
        '<button type="button" data-theme="'+k+'" aria-label="'+(k==='auto'?'跟随系统':name)+'"><i aria-hidden="true"></i>'+name+'</button>').join('')+'</div>'+
      '<section id="rd-ink" aria-label="选经与高亮"><h3>选经效果<small>主书与浮窗通用</small></h3>'+
      choices('ink',inks,'选经效果')+'<h3>高亮底色</h3>'+choices('marker',markers,'已保存的高亮底色')+
      '<p>高亮底色在读经、浮窗和高亮管理中共用，不改动已保存的标记。</p></section>'+
      '<button type="button" id="rd-slip-reset" hidden>恢复默认浮窗字号</button></div>';
    doc.body.append(sheet);
    // Move the already-bound controls exactly once. Keep their subscriptions,
    // account isolation, cloud/local persistence and checked states intact.
    const local=$('rd-local');
    local.append($('study-index-opening'));
    const openingLabel=local.querySelector('.index-opening__label');
    if(openingLabel)openingLabel.textContent='索引打开方式';
    for(const input of settings.querySelectorAll('[data-ink-setting],#study-marks-enabled'))local.append(input.closest('label'));
    local.append($('study-marks-help'));
    if(api.preparePaper){
      // Cancel from input, not scroll. Loading fonts and restoring the
      // anchor on resize also change scrollTop without any user navigation.
      for(const event of ['pointerdown','wheel'])host.addEventListener(event,newIntent,{capture:true,passive:true});
      section.addEventListener('keydown',e=>{
        if(!e.isComposing&&['ArrowUp','ArrowDown','Home','End','PageUp','PageDown',' '].includes(e.key))newIntent();
      },true);
      sheet.addEventListener('close',cancelSwitch);
      win.addEventListener('pagehide',cancelSwitch);
      win.addEventListener('paper-note-scope-changed',cancelSwitch);
      win.addEventListener('paper-reader-paused',cancelSwitch);
      doc.addEventListener('visibilitychange',()=>{if(doc.hidden)cancelSwitch();});
    }
    const warning=doc.createElement('p'),unsaved=new Set();
    warning.dataset.displayWarning='';warning.setAttribute('role','status');
    sheet.querySelector('header').after(warning);
    // Remember individual failures. Saving the theme can't certify the
    // marker preferences (or vice versa) if only one key fits.
    function persist(name=key,value=prefs){
      try{
        if(localStorage.setItem(name,JSON.stringify(value))===false)throw Error();
        unsaved.delete(name);
      }catch{unsaved.add(name);}
      warning.textContent=unsaved.size?'显示设置未能保存，仅本次有效。':'';
      if(unsaved.has(name)&&!sheet.open)feedback(warning.textContent);
    }
    const example=sheet.querySelector('.rd-example');
    const printFonts=win.V25PrintFonts.panel($('rd-print'),sync);
    function syncInk(){
      settingsRow.querySelector('.rd-display span').textContent=themes[prefs.theme]+' · '+markers[marker];
      for(const el of $('rd-ink').querySelectorAll('button')){
        el.setAttribute('aria-pressed',String(el.dataset.ink===ink||el.dataset.marker===marker));
      }
    }
    $('rd-ink').onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.ink)ink=b.dataset.ink;
      if(b.dataset.marker)marker=b.dataset.marker;
      persist(inkKey,{ink,marker});
      inkStyle();syncInk();win.dispatchEvent(new Event('v25-ink-change'));
    };
    function sync(){
      for(const el of sheet.querySelectorAll('[data-mode]'))el.setAttribute('aria-pressed',String(el.dataset.mode===panelMode));
      if(edgeNavigation)for(const el of sheet.querySelectorAll('[data-column-nav]')){
        el.setAttribute('aria-pressed',String(el.dataset.columnNav===prefs.columnNav));
      }
      syncInk();
      const label=engine?'纸质圣经':'普通读经';
      const current=engine?'普通读经':'纸质圣经';
      $('rd-apply').firstElementChild.textContent='当前：'+current;
      $('rd-use').hidden=panelMode===prefs.mode;
      $('rd-use').textContent='切换到'+label;
      if(shortcut.getAttribute('aria-label')!==label){
        shortcut.setAttribute('aria-label',label);
        shortcut.innerHTML=icon(engine?bookIcon:lines)+label+'<span aria-hidden="true">›</span>';
      }
      for(const [attr,value] of [['theme',prefs.theme],['font',prefs.font],['break',prefs.verses?'verse':'paragraph']]){
        for(const el of sheet.querySelectorAll('[data-'+attr+']'))el.setAttribute('aria-pressed',String(el.dataset[attr]===value));
      }
      $('rd-slip-reset').hidden=!win.V25SlipType?.customized();
      const flowPanel=panelMode==='flow';
      printFonts(flowPanel);$('rd-typeset').hidden=!flowPanel;
      if(!flowPanel)return;
      for(const input of sheet.querySelectorAll('[data-option]')){
        const k=input.dataset.option;
        input.value=prefs[k];input.nextElementSibling.textContent=prefs[k];
      }
      example.style.fontFamily=fonts[prefs.font];example.style.fontSize=prefs.size+'px';
      example.style.lineHeight=prefs.line;example.style.paddingInline=prefs.pad+'px';
    }
    function update(patch){
      Object.assign(prefs,patch);persist();
      if(patch.theme)color();
      if(Object.keys(patch).some(k=>k!=='theme'))engine?.style(display());
      sync();
    }
    function openStyle(scope){
      if(sheet.open)return;
      actionsOff();panelMode=prefs.mode;sheet.dataset.scope=scope;
      $('rd-title').textContent={reader:'读经设置',appearance:'外观与标记',highlight:'高亮设置'}[scope];
      $('rd-print').querySelector('details').open=false;sync();
      example.textContent=last?.text||'你的话是我脚前的灯，是我路上的光。';
      sheet.showModal();sheet.lastElementChild.scrollTop=0;
    }
    $('paper-style').onclick=$('flow-style').onclick=()=>openStyle('reader');
    settingsRow.querySelector('.rd-display').onclick=()=>openStyle('appearance');
    win.V25ReadingMode.openMarkerSettings=()=>openStyle('highlight');
    $('rd-use').onclick=()=>choose(panelMode);
    sheet.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.mode){newIntent();panelMode=b.dataset.mode;sync();}
      const columnNav=b.dataset.columnNav;
      if(edgeNavigation&&(columnNav==='map'||columnNav==='icon')&&columnNav!==prefs.columnNav){
        prefs.columnNav=columnNav;persist();root.dataset.columnNav=columnNav;sync();
        win.dispatchEvent(new Event('v25-column-nav-change'));
      }
      if(b.dataset.theme)update({theme:b.dataset.theme});
      if(b.dataset.font)update({font:b.dataset.font});
      if(b.dataset.break)update({verses:b.dataset.break==='verse'});
    });
    // Keep the native range and both modal layers mounted. Wait for horizontal
    // intent so a tap, keyboard adjustment or vertical pan isn't a preview.
    let drag=null;
    sheet.addEventListener('pointerdown',e=>{
      if(!engine||!e.isPrimary||e.button!==0||!e.target.matches('input[data-option]'))return;
      drag={id:e.pointerId,input:e.target,x:e.clientX,y:e.clientY};
    });
    sheet.addEventListener('pointermove',e=>{
      if(!drag||drag.id!==e.pointerId||drag.preview)return;
      const dx=Math.abs(e.clientX-drag.x);
      if(dx<6||dx<=Math.abs(e.clientY-drag.y))return;
      drag.preview=true;
      drag.input.parentElement.setAttribute('data-current-range','');
      root.setAttribute('data-rd-preview','');
    });
    function endDrag(e){
      if(!drag||e.pointerId!=null&&e.pointerId!==drag.id)return;
      const current=drag;drag=null;
      if(!current.preview)return;
      current.input.parentElement.removeAttribute('data-current-range');
      root.removeAttribute('data-rd-preview');
      const body=sheet.lastElementChild,scroll=body.scrollTop;
      persist();sync();
      body.scrollTop=scroll;
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture','cancel','close'])sheet.addEventListener(type,endDrag);
    for(const type of ['resize','blur','pagehide'])win.addEventListener(type,endDrag);
    doc.addEventListener('visibilitychange',endDrag);
    sheet.addEventListener('input',e=>{
      const k=e.target.dataset.option;
      if(!Object.hasOwn(limits,k))return;
      if(drag?.preview&&drag.input===e.target){
        // Reflow the actual scripture, not the sample above the thumb.
        // Updating the latter mid-drag would move a centred/scrolled sheet.
        prefs[k]=e.target.valueAsNumber;
        e.target.nextElementSibling.textContent=prefs[k];
        engine.style(display());
      }else update({[k]:e.target.valueAsNumber});
    });
    $('rd-slip-reset').onclick=()=>{
      win.V25SlipType?.reset();sync();
      $('rd-done').focus({preventScroll:true});
    };
    $('rd-reset').onclick=()=>update({...defaults,mode:prefs.mode,theme:prefs.theme});
    $('rd-done').onclick=()=>{sheet.close();if(sheet.dataset.scope==='reader')show();};
    for(const dlg of [sheet,picker]){
      dlg.addEventListener('click',e=>{
        if(e.target!==dlg)return;
        const b=dlg.getBoundingClientRect();
        if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dlg.close();
      });
    }
    sync();
    return {get active(){return !!engine;},preferred:()=>prefs.mode==='flow',
      start:({restored})=>{if(prefs.mode==='flow'){enter(true,restored);sync();}},
      clearSelection:actionsOff,refreshMarks:()=>actions?.refresh(),location,navigate,chapters};
  }
  win.V25ReadingMode={mount};
})(window);
