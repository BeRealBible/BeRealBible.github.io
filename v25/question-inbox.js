/* A private inbox, separate from the external search provider. Nothing is
   queued, imported or saved in browser storage, including on network loss. */
(function(win,factory){
  const api=factory();if(typeof module==='object'&&module.exports){module.exports=api;return;}
  const inbox=api.create(win);if(inbox)win.V25QuestionInbox=inbox;
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const SITE='https://berealbible.github.io',API='https://hynbvjhzzavlyavhymva.supabase.co',MAX=4000;
  function tooLong(text){let n=0;for(const _ of text)if(++n>MAX)return true;return false;}
  function create(win){
    const cfg=win?.V25_ACCOUNT_CONFIG,s=win?.document?.currentScript,loc=win?.location;
    if(!s||s.id!=='paper-question-inbox'||s!==win.document.getElementById(s.id)||s.dataset.enabled!=='true'||
      loc?.origin!==SITE||!['/','/index.html'].includes(loc.pathname)||cfg?.notesOrigin!==SITE||
      cfg.pagesIsolationVerified!==true||cfg.url!==API||typeof cfg.publishableKey!=='string'||
      !/^sb_publishable_[\w-]+$/.test(cfg.publishableKey))return null;
    const key=cfg.publishableKey;
    function bind({button,field,status,prepare,open}){
      // Receipts belong to this open form only. Changing the engine or editing
      // away and back does not create a second copy of an accepted question.
      const receipts=new Map();let alive=true;
      const tell=msg=>{if(alive){status.textContent=msg;status.hidden=!msg;}};
      function edit(){tell('');}
      field.addEventListener('input',edit);
      async function send(event){
        // Native button activation (including Space/Enter), or the existing
        // editor shortcut. Cancel the native click default even for synthetic
        // events: form.submit/requestSubmit is never a second delivery path.
        event.preventDefault();
        if(!alive||event.isTrusted!==true||event.repeat||!((event.type==='click'&&event.currentTarget===button)||
          (event.type==='keydown'&&event.currentTarget===field&&event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&!event.isComposing)))return;
        const text=field.value;if(!text.trim()){field.focus({preventScroll:true});return;}
        const url=prepare();if(!url)return;
        // Search immediately on every gesture, even for an outstanding, saved
        // or oversized question. noopener may return null even on success.
        let warning='';try{open(url);}catch{warning='未能打开搜索页面。';}
        if(tooLong(text)){tell(warning+'超过 4000 个字符，本站未保存原文。');return;}
        tell(warning);
        let receipt=receipts.get(text),timer;
        if(receipt?.busy||receipt?.saved)return;
        try{
          if(!receipt){receipt={id:win.crypto.randomUUID(),saved:false};receipts.set(text,receipt);}
          receipt.busy=true;const controller=new win.AbortController();
          timer=win.setTimeout(()=>controller.abort(),15000);
          const res=await win.fetch(API+'/rest/v1/rpc/paper_v25_submit_question',{method:'POST',credentials:'omit',
            referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:controller.signal,
            headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({submission_id:receipt.id,question_text:text})});
          // PostgREST's completed void RPC is 204 (or 200). An ambiguous
          // acknowledgement such as 202 is not proof the question was saved.
          if(!res.ok||(res.status!==204&&res.status!==200))throw Error('unconfirmed');
          receipt.saved=true;
        }catch{
          if(field.value===text)tell(warning+'未能确认问题是否已保存。');
        }finally{
          if(timer!==undefined)win.clearTimeout(timer);if(receipt)receipt.busy=false;
        }
      }
      button.addEventListener('click',send);
      return {shortcut:send,dispose(){alive=false;receipts.clear();button.removeEventListener('click',send);field.removeEventListener('input',edit);}};
    }
    return {bind};
  }
  return {create,tooLong};
});
