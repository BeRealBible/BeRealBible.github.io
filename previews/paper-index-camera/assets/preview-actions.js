(()=>{
  'use strict';
  const $=s=>document.querySelector(s),notify=(type,extra={})=>parent.postMessage({paperDemo:1,type,...extra},'*');
  let ready=false,busy=false,turnTimer=0;
  const hide=()=>{const guide=$('#paper-guide [data-act=skip]');if(guide?.offsetWidth)guide.click()};
  const check=setInterval(()=>{
    if(document.documentElement.dataset.ruleLayout==='unavailable'){clearInterval(check);notify('failed');return;}
    if(document.documentElement.dataset.ruleLayout!=='ready'||$('#stage')?.dataset.v25Opening||document.querySelector('.v25-opening-surface'))return;
    clearInterval(check);hide();ready=true;notify('ready');
  },160);
  addEventListener('message',e=>{
    const msg=e.data;if(e.source!==parent||!msg||msg.paperDemo!==1||!ready||busy)return;
    const s=$('#stage'),here=s.dataset.book;
    try{
      if(msg.action==='single'){
        const next=$('#next');if(next?.disabled)return;
        $('#book-picker')?.close();busy=true;notify('busy');next.click();
        let ticks=0;clearInterval(turnTimer);turnTimer=setInterval(()=>{
          if(++ticks>3&&(!s.querySelector('.v25-packet-view')&&!s.hasAttribute('data-fold-progress')&&!/^(dragging|automatic|settling)/.test(s.dataset.foldState||'')||ticks>160)){
            clearInterval(turnTimer);busy=false;notify('ready');}
        },50);return;
      }
      if(msg.action==='directory'){$('#location-button').click();return;}
      if(!['far','near'].includes(msg.action))return;
      const sample=document.documentElement.dataset.coverExample;
      const pair=sample==='heb11'?[['HEB',11],['GEN',1]]:sample==='rev15'?[['REV',15],['EXO',39]]:null;
      const dest=pair?pair[here===pair[0][0]?1:0]:[here==='REV'?'GEN':'REV',1];
      const code=msg.action==='far'?dest[0]:here;
      const b=BIBLE_DATA.books.find(b=>b.code===code);
      const chapter=msg.action==='far'?dest[1]:((+s.dataset.spread >= (b.chapters[Math.min(3,b.chapters.length-1)].page&~1))?1:Math.min(code==='REV'?22:5,b.chapters.length));
      if(!$('#book-picker')?.open&&!$('#book-picker')?.classList.contains('open'))$('#location-button').click();
      $('#book-picker-opening [data-opening="page"]').click();
      $('#book-picker-books').children[BIBLE_DATA.books.findIndex(b=>b.code===code)].click();
      const button=[...$('#book-picker-chapters').children].find(x=>x.textContent==='第 '+chapter+' 章');
      if(!button)throw Error('chapter');button.click();busy=true;notify('busy');
      let n=0;clearInterval(turnTimer);turnTimer=setInterval(()=>{if(++n>4&&(!$('.v25-packet-view')&&s.dataset.jumpState!=='running'||n>250)){busy=false;clearInterval(turnTimer);notify('ready')}},50);
    }catch{busy=false;notify('retry');}
  });
})();
