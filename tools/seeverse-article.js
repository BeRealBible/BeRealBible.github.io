// Browser extension of sv-reader.js. Prose with links remains local text.
function offer7Marks(text,when,looksLikeURL){
  const value=canonical7Marks(text);
  if(value)promptAddress(value,when);
  else if(looksLikeURL||/^https?:\/\/\S+$/i.test(text.trim()))
    promptForPaste('暂时只支持 7Marks 文章网址。其他网页请粘贴文章正文。');
  else return false;
  return true;
}
// Keep the existing URL dialog throughout the request: no second confirmation
// and no gap in the host's scroll lock.
function configure7Marks(box,value){
  const title=box.querySelector('h2'),message=box.querySelector('p');
  const accept=box.querySelector('#sv-url-accept'),cancel=box.querySelector('button');
  title.textContent='读取 7Marks 文章？';
  const address=box.ownerDocument.createElement('bdi');
  address.className='sv-preview';
  address.textContent=value;
  box.querySelector('input').replaceWith(address);
  message.textContent='确认后仅向取文服务发送文章编号。成功后才替换当前内容。';
  accept.onclick=async event=>{
    if(!event.isTrusted||accept.disabled||!box.open||box!==promptBox||!available())return;
    accept.disabled=accept.hidden=true;
    title.textContent='正在读取 7Marks 文章…';
    message.textContent='取消会保留当前内容。';
    cancel.focus({preventScroll:true});
    const job=new AbortController();
    const current=()=>box===promptBox&&box.open&&!job.signal.aborted;
    const timer=setTimeout(()=>{
      if(current()){
        invalidatePaste();
        notice('读取超时，当前内容未变。请重试或复制正文。');
      }
    },20000);
    const stop=()=>{clearTimeout(timer);job.abort();};
    cancelShare=stop;
    // Escape, the cancel button, reader disposal and a switch to another
    // article must all release this request without affecting a newer one.
    box.addEventListener('close',stop,{once:true});
    try{
      const result=await fetch7Marks(value,{signal:job.signal});
      if(!current())return;
      if(!available()){invalidatePaste();return;}
      const text=result.kind==='html'?extractArticle(result.data):'';
      if(text&&fitsInput(text)){readArticle(text);return;}
      invalidatePaste();
      notice((result.code==='limit'||text)?'文章过长，当前内容未变。请分段粘贴。':
        '未能读取正文，当前内容未变。请重试或复制正文。');
    }catch{
      if(current()){
        invalidatePaste();
        notice('未能读取正文，当前内容未变。请重试或复制正文。');
      }
    }finally{
      clearTimeout(timer);
      if(cancelShare===stop)cancelShare=null;
    }
  };
}
