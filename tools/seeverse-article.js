// Browser extension of sv-reader.js. Prose with links remains local text.
function offerArticle(text,when,looksLikeURL){
  const value=canonicalArticle(text);
  if(value)promptAddress(value,when);
  else if(looksLikeURL||/^https?:\/\/\S+$/i.test(text.trim()))
    promptForPaste('这个网址无法读取。请使用公开链接，或直接粘贴文章正文。');
  else return false;
  return true;
}
// Keep the existing URL dialog throughout the request: no second confirmation
// and no gap in the host's scroll lock.
function configureArticle(box,value){
  const title=box.querySelector('h2'),message=box.querySelector('p');
  const accept=box.querySelector('#sv-url-accept'),cancel=box.querySelector('button');
  const byNumber=!!canonical7Marks(value);
  title.textContent=byNumber?'读取 7Marks 文章？':'读取这篇文章？';
  // This is the exact, sanitized URL captured for this dialog. It is neither
  // clickable nor clamped: a long path and any retained query are reviewable.
  const address=box.ownerDocument.createElement('bdi');
  address.id='sv-url-preview';address.className='sv-preview';
  address.dir='ltr';address.tabIndex=0;
  address.textContent=value;
  box.querySelector('input').replaceWith(address);
  box.setAttribute('aria-describedby','sv-url-preview sv-url-message');
  message.textContent=byNumber?'确认后仅向取文服务发送文章编号。成功后才替换当前内容。':
    '请只用公开链接。确认后会把上方完整网址交给取文服务，成功后才替换当前内容。';
  accept.onclick=async event=>{
    if(!event.isTrusted||accept.disabled||!box.open||box!==promptBox||!available())return;
    accept.disabled=accept.hidden=true;
    title.textContent='正在读取文章…';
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
      const result=await fetchArticle(value,{signal:job.signal});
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
