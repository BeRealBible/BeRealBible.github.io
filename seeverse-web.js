// Browser build: tools/build-seeverse.mjs; source SHA-256 {"web-7marks.mjs":"ecf4a44bf59bbcc2abf54fe188543cbd9766e99078f8738afae799d444deae68","words.js":"4bdcb3bf9305c6d3438954f4dabfce98b72b265fa7f7d006d44c7db26efc8c05","compare.js":"36ad8b28c406e04780dbc5e00f3292deb0bcd3efaafa41888ab021ba59937c67","compare.css":"eadbfb19fb7ff885dc8aee4d5c3cf36d5c9a9310bf1144622a5b5807573171a5","scripture.js":"9d3a2b0930369bf0e0b7a93f0e99f167d3e8c558722deee97ad4920fc5cd3807","slip-core.js":"91bb78703f0d052e8c86bd541204649ceeef03f978f958e9921ee418caa50e3f","memory-web.js":"32746485f21ba4b873a8d550175c8bc40fa99fb0577822c12837d6898d73d04f","memory-web.css":"0d5e1578d1b7668918d28f4e9bb10d3a0d08a058a40618ceb4b7b0bcf6fa9d50","overlay-back.js":"274a318266c8a382d0c26497ac7217fdb485963e7922895a83957af20b3f7b41","sv-reader.css":"de9cb6a0acf0010211f32c938b3d981072ef8c5091b1395321a064481306236a","sv-lengths.js":"b71d8bda1aa2f6b40592b2ddb9eb7688e739031f62bfd554f3ce8c5b64e184d9","sv-markdown-it.js":"89719a3257ceb98c5304d54f9c5e0132d2bd3b63e542d147ed7231fbde45d08e","sv-cuv.js":"9459aa9bb58f5a53d80e2b4db71cb634f5ea7a6d9280232319904fef2beeaaf5","sv-references.js":"c36a83aa9a364d2da4c0152154dddf89a95e64a549f92fbe64d9fb12f8de5f84","sv-document.js":"ca6e80cd50fa8a6173b490f77be60b7998716bc2391622577eeb7916bf7855ca","sv-reader.js":"4b7512c84fc2a9d6deed1b624117beea98c8d8aa86f4aab2246a7d64b6ef0e07","seeverse-page.js":"ae118f745499de77b903fd80e841b639e8e5ce42aed2f8b67e5c29cd14928cca","slip-font.js":"2e6583c19371799f9e5712fcc199fec352ac7a788093f96c7aeb5a1053329da1","slip-font.css":"85d58b514c672d71864451175ba148cd65d2ab355a6d9986a062f6974544af9b","seeverse-host.css":"76507596662745bd0816f14634df24c2c7460f595c34ff7c599ab87398f0ba9d","seeverse-host.js":"3e34b4b5349baea418eff6c6ec0d2366de7b5b18407aa282b3defd74dbb33364"}
/* SeeVerse stays in a single local document while the reader visits a verse.
   The parent receives a location, never the Markdown or the copied text. */
(()=>{
  'use strict';
  // Input is numbered by SeeVerse (cmn-cu89s); output is numbered by the
  // paper reader. Translate only here, never again on a preview -> book jump.
  function locations(code,ranges,scripture,destination){
    if(typeof code!=='string'||!Array.isArray(ranges)||!ranges.length)return;
    const byRef=scripture.index(code)?.byRef;
    if(!byRef)return;
    const pages=new Map(),seen=new Set(),rows=new Map();
    let renumbered=false;
    function collect(chapter,lo,hi){
      if(!byRef.has(chapter+':'+hi))return false;
      for(let verse=lo;verse<=hi;verse++){
        const ref=chapter+':'+verse;
        if(seen.has(ref))continue;
        const row=byRef.get(ref);
        if(!row||!destination({code,chapter,verse},pages))return false;
        seen.add(ref);rows.set(row.id,row);
      }
      return true;
    }
    for(const segment of ranges){
      if(!Array.isArray(segment)||segment.length!==3||!segment.every(Number.isSafeInteger))return;
      const [chapter,lo,hi]=segment;
      if(chapter<1||lo<1||hi<lo)return;
      if(code==='1CH'&&chapter===21&&hi>30)return;
      if(code==='1CH'&&chapter===22){
        // The first verse ends the preceding print chapter. A whole source
        // chapter therefore spans two print chapters, including its last verse.
        if(hi>19)return;
        if(lo===1&&!collect(21,31,31))return;
        if(hi>1&&!collect(22,Math.max(1,lo-1),hi-1))return;
        renumbered=true;
      }else if(!collect(chapter,lo,hi))return;
    }
    return {rows:[...rows.values()],renumbered};
  }
  function mount({more,deck,paper,scripture,forget,standalone=false}){
    const entry=document.createElement('button'),dialog=document.createElement('dialog');
    const back=document.createElement('button');
    entry.type='button';entry.setAttribute('aria-haspopup','dialog');
    entry.setAttribute('aria-controls','seeverse-reader');
    entry.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3h10l5 5v13H4zM14 3v5h5M8 12h7M8 16h4"/></svg>SeeVerse<span aria-hidden="true">›</span>';
    if(!standalone)more.insertBefore(entry,more.querySelector('[data-settings]'));
    dialog.id='seeverse-reader';dialog.setAttribute('aria-label','SeeVerse 文章阅读');
    const browser=!standalone&&window.PAPER_ANDROID!==true;
    if(browser)dialog.dataset.browser='';
    dialog.className='mw';
    dialog.dataset.tools='';
    const tool=(id,label,path,attrs='')=>
      '<button type="button" id="'+id+'" '+attrs+'><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>'+label+'</button>';
    dialog.innerHTML=`<div class="mc-shell">
        <header class="sv-top">
          <button type="button" id="seeverse-close" aria-label="返回读经"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>读经</button>
          <strong>
            <svg aria-hidden="true" viewBox="0 0 48 48">
              <g fill="none" stroke="#bc8c40" stroke-width="2" stroke-linecap="round">
                <path d="M24 3v4m-8-2 1.4 3.6m-8 1.1 3.3 2.5M32 5l-1.4 3.6m8 1.1-3.3 2.5"/>
                <path d="M16 17a8.3 8.3 0 0 1 16 0l-8 4z" stroke="none" fill="#d4a55c"/>
              </g>
              <path fill="currentColor" d="M24 24C18 18 12 16 6 15v21c7 0 13 2 18 6 5-4 11-6 18-6V15c-6 1-12 3-18 9Z"/>
              <path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" d="M3 19v20c7-.4 14 1 21 5 7-4 14-5.4 21-5V19"/>
              <path fill="none" stroke="var(--sv-chrome)" stroke-width="1.7" stroke-linecap="round" d="M24 25v14m-14-9.5q5 .3 10 3.8M10 24q5 .6 10 4.2m8 0q5-3.6 10-4.2"/>
            </svg>SeeVerse
          </strong>
          <div class="sv-controls"><span id="sv-count"></span>
            ${tool('sv-settings','','M10 2h4l.6 2.6 2.3 1.3 2.6-.8 2 3.5-2 1.9v3l2 1.9-2 3.5-2.6-.8-2.3 1.3L14 22h-4l-.6-2.6-2.3-1.3-2.6.8-2-3.5 2-1.9v-3l-2-1.9 2-3.5 2.6.8 2.3-1.3zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0','aria-label="SeeVerse 设置" aria-controls="sv-options" aria-expanded="false"')}
          </div>
        </header>
        <div class="sv-body"></div>
        <nav class="mw-nav" aria-label="文章工具">
          ${standalone?tool('sv-url','网址','M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2'):''}
          ${tool('sv-paste','粘贴','M8 5H5v16h14V5h-3M9 3h6v4H9ZM9 12h6M9 16h5')}
          ${tool('clear','清空','M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7')}
          ${tool('sample','示例','M4 5v5h5M4 10a8 8 0 1 1 1 7','hidden')}
          ${tool('popup-mode','浮窗','M3 5h18v14H3zM3 9h18M7 13h7M7 16h4','hidden')}
          ${tool('inline-mode','行内','M3 5h18M3 10h2M9 10h12M3 15h2M9 15h12M3 20h18','hidden')}
          ${tool('copy-all','复制','M8 6V3h12v13h-3M4 7h12v14H4z','disabled')}
          ${tool('sv-more','更多','M5 12h.2m6.7 0h.2m6.7 0h.2','data-more aria-controls="memory-more" aria-haspopup="dialog" aria-expanded="false"')}
        </nav>
        <div id="sv-options" class="mw-more" role="group" aria-label="SeeVerse 设置" hidden>
          <div id="sv-size-label"></div>
          <div class="mw-sizes" role="group" aria-labelledby="sv-size-label">
            <button type="button" id="smaller" aria-label="缩小字号">A−</button>
            <button type="button" id="reset" aria-live="polite" title="恢复默认字号">18</button>
            <button type="button" id="larger" aria-label="放大字号">A+</button>
          </div>
          <div class="sv-preview-row">
            <label for="sv-chapter-preview">整章或多章引用最多展示：</label>
            <button type="button" id="sv-preview-info" aria-label="行内展示节数说明" aria-controls="sv-preview-help" aria-expanded="false">
              <span aria-hidden="true">i</span>
            </button>
            <select id="sv-chapter-preview" aria-describedby="sv-preview-help">
              <option value="1">前 1 节</option>
              <option value="2" selected>前 2 节</option>
              <option value="5">前 5 节</option>
              <option value="10">前 10 节</option>
            </select>
          </div>
          <div id="sv-preview-help" aria-live="polite">
            <span>连续多章合计，其他引用最多 10 节。</span>
            <span id="sv-preview-tip" hidden>整章或连续多章只展示前几节，避免占满正文。其他引用最多展示 10 节，点击出处可在浮窗读全文。</span>
          </div>
          <button type="button" id="theme" role="switch" aria-checked="false">夜间模式</button>
          <button type="button" id="focus" aria-description="轻点正文中央或向下滑动，可显示退出专注按钮"><span>专注阅读</span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg></button>
        </div>
        <button type="button" id="sv-unfocus" hidden>退出专注</button>
      </div><span class="sv-notice" role="status"></span>`;
    const $=id=>dialog.querySelector('#'+id),shell=dialog.querySelector('.mc-shell');
    const close=$('seeverse-close'),status=dialog.querySelector('.sv-notice'),options=$('sv-options'),settings=$('sv-settings');
    const nav=shell.querySelector('.mw-nav'),surface=shell.querySelector('.sv-body');
    const title=shell.querySelector('.sv-top'),unfocus=$('sv-unfocus');
    const focused=()=>dialog.open&&dialog.hasAttribute('data-focused');
    if(standalone){
      dialog.dataset.standalone='';
      close.hidden=true;
      $('sv-more').remove(); // no module switcher or paper reader in this host
    }
    back.type='button';back.id='seeverse-return';back.textContent='‹ 返回 SeeVerse';back.hidden=true;
    document.body.append(dialog,back);

    let frame,ready=false,pending=false,session=0,timer,noticeTimer;
    let returnPoint=null,incoming=null;
    // A parent showModal() implicitly blocks the iframe. After dismissal
    // WebView can keep its old touch region when the article was not replaced.
    // Mirror the modal state on the actual scroll surface, not on the frame.
    // Observe open in both directions: a share prompt can close and remove
    // itself before a close event reaches the host. Ordinary slips are nonmodal.
    new MutationObserver(()=>{
      const paper=frame?.contentDocument?.getElementById('paper');
      if(paper)paper.style.touchAction=dialog.querySelector('dialog.sv-prompt[open]')?'none':'';
    }).observe(dialog,{subtree:true,attributeFilter:['open'],childList:true});
    const manager=()=>window.V25ScriptureWindows;
    // One ordinary preview, or two independently anchored chapters of one list.
    const openedRefs=new Map();
    const activePreview=()=>openedRefs.size>0;
    function closeRefs(reason,restore=false){
      for(const {reader} of [...openedRefs.values()])reader.close(reason,restore);
    }
    // Keep the article in the hit-test tree. Making an iframe's ancestor
    // inert swallows the next reference and can strand WebView's pan target.
    function previewTools(open){
      nav.inert=close.inert=settings.inert=unfocus.inert=open;
      if(open)unfocus.hidden=true;
      frame.toggleAttribute('data-verse-open',open);
    }
    function panArticle(){
      closeRefs('article-pan');
    }
    function rememberAnchor(anchor){
      const scroller=frame.contentDocument.getElementById('paper');
      returnPoint={anchor,scroller,top:scroller.scrollTop,width:scroller.clientWidth,
        y:anchor.getBoundingClientRect().top-scroller.getBoundingClientRect().top};
    }
    function alignArticle(){
      if(!returnPoint?.anchor.isConnected||!dialog.open)return;
      const {anchor,scroller,top,width,y}=returnPoint;
      // A wide viewport can clamp scrollTop. Undo that clamp on folding
      // back, or track the same line if the user closes at a different width.
      if(scroller.clientWidth===width)scroller.scrollTop=top;
      else scroller.scrollTop+=anchor.getBoundingClientRect().top-scroller.getBoundingClientRect().top-
        Math.max(0,Math.min(y,scroller.clientHeight-anchor.offsetHeight));
    }
    function restoreAnchor(){
      alignArticle();
      if(returnPoint?.anchor.isConnected&&dialog.open)returnPoint.anchor.focus({preventScroll:true});
      returnPoint=null;
    }
    function notice(text=''){
      clearTimeout(noticeTimer);
      status.textContent=text;
      if(text)noticeTimer=setTimeout(()=>{status.textContent='';},4000);
    }
    const info=$('sv-preview-info'),tip=$('sv-preview-tip');
    let pinnedHelp=false;
    function chapterHelp(show,pin=false){
      pinnedHelp=show&&pin;
      info.setAttribute('aria-expanded',String(show));
      tip.previousElementSibling.hidden=show;
      tip.hidden=!show;
    }
    info.addEventListener('pointerenter',e=>{
      if(e.pointerType==='mouse'&&!pinnedHelp)chapterHelp(true);
    });
    info.addEventListener('pointerleave',e=>{
      if(e.pointerType==='mouse'&&!info.matches(':focus'))chapterHelp(false);
    });
    info.addEventListener('focus',()=>chapterHelp(true));
    info.addEventListener('blur',()=>chapterHelp(false));
    function menu(on){
      if(!on)chapterHelp(false);
      options.hidden=!on;
      settings.setAttribute('aria-expanded',String(on));
      if(on)$('reset').focus({preventScroll:true});
      layers.sync();
    }
    function syncHeader(){
      if(!ready||!dialog.open)return;
      const header=title.offsetHeight-parseFloat(getComputedStyle(title).paddingTop);
      frame.contentWindow.SeeVerseUI.setHeader(focused()?0:Math.max(0,header));
    }
    function focus(on){
      menu(false);
      unfocus.hidden=true;
      dialog.toggleAttribute('data-focused',on);
      dialog.toggleAttribute('data-tools',!on);
      syncHeader();
      if(dialog.open)(on?frame.contentDocument.getElementById('paper'):settings).focus({preventScroll:true});
      layers.sync();
    }
    function watchFocusGestures(doc){
      const paper=doc.getElementById('paper');
      let press,swipe;
      const available=()=>focused()&&!activePreview()&&doc.getSelection()?.isCollapsed;
      doc.addEventListener('pointerdown',e=>{
        press=null;
        if(!e.isPrimary||e.button!==0||!available()||!paper.contains(e.target)||
           e.target.closest('button,a,input,textarea,[contenteditable]'))return;
        const {clientX:x,clientY:y}=e;
        if(Math.abs(x/paper.clientWidth-.5)<=.25&&Math.abs(y/paper.clientHeight-.5)<=.25)
          press={x,y,time:e.timeStamp};
      });
      doc.addEventListener('pointermove',e=>{
        if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)press=null;
      },{passive:true});
      doc.addEventListener('pointercancel',()=>{press=null;});
      doc.addEventListener('click',e=>{
        const tap=press;press=null;
        if(!tap||e.defaultPrevented||e.timeStamp-tap.time>450||!available()||
           Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>10||e.target.closest('button,a'))return;
        unfocus.hidden=!unfocus.hidden;
      });
      // Native scrolling cancels Pointer Events. Observe the finger passively
      // rather than treating programmatic scroll/rotation as a swipe.
      paper.addEventListener('touchstart',e=>{
        swipe=e.touches.length===1&&available()?e.touches[0]:null;
      },{passive:true});
      paper.addEventListener('touchmove',e=>{
        if(!swipe||e.touches.length!==1)return;
        const finger=e.touches[0],dy=finger.clientY-swipe.clientY;
        if(Math.abs(dy)<24||Math.abs(dy)<=Math.abs(finger.clientX-swipe.clientX))return;
        press=null;
        // Finger down revisits earlier text; finger up keeps reading.
        if(available())unfocus.hidden=dy<0;
        swipe=finger;
      },{passive:true});
      for(const type of ['touchend','touchcancel'])paper.addEventListener(type,()=>{swipe=null;},{passive:true});
    }
    function update({empty,blank,refs,inline,switching,size,chapterPreview='2'}){
      $('sv-count').textContent=refs+' 处经文';
      $('popup-mode').setAttribute('aria-pressed',String(!inline));
      $('inline-mode').setAttribute('aria-pressed',String(inline));
      $('clear').hidden=blank;
      $('sample').hidden=!blank;
      $('popup-mode').hidden=$('inline-mode').hidden=false;
      for(const id of ['sv-paste','clear','sample','popup-mode','inline-mode'])$(id).disabled=switching;
      if(standalone)$('sv-url').disabled=switching;
      $('copy-all').disabled=!inline||empty||switching;
      $('inline-mode').setAttribute('aria-busy',String(switching));
      $('sv-chapter-preview').value=chapterPreview;
      $('sv-chapter-preview').disabled=switching;
      $('smaller').disabled=size<=14;
      $('larger').disabled=size>=30;
      $('sv-size-label').textContent='阅读字号';
      $('reset').textContent=size;
      $('reset').setAttribute('aria-label','当前字号 '+size+'，恢复默认字号');
      if(!switching&&incoming&&ready)queueMicrotask(deliverShare);
    }
    // Inherit the desk on entry and on an explicit global change. A local
    // night switch stays local while visiting a verse and returning here.
    function inheritTheme(){
      const dark=['dim','black'].includes(document.documentElement.dataset.readingTheme);
      dialog.toggleAttribute('data-dark',dark);
      $('theme').setAttribute('aria-checked',String(dark));
      if(ready)frame.contentWindow.SeeVerseUI.action('theme');
    }
    window.addEventListener('v25-theme-change',()=>{if(dialog.open||!back.hidden)inheritTheme();});
    $('sv-chapter-preview').addEventListener('change',event=>{
      if(ready&&dialog.open&&!options.hidden&&!activePreview())
        frame.contentWindow.SeeVerseUI.setChapterPreview(event.target.value);
    });
    shell.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!ready||!button||button===close||activePreview())return;
      const id=button.id;
      if(id==='sv-settings'){menu(options.hidden);return;}
      if(id==='sv-preview-info'){chapterHelp(!pinnedHelp,true);return;}
      if(id==='sv-more'){menu(false);more.showFor(button);return;}
      if(id==='focus'||id==='sv-unfocus'){focus(id==='focus');return;}
      if(!options.contains(button))menu(false);
      if(id==='theme'){
        $('theme').setAttribute('aria-checked',String(dialog.toggleAttribute('data-dark')));
        if(standalone){
          if(dialog.hasAttribute('data-dark'))document.documentElement.dataset.readingTheme='dim';
          else delete document.documentElement.dataset.readingTheme;
        }
        menu(false);settings.focus({preventScroll:true});
      }
      notice();
      frame.contentWindow.SeeVerseUI.action(id,event.shiftKey,event);
    });
    shell.addEventListener('pointerdown',event=>{
      if(!options.hidden&&!event.target.closest('#sv-options,#sv-settings'))menu(false);
    });
    function dispose(){
      window.SeeVersePicker?.close(false);
      incoming=null;
      closeRefs('exit');
      returnPoint=null;
      frame?.contentWindow?.SeeVerseUI?.dispose();
      session++;clearTimeout(timer);notice();frame?.remove();frame=null;
      ready=pending=false;back.hidden=true;dialog.inert=false;
      focus(false);dialog.removeAttribute('data-dark');
      $('theme').setAttribute('aria-checked','false');
      delete dialog.dataset.away;layers.sync();
    }
    dialog.leaveForModule=toReading=>{
      dialog.close();dispose();
      if(toReading)window.PaperImmersion?.showChrome();
    };
    function exit(){dialog.leaveForModule(true);}
    function previous(){
      if(activePreview())[...openedRefs.values()].at(-1).reader.close('dismiss',true);
      else if(!options.hidden&&!tip.hidden)chapterHelp(false);
      else if(!options.hidden){menu(false);settings.focus({preventScroll:true});}
      else if(focused())focus(false);
      else if(!standalone)exit();
    }
    function show(){
      back.hidden=true;dialog.inert=false;delete dialog.dataset.away;
      window.PaperImmersion?.hideChrome();
      dialog.showModal();restoreAnchor();window.V25OverlayBack.sync();
    }
    async function open(gesture){
      if(!standalone){
        more.close();
        if(deck.open)deck.close();
        forget();
      }
      if(!back.hidden){show();return;}
      const ticket=++session;
      inheritTheme();
      nav.inert=settings.inert=true;
      update({empty:false,blank:false,refs:0,inline:false,switching:false,size:18});
      $('sv-count').textContent='';
      show();
      try{
        // No dynamic content in this module: bundled UI and local script links only.
        const {default:markup}=await import('./seeverse-web-page.js?v=index-25&h=bd70a615dd94');
        if(!dialog.open||session!==ticket)return;
        frame=document.createElement('iframe');frame.id='seeverse-frame';
        frame.title='SeeVerse 文章阅读';frame.referrerPolicy='no-referrer';
        frame.addEventListener('seeverse:reference',reference);
        frame.addEventListener('seeverse:state',e=>{if(e.currentTarget===frame)update(e.detail);});
        frame.addEventListener('seeverse:notice',e=>{if(e.currentTarget===frame)notice(e.detail);});
        frame.addEventListener('seeverse:back',previous);
        frame.addEventListener('seeverse:ready',()=>{
          if(!dialog.open||session!==ticket)return;
          clearTimeout(timer);
          ready=true;nav.inert=settings.inert=false;
          inheritTheme();
          layers.watchInput(frame.contentWindow);
          syncHeader();
          frame.contentWindow.addEventListener('resize',()=>{syncHeader();alignArticle();});
          const doc=frame.contentDocument;
          watchFocusGestures(doc);
          doc.addEventListener('pointerdown',()=>{
            if(standalone)manager().dismissLoose();
            if(!options.hidden)menu(false);
          });
          // The child dispatches its reference synchronously during click.
          // Do not dismiss the replacement as that same click bubbles up.
          doc.addEventListener('click',e=>{
            if(!e.target.closest?.('#article button.ref'))closeRefs('dismiss',true);
          });
          // A native pan cancels the pointer. Never refocus the old link or
          // write its saved scrollTop while the reader is dragging the page.
          doc.addEventListener('pointercancel',panArticle);
          doc.addEventListener('wheel',panArticle,{passive:true});
          const id=incoming;
          incoming=null;
          frame.contentWindow.SeeVerseUI.begin(gesture,id);
        },{once:true});
        timer=setTimeout(()=>{if(!ready)status.textContent='阅读器未能打开，请返回后重试';},12000);
        frame.srcdoc=markup;surface.append(frame);
      }catch{
        if(session===ticket)status.textContent='阅读器未能打开，请返回后重试';
      }
    }
    function destination({code,chapter,verse},pages=new Map()){
      if(typeof code!=='string'||!/^[A-Z1-3][A-Z0-9]{2}$/.test(code)||
         !Number.isSafeInteger(chapter)||!Number.isSafeInteger(verse)||chapter<1||verse<1)return;
      const ref=chapter+':'+verse,page=paper.lookup(code,ref);
      if(!Number.isInteger(page)||paper.books[paper.pages[page]?.b]?.code!==code)return;
      // Some printed verses are joined. A missing number must not redirect
      // the user to the following verse or just the beginning of the page.
      if(!pages.has(page)){
        const ink=new Set();
        for(const printed of paper.refs(page)){
          const r=/^(\d+):(\d+)(?:[-–](\d+))?$/.exec(printed);
          if(r)for(let n=+r[2];n<=+(r[3]||r[2]);n++)ink.add(r[1]+':'+n);
        }
        pages.set(page,ink);
      }
      if(pages.get(page).has(ref))return {page,code,ref};
    }
    function suspend(){
      notice();dialog.dataset.away='';dialog.inert=true;back.hidden=false;
      dialog.close();window.PaperImmersion?.showChrome();window.V25OverlayBack.sync();
    }
    function reference(event){
      if(!ready||!dialog.open||frame!==event.currentTarget)return;
      const {code,ranges,group,anchor}=event.detail||{};
      if(!anchor?.isConnected||anchor.ownerDocument!==frame.contentDocument||
         !anchor.matches('#article button.ref'))return;
      const existing=openedRefs.get(anchor);
      if(existing){existing.reader.close('dismiss',true);return;}
      const first=openedRefs.values().next().value;
      if(first&&(!group||first.group!==group))closeRefs('replace');
      // Both hosts resolve against the same lightweight verse index. Only
      // paper jumps also require a valid printed page and printed verse.
      const verify=standalone ? ()=>true : destination;
      const citation=locations(code,ranges,scripture,verify);
      const all=group?locations(code,group,scripture,verify):citation;
      if(!citation?.rows.length||!all?.rows.length){
        closeRefs('replace');
        notice('纸本未找到完整经文，仍留在原文');
        anchor.focus({preventScroll:true});return;
      }
      const {rows,renumbered}=citation;
      const editionNote=renumbered?'代上 22:1 对应纸本 21:31，22:2–19 对应纸本 22:1–18':'';
      menu(false);
      // Article links are local to the embedded frame; the reader is not.
      const rect=event.detail.cue||anchor.getBoundingClientRect(),frameBox=frame.getBoundingClientRect();
      const cue=new DOMRect(frameBox.left+rect.left,frameBox.top+rect.top,rect.width,rect.height);
      // A third chapter replaces the oldest member, not an unrelated window.
      if(openedRefs.size===2)first.reader.close('replace');
      const companion=[...openedRefs.values()].some(p=>p.reader===manager().preview);
      const opened=manager().openPreview(rows,{
        origin:{cue},companion,highlightRows:all.rows,
        onRetarget:event.detail.adjustable?(handle,replace)=>{
          if(!anchor.isConnected){notice('文章已更换，请从当前文章打开经文');return;}
          frame.contentWindow.SeeVerseUI.chooseLocation(anchor,handle,next=>{
            const updated=locations(next.code,next.ranges,scripture,verify);
            if(!updated?.rows.length||!replace(updated.rows))return false;
              // Signal the same new landing as a fresh preview to the ink observer.
              const panel=handle.closest('.compare-slip');
              if(panel?.dataset.kind==='seeverse')panel.dataset.kind='seeverse';
            notice(updated.renumbered?'代上 22 章按纸本节号显示':'');
            return true;
          });
        }:null,
        onReader:reader=>openedRefs.set(anchor,{reader,group}),
        kind:'seeverse',portal:dialog,onLimit:notice,focus:true,label:'引用经文',
        ariaLabel:renumbered?'引用经文浮窗，'+editionNote:'引用经文浮窗',
        onJump:standalone?undefined:row=>{rememberAnchor(anchor);visit({code:row.code,chapter:row.ch,verse:row.lo});},
        onClose(reason){
          session++;pending=false;
          openedRefs.delete(anchor);
          anchor.setAttribute('aria-expanded','false');
          if(reason==='pin'){
            closeRefs('replace');
            rememberAnchor(anchor);
          }
          if(activePreview()){
            rememberAnchor([...openedRefs.keys()].at(-1));
            return;
          }
          previewTools(false);
          notice();
          if(reason==='replace'||reason==='article-pan'||reason==='local-pin')returnPoint=null;
          else if(reason==='pin')suspend();
          else if(reason!=='jump'&&reason!=='exit')restoreAnchor();
        }
      });
      if(!opened){notice('未能打开经文浮窗');return;}
      notice(editionNote);rememberAnchor(anchor);
      anchor.setAttribute('aria-expanded','true');
      previewTools(true);
    }
    async function visit(data){
      if(pending)return;
      const target=destination(data);
      if(!target){notice('纸本未找到这一节，仍留在原文');return;}
      const ticket=session;
      pending=true;status.textContent='正在定位经文…';
      try{
        const delivery=window.V25PaperDelivery;
        if(delivery)await delivery.ensure(delivery.pagesFor(target.page&~1));
        else await Promise.all([paper.load(target.page&~1),paper.load((target.page&~1)+1)]);
        if(session!==ticket||!dialog.open||!activePreview())return;
        const point=returnPoint;
        closeRefs('jump');returnPoint=point;suspend();
        // Reuse the ordinary paper citation path (exact page, ink, bookmark and history).
        window.dispatchEvent(new CustomEvent('v25-read-citation',{detail:{code:target.code,ref:target.ref}}));
        window.V25OverlayBack.sync();
      }catch{
        if(ticket===session)notice('未能载入所选书页，请重试');
      }finally{if(session===ticket)pending=false;}
    }
    function deliverShare(){
      if(!incoming||!ready||!dialog.open||$('sv-paste').disabled)return;
      const id=incoming;
      incoming=null;
      frame.contentWindow.SeeVerseUI.receive(id);
    }
    // The bridge sends an opaque single-use token. Never look at the clipboard
    // on this path, including a cold start or a share received while mounting.
    if(standalone)window.SeeVerseIncoming=id=>{
      window.SeeVersePicker?.close(false);
      if(!window.BRBShare||document.hidden||typeof id!=='string'||!/^[a-z0-9-]{1,128}$/i.test(id))return false;
      incoming=id;
      if(!dialog.open)open();
      else{
        if(more?.open)more.close();
        closeRefs('replace');
        focus(false);
        // Another dialog, e.g. global settings, may have opened over us.
        // Keep its state intact but bring the article back to the top layer.
        if(document.querySelector('dialog[open]:not(#seeverse-reader):not(#seeverse-reader dialog)')){
          dialog.close();show();
        }
      }
      deliverShare();
      return true;
    };
    dialog.addEventListener('cancel',event=>{
      if(event.target.id!=='sv-share-confirm')return;
      event.preventDefault();
      event.target.querySelector('#sv-share-cancel')?.click();
    },true);
    entry.onclick=open;back.onclick=show;close.onclick=exit;
    dialog.addEventListener('click',event=>{
      if((event.target===dialog||shell.contains(event.target))&&activePreview())closeRefs('dismiss',true);
    });
    dialog.addEventListener('cancel',e=>{if(e.target===dialog){e.preventDefault();previous();}});
    dialog.addEventListener('close',()=>{if(!dialog.open&&back.hidden&&frame){dispose();window.PaperImmersion?.showChrome();}});
    window.addEventListener('paper-note-scope-changed',()=>{if(frame||dialog.open)exit();});

    // The shared preview already registers its own Back layer. On a visit
    // the popup is gone; a single Back restores the article, not a second popup.
    const layers=window.V25OverlayBack;
    layers.register(options,{layer:31,active:()=>dialog.open&&!options.hidden,dismiss:previous});
    layers.register(shell,{layer:31,active:focused,dismiss:previous});
    layers.register(back,{layer:34,dismiss:show});
    if(standalone){
      // The root dialog is the application, not a dismissible reader layer.
      // Native Back at the root sends the task to the background.
      const hasLayer=()=>activePreview()||!options.hidden||focused()||
        !!dialog.querySelector('dialog[open]');
      layers.register(dialog,{layer:0,active:()=>dialog.open,dismiss:()=>{}});
      open();
      return {
        back:()=>(hasLayer()||manager().hasLocalPins())&&layers.back(),
        reopen:()=>{if(ready&&!hasLayer())frame.contentWindow.SeeVerseUI.reopen();},
        notice
      };
    }
  }
  if(typeof module==='object'&&module.exports)module.exports={locations};
  else window.V25SeeVerse={mount};
})();

/* SeeVerse picker: generated by tools/import-seeverse.mjs */
// One short-lived native dialog, not a second reader or an HTML select.
// All coordinates stay in the caller's edition and are rechecked on commit.
;(()=>{
  'use strict';
  if(typeof window==='undefined')return;
  let active;
  const isOpen=()=>!!active?.box.open;
  function close(notify=true){active?.finish(null,notify);}

  function open({owner,anchor,books,current,options=[],source='',choose,cancel,
                 valid=()=>true,fixedChapter=false,chapterHint,bookHint}){
    if(!owner?.open||owner.inert||!owner.isConnected||!books?.length)return false;
    close(false);
    const doc=owner.ownerDocument,win=doc.defaultView,box=doc.createElement('dialog');
    const byBook=new Map(books.map(b=>[b.book,b]));
    const allowed=(book,ch)=>Number.isInteger(ch)&&ch>=1&&ch<=byBook.get(book)?.chapters.length&&
      (!fixedChapter||ch===chapterHint)&&valid({book,ch});
    const unit=book=>book===18?'篇':'章';
    const selected=(book,ch)=>current?.book===book&&current.ch===ch;
    const label=(b,ch)=>b.name+' '+ch+(b.book===18?'':' 章');
    const picks=options.filter(p=>allowed(p.book,p.ch)).slice(0,5);
    let book=current?.book??bookHint;
    let outside=false;

    box.id='sv-context-picker';
    box.className='sv-prompt';
    box.setAttribute('aria-labelledby','sv-context-title sv-context-source');
    box.innerHTML=`<header>
        <h2 id="sv-context-title"></h2><bdi id="sv-context-source"></bdi>
        <button type="button" id="sv-context-cancel" aria-label="取消" autofocus>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4L16 16M16 4L4 16"/></svg>
        </button>
      </header>
      <section id="sv-context-options" aria-label="推荐出处"></section>
      <nav aria-label="选择经文出处">
        <button type="button" id="sv-context-tab-book" aria-controls="sv-context-books">书卷</button>
        <button type="button" id="sv-context-tab-chapter" aria-controls="sv-context-chapters"></button>
      </nav>
      <section id="sv-context-books" aria-label="书卷"></section>
      <section id="sv-context-chapters" aria-label="章" hidden></section>`;
    const get=s=>box.querySelector('#sv-context-'+s);
    const suggested=get('options'),grid=get('books'),chapters=get('chapters');
    const bookTab=get('tab-book'),chapterTab=get('tab-chapter');
    get('title').textContent=fixedChapter?'选择书卷':'选择经文出处';
    get('source').textContent=String(source).trim();
    box.querySelector('nav').hidden=fixedChapter;
    function button(parent,text,action){
      const el=doc.createElement('button');
      el.type='button';
      el.textContent=text;
      el.onclick=action;
      parent.append(el);
      return el;
    }
    function finish(value,notify=true){
      if(active?.box!==box)return;
      active=null;
      win.removeEventListener('resize',place);
      owner.removeEventListener('close',leave);
      if(box.open)box.close();
      box.remove();
      if(!notify)return;
      if(value)choose(value);
      else cancel?.();
    }
    function leave(){finish(null,false);}
    function confirm(book,ch){
      if(box.open&&owner.open&&!owner.inert&&allowed(book,ch))finish({book,ch});
    }

    // Prefer the side of the tapped label with room for the grid. The
    // independent host already removes the OS insets from its viewport.
    function place(){
      if(!box.open)return;
      const w=win.innerWidth,h=win.innerHeight;
      const from=anchor?.getBoundingClientRect?.()||anchor;
      const parent=anchor?.ownerDocument?.defaultView?.frameElement?.getBoundingClientRect();
      const x=(from?.left??from?.x??from?.clientX??w/2)+(parent?.left||0);
      const y=(from?.top??from?.y??from?.clientY??h/2)+(parent?.top||0);
      const bottom=y+(from?.height||0),edge=10,gap=8;
      const above=y-gap-edge,below=h-bottom-gap-edge;
      const side=Math.max(above,below);
      const cap=Math.min(h-2*edge,560,side>=350?side:Infinity);
      box.style.maxHeight=cap+'px';
      const rect=box.getBoundingClientRect();
      const left=x+(from?.width||0)/2-rect.width/2;
      const top=side<rect.height?(h-rect.height)/2:
        below>=above?bottom+gap:y-gap-rect.height;
      box.style.left=Math.max(edge,Math.min(w-rect.width-edge,left))+'px';
      box.style.top=Math.max(edge,Math.min(h-rect.height-edge,top))+'px';
    }
    if(picks.length){
      const caption=doc.createElement('span');
      caption.textContent='推荐';
      suggested.append(caption);
      for(const {book,ch} of picks){
        const b=byBook.get(book);
        const item=button(suggested,b.short+' '+ch,()=>confirm(book,ch));
        item.dataset.book=book;
        item.dataset.ch=ch;
        item.setAttribute('aria-label',label(b,ch));
        item.setAttribute('aria-pressed',String(selected(book,ch)));
      }
    }else suggested.hidden=true;

    const old=doc.createElement('section'),newBooks=doc.createElement('section');
    grid.append(old,newBooks);
    function group(node,name,other){
      const heading=doc.createElement('h3');
      heading.textContent=name;
      node.append(heading);
      button(heading,other===old?'旧约 ↑':'新约 ↓',()=>{
        grid.scrollTop=other.offsetTop;
      });
    }
    group(old,'旧约',newBooks);
    group(newBooks,'新约',old);
    for(const b of books){
      const id=b.book;
      const el=button(id<39?old:newBooks,b.short,()=>{
        if(fixedChapter){confirm(id,chapterHint);return;}
        book=id;
        switchView(true);
      });
      el.dataset.book=id;
      el.setAttribute('aria-label',fixedChapter?label(b,chapterHint):b.name);
      el.disabled=fixedChapter?!allowed(id,chapterHint):!b.chapters.some((_,i)=>allowed(id,i+1));
    }
    function switchView(show){
      const b=byBook.get(book);
      if(show&&!b)return;
      const wasOpen=box.open;
      if(show){
        const cells=doc.createDocumentFragment();
        for(let ch=1;ch<=b.chapters.length;ch++){
          const item=button(cells,String(ch),()=>confirm(book,ch));
          item.dataset.ch=ch;
          item.disabled=!allowed(book,ch);
          item.setAttribute('aria-label',label(b,ch));
          item.setAttribute('aria-pressed',String(selected(book,ch)));
        }
        chapters.setAttribute('aria-label',b.name+' · '+unit(book));
        chapters.replaceChildren(cells);
      }else{
        for(const el of grid.querySelectorAll('[data-book]')){
          el.setAttribute('aria-pressed',String(+el.dataset.book===book));
        }
      }
      grid.hidden=show;
      chapters.hidden=!show;
      chapterTab.disabled=!b;
      chapterTab.textContent=b?(current?.book===book?'换'+unit(book)+' · '+b.short+' '+current.ch:b.name+' · 选'+unit(book)):'选章';
      bookTab.setAttribute('aria-pressed',String(!show));
      chapterTab.setAttribute('aria-pressed',String(show));
      if(wasOpen)(show?chapterTab:bookTab).focus({preventScroll:true});
      place();
      if(show){
        const chosen=chapters.querySelector('[aria-pressed=true]');
        chapters.scrollTop=chosen?chosen.offsetTop-chapters.clientHeight/2:0;
      }
    }
    switchView(false);
    bookTab.onclick=()=>switchView(false);
    chapterTab.onclick=()=>switchView(true);
    get('cancel').onclick=()=>finish(null);
    box.oncancel=e=>{e.preventDefault();finish(null);};
    box.onclose=()=>finish(null);
    function backdrop(e){
      if(e.target!==box)return false;
      const r=box.getBoundingClientRect();
      return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;
    }
    box.onpointerdown=e=>{outside=backdrop(e);};
    box.onclick=e=>{if(outside&&backdrop(e))finish(null);outside=false;};
    owner.append(box);
    active={box,finish};
    owner.addEventListener('close',leave);
    win.addEventListener('resize',place);
    box.showModal();
    place();
    const initial=grid.querySelector('[aria-pressed=true]');
    if(initial&&initial.offsetTop+initial.offsetHeight>grid.clientHeight){
      grid.scrollTop=book>=39?newBooks.offsetTop:initial.offsetTop-grid.clientHeight/2;
      if(initial.offsetTop+initial.offsetHeight>grid.scrollTop+grid.clientHeight)
        grid.scrollTop=initial.offsetTop+initial.offsetHeight-grid.clientHeight+8;
    }
    return true;
  }
  window.SeeVersePicker={open,close,isOpen};
})();

// Website-specific presentation. The browser has no Android paper-ink layer.
// Use normal text underlines for this dialog alone. The same slip can be
// retargeted, so a fresh data-kind write, not scrolling, renews the cue.
;(()=>{
  // compare.js takes this hook when it creates a reusable preview, before
  // the first article loads. Keep the main reader's preferences unchanged.
  window.V25SlipType??={
    customized:()=>false,reset(){},
    attach(options){
      const {panel,head,before}=options;
      if(panel.dataset.role!=='preview')return;
      let type,pair;
      return {
        paint(){
          if(panel.dataset.kind!=='seeverse'){
            if(pair){pair.remove();panel.removeAttribute('data-slip-font');}
            return;
          }
          if(!type){
            type=window.V25SeeVerse.attachSlipType(options);
            pair=head.querySelector('.slip-type');
          }else{
            if(!pair.parentNode)head.insertBefore(pair,before);
            type.paint();
          }
        },
        hide(){type?.hide();}
      };
    }
  };
  const {mount}=window.V25SeeVerse;
  window.V25SeeVerse.mount=options=>{
    const result=mount(options),owner=document.getElementById('seeverse-reader');
    if(!owner?.hasAttribute('data-browser'))return result;
    if(!options.more.showFor)owner.querySelector('#sv-more').hidden=true;
    const timers=new WeakMap();
    const clear=el=>{
      clearTimeout(timers.get(el));
      timers.delete(el);
      delete el.dataset.webCited;
    };
    const land=el=>{
      clear(el);
      if(el.hidden||el.dataset.kind!=='seeverse'||!owner.contains(el))return;
      el.dataset.webCited='';
      timers.set(el,setTimeout(()=>clear(el),60000));
    };
    new MutationObserver(entries=>{
      for(const item of entries){
        const el=item.target,key=item.attributeName;
        if(key==='data-kind'&&el.matches('.compare-slip'))land(el);
        if((key==='hidden'&&el.hidden||key==='data-selecting'&&el.hasAttribute(key))&&timers.has(el))clear(el);
        // The first landing sets data-kind before attaching to the dialog.
        for(const node of item.addedNodes)if(node.matches?.('.compare-slip'))land(node);
        for(const node of item.removedNodes)if(timers.has(node))clear(node);
      }
    }).observe(owner,{subtree:true,childList:true,attributeFilter:['hidden','data-kind','data-selecting']});
    return result;
  };
})();
