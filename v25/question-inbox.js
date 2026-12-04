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
      let alive=true,busy=false,receipt=null,onlySince=false;
      const tell=msg=>{if(alive){status.textContent=msg;status.hidden=!msg;}};
      function edit(){receipt=null;tell('');}
      field.addEventListener('input',edit);
      async function send(event){
        // Native pointer/keyboard activation of this exact, explicitly labelled
        // button. A form submit (including requestSubmit) is never consent.
        if(!alive||busy||event.isTrusted!==true||event.currentTarget!==button)return;
        const text=field.value;if(!text.trim()){field.focus({preventScroll:true});return;}
        const url=prepare();if(!url)return;
        if(tooLong(text)){tell('本站最多接收 4000 个字符。请缩短问题，或选择「仅搜索」；原文未提交。');return;}
        let popupFailed=false;onlySince=false;
        // Keep popup creation in the original gesture; noopener can return null
        // even on success. The third party never receives our submission UUID.
        try{open(url);}catch{popupFailed=true;}
        const add=popupFailed?' 外部搜索未能打开，可选「仅搜索」。':'';
        if(receipt?.text===text&&receipt.saved){tell('本站已保存这个问题。'+add);return;}
        let controller,timer;busy=true;button.disabled=true;tell('正在提交给本站…'+add);
        try{
          if(receipt?.text!==text)receipt={text,id:win.crypto.randomUUID(),saved:false};
          const current=receipt;controller=new win.AbortController();
          timer=win.setTimeout(()=>controller.abort(),15000);
          const res=await win.fetch(API+'/rest/v1/rpc/paper_v25_submit_question',{method:'POST',credentials:'omit',
            referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:controller.signal,
            headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({submission_id:current.id,question_text:text})});
          // PostgREST's completed void RPC is 204 (or 200). An ambiguous
          // acknowledgement such as 202 is not proof the question was saved.
          if(!res.ok||(res.status!==204&&res.status!==200))throw Error('unconfirmed');
          if(receipt===current){current.saved=true;tell((onlySince?'本次仅搜索，未另行提交；此前提交的问题已保存。':'本站已保存这个问题。')+add);}
        }catch{
          if(field.value===text)tell((onlySince?'本次仅搜索，未另行提交。':'')+'未能确认本站是否已保存此前的提交。不会自动重试；「仅搜索」不提交给本站。'+add);
        }finally{
          if(timer!==undefined)win.clearTimeout(timer);busy=false;if(alive)button.disabled=false;
        }
      }
      button.addEventListener('click',send);
      return {searchedOnly(){onlySince=true;tell(busy?'本次仅搜索，未另行提交给本站。此前的提交仍在等待确认。':'本次仅搜索，未提交给本站。');},
        dispose(){alive=false;receipt=null;button.removeEventListener('click',send);field.removeEventListener('input',edit);}};
    }
    return {bind};
  }
  return {create,tooLong};
});
