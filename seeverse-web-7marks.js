// Shared by both public readers. Only an explicitly confirmed article
// number may leave the device. Never send the original URL or article text.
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
export async function fetch7Marks(input,{signal}={}) {
  const url=canonical7Marks(input);
  if(!url)return failure('invalid');
  if(signal?.aborted)return failure('network');
  try{
    const res=await fetch(SERVICE_BASE+'/v1/7marks/'+url.slice(prefix.length),{
      method:'GET',credentials:'omit',mode:'cors',cache:'no-store',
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
