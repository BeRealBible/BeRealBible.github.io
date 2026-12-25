(function installLineStore(root, revision) {
  'use strict';
  const index = root.V25OriginalData;
  const raw = new Map(), cache = new Map(), pending = new Map(), installed = new Set();
  const limit = 8, bookViews = new Map(), maxBooks = 2;
  let content, decoded = 0, hits = 0;
  const printed = n => index.pages[n]?.b >= 0;
  const packURL = k => './paper-pages/'+index.packs[k]+'?layout=LINE11-'+revision[k];

  function installPack(k, pack) {
    k = String(k);
    if (!Object.hasOwn(revision, k)) throw Error('未知印页包 '+k);
    if (installed.has(k)) return;
    const entries = Object.entries(pack);
    for (const [key, pair] of entries) {
      const n = Number(key);
      if (!Number.isInteger(n) || String(n)!==key || n%2!==0 ||
          Math.floor(n/32)!==Number(k) || !Array.isArray(pair) || pair.length!==2)
        throw Error('印页包错误');
      for (let j=0;j<2;j++) {
        const p=pair[j], id=n+j;
        if (!printed(id) && p===null) continue;
        if (!printed(id) || !p || p.v!=='LINE11' || p.n!==id || p.count!==index.tags(id).length)
          throw Error('印页文字数与索引不符 '+id);
      }
    }
    // Validate the whole bundle first; a failed request must remain retryable.
    for (const [key, pair] of entries) {
      if (pair[0]) raw.set(Number(key),pair[0]);
      if (pair[1]) raw.set(Number(key)+1,pair[1]);
    }
    installed.add(k);
  }
  function get(n) {
    n=Number(n);
    if (!printed(n)) return null;
    if (cache.has(n)) {
      const p=cache.get(n);
      cache.delete(n); cache.set(n,p); hits++;
      return p;
    }
    if (!raw.has(n) && root.PAPER_ANDROID===true) {
      // Synchronous access is reserved for packs bundled inside the host.
      const k=Math.floor(n/32), xhr=new XMLHttpRequest();
      xhr.open('GET',packURL(k),false);
      xhr.send();
      if (xhr.status!==200) throw Error('本地印页包缺失 '+k);
      installPack(k,JSON.parse(xhr.responseText));
    }
    if (!raw.has(n)) return undefined;
    // resolve() indexes a whole book lazily. Keep ONE edition and reuse its
    // immutable source, not a second unbounded 66-book index or a bound
    // reading view with per-layout page numbers. Keep both sides of a seam.
    const page=raw.get(n), code=page.code;
    content ??= root.V25Scripture.createContent(root.BIBLE_SOURCE);
    const view=bookViews.get(code) ?? content.bind(null);
    const p=root.V25LineLayout.decode(page,view,index.tags(n));
    bookViews.delete(code); bookViews.set(code,view);
    if (bookViews.size>maxBooks) bookViews.delete(bookViews.keys().next().value);
    decoded++;
    cache.set(n,p);
    if (cache.size>limit) cache.delete(cache.keys().next().value);
    return p;
  }
  async function load(n) {
    n=Number(n);
    if (!printed(n)) return null;
    if (raw.has(n)) return get(n);
    const k=Math.floor(n/32);
    if (!pending.has(k)) {
      const job=fetch(packURL(k)).then(r=>{
        if (!r.ok) throw Error('加载纸本失败');
        return r.json();
      }).then(pack=>installPack(k,pack)).finally(()=>pending.delete(k));
      pending.set(k,job);
    }
    await pending.get(k);
    return get(n);
  }
  function finalize() {
    if (installed.size!==Object.keys(index.packs).length || index.pages.some((p,n)=>p.b>=0&&!raw.has(n)))
      throw Error('原纸经文数据未加载完整');
    return index.meta;
  }
  // Preserve the metadata identity and any early references to the adapter.
  Object.assign(index,{get,load,installPack,finalize,packURL});
  Object.defineProperties(index,{
    lineVersion:{enumerable:true,get:()=>raw.size?'LINE11':null},
    lineDecodeCount:{enumerable:true,get:()=>decoded},
    lineStats:{enumerable:true,get:()=>Object.freeze({
      version:index.lineVersion,stored:raw.size,decoded,cacheHits:hits,cacheSize:cache.size,cacheLimit:limit,
      contentBooks:bookViews.size
    })}
  });
})(window,{"0":"c462dd0a8d7841","1":"4ed4cbe4bc29fa","2":"ad662aaa88f96d","3":"ff6e98f7cf15ee","4":"a3235fe99ffc14","5":"389481f6b950d6","6":"a37808958ee7e3","7":"1810966244a330","8":"b54a43ec0c3e0a","9":"d8b0797e0603f4","10":"74eb8fe684ccdf","11":"c9cfb76a8057c6","12":"2e492b60d87a2c","13":"fb821992a4741f","14":"fda7a0d8a79787","15":"93703b9bfdf44d","16":"345ff74715f4a8","17":"30842bab571706","18":"f03c2c4e304165","19":"ac11d303ca776d","20":"b1b9b792e947c6","21":"bc52ce3d02e660","22":"26e75cde042bc4","23":"22e361e7b189f9","24":"84d1afc20d6c38","25":"4e525573714ebd","26":"c1b5e66d2e6b71","27":"c9e5b37f7e8c44","28":"9dec771ad614a2","29":"c0990446ec0907","30":"30394292f5b7d9","31":"650d7bfa8ca9be","32":"68fd14214df393","33":"5b550a16679c26","34":"00fb270429c5f2","35":"2341564ddb1878","36":"10cfd8a89c978c","37":"fb0a4c348cefbc","38":"627dee3bd24594"});
