'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const assert = require('node:assert');

function createStorageStub() {
  const map = new Map();
  return {
    get length() { return map.size; },
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
    key(idx) { return [...map.keys()][idx] ?? null; }
  };
}

function createCanvas2DContext(canvas) {
  let state = {
    font: '10px sans-serif',
    fillStyle: '#000000',
    strokeStyle: '#000000',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowColor: 'rgba(0,0,0,0)',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
    direction: 'ltr',
    letterSpacing: '0px',
    matrix: [1, 0, 0, 1, 0, 0]
  };
  const stack = [];

  const ctx = {
    canvas,
    get font() { return state.font; },
    set font(v) { state.font = String(v); },
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = v; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = Number(v); },
    get globalCompositeOperation() { return state.globalCompositeOperation; },
    set globalCompositeOperation(v) { state.globalCompositeOperation = String(v); },
    get textAlign() { return state.textAlign; },
    set textAlign(v) { state.textAlign = String(v); },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(v) { state.textBaseline = String(v); },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v) { state.lineWidth = Number(v); },
    get lineCap() { return state.lineCap; },
    set lineCap(v) { state.lineCap = String(v); },
    get lineJoin() { return state.lineJoin; },
    set lineJoin(v) { state.lineJoin = String(v); },
    get filter() { return state.filter; },
    set filter(v) { state.filter = String(v); },
    save() {
      stack.push(Object.assign({}, state, { matrix: state.matrix.slice() }));
    },
    restore() {
      if (stack.length) state = stack.pop();
    },
    measureText() {
      return {
        width: 100,
        actualBoundingBoxAscent: 82,
        actualBoundingBoxDescent: 18
      };
    },
    resetTransform() {
      state.matrix = [1, 0, 0, 1, 0, 0];
    },
    setTransform(a, b, c, d, e, f) {
      if (a && typeof a === 'object') {
        state.matrix = [a.a ?? 1, a.b ?? 0, a.c ?? 0, a.d ?? 1, a.e ?? 0, a.f ?? 0];
      } else {
        state.matrix = [Number(a), Number(b), Number(c), Number(d), Number(e), Number(f)];
      }
      canvas.commands.push({ op: 'setTransform', matrix: state.matrix.slice() });
    },
    transform(a, b, c, d, e, f) {
      const m = state.matrix;
      state.matrix = [
        m[0] * a + m[2] * b,
        m[1] * a + m[3] * b,
        m[0] * c + m[2] * d,
        m[1] * c + m[3] * d,
        m[0] * e + m[2] * f + m[4],
        m[1] * e + m[3] * f + m[5]
      ];
      canvas.commands.push({ op: 'transform', matrix: state.matrix.slice() });
    },
    translate(x, y) {
      this.transform(1, 0, 0, 1, Number(x), Number(y));
    },
    scale(sx, sy) {
      this.transform(Number(sx), 0, 0, Number(sy), 0, 0);
    },
    rotate(rad) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      this.transform(c, s, -s, c, 0, 0);
    },
    createLinearGradient(x0, y0, x1, y1) {
      return {
        kind: 'linearGradient',
        x0,
        y0,
        x1,
        y1,
        stops: [],
        addColorStop(off, col) {
          this.stops.push([off, col]);
        }
      };
    },
    createRadialGradient(x0, y0, r0, x1, y1, r1) {
      return {
        kind: 'radialGradient',
        x0,
        y0,
        r0,
        x1,
        y1,
        r1,
        stops: [],
        addColorStop(off, col) {
          this.stops.push([off, col]);
        }
      };
    },
    createPattern() {
      return { kind: 'pattern' };
    },
    fillText(text, x, y, maxWidth) {
      canvas.commands.push({
        op: 'fillText',
        text: String(text),
        x: Number(x),
        y: Number(y),
        maxWidth: maxWidth === undefined ? undefined : Number(maxWidth),
        font: state.font,
        fillStyle: state.fillStyle,
        alpha: state.globalAlpha,
        matrix: state.matrix.slice()
      });
    },
    strokeText(text, x, y, maxWidth) {
      canvas.commands.push({
        op: 'strokeText',
        text: String(text),
        x: Number(x),
        y: Number(y),
        maxWidth: maxWidth === undefined ? undefined : Number(maxWidth),
        font: state.font,
        strokeStyle: state.strokeStyle,
        alpha: state.globalAlpha,
        matrix: state.matrix.slice()
      });
    },
    fillRect(x, y, w, h) {
      canvas.commands.push({
        op: 'fillRect',
        x: Number(x),
        y: Number(y),
        w: Number(w),
        h: Number(h),
        fillStyle: state.fillStyle,
        matrix: state.matrix.slice()
      });
    },
    strokeRect(x, y, w, h) {
      canvas.commands.push({
        op: 'strokeRect',
        x: Number(x),
        y: Number(y),
        w: Number(w),
        h: Number(h),
        strokeStyle: state.strokeStyle,
        matrix: state.matrix.slice()
      });
    },
    clearRect(x, y, w, h) {
      canvas.commands.push({
        op: 'clearRect',
        x: Number(x),
        y: Number(y),
        w: Number(w),
        h: Number(h)
      });
    },
    beginPath() { canvas.commands.push({ op: 'beginPath' }); },
    closePath() { canvas.commands.push({ op: 'closePath' }); },
    moveTo(x, y) { canvas.commands.push({ op: 'moveTo', x: Number(x), y: Number(y) }); },
    lineTo(x, y) { canvas.commands.push({ op: 'lineTo', x: Number(x), y: Number(y) }); },
    quadraticCurveTo(cpx, cpy, x, y) {
      canvas.commands.push({ op: 'quadraticCurveTo', cpx: Number(cpx), cpy: Number(cpy), x: Number(x), y: Number(y) });
    },
    bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) {
      canvas.commands.push({
        op: 'bezierCurveTo',
        cp1x: Number(cp1x),
        cp1y: Number(cp1y),
        cp2x: Number(cp2x),
        cp2y: Number(cp2y),
        x: Number(x),
        y: Number(y)
      });
    },
    arc(x, y, r, s, e, ccw) {
      canvas.commands.push({ op: 'arc', x: Number(x), y: Number(y), r: Number(r), s: Number(s), e: Number(e), ccw: Boolean(ccw) });
    },
    arcTo(x1, y1, x2, y2, r) {
      canvas.commands.push({ op: 'arcTo', x1: Number(x1), y1: Number(y1), x2: Number(x2), y2: Number(y2), r: Number(r) });
    },
    rect(x, y, w, h) {
      canvas.commands.push({ op: 'rect', x: Number(x), y: Number(y), w: Number(w), h: Number(h) });
    },
    roundRect(x, y, w, h, r) {
      canvas.commands.push({ op: 'roundRect', x: Number(x), y: Number(y), w: Number(w), h: Number(h), r });
    },
    fill() { canvas.commands.push({ op: 'fill', fillStyle: state.fillStyle, matrix: state.matrix.slice() }); },
    stroke() { canvas.commands.push({ op: 'stroke', strokeStyle: state.strokeStyle, lineWidth: state.lineWidth, matrix: state.matrix.slice() }); },
    clip() { canvas.commands.push({ op: 'clip' }); },
    setLineDash(segments) { canvas.commands.push({ op: 'setLineDash', segments: Array.from(segments || []) }); },
    getLineDash() { return []; },
    drawImage() {
      throw new Error('drawImage is prohibited: line reader must not paint original raster print images');
    },
    getImageData(x, y, w, h) {
      return { width: w, height: h, data: new Uint8ClampedArray(Math.max(1, w * h * 4)) };
    },
    putImageData() {}
  };
  return ctx;
}

function createElementStub(tagName = 'canvas') {
  const el = {
    tagName: String(tagName || 'canvas').toUpperCase(),
    width: 480,
    height: 704,
    style: {
      setProperty(k, v) { this[k] = v; },
      getPropertyValue(k) { return this[k] || ''; },
      removeProperty(k) { delete this[k]; }
    },
    dataset: {},
    attributes: {},
    children: [],
    commands: [],
    innerHTML: '',
    textContent: '',
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains() { return false; }
    },
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; },
    removeAttribute(k) { delete this.attributes[k]; },
    appendChild(child) { this.children.push(child); return child; },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      return child;
    },
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect() {
      return { left: 0, top: 0, width: this.width, height: this.height, right: this.width, bottom: this.height };
    },
    _ctx2d: null,
    getContext() {
      if (!this._ctx2d) this._ctx2d = createCanvas2DContext(this);
      return this._ctx2d;
    }
  };
  return el;
}

function createReaderVm(repoDir, options = {}) {
  const fetchedPaths = [];
  const docElement = createElementStub('html');
  const headEl = createElementStub('head');
  const bodyEl = createElementStub('body');

  const documentStub = {
    documentElement: docElement,
    head: headEl,
    body: bodyEl,
    readyState: 'complete',
    fonts: {
      ready: Promise.resolve(),
      check() { return true; },
      load() { return Promise.resolve([]); },
      add() {}
    },
    createElement(tag) {
      return createElementStub(tag);
    },
    createElementNS(_ns, tag) {
      return createElementStub(tag);
    },
    createDocumentFragment() {
      return createElementStub('fragment');
    },
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    removeEventListener() {}
  };

  let vmJsonParse = JSON.parse;

  async function localFetch(input) {
    const rawUrl = typeof input === 'string' ? input : String(input?.url || input);
    if (/^https?:\/\//i.test(rawUrl) && !rawUrl.startsWith('http://localhost/')) {
      throw new Error('External network access prohibited in test: ' + rawUrl);
    }
    const cleanRel = rawUrl
      .replace(/^http:\/\/localhost\//, '')
      .replace(/[?#].*$/, '')
      .replace(/^\.?\//, '');

    fetchedPaths.push(cleanRel);

    if (/\.(?:png|webp|jpe?g|avif|bmp)$/i.test(cleanRel)) {
      throw new Error('Prohibited fetch of raster print page image: ' + cleanRel);
    }
    if (/(?:v25-heading-frames\.js|v25-paper-errata\.js|verse-ink\.js)$/i.test(cleanRel)) {
      throw new Error('Prohibited fetch of obsolete coordinate library: ' + cleanRel);
    }

    if (typeof options.fetchOverride === 'function') {
      const custom = await options.fetchOverride(cleanRel, vmJsonParse);
      if (custom !== undefined) return custom;
    }

    const fullPath = path.resolve(repoDir, cleanRel);
    const relCheck = path.relative(repoDir, fullPath);
    if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      throw new Error('Path traversal outside repo blocked: ' + cleanRel);
    }
    if (!fs.existsSync(fullPath)) {
      return {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        async text() { return ''; },
        async json() { throw new Error('404 ' + cleanRel); }
      };
    }

    const buf = await fs.promises.readFile(fullPath);
    if (typeof Response === 'function' && cleanRel.endsWith('.gz')) {
      return new Response(buf, { status: 200 });
    }

    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: { get() { return 'application/json'; } },
      async arrayBuffer() {
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      },
      async text() {
        return buf.toString('utf8');
      },
      async json() {
        const txt = cleanRel.endsWith('.gz')
          ? zlib.gunzipSync(buf).toString('utf8')
          : buf.toString('utf8');
        return vmJsonParse(txt);
      }
    };
  }

  const sandbox = {
    PaperPage: {},
    document: documentStub,
    navigator: { userAgent: 'Mozilla/5.0 V25LineReaderTest', language: 'zh-CN' },
    location: {
      href: 'http://localhost/index.html',
      origin: 'http://localhost',
      pathname: '/index.html',
      search: '',
      hash: ''
    },
    localStorage: createStorageStub(),
    sessionStorage: createStorageStub(),
    devicePixelRatio: 1,
    CSS: { supports() { return true; } },
    getComputedStyle() {
      return { getPropertyValue() { return ''; } };
    },
    atob(b64) {
      return Buffer.from(String(b64), 'base64').toString('binary');
    },
    btoa(bin) {
      return Buffer.from(String(bin), 'binary').toString('base64');
    },
    fetch: localFetch,
    TextDecoder,
    TextEncoder,
    URL,
    URLSearchParams,
    Response: typeof Response !== 'undefined' ? Response : undefined,
    Request: typeof Request !== 'undefined' ? Request : undefined,
    Headers: typeof Headers !== 'undefined' ? Headers : undefined,
    Blob: typeof Blob !== 'undefined' ? Blob : undefined,
    ReadableStream: typeof ReadableStream !== 'undefined' ? ReadableStream : undefined,
    DecompressionStream: typeof DecompressionStream !== 'undefined' ? DecompressionStream : undefined,
    performance: { now: () => performance.now() },
    requestAnimationFrame(cb) { return setTimeout(() => cb(performance.now()), 0); },
    cancelAnimationFrame(id) { clearTimeout(id); },
    requestIdleCallback(cb) { return setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 0); },
    cancelIdleCallback(id) { clearTimeout(id); },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    structuredClone,
    console
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext('this.window = this; this.self = this; this.top = this; this.parent = this;', ctx);
  vmJsonParse = vm.runInContext('JSON.parse', ctx);

  function runRepoScript(relFile) {
    const abs = path.join(repoDir, relFile);
    assert(fs.existsSync(abs), 'Missing required script in repo: ' + relFile);
    const code = fs.readFileSync(abs, 'utf8');
    vm.runInContext(code, ctx, { filename: relFile });
  }

  return { ctx, win: ctx, fetchedPaths, runRepoScript, createElementStub, vmJsonParse };
}

function walkFiles(dir, maxDepth = 3, depth = 0, acc = []) {
  if (depth > maxDepth || !fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, maxDepth, depth + 1, acc);
    } else if (entry.isFile()) {
      acc.push(full);
    }
  }
  return acc;
}

async function ensureBibleSourceLoaded(repoDir, indexHtml, env) {
  const { ctx, win, vmJsonParse } = env;
  if (win.BIBLE_SOURCE) return win.BIBLE_SOURCE;

  // Load the actual canonical source. Never execute arbitrary UI consumers
  // found by a text search (notably Android's verse importer).
  const file='data/bible-source.js';
  vm.runInContext(fs.readFileSync(path.join(repoDir,file),'utf8'),ctx,{filename:file});
  assert(win.BIBLE_SOURCE, 'Missing canonical source');
  return win.BIBLE_SOURCE;
}

function getParamNames(fn) {
  const src = Function.prototype.toString.call(fn).trim();
  const m =
    src.match(/^(?:async\s+)?function\*?\s*[\w$]*\s*\(([^)]*)\)/) ||
    src.match(/^\(([^)]*)\)\s*=>/) ||
    src.match(/^([\w$]+)\s*=>/);
  if (!m) return [];
  return m[1]
    .split(',')
    .map(p => p.replace(/=.*$/, '').trim())
    .filter(Boolean);
}

async function loadAndGetPage(dataApi, pageNo) {
  let res = dataApi.get(pageNo);
  if (res && typeof res.then === 'function') {
    return await res;
  }
  if (res !== undefined) {
    if (res !== null) return res;
    if (typeof dataApi.has === 'function' && dataApi.has(pageNo)) return null;
  }
  if (typeof dataApi.load === 'function') {
    const loadSrc = Function.prototype.toString.call(dataApi.load);
    if (/M\.packs\[\s*[A-Za-z_$][\w$]*\s*\]/.test(loadSrc) && !/32|>>\s*5/.test(loadSrc)) {
      await dataApi.load(Math.floor(pageNo / 32));
    } else if (/for\s*\([^)]*\bof\b/.test(loadSrc) && !/Array\.isArray/.test(loadSrc)) {
      await dataApi.load([pageNo]);
    } else {
      await dataApi.load(pageNo);
    }
  }
  res = dataApi.get(pageNo);
  return res && typeof res.then === 'function' ? await res : res;
}

function locateRenderApi(win, preWinKeys, prePaperKeys) {
  if (win.V25OriginalRender && typeof win.V25OriginalRender === 'object') return win.V25OriginalRender;
  if (win.OriginalPaperRender && typeof win.OriginalPaperRender === 'object') return win.OriginalPaperRender;
  for (const k of Object.keys(win)) {
    if (!preWinKeys.has(k) && win[k] && typeof win[k] === 'object') {
      return win[k];
    }
  }
  const paperNewKeys = Object.keys(win.PaperPage || {}).filter(k => !prePaperKeys.has(k));
  if (paperNewKeys.length > 0) {
    if (paperNewKeys.length === 1 && typeof win.PaperPage[paperNewKeys[0]] === 'object') {
      return win.PaperPage[paperNewKeys[0]];
    }
    return win.PaperPage;
  }
  throw new Error('Could not find render API exported by v25-original-render.js');
}

function buildCallArgs(fn, bag) {
  const params = getParamNames(fn);
  if (params.length === 0) {
    return [bag.page, bag.i, bag.books];
  }
  return params.map((rawName, idx) => {
    const name = rawName.toLowerCase();
    if (name === 'canvas' || name === 'cv' || name === 'el') return bag.canvas;
    if (name === 'page' || name === 'p' || name === 'folio' || name === 'raw') return bag.page;
    if (name === 'i' || name === 'n' || name === 'idx' || name === 'pageno' || name === 'pageindex' || name === 'index') return bag.i;
    if (name === 'books' || name === 'toc' || name === 'b') return bag.books;
    if (name === 'ratio' || name === 'dpr' || name === 'scale') return bag.ratio ?? 1;
    if (name === 'face' || name === 'family') return undefined;
    if (idx === 0 && bag.canvas) return bag.canvas;
    if (idx === 0) return bag.i;
    return undefined;
  });
}

function invokeSvgRenderer(renderApi, page, i, books) {
  const candidates = ['svg', 'pageSvg', 'renderSvg', 'folioSvg', 'markup', 'render'];
  for (const name of candidates) {
    if (typeof renderApi[name] === 'function') {
      const fn = renderApi[name];
      const out = fn.apply(renderApi, buildCallArgs(fn, { page, i, books }));
      if (typeof out === 'string' && out.includes('<svg')) {
        return { method: name, svg: out };
      }
    }
  }
  for (const name of Object.keys(renderApi)) {
    if (typeof renderApi[name] !== 'function') continue;
    if (/warm|invalidate|paint|canvas|excerpt|model|motion/i.test(name)) continue;
    try {
      const fn = renderApi[name];
      const out = fn.apply(renderApi, buildCallArgs(fn, { page, i, books }));
      if (typeof out === 'string' && out.includes('<svg')) {
        return { method: name, svg: out };
      }
    } catch (_err) {
      // Try next candidate.
    }
  }
  throw new Error('Could not find SVG renderer function on renderApi (keys: ' + Object.keys(renderApi).join(', ') + ')');
}

function invokeCanvasPainters(renderApi, createCanvas, page, i, books) {
  const results = [];
  const names = Object.keys(renderApi).filter(
    k => typeof renderApi[k] === 'function' && /paint|draw|impression/i.test(k)
  );
  for (const name of names) {
    const canvas = createCanvas('canvas');
    const fn = renderApi[name];
    if (fn === renderApi.paint || fn === renderApi.paintImpression) {
      fn.call(renderApi, canvas, page, i, books, 1);
    }
    results.push({ method: name, canvas, commands: canvas.commands });
  }
  return results;
}

function verifyStaticFiles(repoDir) {
  const required = [
    'index.html',
    'v25-original-data.js',
    'v25-original-render.js',
    'v25/line-layout.js',
    'v25/scripture.js',
    'v25-live-rows.js'
  ];
  for (const rel of required) {
    assert(fs.existsSync(path.join(repoDir, rel)), 'Missing required file: ' + rel);
  }

  const indexHtml = fs.readFileSync(path.join(repoDir, 'index.html'), 'utf8');
  const renderJs = fs.readFileSync(path.join(repoDir, 'v25-original-render.js'), 'utf8');

  const lineLayoutIdx = indexHtml.indexOf('v25/line-layout.js');
  const origDataIdx = indexHtml.indexOf('v25-original-data.js');
  const storeIdx = indexHtml.indexOf('v25/line-store.js');
  assert(storeIdx>origDataIdx && storeIdx<indexHtml.indexOf('v25-original-render.js'));
  assert(lineLayoutIdx !== -1, 'index.html must include v25/line-layout.js');
  assert(origDataIdx !== -1 && lineLayoutIdx < origDataIdx, 'v25/line-layout.js must appear before v25-original-data.js');

  for (const removed of ['v25-heading-frames.js', 'v25-paper-errata.js', 'v25/verse-ink.js']) {
    const re = new RegExp('<script\\b[^>]*\\bsrc=["\'][^"\']*' + removed.replace(/[./]/g, '\\$&'), 'i');
    assert(!re.test(indexHtml), 'Obsolete script must be removed from index.html: ' + removed);
  }
  assert(/v25-live-rows\.js/.test(indexHtml), 'index.html must retain v25-live-rows.js');
  assert(/v25-original-render\.js/.test(indexHtml), 'index.html must retain v25-original-render.js');

  for (const forbidden of [
    'V25HeadingFrames',
    'V25PaperErrata',
    'V25VerseInk',
    'hatchResidue',
    'folioWord',
    'retainedInk',
    'finishRanges',
    'V25LiveRows.infer(v.p[3]'
  ]) {
    assert(!renderJs.includes(forbidden), 'v25-original-render.js must not reference ' + forbidden);
  }
  assert(!/\btitleXs\s*=\s*\[/.test(renderJs), 'v25-original-render.js must not persist titleXs coordinate array');
  assert(renderJs.includes('v.p.line11.rows'), 'excerptInk must read v.p.line11.rows');
  assert(renderJs.includes('d0879f1d68d147f910c8f6d741ed8ebdb3f5677b057526ededc4d1620e7e7380'), 'roundSource constant must be preserved');

  return { indexHtml };
}

function findRealPageWithInsertions(repoDir) {
  const files = fs.readdirSync(repoDir).filter(f => /^part-\d+-[0-9a-f]+\.json$/i.test(f)).sort();
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(repoDir, file), 'utf8'));
    for (const key of Object.keys(raw)) {
      const pair = raw[key];
      if (!Array.isArray(pair)) continue;
      for (const page of pair) {
        if (!page || typeof page !== 'object' || page.v !== 'LINE11') continue;
        const txt = JSON.stringify(page);
        if (/"(?:ins|pre|post|insert|errata|apparatus)"/i.test(txt)) {
          return page.n;
        }
      }
    }
  }
  return null;
}

async function testOldFormatRejection(repoDir, expectedSlotCount1169) {
  let badDecodeCalls = 0;

  const badEnv = createReaderVm(repoDir, {
    async fetchOverride(cleanRel, vmJsonParse) {
      if (/^part-\d+-[0-9a-f]+\.json$/i.test(path.basename(cleanRel))) {
        const fakeSlots1168 = Array.from({ length: 10 }, (_, idx) => [100, 100 + idx * 40, 32, 32, '旧']);
        const fakeSlots1169 = Array.from({ length: expectedSlotCount1169 }, (_, idx) => [120, 100 + (idx % 30) * 40, 32, 32, '旧']);
        const legacyPayload = JSON.stringify({
          '1168': [
            [1168, 1578, 2442, fakeSlots1168],
            [1169, 1578, 2442, fakeSlots1169]
          ]
        });
        return {
          ok: true,
          status: 200,
          async text() { return legacyPayload; },
          async json() { return vmJsonParse(legacyPayload); }
        };
      }
      return undefined;
    }
  });

  badEnv.runRepoScript('v25/scripture.js');
  badEnv.runRepoScript('v25-live-rows.js');
  badEnv.runRepoScript('v25/line-layout.js');
  badEnv.runRepoScript('v25-original-data.js');
  badEnv.runRepoScript('v25/line-store.js');

  const origDecode = badEnv.win.V25LineLayout.decode;
  badEnv.win.V25LineLayout.decode = function (...args) {
    badDecodeCalls += 1;
    return origDecode.apply(this, args);
  };

  let rejected = false;
  let result = null;
  try {
    result = await loadAndGetPage(badEnv.win.V25OriginalData, 1169);
  } catch (_err) {
    rejected = true;
  }

  assert(
    rejected || result == null,
    'Lazy loader must reject legacy [n, 1578, 2442, slots] pack format'
  );
  assert.strictEqual(badDecodeCalls, 0, 'V25LineLayout.decode must never run on rejected legacy pack');
  assert.notStrictEqual(badEnv.win.V25OriginalData.lineVersion, 'LINE11', 'lineVersion must not report LINE11 when legacy pack is rejected');
  assert.strictEqual(badEnv.win.V25OriginalData.lineStats.stored, 0, 'Zero legacy pages may be stored');

  const wrongCountEnv = createReaderVm(repoDir, {
    async fetchOverride(cleanRel, vmJsonParse) {
      if (/^part-\d+-[0-9a-f]+\.json$/i.test(path.basename(cleanRel))) {
        const badLinePayload = JSON.stringify({
          '1168': [
            null,
            { v: 'LINE11', n: 1169, count: expectedSlotCount1169 + 7 }
          ]
        });
        return {
          ok: true,
          status: 200,
          async text() { return badLinePayload; },
          async json() { return vmJsonParse(badLinePayload); }
        };
      }
      return undefined;
    }
  });

  wrongCountEnv.runRepoScript('v25/scripture.js');
  wrongCountEnv.runRepoScript('v25-live-rows.js');
  wrongCountEnv.runRepoScript('v25/line-layout.js');
  wrongCountEnv.runRepoScript('v25-original-data.js');
  wrongCountEnv.runRepoScript('v25/line-store.js');

  let wrongRejected = false;
  let wrongRes = null;
  try {
    wrongRes = await loadAndGetPage(wrongCountEnv.win.V25OriginalData, 1169);
  } catch (_err) {
    wrongRejected = true;
  }
  assert(wrongRejected || wrongRes == null, 'Lazy loader must reject LINE11 page with mismatched slot count');
  assert.strictEqual(wrongCountEnv.win.V25OriginalData.lineStats.stored, 0, 'Mismatched count page must not be stored');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 1) {
    console.error('Usage: node test-line-reader.cjs <integratedRepoPath>');
    process.exit(1);
  }

  const repoDir = path.resolve(args[0]);
  const { indexHtml } = verifyStaticFiles(repoDir);

  const env = createReaderVm(repoDir);
  const { win } = env;

  env.runRepoScript('v25/scripture.js');
  env.runRepoScript('v25-live-rows.js');
  env.runRepoScript('v25/line-layout.js');
  env.runRepoScript('v25-original-data.js');
  env.runRepoScript('v25/line-store.js');

  const preWinKeys = new Set(Object.keys(win));
  const prePaperKeys = new Set(Object.keys(win.PaperPage));
  env.runRepoScript('v25-original-render.js');

  assert(win.V25OriginalData && win.V25OriginalData === win.OriginalPaperData, 'V25OriginalData / OriginalPaperData alias required');
  assert.strictEqual(typeof win.V25LineLayout?.decode, 'function', 'window.V25LineLayout.decode must be exported');
  assert.strictEqual(typeof win.V25Scripture?.createContent, 'function', 'window.V25Scripture.createContent must be exported');
  assert.strictEqual(win.V25HeadingFrames, undefined, 'V25HeadingFrames must not exist');
  assert.strictEqual(win.V25PaperErrata, undefined, 'V25PaperErrata must not exist');
  assert.strictEqual(win.V25VerseInk, undefined, 'V25VerseInk must not exist');

  const dataApi = win.V25OriginalData;
  const renderApi = win.PaperPage;

  assert.strictEqual(dataApi.lineVersion, null, 'lineVersion must be null before any LINE11 pack is loaded');
  assert.strictEqual(dataApi.lineStats.stored, 0, 'Initial stored count must be 0');
  assert.strictEqual(dataApi.lineStats.decoded, 0, 'Initial decoded count must be 0');
  assert.strictEqual(env.fetchedPaths.length, 0, 'No pack fetch should occur at script load');

  let createContentCalls = 0;
  let decodeCalls = 0;
  let liveRowsInferCalls = 0;

  const origCreateContent = win.V25Scripture.createContent;
  win.V25Scripture.createContent = function (...cArgs) {
    createContentCalls += 1;
    return origCreateContent.apply(this, cArgs);
  };

  const origDecode = win.V25LineLayout.decode;
  win.V25LineLayout.decode = function (...dArgs) {
    decodeCalls += 1;
    return origDecode.apply(this, dArgs);
  };

  if (win.V25LiveRows && typeof win.V25LiveRows.infer === 'function') {
    const origInfer = win.V25LiveRows.infer;
    win.V25LiveRows.infer = function (...iArgs) {
      liveRowsInferCalls += 1;
      return origInfer.apply(this, iArgs);
    };
  }

  const emptyPage8 = await loadAndGetPage(dataApi, 8);
  dataApi.installPack(0, env.vmJsonParse(fs.readFileSync(path.join(repoDir, 'paper-pages', dataApi.packs[0]), 'utf8')));
  assert.strictEqual(emptyPage8, null, 'Empty front-matter page 8 must return null');
  assert.strictEqual(createContentCalls, 0, 'Reading null page must not create scripture content view');
  assert.strictEqual(decodeCalls, 0, 'Installing pack 0 and reading null page 8 must not eagerly decode pages');
  assert.strictEqual(dataApi.lineVersion, 'LINE11', 'lineVersion must equal LINE11 once verified new pack is installed');
  assert(dataApi.lineStats.stored > 0, 'Installed LINE11 pages from pack 0 must be counted in lineStats.stored');

  assert.throws(() => {
    'use strict';
    dataApi.lineVersion = 'TAMPERED';
  }, 'lineVersion must be read-only');
  assert.throws(() => {
    'use strict';
    dataApi.lineStats.decoded = 9999;
  }, 'lineStats snapshot must be frozen/read-only');

  const bibleSource = await ensureBibleSourceLoaded(repoDir, indexHtml, env);
  assert(bibleSource, 'BIBLE_SOURCE must be loaded before reading real pages');

  const p1169 = await loadAndGetPage(dataApi, 1169);
  assert(Array.isArray(p1169), 'Decoded page 1169 must be a 4-element tuple');
  assert.strictEqual(p1169[0], 1169);
  assert.strictEqual(p1169[1], 1578);
  assert.strictEqual(p1169[2], 2442);
  assert(Array.isArray(p1169[3]) && p1169[3].length > 0, 'p1169[3] raw slots array must be populated');
  assert(p1169.line11 && Array.isArray(p1169.line11.words), 'p1169.line11.words must exist');
  assert.strictEqual(p1169.line11.words.length, p1169[3].length, 'line11.words length must match slot count');
  assert(p1169.line11.rows && Array.isArray(p1169.line11.rows.rows), 'p1169.line11.rows must exist');

  assert.strictEqual(createContentCalls, 1, 'V25Scripture.createContent must be called lazily once');
  assert.strictEqual(decodeCalls, 1, 'Only requested page 1169 must be decoded (no full-pack decode)');
  assert.strictEqual(dataApi.lineStats.decoded, 1, 'lineStats.decoded must equal 1');

  const p1169Repeat = await loadAndGetPage(dataApi, 1169);
  assert.strictEqual(p1169Repeat, p1169, 'Repeated read of page 1169 must return stable cached reference');
  assert.strictEqual(decodeCalls, 1, 'Repeated read must hit LRU without re-decoding');
  assert(dataApi.lineStats.cacheHits >= 1, 'LRU cacheHits counter must increment on repeat read');

  const tags1169 = dataApi.tags(1169);
  assert(Array.isArray(tags1169) && tags1169.length === p1169[3].length, 'tags(1169) must align with slot count');

  const eph315Indices = [];
  let eph315Ref = '';
  for (let idx = 0; idx < tags1169.length; idx++) {
    const ref = String(tags1169[idx]?.ref || '');
    if (/(?:^|[^0-9])3:15(?:$|[^0-9])/.test(ref)) {
      eph315Indices.push(idx);
      if (!eph315Ref) eph315Ref = ref;
    }
  }
  assert(eph315Indices.length > 0, 'Physical page 1169 must contain Ephesians 3:15 slots');
  const eph315Text = eph315Indices.map(idx => p1169.line11.words[idx]?.text || '').join('');
  for (const ch of ['天', '地', '家', '名']) {
    assert(eph315Text.includes(ch), 'Ephesians 3:15 decoded text on page 1169 must contain ' + ch + ' (got: ' + eph315Text + ')');
  }

  for (let pg = 1152; pg <= 1160; pg++) {
    const pgObj = await loadAndGetPage(dataApi, pg);
    assert(pgObj && pgObj[0] === pg, 'Page ' + pg + ' must decode');
  }
  assert.strictEqual(createContentCalls, 1, 'scripture view must be reused across all decoded pages');
  assert(dataApi.lineStats.cacheSize <= 8, 'Decoded page LRU must never exceed 8 pages');

  const p1169Fresh = await loadAndGetPage(dataApi, 1169);
  assert(p1169Fresh && p1169Fresh[0] === 1169, 'Evicted page 1169 must seamlessly re-decode on demand');

  const books =
    dataApi.books ||
    dataApi.meta?.books ||
    (Array.isArray(win.BIBLE_SOURCE?.books) ? win.BIBLE_SOURCE.books : []);

  const svg1169 = renderApi.svg(dataApi.pages[1169], 1169, books);
  assert(svg1169.includes('<svg') && svg1169.includes('</svg>'), 'Page 1169 must render complete SVG');
  assert(/data-pdf=["'][^"']+["']/.test(svg1169), 'Rendered SVG must carry data-pdf attribute');
  assert(!/\bNaN\b|\bInfinity\b/.test(svg1169), 'Rendered SVG must not contain NaN or Infinity coordinates');
  for (const ch of ['天', '地', '家', '名']) {
    assert(svg1169.includes(ch), 'Page 1169 SVG must include Ephesians 3:15 character: ' + ch);
  }

  if (typeof renderApi.commands === 'function') {
    const cmdFn = renderApi.commands;
    const directCmds = renderApi.commands(dataApi.pages[1169], 1169, books);
    assert(directCmds, 'renderApi.commands must return output for page 1169');
    const ordinary=directCmds.filter(c=>c.role==='body'&&!c.hideHatch&&/^\p{Script=Han}+$/u.test(c.text));
    assert(ordinary.length>100,'Expected a full page of ordinary body type');
    for(const i of [40,49]){
      const mark=directCmds[i];
      assert.strictEqual(mark.role,'other','Retain the physical role for old IDs');
      assert.strictEqual(mark.sx,ordinary[0].sx,'An owned mark uses body type');
      assert.strictEqual(mark.sy,ordinary[0].sy);
    }
    assert(Number.isFinite(directCmds[49].pairStep),'Paired marks need separate ink advances');
    for(const c of ordinary){
      assert.strictEqual(c.sx,c.sy,'Do not squeeze individual Han glyphs');
      // Fixed reference, deliberately independent of this edition's constant.
      // 25.1.92 drew its regular paper text at 11.8 units on a 480x704 face.
      assert.strictEqual(c.sy,.118,'Do not shrink printed body type below the .92 reference');
    }
  }

  const paintRuns = invokeCanvasPainters(renderApi, env.createElementStub, dataApi.pages[1169], 1169, books);
  assert(paintRuns.length > 0, 'At least one canvas paint/paintImpression method must be exported');
  const primaryPaint = paintRuns.find(r => r.commands.some(c => c.op === 'fillText')) || paintRuns[0];
  const fillTexts1169 = primaryPaint.commands.filter(c => c.op === 'fillText');
  assert(fillTexts1169.length > 0, 'Canvas paint commands on page 1169 must emit fillText draw calls');
  for (const cmd of fillTexts1169) {
    assert(Number.isFinite(cmd.x) && Number.isFinite(cmd.y), 'fillText coordinates must be finite numbers');
    assert(cmd.matrix.every(Number.isFinite), 'fillText transform matrix entries must be finite numbers');
  }
  const paintedJoined1169 = fillTexts1169.map(c => c.text).join('');
  for (const ch of ['天', '地', '家', '名']) {
    assert(paintedJoined1169.includes(ch), 'Canvas fillText commands must include Ephesians 3:15 character: ' + ch);
  }

  const boldWords1169 = p1169Fresh.line11.words.filter(w => w && w.bold && !w.hideHatch && w.text);
  assert(boldWords1169.length > 0, 'Page 1169 must include bold heading slots');
  assert(
    fillTexts1169.some(c => /\b600\b/.test(c.font)),
    'Bold headings on page 1169 must paint with 600 heading font weight'
  );
  assert(
    fillTexts1169.some(c => !/\b600\b/.test(c.font)),
    'Normal body slots on page 1169 must paint with regular 400 font weight'
  );

  let foundFrontTitle = false;
  for (let frontIdx = 0; frontIdx <= 8; frontIdx++) {
    try {
      const frontSvg = renderApi.svg(dataApi.pages[frontIdx], frontIdx, books);
      if (frontSvg && frontSvg.includes('<text') && (frontSvg.includes('153') || frontSvg.includes('211'))) {
        assert(!/\bNaN\b|\bInfinity\b/.test(frontSvg), 'Title page SVG must have finite coordinates');
        foundFrontTitle = true;
        break;
      }
    } catch (_err) {
      // Non-title blank front pages may return empty or skip.
    }
  }
  if (!foundFrontTitle) {
    for (let frontIdx = 0; frontIdx <= 8; frontIdx++) {
      const runs = invokeCanvasPainters(renderApi, env.createElementStub, dataApi.pages[frontIdx], frontIdx, books);
      if (runs.some(r => r.commands.some(c => c.op === 'fillText'))) {
        foundFrontTitle = true;
        break;
      }
    }
  }
  assert(foundFrontTitle, 'Front title page must render cleanly with formula-computed glyph positions');

  let insPageNo =
    (p1169Fresh.line11.pre?.size > 0 || p1169Fresh.line11.post?.size > 0)
      ? 1169
      : null;

  if (insPageNo === null) {
    for (let pg = 1152; pg < 1184; pg++) {
      const cand = await loadAndGetPage(dataApi, pg);
      if (cand?.line11 && (cand.line11.pre?.size > 0 || cand.line11.post?.size > 0)) {
        insPageNo = pg;
        break;
      }
    }
  }
  if (insPageNo === null) {
    const hintPage = findRealPageWithInsertions(repoDir);
    if (hintPage !== null) {
      const cand = await loadAndGetPage(dataApi, hintPage);
      if (cand?.line11 && (cand.line11.pre?.size > 0 || cand.line11.post?.size > 0)) {
        insPageNo = hintPage;
      }
    }
  }
  if (insPageNo === null) {
    const packFiles = fs.readdirSync(repoDir).filter(f => /^part-(\d+)-[0-9a-f]+\.json$/i.test(f));
    outerScan: for (const pf of packFiles) {
      const rawPack = JSON.parse(fs.readFileSync(path.join(repoDir, pf), 'utf8'));
      for (const k of Object.keys(rawPack)) {
        const pair = rawPack[k];
        if (!Array.isArray(pair)) continue;
        for (const item of pair) {
          if (!item || item.v !== 'LINE11') continue;
          const cand = await loadAndGetPage(dataApi, item.n);
          if (cand?.line11 && (cand.line11.pre?.size > 0 || cand.line11.post?.size > 0)) {
            insPageNo = item.n;
            break outerScan;
          }
        }
      }
    }
  }

  assert(insPageNo !== null, 'Expected at least one real LINE11 page containing pre/post errata insertions');
  const insPage = await loadAndGetPage(dataApi, insPageNo);
  const insertedBlocks = [];
  if (insPage.line11.pre && typeof insPage.line11.pre.forEach === 'function') {
    insPage.line11.pre.forEach(arr => {
      if (Array.isArray(arr)) insertedBlocks.push(...arr);
    });
  }
  if (insPage.line11.post && typeof insPage.line11.post.forEach === 'function') {
    insPage.line11.post.forEach(arr => {
      if (Array.isArray(arr)) insertedBlocks.push(...arr);
    });
  }
  const visibleInserted = insertedBlocks.filter(b => b && !b.hideHatch && b.text);
  assert(visibleInserted.length > 0, 'Insertion page ' + insPageNo + ' must have visible inserted word blocks');

  if (typeof renderApi.model === 'function') {
    const mIns = renderApi.model(insPageNo);
    assert(mIns && (mIns.extraText.size + mIns.extraAfter.size > 0), 'model() must populate extraText/extraAfter Maps');
    for (const mapObj of [mIns.extraText, mIns.extraAfter]) {
      mapObj.forEach(list => {
        for (const item of list) {
          assert.strictEqual(item.errataInserted, true, 'Inserted draw item must carry errataInserted: true');
          assert.strictEqual(typeof item.inkOwner, 'number', 'Inserted draw item must carry numeric inkOwner');
        }
      });
    }
  }

  const insSvg = renderApi.svg(dataApi.pages[insPageNo], insPageNo, books);
  const insPaintRuns = invokeCanvasPainters(renderApi, env.createElementStub, dataApi.pages[insPageNo], insPageNo, books);
  const insPaintedText = insPaintRuns
    .flatMap(r => r.commands)
    .filter(c => c.op === 'fillText')
    .map(c => c.text)
    .join('');
  for (const blk of visibleInserted) {
    assert(insSvg.includes(blk.text), 'Inserted character "' + blk.text + '" on page ' + insPageNo + ' must appear in SVG');
    assert(insPaintedText.includes(blk.text), 'Inserted character "' + blk.text + '" on page ' + insPageNo + ' must appear in Canvas commands');
  }

  if (typeof renderApi.warmLeafMetrics === 'function') {
    const gen = renderApi.warmLeafMetrics([1169]);
    let ticks = 0;
    while (!gen.next().done) {
      ticks += 1;
      assert(ticks < 10000, 'warmLeafMetrics generator must terminate');
    }
  }

  if (typeof renderApi.excerptInk === 'function') {
    const beforeInfer = liveRowsInferCalls;
    const exFn = renderApi.excerptInk;
    const exSrc = Function.prototype.toString.call(exFn);
    const refArg = exSrc.includes('.has(')
      ? new Set([eph315Ref])
      : exSrc.includes('.includes(')
      ? [eph315Ref]
      : eph315Ref;
    const exParams = getParamNames(exFn);
    try {
      if (exParams.length >= 2 && /page|^p$/i.test(exParams[0])) {
        exFn.call(renderApi, p1169Fresh, 1169, refArg);
      } else {
        exFn.call(renderApi, 1169, refArg);
      }
    } catch (_err) {
      // Optional signature variant; primary invariant is zero fallback to V25LiveRows.infer(v.p[3], v.tags).
    }
    assert.strictEqual(liveRowsInferCalls, beforeInfer, 'excerptInk must use v.p.line11.rows without calling V25LiveRows.infer');
  }

  for (const p of env.fetchedPaths) {
    assert(!/\.(?:png|webp|jpe?g|avif)$/i.test(p), 'Must never request original print page image: ' + p);
    assert(!/heading-frames|paper-errata|verse-ink/i.test(p), 'Must never request obsolete coordinate library: ' + p);
  }

  // A data-verse-ink attribute alone is insufficient. The owner command
  // must also list the inserted shapes so that the real selector binds them.
  await loadAndGetPage(dataApi,1170);
  const nextCommands=renderApi.commands(dataApi.pages[1170],1170,books);
  const added=nextCommands[184].inkExtras;
  assert(added && added.length===2 && added.map(c=>c.text).join('')==='），');
  assert(added.every(c=>c.errataInserted && c.index===undefined && c.inkOwner===184));
  await testOldFormatRejection(repoDir, tags1169.length);
  // A full pack check is not a request to materialize every page.
  const other = createReaderVm(repoDir, {});
  vm.runInContext(fs.readFileSync(path.join(repoDir, 'v25-original-data.js'), 'utf8'),other.ctx);
  other.runRepoScript('v25/line-store.js');
  const incomplete=other.win.V25OriginalData;
  for (const [k,name] of Object.entries(dataApi.packs)) {
    const bytes=fs.readFileSync(path.join(repoDir,'paper-pages',name));
    const rev=require('node:crypto').createHash('sha256').update(bytes).digest('hex').slice(0,14);
    assert.strictEqual(dataApi.packURL(k),'./paper-pages/'+name+'?layout=LINE11-'+rev);
    dataApi.installPack(k,env.vmJsonParse(bytes.toString()));
    const copy=other.vmJsonParse(bytes.toString());
    if (+k===0) delete copy[8];
    incomplete.installPack(k,copy);
  }
  assert.throws(()=>incomplete.finalize(), /未加载完整/);
  assert.strictEqual(incomplete.lineStats.decoded,0);
  const beforeFinalize=dataApi.lineStats;
  assert.strictEqual(beforeFinalize.stored,1233);
  assert.strictEqual(dataApi.finalize(),dataApi.meta);
  assert.deepStrictEqual(dataApi.lineStats,beforeFinalize,'finalize decoded or evicted pages');

  // Verify the entire edition's rubric inventory against the independent
  // text source. An incomplete match or extra small-type line is a failure.
  const letters=value=>value.replace(/[^\p{Script=Han}]/gu,'');
  const expectedTitles=win.BIBLE_SOURCE.books.find(b=>b.code==='PSA').chapters
    .filter(c=>c.superscription).map(c=>letters(c.superscription));
  const printedTitles=[];
  for(let n=1;n<dataApi.pages.length;n++){
    const page=dataApi.pages[n];
    if(books[page?.b]?.code!=='PSA')continue;
    const runs=renderApi.commands(page,n,books);
    let title='';
    for(const c of runs){
      if(c.superscription && !c.hideHatch)title+=letters(c.text);
      if(c.role==='chapter' && title){printedTitles.push(title);title='';}
    }
    assert(!title,'Unpaired printed preface at '+n);
  }
  assert.strictEqual(expectedTitles.length,116);
  assert.deepStrictEqual(printedTitles,Array.from(expectedTitles),'Printed title membership drift');

  // The superscription and v1 share one legacy verse ID, not one style.
  for(const [pageNo,ref] of [[522,'7:1'],[578,'88:1']]){
    const runs=renderApi.commands(dataApi.pages[pageNo],pageNo,books)
      .filter(c=>c.ref===ref&&c.role==='body'&&!c.hideHatch&&/^\p{Script=Han}$/u.test(c.text));
    const rubric=runs.filter(c=>c.superscription);
    assert(rubric.length>=19 && runs.length>rubric.length,'Only the printed preface gets the small face');
    assert(runs.slice(0,rubric.length).every(c=>c.superscription&&c.sx===c.sy&&c.sy===.102));
    assert(runs.slice(rubric.length).every(c=>!c.superscription&&c.sx===c.sy&&c.sy===.118));
  }


  console.log(
    JSON.stringify({
      ok: true,
      lineVersion: dataApi.lineVersion,
      page1169Slots: p1169Fresh[3].length,
      eph315Ref,
      eph315Chars: eph315Text.length,
      insertionPageVerified: insPageNo,
      insertedCount: visibleInserted.length,
      packsFetched: env.fetchedPaths.length
    })
  );
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
