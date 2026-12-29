// The two public readers use the exact same transport. An explicit user
// confirmation is required before calling either network function.
export const SERVICE_BASE='https://hynbvjhzzavlyavhymva.supabase.co/functions/v1/seeverse-article';
const prefix='https://www.7marks.life/article/';
export function canonical7Marks(input) {
  if(typeof input!=='string'||input.length>8192)return '';
  // Check raw input before URL parsing can collapse dot segments, decode
  // host escapes, remove a port, or turn a backslash into a path separator.
  const match=/^((?:https:\/\/)?(?:www\.)?7marks\.life)(\/article\/)([1-9][0-9]{0,8})\/?(?:[?#][^\s\\<>"\u0000-\u001f\u007f]*)?$/i.exec(input.trim());
  return match&&match[2]==='/article/'?prefix+match[3]:'';
}

const failure=code=>({kind:'error',code});
const maxJSON=8*1024*1024;
// This is a preview filter, NOT the network trust boundary. The service
// independently validates each destination and pins the public IP.
const secret=/^(?:access_?token|id_?token|token|auth(?:orization)?|api[_-]?key|password|passwd|pwd|secret|signature|sig|session(?:id)?|jwt|ticket|key|x-amz-.+|x-goog-.+|oauth_.+)$/i;
const tracking=/^(?:utm_.+|fbclid|gclid|dclid|msclkid|mc_eid|mc_cid|igshid|spm|_hsenc|_hsmi)$/i;
export function canonicalArticle(input){
  if(typeof input!=='string'||input.length>8192)return '';
  const raw=input.trim();
  const id=canonical7Marks(raw);
  if(id)return id;
  if(!raw||/[\s\x00-\x1f\x7f\\<>"\u202a-\u202e\u2066-\u2069]/u.test(raw))return '';
  // Reject encoded authorities, ambiguous slashes, credentials and explicit
  // ports other than HTTPS. Reparse and display exactly what will be sent.
  if(!/^(?:https?:\/\/)?[^@:/?#%]+(?::443)?(?:[/?#]|$)/i.test(raw))return '';
  try{
    const url=new URL(raw.match(/^https?:\/\//i)?raw:'https://'+raw);
    url.protocol='https:';
    const host=url.hostname;
    if(host.length>253||!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)||
       /(?:^|\.)7marks\.life(?:\.|$)/.test(host)||
       /(?:^|\.)(?:localhost|local|internal|home|lan|arpa|onion|invalid|test|example|supabase\.co)$/.test(host))return '';
    url.hash='';
    const keys=[...url.searchParams.keys()];
    if(keys.some(k=>secret.test(k)))return '';
    // Preserve non-tracking query bytes (some publishers use signed syntax).
    if(keys.some(k=>tracking.test(k)))url.search=url.search.slice(1).split('&').filter(pair=>{
      const key=new URLSearchParams(pair).keys().next().value;
      return key&&!tracking.test(key);
    }).join('&');
    return url.href.length<=4096?url.href:'';
  }catch{return '';}
}

export function fetch7Marks(input,{signal}={}){
  const url=canonical7Marks(input);
  if(!url)return Promise.resolve(failure('invalid'));
  return request('/v1/7marks/'+url.slice(prefix.length),{method:'GET'},signal);
}
export function fetchArticle(input,{signal}={}){
  const url=canonicalArticle(input);
  if(!url)return Promise.resolve(failure('invalid'));
  if(canonical7Marks(url))return fetch7Marks(url,{signal});
  return request('/v1/article',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({url})},signal);
}
async function request(path,options,signal){
  if(signal?.aborted)return failure('network');
  try{
    const res=await fetch(SERVICE_BASE+path,{
      ...options,credentials:'omit',mode:'cors',cache:'no-store',
      referrerPolicy:'no-referrer',redirect:'error',signal
    });
    const fallback=res.status===429?'busy':res.status===403?'blocked':'network';
    if(!/^application\/json(?:\s*;|$)/i.test(res.headers.get('content-type')||'')||!res.body)
      return failure(fallback);
    if(Number(res.headers.get('content-length'))>maxJSON){
      await res.body.cancel();return failure('limit');
    }
    // Bound the decoded stream even if CORS hides the size or HTTP compresses it.
    const stream=res.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
    let text='',bytes=0;
    try{
      while(true){
        const {done,value}=await stream.read();
        if(done)break;
        bytes+=value.byteLength;
        if(bytes>maxJSON){await stream.cancel();return failure('limit');}
        text+=decoder.decode(value,{stream:true});
      }
    }finally{stream.releaseLock();}
    const body=JSON.parse(text+decoder.decode());
    if(body?.kind==='error'&&typeof body.code==='string')return failure(body.code);
    if(!res.ok||body?.kind!=='html'||typeof body.data!=='string'||signal?.aborted)
      return failure(fallback);
    if(body.data.length>2097152)return failure('limit');
    return {kind:'html',data:body.data};
  }catch{return failure('network');}
}
