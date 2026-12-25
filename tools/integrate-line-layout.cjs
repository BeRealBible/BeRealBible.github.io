'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert');

function detectEol(text) {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

function findMatchingBrace(src, openIdx) {
  assert.strictEqual(src[openIdx], '{', 'Expected opening brace at ' + openIdx);
  let depth = 0;
  let i = openIdx;
  const len = src.length;
  while (i < len) {
    const ch = src[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < len) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (quote === '`' && src[i] === '$' && src[i + 1] === '{') {
          const innerEnd = findMatchingBrace(src, i + 1);
          i = innerEnd + 1;
          continue;
        }
        if (src[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      i += 2;
      while (i < len && src[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  throw new Error('Unmatched opening brace at index ' + openIdx);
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

  return out;
}

function transformOriginalDataJs(src) {
  const eol = detectEol(src);

  assert(/\bconst\s+M\s*=/.test(src), 'Expected const M metadata table in v25-original-data.js');
  assert(/\bfunction\s+readTags\s*\(\s*n\s*\)/.test(src), 'Expected function readTags(n) in v25-original-data.js');

  const storeAnchorRe = /const\s+store\s*=\s*new\s+Map(?:\(\))?\s*,\s*(loaded\s*=\s*new\s+Set(?:\(\))?\s*,\s*work\s*=\s*new\s+Map(?:\(\))?\s*,\s*hot\s*=\s*new\s+Map(?:\(\))?\s*;)/g;
  const storeMatches = [...src.matchAll(storeAnchorRe)];
  if (storeMatches.length !== 1) {
    throw new Error('Expected unique store/loaded/work/hot declaration in v25-original-data.js');
  }

  const storeReplacement = [
    'const __lineRaw=new Map(),__lineLru=new Map(),__lineStat={stored:0,decoded:0,cacheHits:0};let __lineScripture=null;',
    'const store={',
    'get size(){return __lineRaw.size;},',
    'has(n){return __lineRaw.has(n);},',
    'set(n,val){',
    'if(val!==null){',
    "if(!val||typeof val!=='object'||Array.isArray(val)||val.v!=='LINE11'||val.n!==n)throw new Error('Invalid LINE11 page '+n);",
    'if(!__lineRaw.get(n))__lineStat.stored+=1;',
    '}else if(__lineRaw.get(n)){',
    '__lineStat.stored=Math.max(0,__lineStat.stored-1);',
    '}',
    '__lineLru.delete(n);',
    '__lineRaw.set(n,val);',
    'return store;',
    '},',
    'get(n){',
    'if(!__lineRaw.has(n))return undefined;',
    'const rawPage=__lineRaw.get(n);',
    'if(rawPage===null)return null;',
    'if(__lineLru.has(n)){',
    'const hit=__lineLru.get(n);',
    '__lineLru.delete(n);',
    '__lineLru.set(n,hit);',
    '__lineStat.cacheHits+=1;',
    'return hit;',
    '}',
    "const g=typeof window!=='undefined'?window:globalThis;",
    'const layout=g.V25LineLayout;',
    "if(!layout||typeof layout.decode!=='function')throw new Error('V25LineLayout.decode unavailable');",
    'if(!__lineScripture){',
    'const sc=g.V25Scripture;',
    "if(!sc||typeof sc.createContent!=='function'||!g.BIBLE_SOURCE)throw new Error('V25Scripture/BIBLE_SOURCE unavailable');",
    '__lineScripture=sc.createContent(g.BIBLE_SOURCE);',
    '}',
    'const decoded=layout.decode(rawPage,__lineScripture,readTags(n));',
    '__lineStat.decoded+=1;',
    '__lineLru.set(n,decoded);',
    'if(__lineLru.size>8)__lineLru.delete(__lineLru.keys().next().value);',
    'return decoded;',
    '},',
    'delete(n){',
    'if(__lineRaw.get(n))__lineStat.stored=Math.max(0,__lineStat.stored-1);',
    '__lineLru.delete(n);',
    'return __lineRaw.delete(n);',
    '},',
    'clear(){__lineRaw.clear();__lineLru.clear();__lineStat.stored=0;},',
    'keys(){return __lineRaw.keys();}',
    '},$1'
  ].join('');

  let out = src.replace(storeAnchorRe, storeReplacement);

  const installMatch = /\bfunction\s+installPack\s*\([^)]*\)\s*\{/.exec(out);
  if (!installMatch) {
    throw new Error('Expected function installPack in v25-original-data.js');
  }
  const installBraceStart = out.indexOf('{', installMatch.index);
  const installBraceEnd = findMatchingBrace(out, installBraceStart);
  const installBody = out.slice(installBraceStart, installBraceEnd + 1);

  let updatedInstallBody = installBody
    .replace(/!\s*Array\.isArray\(\s*p\s*\)/g, "(Array.isArray(p)||!p||typeof p!=='object')")
    .replace(/!\s*Array\.isArray\(\s*p\[3\]\s*\)/g, "(typeof p?.count!=='number')");

  const oldCheckRe = /(?:Array\.isArray\(\s*p(?:\[3\])?\s*\)\s*&&\s*)*p\[0\]\s*===\s*n\s*\+\s*j\s*&&\s*(?:Array\.isArray\(\s*p(?:\[3\])?\s*\)\s*&&\s*)*p\[3\](?:\?\.|\.)length\s*===\s*t\[3\]/;
  if (!oldCheckRe.test(updatedInstallBody)) {
    throw new Error('Expected p[0]===n+j&&p[3].length===t[3] check inside installPack');
  }
  updatedInstallBody = updatedInstallBody.replace(
    oldCheckRe,
    "(!Array.isArray(p)&&p!==null&&typeof p==='object'&&p.v==='LINE11'&&p.n===n+j&&p.count===t[3])"
  );

  if (/\bp\[[0-3]\]/.test(updatedInstallBody)) {
    throw new Error('Residual old array-slot index check remained in installPack');
  }

  out = out.slice(0, installBraceStart) + updatedInstallBody + out.slice(installBraceEnd + 1);
  const originalFinalize = "function finalize(){if(loaded.size!==Object.keys(M.packs).length||Object.keys(M.pg).some(n=>!store.get(+n)))throw Error('原纸经文数据未加载完整');return meta}";
  const updatedFinalize = "function finalize(){if(loaded.size!==Object.keys(M.packs).length||Object.keys(M.pg).some(n=>!__lineRaw.get(+n)))throw Error('原纸经文数据未加载完整');return meta}";
  if (out.includes(originalFinalize)) {
    const finalizePos = out.indexOf(originalFinalize);
    if (out.indexOf(originalFinalize, finalizePos + originalFinalize.length) !== -1) {
      throw new Error('Expected unique finalize() in pack loader');
    }
    out = out.slice(0, finalizePos) + updatedFinalize + out.slice(finalizePos + originalFinalize.length);
  } else if (!out.includes(updatedFinalize)) {
    throw new Error('Missing finalize() in pack loader');
  }

  const exportRe = /([ \t]*)(window\.V25OriginalData\s*=\s*window\.OriginalPaperData\s*=\s*api\s*;)/;
  if (!exportRe.test(out)) {
    throw new Error('Expected window.V25OriginalData=window.OriginalPaperData=api; in v25-original-data.js');
  }

  const telemetryPatch = [
    '$1$2',
    '$1const __lineApiDesc={',
    "$1  lineVersion:{enumerable:true,get(){return __lineStat.stored>0?'LINE11':null;}},",
    '$1  lineDecodeCount:{enumerable:true,get(){return __lineStat.decoded;}},',
    "$1  lineStats:{enumerable:true,get(){return Object.freeze({version:__lineStat.stored>0?'LINE11':null,stored:__lineStat.stored,decoded:__lineStat.decoded,cacheHits:__lineStat.cacheHits,cacheSize:__lineLru.size,cacheLimit:8});}}",
    '$1};',
    '$1if(Object.isFrozen(api)){',
    '$1  window.V25OriginalData=window.OriginalPaperData=Object.freeze(Object.create(Object.getPrototypeOf(api),Object.assign(Object.getOwnPropertyDescriptors(api),__lineApiDesc)));',
    '$1}else{',
    '$1  Object.defineProperties(api,__lineApiDesc);',
    '$1}'
  ].join(eol);

  out = out.replace(exportRe, telemetryPatch);

  new vm.Script(out, { filename: 'v25-original-data.js' });
  return out;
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
    "    const tuple=text?(rawBox[4]===text?rawBox:[rawBox[0],rawBox[1],rawBox[2],rawBox[3],text]):[rawBox[0],rawBox[1],rawBox[2],rawBox[3],' '];",
    isAndroid
      ? "    const base=word(tuple,f,heading,role==='body'&&face);"
      : '    const base=word(tuple,f,heading);',
    '    const out=Object.assign({},base,{',
    '      text,',
    '      role,',
    "      ref:t.ref||'',",
    "      group:t.group??'',",
    "      column:t.column??'',",
    "      row:t.row??'',",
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

  let midText = sliceMid.join(eol);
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
  const slotLayout = `  // A LINE11 slot is an advance, not a tight ink box. The same font's
  // reference glyph establishes the baseline: never grow a dot or a single
  // horizontal stroke to the full height of a line. Fit the *advance* too,
  // as the SVG hit region includes bearings that the canvas ink omits.
  function slotInk(text,fontSpec,x,y,w,h){
    const [l,iw,a,ih,advance]=metricsFor(text,fontSpec);
    const numeric=/^[0-9]+$/.test(text);
    const [, ,top,body]=metricsFor(numeric?'0':'国',fontSpec);
    const sy=h/Math.max(numeric?68:88,body,ih);
    const sx=Math.min(w/Math.max(iw,advance),sy*1.06);
    const tx=x+(w-advance*sx)/2;
    const ty=y+Math.max(a*sy,Math.min(h+(a-ih)*sy,h/2+(top-body/2)*sy));
    return {sx,sy,tx,ty,inkX:tx-l*sx,inkY:ty-a*sy,inkW:iw*sx,inkH:ih*sy};
  }`;
  const stock = sliceWordAndWarmComments.join(eol);
  const paintWord = stock.replace(/    const \[l,iw,a,ih\]=metricsFor\(text,fontSpec\),sx=width[^\n]*\n    return \{text,x:xx,[^\n]+/, [
    '    const xx=f.ox+x*f.s,yy=f.oy+y*f.s;',
    '    const {sx,sy,tx,ty,inkX,inkY,inkW,inkH}=slotInk(text,fontSpec,xx,yy,width*f.s,height*f.s);',
    '    const box=[(inkX-f.ox)/f.s,(inkY-f.oy)/f.s,inkW/f.s,inkH/f.s,text];',
    '    return {text,x:xx,y:yy,w:width*f.s,h:height*f.s,sx,sy,tx,ty,family,weight,fontSpec,box};'
  ].join(eol));
  assert.notStrictEqual(stock,paintWord,'Physical font adapter not recognized');
  if (!isAndroid) {
    const next = midText.replace(/    const fontSpec='100px '\+face,\[l,iw,a,ih\][\s\S]*?printHan:true\};/, [
      "    const fontSpec='100px '+face;",
      '    const {sx,sy,tx,ty}=slotInk(c.text,fontSpec,c.x,c.y,c.w,c.h);',
      '    const word={...c,family:face,fontSpec,sx,sy,tx,ty,printHan:true};'
    ].join(eol));
    assert.notStrictEqual(next,midText,'Print font projection not recognized');
    midText=next;
  }
  // Fallback paints a command already measured for this font, not a second
  // letter fit inside that command's mask.
  tailText=tailText.replace(/const a=word\(\[\.\.\.z\.box\.slice\(0,4\),z\.text\],f,[^;]+;/,'const a=z;');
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

  const indexOut = transformIndexHtml(fs.readFileSync(srcIndexPath, 'utf8'));
  const data = transformOriginalDataJs(fs.readFileSync(srcDataPath, 'utf8'));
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
  const helper = "const lineRevision="+JSON.stringify(versions)+";\n"+
    "const packURL=k=>'./paper-pages/'+M.packs[k]+'?layout=LINE11-'+lineRevision[k];\n";
  const dataOut = data.replace("async function load(n)",helper+"async function load(n)")
    .replace("fetch('./paper-pages/'+M.packs[k])","fetch(packURL(k))")
    .replace('const api={edition:', 'const api={packURL,edition:');
  const boot = fs.readFileSync(path.join(srcRepo,'v25-original-boot.js'),'utf8');
  const bootOut = boot.replace(/fetch\('\.\/paper-pages\/'\+(?:D\.packs\[k\]|name),/, 'fetch(D.packURL(k),');
  assert(boot!==bootOut && dataOut.includes('fetch(packURL(k))') && dataOut.includes('api={packURL,'));
  new vm.Script(dataOut);new vm.Script(bootOut);
  const renderOut = transformOriginalRenderJs(fs.readFileSync(srcRenderPath, 'utf8'));

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), indexOut, 'utf8');
  fs.writeFileSync(path.join(outDir, 'v25-original-boot.js'), bootOut, 'utf8');
  fs.writeFileSync(path.join(outDir, 'v25-original-data.js'), dataOut, 'utf8');
  fs.writeFileSync(path.join(outDir, 'v25-original-render.js'), renderOut, 'utf8');
}

if (require.main === module) {
  main();
}

module.exports = {
  transformIndexHtml,
  transformOriginalDataJs,
  transformOriginalRenderJs
};
