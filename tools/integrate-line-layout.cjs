'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert');

function detectEol(text) {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function transformIndexHtml(src) {
  const eol = detectEol(src);
  const dataTag = '<script src="v25-original-data.js?v=index-25&h=cfa31eac2e78" defer></script>';
  const newTag = '<script src="v25/line-layout.js?v=index-25&h=000000000000" defer></script>';

  const parts = src.split(dataTag);
  if (parts.length !== 2) {
    throw new Error('Expected exact v25-original-data.js script anchor once in index.html');
  }
  if (src.includes('v25/line-layout.js')) {
    throw new Error('index.html already references v25/line-layout.js');
  }

  let out = src;
  const indentedAnchorRe = new RegExp(
    '^([ \\t]*)' + escapeRegExp(dataTag),
    'm'
  );
  if (indentedAnchorRe.test(out)) {
    out = out.replace(indentedAnchorRe, (_, indent) => indent + newTag + eol + indent + dataTag);
  } else {
    out = out.replace(dataTag, newTag + dataTag);
  }

  const obsoleteScripts = [
    'v25-heading-frames.js',
    'v25-paper-errata.js',
    'v25/verse-ink.js'
  ];

  for (const name of obsoleteScripts) {
    const esc = escapeRegExp(name);
    const fullLineRe = new RegExp(
      '^[ \\t]*<script\\b[^>]*\\bsrc=["\'](?:\\./)?' + esc + '(?:\\?[^"\']*)?["\'][^>]*><\\/script>[ \\t]*(?:\\r?\\n)?',
      'gm'
    );
    const inlineRe = new RegExp(
      '<script\\b[^>]*\\bsrc=["\'](?:\\./)?' + esc + '(?:\\?[^"\']*)?["\'][^>]*><\\/script>',
      'g'
    );
    const before = out;
    out = out.replace(fullLineRe, '');
    if (out === before) {
      out = out.replace(inlineRe, '');
    }
    if (out === before) {
      throw new Error('Expected obsolete script tag in index.html: ' + name);
    }
    if (inlineRe.test(out)) {
      throw new Error('Residual script tag remained in index.html: ' + name);
    }
  }

  const posNew = out.indexOf(newTag);
  const posData = out.indexOf(dataTag);
  assert(posNew !== -1 && posData !== -1 && posNew < posData, 'v25/line-layout.js must precede v25-original-data.js');
  assert(/v25-live-rows\.js/.test(out), 'v25-live-rows.js script must be retained in index.html');
  assert(/v25-original-render\.js/.test(out), 'v25-original-render.js script must be retained in index.html');

  const storeTag = newTag.replace('line-layout.js','line-store.js');
  return out.replace(dataTag,dataTag+eol+'  '+storeTag);
}

// Keep the pinned platform file unchanged. It supplies the edition, page
// table, lookup and tag reader; neither platform calls its old box loader.
function installLineStore(root, revision) {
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
}

function detectSyncPageGetter(warmText, modelText) {
  const combined = warmText + '\n' + modelText;
  const re = /\bstore\s*(?:\?\.)?\.\s*([A-Za-z_$][\w$]*)\s*(?:\?\.)?\(\s*i\s*\)/g;
  for (const m of combined.matchAll(re)) {
    const method = m[1];
    if (method && method !== 'tags' && method !== 'has') {
      return method;
    }
  }
  return 'get';
}

function replaceTitleXsFormula(text) {
  const declRe = /\btitleXs\s*=\s*\[\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\]/g;
  const matches = [...text.matchAll(declRe)];
  if (matches.length === 0) {
    throw new Error('Expected equidistant 4-char titleXs declaration in v25-original-render.js');
  }
  const nums = matches[0].slice(1, 5).map(Number);
  const step = nums[1] - nums[0];
  if (nums[2] - nums[1] !== step || nums[3] - nums[2] !== step || step <= 0) {
    throw new Error('titleXs coordinates are not equidistant');
  }
  const start = nums[0];

  const stripped = text.replace(declRe, '__TITLE_DECL__').replace(/\btitleXs\.length\b/g, '4');
  const hasNonIndexUse = /\btitleXs(?!\s*\[)/.test(stripped);

  if (!hasNonIndexUse) {
    let out = text.replace(declRe, `titleX=k=>${start}+k*${step}`);
    out = out.replace(/\btitleXs\.length\b/g, '4');
    out = out.replace(/\btitleXs\s*\[([^\[\]]+)\]/g, 'titleX($1)');
    assert(!/\btitleXs\b/.test(out), 'All titleXs usages should be converted to titleX formula');
    return out;
  }

  return text.replace(declRe, `titleXs=Array.from({length:4},(_,k)=>${start}+k*${step})`);
}

function transformOriginalRenderJs(src) {
  const eol = detectEol(src);
  const lines = src.split(/\r?\n/);
  const lineAt = n => lines[n - 1] ?? '';

  let isAndroid = false;
  if (lineAt(99).trim().startsWith('function word(w,f,heading,face){')) {
    isAndroid = true;
  } else if (lineAt(97).trim().startsWith('function word(w,f,heading){')) {
    isAndroid = false;
  } else {
    throw new Error('Unrecognized v25-original-render.js variant at word() anchor lines 97/99');
  }

  const cfg = isAndroid
    ? {
        headEnd: 55,
        hatchStart: 56,
        stockStart: 97,
        fitLine: 98,
        wordStart: 99,
        wordEnd: 103,
        warmCommentEnd: 107,
        warmStart: 108,
        warmEnd: 119,
        preModelEnd: 122,
        modelStart: 123,
        roundLine: 174,
        modelEnd: 339,
        midStart: 340,
        midEnd: 429,
        motionStart: 430,
        motionEnd: 468,
        tailStart: 469,
        paintLine: 472
      }
    : {
        headEnd: 53,
        hatchStart: 54,
        stockStart: 95,
        fitLine: 96,
        wordStart: 97,
        wordEnd: 101,
        warmCommentEnd: 105,
        warmStart: 106,
        warmEnd: 117,
        preModelEnd: 120,
        modelStart: 121,
        roundLine: 172,
        modelEnd: 337,
        midStart: 338,
        midEnd: 434,
        motionStart: 435,
        motionEnd: 473,
        tailStart: 474,
        paintLine: 477
      };

  assert(lineAt(cfg.hatchStart).trim().startsWith('const hatchResidue='), 'Unexpected hatchResidue anchor at line ' + cfg.hatchStart);
  assert(lineAt(cfg.stockStart).trim().startsWith('const stock='), 'Unexpected stock anchor at line ' + cfg.stockStart);
  assert(lineAt(cfg.fitLine).trim().startsWith('function fit('), 'Unexpected fit anchor at line ' + cfg.fitLine);
  assert.strictEqual(lineAt(cfg.wordEnd).trim(), '}', 'Expected word() closing brace at line ' + cfg.wordEnd);
  assert(lineAt(cfg.warmStart).trim().startsWith('function* warmLeafMetrics(indices){'), 'Unexpected warmLeafMetrics anchor at line ' + cfg.warmStart);
  assert.strictEqual(lineAt(cfg.warmEnd).trim(), '}', 'Expected warmLeafMetrics closing brace at line ' + cfg.warmEnd);
  assert(lineAt(cfg.modelStart).trim().startsWith('const BODY_EM='), 'Unexpected BODY_EM anchor at line ' + cfg.modelStart);
  assert(
    lineAt(cfg.roundLine).trim().startsWith("const roundSource='d0879f1d68d147f910c8f6d741ed8ebdb3f5677b057526ededc4d1620e7e7380'"),
    'Unexpected roundSource anchor at line ' + cfg.roundLine
  );
  assert.strictEqual(lineAt(cfg.modelEnd).trim(), '}', 'Expected model() closing brace at line ' + cfg.modelEnd);
  assert(lineAt(cfg.motionStart).trim().startsWith('function motionInk(store,i,p,f){'), 'Unexpected motionInk anchor at line ' + cfg.motionStart);

  let actualMotionEnd = cfg.motionEnd;
  let actualTailStart = cfg.tailStart;
  if (lineAt(actualMotionEnd).trim() !== '}') {
    const tailText = lines.slice(cfg.motionStart - 1).join('\n');
    const openIdx = tailText.indexOf('{');
    const closeIdx = findMatchingBrace(tailText, openIdx);
    const spanLines = tailText.slice(0, closeIdx + 1).split('\n').length;
    actualMotionEnd = cfg.motionStart + spanLines - 1;
    actualTailStart = actualMotionEnd + 1;
  }
  assert.strictEqual(lineAt(actualMotionEnd).trim(), '}', 'Expected motionInk closing brace at line ' + actualMotionEnd);
  assert(
    lines.slice(actualTailStart - 1, actualTailStart + 6).some(l => l.trim().startsWith('function paintImpression(')),
    'Expected function paintImpression immediately after motionInk'
  );

  const sliceHead = lines.slice(0, cfg.headEnd);
  const sliceWordAndWarmComments = lines.slice(cfg.stockStart - 1, cfg.warmCommentEnd);
  const origWarmLines = lines.slice(cfg.warmStart - 1, cfg.warmEnd);
  const slicePreModelComments = lines.slice(cfg.warmEnd, cfg.preModelEnd);
  const origModelLines = lines.slice(cfg.modelStart - 1, cfg.modelEnd);
  const sliceMid = lines.slice(cfg.midStart - 1, cfg.midEnd);
  const sliceTail = lines.slice(actualTailStart - 1);

  const syncGetter = detectSyncPageGetter(origWarmLines.join('\n'), origModelLines.join('\n'));

  const retainedRaw = [
    ...sliceHead,
    ...sliceWordAndWarmComments,
    ...slicePreModelComments,
    ...sliceMid,
    ...sliceTail
  ].join('\n');

  const needNone = /\bnone\b/.test(retainedRaw) && !/\b(?:const|let|var)\s+[^;]*\bnone\s*=/.test(retainedRaw);
  const needBodyEm = /\bBODY_EM\b/.test(retainedRaw) && !/\bBODY_EM\s*=/.test(retainedRaw);
  const needGap = /\bGAP\b/.test(retainedRaw) && !/\bGAP\s*=/.test(retainedRaw);
  const needSemanticGap = /\bSEMANTIC_GAP\b/.test(retainedRaw) && !/\bSEMANTIC_GAP\s*=/.test(retainedRaw);

  const warmReplacement = isAndroid
    ? [
        '  function* warmLeafMetrics(indices){',
        '    const store=db();if(!store)return;',
        '    const face=printFamily();',
        '    let step=0;',
        '    for(const i of indices){',
        `      const p=typeof store.${syncGetter}==='function'?store.${syncGetter}(i):null;`,
        "      if(!p||typeof p.then==='function'||!p.line11)continue;",
        '      const tags=(typeof store.tags==="function"?store.tags(i):null)||[],f=fit(p[1],p[2]),items=p.line11.words||[];',
        '      for(let j=0;j<items.length;j++){',
        '        const lw=items[j];if(!lw||lw.hideHatch||!lw.text)continue;',
        '        const t=tags[j];',
        "        word(lw.box,f,Boolean(lw.bold),(!t||t.role==='body')&&face);",
        '        if((++step&31)===0)yield;',
        '      }',
        '      yield;',
        '    }',
        '  }'
      ]
    : [
        '  function* warmLeafMetrics(indices){',
        '    const store=db();if(!store)return;',
        '    let step=0;',
        '    for(const i of indices){',
        `      const p=typeof store.${syncGetter}==='function'?store.${syncGetter}(i):null;`,
        "      if(!p||typeof p.then==='function'||!p.line11)continue;",
        '      const f=fit(p[1],p[2]),items=p.line11.words||[];',
        '      for(let j=0;j<items.length;j++){',
        '        const lw=items[j];if(!lw||lw.hideHatch||!lw.text)continue;',
        '        word(lw.box,f,Boolean(lw.bold));',
        '        if((++step&31)===0)yield;',
        '      }',
        '      yield;',
        '    }',
        '  }'
      ];

  const preservedConsts = [];
  if (needNone) preservedConsts.push('  const none=[];');
  if (needBodyEm) preservedConsts.push('  const BODY_EM=.118;');
  if (needGap) preservedConsts.push('  const GAP=.30;');
  if (needSemanticGap) preservedConsts.push('  const SEMANTIC_GAP=5.5;');
  preservedConsts.push('  const HAN=/^\\p{Unified_Ideograph}$/u;');
  preservedConsts.push("  const roundSource='d0879f1d68d147f910c8f6d741ed8ebdb3f5677b057526ededc4d1620e7e7380';");
  preservedConsts.push('  const __emptyTag=Object.freeze({});');

  const helperAndModel = [
    ...preservedConsts,
    '  function __readLoadedPage(store,i){',
    '    if(!store)return null;',
    `    const fn=store.${syncGetter}||store.peek||store.page||store.getSync||store.get;`,
    "    if(typeof fn!=='function')return null;",
    '    const p=fn.call(store,i);',
    "    return (!p||typeof p.then==='function')?null:p;",
    '  }',
    isAndroid
      ? '  function __makeLineWord(lw,t,index,inserted,owner,f,face){'
      : '  function __makeLineWord(lw,t,index,inserted,owner,f){',
    "    const role=t.role||(inserted?'body':'other');",
    '    const heading=Boolean(lw.bold);',
    '    const rawBox=lw.box;',
    "    const text=lw.text!==undefined?lw.text:(rawBox[4]??'');",
    '    const hideHatch=Boolean(lw.hideHatch||!text);',
    // The link is validated by the decoder; do not mutate the original role or ID.
    "    const inkRole=lw.superscription?'superscription':Number.isInteger(lw.inkOwner)&&!lw.paperApparatus?'body':role;",
    "    const tuple=text?(rawBox[4]===text?rawBox:[rawBox[0],rawBox[1],rawBox[2],rawBox[3],text]):[rawBox[0],rawBox[1],rawBox[2],rawBox[3],' '];",
    isAndroid
      ? "    const base=word(tuple,f,heading,role==='body'&&face,inkRole);"
      : '    const base=word(tuple,f,heading,inkRole);',
    '    // word() returns a fresh command. Extending it avoids a large property table per glyph.',
    '    const out=Object.assign(base,{',
    '      text,',
    '      role,',
    "      ref:t.ref||'',",
    "      group:t.group??'',",
    "      column:t.column??'',",
    "      row:t.row??'',",
    '      printColumn:lw.printColumn,',
    '      slot:rawBox,',
    '      physicalInk:true,',
    '      hideHatch',
    '    });',
    '    if(!text&&Array.isArray(out.box)&&out.box.length>4)out.box=[out.box[0],out.box[1],out.box[2],out.box[3],""];',
    '    if(inserted){',
    '      out.errataInserted=true;',
    '      if(Number.isInteger(lw.inkOwner))out.inkOwner=lw.inkOwner;',
    '    }else{',
    '      out.index=index;',
    '      if(lw.inkOwner!==undefined)out.inkOwner=lw.inkOwner;',
    '    }',
    '    if(lw.superscription)out.superscription=true;',
    '    if(lw.paperApparatus)out.paperApparatus=true;',
    '    if(lw.rangeDash!==undefined)out.rangeDash=lw.rangeDash;',
    '    return out;',
    '  }',
    isAndroid
      ? '  function __buildLineInk(p,tags,f,face){'
      : '  function __buildLineInk(p,tags,f){',
    '    const line=p.line11;',
    '    const srcWords=line.words||[];',
    '    const words=new Array(srcWords.length);',
    '    for(let n=0;n<srcWords.length;n++){',
    '      const lw=srcWords[n];',
    '      const t=tags[n]||__emptyTag;',
    isAndroid
      ? '      words[n]=__makeLineWord(lw,t,n,false,n,f,face);'
      : '      words[n]=__makeLineWord(lw,t,n,false,n,f);',
    '    }',
    '    const extraText=new Map();',
    "    if(line.pre&&typeof line.pre.forEach==='function'){",
    '      line.pre.forEach((arr,anchor)=>{',
    '        if(!Array.isArray(arr)||!arr.length)return;',
    '        extraText.set(anchor,arr.map(ins=>{',
    "          const owner=typeof ins.inkOwner==='number'?ins.inkOwner:anchor;",
    '          const ot=tags[owner]||tags[anchor]||__emptyTag;',
    isAndroid
      ? '          return __makeLineWord(ins,ot,anchor,true,owner,f,face);'
      : '          return __makeLineWord(ins,ot,anchor,true,owner,f);',
    '        }));',
    '      });',
    '    }',
    '    const extraAfter=new Map();',
    "    if(line.post&&typeof line.post.forEach==='function'){",
    '      line.post.forEach((arr,anchor)=>{',
    '        if(!Array.isArray(arr)||!arr.length)return;',
    '        extraAfter.set(anchor,arr.map(ins=>{',
    "          const owner=typeof ins.inkOwner==='number'?ins.inkOwner:anchor;",
    '          const ot=tags[owner]||tags[anchor]||__emptyTag;',
    isAndroid
      ? '          return __makeLineWord(ins,ot,anchor,true,owner,f,face);'
      : '          return __makeLineWord(ins,ot,anchor,true,owner,f);',
    '        }));',
    '      });',
    '    }',
    '    // Keep the reverse association used by text-selection hit tests.',
    '    // Insertions have no physical index and must never shift old IDs.',
    '    for(const extra of [extraText,extraAfter])for(const items of extra.values()){',
    '      for(const c of items){',
    '        if(c.inkOwner==null)continue;',
    '        const anchor=words[c.inkOwner];',
    "        if(!anchor||anchor.role!=='body'||!anchor.ref||anchor.hideHatch||c.hideHatch||c.paperApparatus)throw Error('Invalid inserted ink owner');",
    '        (anchor.inkExtras??=[]).push(c);',
    '      }',
    '    }',
    '    return {words,extraText,extraAfter};',
    '  }',
    ...(isAndroid
      ? [
          '  function model(i,face=printFamily()){',
          '    const store=db();if(!store)return null;',
          '    const p=__readLoadedPage(store,i);if(!p||!p.line11)return null;',
          '    const hit=models.get(i);',
          '    if(hit&&hit.version===version&&hit.face===face&&hit.p===p){',
          '      models.delete(i);models.set(i,hit);',
          '      return hit;',
          '    }',
          "    const tags=(typeof store.tags==='function'?store.tags(i):null)||[],f=fit(p[1],p[2]);",
          '    const {words,extraText,extraAfter}=__buildLineInk(p,tags,f,face);',
          '    const v={version,face,p,tags,words,f,extraText,extraAfter,extraInk:[]};',
          '    models.delete(i);models.set(i,v);',
          '    if(models.size>8)models.delete(models.keys().next().value);',
          '    return v;',
          '  }'
        ]
      : [
          '  function model(i){',
          '    const store=db();if(!store)return null;',
          '    const p=__readLoadedPage(store,i);if(!p||!p.line11)return null;',
          '    const hit=models.get(i);',
          '    if(hit&&hit.version===version&&hit.p===p){',
          '      models.delete(i);models.set(i,hit);',
          '      return hit;',
          '    }',
          "    const tags=(typeof store.tags==='function'?store.tags(i):null)||[],f=fit(p[1],p[2]);",
          '    const {words,extraText,extraAfter}=__buildLineInk(p,tags,f);',
          '    const v={version,p,tags,words,f,extraText,extraAfter,extraInk:[]};',
          '    models.delete(i);models.set(i,v);',
          '    if(models.size>8)models.delete(models.keys().next().value);',
          '    return v;',
          '  }'
        ])
  ];

  const motionReplacement = isAndroid
    ? [
        '  function motionInk(store,i,p,f){',
        '    const s=store||db();',
        '    const page=p||__readLoadedPage(s,i);',
        '    if(!page||!page.line11)return {words:[],pre:new Map(),post:new Map(),ink:[]};',
        '    const fitBox=f||fit(page[1],page[2]),face=printFamily();',
        '    const hit=models.get(i);',
        '    if(hit&&hit.version===version&&hit.face===face&&hit.p===page&&hit.f.s===fitBox.s&&hit.f.ox===fitBox.ox&&hit.f.oy===fitBox.oy){',
        '      return {words:hit.words,pre:hit.extraText,post:hit.extraAfter,ink:[]};',
        '    }',
        "    const tags=(s&&typeof s.tags==='function'?s.tags(i):null)||[];",
        '    const built=__buildLineInk(page,tags,fitBox,face);',
        '    return {words:built.words,pre:built.extraText,post:built.extraAfter,ink:[]};',
        '  }'
      ]
    : [
        '  function motionInk(store,i,p,f){',
        '    const s=store||db();',
        '    const page=p||__readLoadedPage(s,i);',
        '    if(!page||!page.line11)return {words:[],pre:new Map(),post:new Map(),ink:[]};',
        '    const fitBox=f||fit(page[1],page[2]);',
        '    const hit=models.get(i);',
        '    if(hit&&hit.version===version&&hit.p===page&&hit.f.s===fitBox.s&&hit.f.ox===fitBox.ox&&hit.f.oy===fitBox.oy){',
        '      return {words:hit.words,pre:hit.extraText,post:hit.extraAfter,ink:[]};',
        '    }',
        "    const tags=(s&&typeof s.tags==='function'?s.tags(i):null)||[];",
        '    const built=__buildLineInk(page,tags,fitBox);',
        '    return {words:built.words,pre:built.extraText,post:built.extraAfter,ink:[]};',
        '  }'
      ];

  // Stable data-x/y/w/h describe the allocated slot, never the chosen
  // font's ink mask. Selection and old bookmarks use the same box as p[3].
  let midText = sliceMid.join(eol).replace('const [x,y,w,h]=c.box;', 'const [x,y,w,h]=c.slot;');
  assert(midText.includes('const [x,y,w,h]=c.slot;'));
  let tailText = sliceTail.join(eol);

  if (/\btitleXs\s*=/.test(midText)) {
    midText = replaceTitleXsFormula(midText);
  } else if (/\btitleXs\s*=/.test(tailText)) {
    tailText = replaceTitleXsFormula(tailText);
  } else {
    throw new Error('Could not locate titleXs declaration in retained v25-original-render.js slices');
  }

  const liveRowsRe = /const\s+rows\s*=\s*root\.V25LiveRows\.infer\(\s*v\.p\[3\]\s*,\s*v\.tags\s*\)\s*;/g;
  if (!liveRowsRe.test(tailText)) {
    throw new Error('Expected const rows=root.V25LiveRows.infer(v.p[3],v.tags); in excerptInk');
  }
  tailText = tailText.replace(liveRowsRe, 'const rows=v.p.line11.rows;');

  // The physical slot is the interaction area. The transient mask for the
  // motion atlas is instead the actual ink extent. Neither is serialized.
  const slotLayout = `  // Standard body type never stretches. Adjust advances between characters,
  // not glyph outlines. Keep real Unicode marks; trim their side bearings
  // optically rather than substituting ASCII punctuation in the text.
  const bodyScale=root.V25LineLayout.BODY_EM*H/root.V25LineLayout.PAGE_HEIGHT/100;
  function slotInk(text,fontSpec,x,y,w,h,role){
    const [l,iw,a,ih,advance]=metricsFor(text,fontSpec);
    const han=/^\\p{Script=Han}+$/u.test(text);
    const mark=/^[，。、；：！？“”‘’（）《》〈〉【】〔〕·…—-]{1,2}$/u.test(text);
    const rubric=role==='superscription';
    const ordinary=(role==='body'||rubric)&&(han||mark);
    const numeric=/^[0-9]+$/.test(text);
    const [, ,top,body]=metricsFor(numeric?'0':'国',fontSpec);
    const sy=ordinary ? (rubric ? .102 : bodyScale) : role==='verse' ? bodyScale*.66 : h/Math.max(numeric?68:88,body,ih);
    const sx=ordinary?sy:Math.min(w/Math.max(iw,advance),sy*1.06);
    const tx=ordinary&&mark?x+(w-iw*sx)/2+l*sx:x+(w-advance*sx)/2;
    const ty=ordinary?y+h/2+(top-body/2)*sy:y+Math.max(a*sy,Math.min(h+(a-ih)*sy,h/2+(top-body/2)*sy));
    // A pair of marks can share one source slot. Preserve a single text
    // node and hit identity, but remove the two fonts' unused side bearings.
    if(ordinary&&mark&&text.length===2){
      const [l0,w0]=metricsFor(text[0],fontSpec),[l1,w1]=metricsFor(text[1],fontSpec);
      const gap=Math.max(3,Math.min(18,(w/sx-w0-w1)/3));
      const inkW=(w0+gap+w1)*sx, inkX=x+(w-inkW)/2;
      return {sx,sy,tx:inkX+l0*sx,ty,inkX,inkY:ty-a*sy,inkW,inkH:ih*sy,pairStep:w0+gap+l1-l0};
    }
    return {sx,sy,tx,ty,inkX:tx-l*sx,inkY:ty-a*sy,inkW:iw*sx,inkH:ih*sy};
  }
  function paintSlot(c,v){
    if(v.pairStep==null){c.fillText(v.text,0,0);return;}
    c.fillText(v.text[0],0,0);
    c.fillText(v.text[1],v.pairStep,0);
  }`;
  const stock = sliceWordAndWarmComments.join(eol)
    .replace('function word(w,f,heading){','function word(w,f,heading,role){')
    .replace('function word(w,f,heading,face){','function word(w,f,heading,face,role){');
  const paintWord = stock.replace(/    const \[l,iw,a,ih\]=metricsFor\(text,fontSpec\),sx=width[^\n]*\n    return \{text,x:xx,[^\n]+/, [
    '    const xx=f.ox+x*f.s,yy=f.oy+y*f.s;',
    '    const {sx,sy,tx,ty,inkX,inkY,inkW,inkH,pairStep}=slotInk(text,fontSpec,xx,yy,width*f.s,height*f.s,role);',
    '    const box=[(inkX-f.ox)/f.s,(inkY-f.oy)/f.s,inkW/f.s,inkH/f.s,text];',
    '    return {text,x:xx,y:yy,w:width*f.s,h:height*f.s,sx,sy,tx,ty,family,weight,fontSpec,box,pairStep};'
  ].join(eol));
  assert.notStrictEqual(stock,paintWord,'Physical font adapter not recognized');
  if (!isAndroid) {
    const next = midText.replace(/    const fontSpec='100px '\+face,\[l,iw,a,ih\][\s\S]*?printHan:true\};/, [
      "    const fontSpec='100px '+face;",
      "    const {sx,sy,tx,ty}=slotInk(c.text,fontSpec,c.x,c.y,c.w,c.h,c.superscription?'superscription':c.role);",
      '    const word={...c,family:face,fontSpec,sx,sy,tx,ty,printHan:true};'
    ].join(eol));
    assert.notStrictEqual(next,midText,'Print font projection not recognized');
    midText=next;
  }
  // Never use maxWidth to squeeze a row of glyphs, or derive a font size
  // from sampled ink bounds. Keep the motion-only model outside the live LRU.
  const motionStart=tailText.indexOf(isAndroid?'      if(!printFamily()&&root.V25MotionAtlas':'      // The motion atlas');
  const motionEnd=tailText.indexOf('    }finally{c.restore();}',motionStart);
  if(motionStart<0||motionEnd<0)throw Error('Unrecognized impression paint');
  tailText=tailText.slice(0,motionStart)+[
    '      let lastFont;',
    "      c.textBaseline='alphabetic';c.textAlign='left';",
    '      for(const z of displayWords({words:v.words,extraText:v.pre,extraAfter:v.post})){',
    '        if(z.hideHatch||!z.text)continue;',
    '        if(lastFont!==z.fontSpec)c.font=lastFont=z.fontSpec;',
    isAndroid?'        c.fillStyle=theme?.fg||impression(z,i);':'        c.fillStyle=fg;',
    '        c.setTransform(ratio*z.sx,0,0,ratio*z.sy,ratio*z.tx,ratio*z.ty);',
    '        paintSlot(c,z);',
    '      }',''
  ].join(eol)+tailText.slice(motionEnd);
  midText=midText.replace("return '<text'+meta+", "return '<text'+meta+(c.superscription?' data-superscription=\"\"':'')+(c.pairStep==null?'':' x=\"0 '+c.pairStep+'\"')+")
    .replace('c.fillText(w.text,0,0);','paintSlot(c,w);')
    .replace('c.fillText(t.text,0,0);','paintSlot(c,t);');
  assert(midText.includes('c.pairStep')&&midText.includes('paintSlot(c,w)')&&midText.includes('paintSlot(c,t)'));
  const assembled = [
    sliceHead.join(eol).replace("Math.max(1,a+d)]","Math.max(1,a+d),v.width||Math.max(1,l+r)]")
      .replace('actualBoundingBoxAscent||80','actualBoundingBoxAscent??80')
      .replace('same original physical ink boxes, not replaid text','same fixed printed lines, without stored glyph coordinates'),
    slotLayout.split('\n').join(eol),
    paintWord,
    ...warmReplacement,
    ...slicePreModelComments,
    ...helperAndModel,
    midText,
    ...motionReplacement,
    tailText
  ].join(eol);

  const forbiddenTokens = [
    'V25HeadingFrames',
    'V25PaperErrata',
    'V25VerseInk',
    'hatchResidue',
    'folioWord',
    'retainedInk',
    'finishRanges',
    'V25LiveRows.infer(v.p[3]'
  ];
  assert(assembled.includes('v.width||Math.max(1,l+r)') && !assembled.includes('const a=word([...z.box.slice('));
  for (const tok of forbiddenTokens) {
    if (assembled.includes(tok)) {
      throw new Error('Forbidden legacy token remained in v25-original-render.js: ' + tok);
    }
  }
  if (/\btitleXs\s*=\s*\[/.test(assembled)) {
    throw new Error('Persisted titleXs coordinate array remained in v25-original-render.js');
  }

  new vm.Script(assembled, { filename: 'v25-original-render.js' });
  return assembled;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    console.error('Usage: node tools/integrate-line-layout.cjs <srcRepoAbsPath> <outDir> <compiledDir>');
    process.exit(1);
  }

  const srcRepo = path.resolve(args[0]);
  const outDir = path.resolve(args[1]);

  if (srcRepo === outDir) {
    throw new Error('Output directory must be distinct from the unmodified source repository');
  }

  const srcIndexPath = path.join(srcRepo, 'index.html');
  const srcDataPath = path.join(srcRepo, 'v25-original-data.js');
  const srcRenderPath = path.join(srcRepo, 'v25-original-render.js');

  for (const filePath of [srcIndexPath, srcDataPath, srcRenderPath]) {
    if (!fs.existsSync(filePath)) {
      throw new Error('Missing required source file: ' + path.basename(filePath));
    }
  }

  const srcHtml = fs.readFileSync(srcIndexPath, 'utf8');
  const indexOut = transformIndexHtml(srcHtml);
  const data = fs.readFileSync(srcDataPath, 'utf8');
  // Preserve the pinned APK's file list but never request an old cached pack
  // under a legacy URL. The query is derived from actual bytes, not the date.
  assert(args[2], 'Pass LINE11 compiler output directory as third argument');
  const versions = {};
  const {packs} = JSON.parse(data.match(/^const M=(\{.*\});\r?$/m)[1]);
  for (const [key, name] of Object.entries(packs)) {
    assert(/^part-\d+-[0-9a-f]+\.json$/.test(name));
    const bytes=fs.readFileSync(path.join(args[2],'paper-pages',name));
    const pages=Object.values(JSON.parse(bytes)).flat().filter(Boolean);
    assert(pages.length && pages.every(p=>p.v==='LINE11' && Math.floor(p.n/32)===+key));
    versions[key]=require('node:crypto').createHash('sha256').update(bytes).digest('hex').slice(0,14);
  }
  const storeOut='('+installLineStore.toString()+')(window,'+JSON.stringify(versions)+');\n';
  const boot = fs.readFileSync(path.join(srcRepo,'v25-original-boot.js'),'utf8');
  const bootOut = boot.replace(/fetch\('\.\/paper-pages\/'\+(?:D\.packs\[k\]|name),/, 'fetch(D.packURL(k),');
  assert(boot!==bootOut);
  new vm.Script(storeOut);new vm.Script(bootOut);
  const renderOut = transformOriginalRenderJs(fs.readFileSync(srcRenderPath, 'utf8'));

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), indexOut, 'utf8');
  fs.writeFileSync(path.join(outDir, 'v25-original-boot.js'), bootOut, 'utf8');
  fs.writeFileSync(path.join(outDir, 'v25-original-data.js'), data, 'utf8');
  fs.mkdirSync(path.join(outDir,'v25'),{recursive:true});
  fs.writeFileSync(path.join(outDir, 'v25/line-store.js'), storeOut, 'utf8');
  fs.writeFileSync(path.join(outDir, 'v25-original-render.js'), renderOut, 'utf8');
}

if (require.main === module) {
  main();
}

module.exports = {
  transformIndexHtml,
  installLineStore,
  transformOriginalRenderJs
};
