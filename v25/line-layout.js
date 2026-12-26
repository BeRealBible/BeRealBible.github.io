(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof window !== 'undefined') {
    window.V25LineLayout = api;
  }
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.V25LineLayout = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = 'LINE11';
  // This edition prints sixteen regular characters in a full column.
  // Width is in original paper units; it is not the scan's widest line.
  const PRINT_WIDTH = 652;
  const PRINT_VIEW = Object.freeze({
    narrow: Object.freeze({share: .84, center: .52}),
    wide: Object.freeze({share: .72, center: .43}),
  });

  // Edition-wide body type size, in paper units. Never derive this from a
  // page sample, a glyph's black bounds, the number of characters or the font.
  // Match 25.1.92: 11.8 logical units on a 704-high page, expressed
  // in this edition's 2442-unit paper coordinates. Type size is not pitch.
  const BODY_EM = 40.93125;
  const BODY_PITCH = 40.8;
  const TIGHT_PITCH = 40.4;
  const RUBRIC_PITCH = 35.5;
  const PAGE_WIDTH = 1578;
  const PAGE_HEIGHT = 2442;
  const FORBIDDEN_KEYS = new Set([
    'x', 'y', 'w', 'h', 'width', 'height', 'box', 'boxes', 'coords', 'xy',
    'dx', 'dy', 'dw', 'widths', 'charWidths', 'glyph', 'glyphs', 'bitmap',
    'svg', 'path', 'segments', 'endpoints',
  ]);

  function round2(v) {
    return Math.round(v * 100) / 100;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function hashTags(tags) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < tags.length; i++) {
      const t = tags[i] || {};
      const s = (t.role || '') + '\x1f' + (t.ref || '') + '\x1f' + (t.group || '') + '\x1e';
      for (let k = 0; k < s.length; k++) {
        h ^= s.charCodeAt(k);
        h = Math.imul(h, 16777619) >>> 0;
      }
    }
    return h >>> 0;
  }

  function decodeIdxList(enc, count) {
    if (!Array.isArray(enc)) throw new Error('Invalid encoded index list');
    if (enc.length === 0) return [];
    const out = [];
    if (enc[0] === -1) {
      for (let i = 1; i < enc.length; i++) {
        const idx = enc[i];
        if (!Number.isInteger(idx) || idx < 0 || idx >= count) throw new Error('Slot index out of range');
        out.push(idx);
      }
      return out;
    }
    if (enc.length % 2 !== 0) throw new Error('Malformed RLE index list');
    for (let i = 0; i < enc.length; i += 2) {
      const start = enc[i];
      const len = enc[i + 1];
      if (!Number.isInteger(start) || !Number.isInteger(len) || start < 0 || len <= 0 || start + len > count) {
        throw new Error('RLE slot range out of bounds');
      }
      for (let k = 0; k < len; k++) out.push(start + k);
    }
    return out;
  }

  function decodeBoolRle(enc, count) {
    const out = new Array(count).fill(false);
    if (!enc) return out;
    if (!Array.isArray(enc) || enc.length % 2 !== 0) throw new Error('Malformed boolean RLE');
    for (let i = 0; i < enc.length; i += 2) {
      const start = enc[i];
      const len = enc[i + 1];
      if (!Number.isInteger(start) || !Number.isInteger(len) || start < 0 || len <= 0 || start + len > count) {
        throw new Error('Boolean RLE range out of bounds');
      }
      for (let k = 0; k < len; k++) out[start + k] = true;
    }
    return out;
  }

  function median(vals, fallback) {
    if (!vals.length) return fallback;
    const s = vals.slice().sort((a, b) => a - b);
    return s[s.length >> 1];
  }

  function percentile(vals, q, fallback) {
    if (!vals.length) return fallback;
    const s = vals.slice().sort((a, b) => a - b);
    const idx = clamp(Math.floor(s.length * q), 0, s.length - 1);
    return s[idx];
  }

  function classifyToken(text, role, hideHatch, rangeDash) {
    if (hideHatch || !text || text.length === 0) {
      return { weight: 0.03, hScale: 0.76, yOff: 0, visible: false, knownCat: true };
    }
    const cps = Array.from(text);
    const n = cps.length;
    if (/^\p{Script=Han}+$/u.test(text)) {
      return { weight:n, hScale:.96, yOff:0, visible:true, knownCat:true, han:true };
    }
    if (role === 'verse') {
      const w = n === 1 ? 0.51 : n === 2 ? 0.82 : Math.min(1.4, 0.42 * n);
      return { weight: w, hScale: 0.74, yOff: -0.1, visible: true, knownCat: true };
    }
    if (rangeDash || /^[—―─…]+$/u.test(text)) {
      return { weight: Math.min(2.0, 0.95 * n), hScale: 0.84, yOff: 0, visible: true, knownCat: true };
    }
    // Mixed marks can share a source slot (e.g. ），). Sum their advances
    // without splitting the slot that carries the original verse identity.
    let stops = 0, brackets = 0;
    for (const c of cps) {
      if (/[，。、；：？！]/u.test(c)) stops++;
      else if (/[“”‘’（）()\[\]〔〕【】〈〉《》·\-–~'"`]/u.test(c)) brackets++;
      else break;
    }
    if (stops + brackets === n) {
      return { weight: 0.46 * stops + 0.5 * brackets, hScale: 0.88, yOff: 0, visible: true, knownCat: true };
    }
    if (/^[0-9A-Za-z.,:/]+$/.test(text)) {
      return { weight: 0.56 * n, hScale: 0.86, yOff: 0, visible: true, knownCat: true };
    }
    if (/^\s+$/u.test(text)) {
      return { weight: 0.35, hScale: 0.76, yOff: 0, visible: false, knownCat: true };
    }
    if (/[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF\u{20000}-\u{323AF}]/u.test(text)) {
      return { weight: 1.0 * n, hScale: 0.96, yOff: 0, visible: true, knownCat: true };
    }
    return { weight: 0.9 * n, hScale: 0.92, yOff: 0, visible: true, knownCat: false };
  }

  function computeItemRank(line, anchorJ, side, seq) {
    const pos = line.slotRank.get(anchorJ);
    if (pos !== undefined) {
      return side < 0 ? pos - 50000 + seq : pos + 1 + seq;
    }
    let cnt = 0;
    for (let i = 0; i < line.seedSlots.length; i++) {
      if (line.seedSlots[i] < anchorJ) cnt++;
    }
    return cnt * 100000 - 50000 + seq;
  }

  function splitHeaderGroups(tokens, tags) {
    const groups = [];
    let cur = [];
    const kindOf = (t) => {
      if (/^[0-9:：\-—–~,，.]+$/u.test(t.text)) return 1;
      if (/[\u3400-\u9FFF\uF900-\uFAFF\u{20000}-\u{323AF}]/u.test(t.text)) return 2;
      return 0;
    };
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!cur.length) {
        cur.push(tok);
        continue;
      }
      const prev = cur[cur.length - 1];
      const tA = prev.j !== undefined ? tags[prev.j] || {} : {};
      const tB = tok.j !== undefined ? tags[tok.j] || {} : {};
      const groupBreak = (tA.group || '') !== (tB.group || '') || (tA.ref || '') !== (tB.ref || '');
      const kA = kindOf(prev);
      const kB = kindOf(tok);
      const isCounterPrefix = prev.text === '第' && kB === 1;
      const isCounterSuffix = kA === 1 && /^[页章篇节卷]$/u.test(tok.text);
      const scriptBreak = kA !== 0 && kB !== 0 && kA !== kB && !isCounterPrefix && !isCounterSuffix;
      if (groupBreak || scriptBreak) {
        groups.push(cur);
        cur = [tok];
      } else {
        cur.push(tok);
      }
    }
    if (cur.length) groups.push(cur);
    while (groups.length > 3) {
      groups[1] = groups[1].concat(groups[2]);
      groups.splice(2, 1);
    }
    return groups;
  }

  function allocateSpanBoxes(tokens, x0, x1, cy, halfH, lineEm, allowJustify) {
    const m = tokens.length;
    if (!m) return;
    const minNeeded = m * 0.12;
    let left = clamp(x0, 0.5, PAGE_WIDTH - 1 - minNeeded);
    let right = clamp(Math.max(left + minNeeded, x1), left + minNeeded, PAGE_WIDTH - 0.5);
    const span = right - left;

    let totalW = 0;
    let visCount = 0;
    for (let i = 0; i < m; i++) {
      totalW += tokens[i].cat.weight;
      if (tokens[i].cat.visible) visCount++;
    }
    if (totalW <= 0) totalW = m * 0.1;
    const natW = totalW * lineEm;

    const rawL = new Array(m);
    const rawR = new Array(m);

    if (!allowJustify || visCount <= 1) {
      const used = Math.min(span, Math.max(Math.min(span, 6), natW));
      let cur = left;
      for (let i = 0; i < m; i++) {
        const adv = used * (tokens[i].cat.weight / totalW);
        rawL[i] = cur;
        rawR[i] = cur + adv;
        cur += adv;
      }
    } else if (span <= natW * 1.22 || m === 1) {
      let cur = left;
      for (let i = 0; i < m; i++) {
        const adv = span * (tokens[i].cat.weight / totalW);
        rawL[i] = cur;
        rawR[i] = cur + adv;
        cur += adv;
      }
    } else {
      const gw = new Array(m);
      let sumGw = 0;
      for (let i = 0; i < m; i++) {
        gw[i] = Math.min(span * (tokens[i].cat.weight / totalW), tokens[i].cat.weight * lineEm * 1.12);
        sumGw += gw[i];
      }
      const stepGap = m > 1 ? Math.max(0, (span - sumGw) / (m - 1)) : 0;
      let cur = left;
      for (let i = 0; i < m; i++) {
        rawL[i] = cur;
        rawR[i] = cur + gw[i];
        cur += gw[i] + stepGap;
      }
    }

    const lineTop = Math.max(0.2, cy - halfH);
    const lineBot = Math.min(PAGE_HEIGHT - 0.2, cy + halfH);
    const availH = Math.max(0.8, lineBot - lineTop);

    for (let i = 0; i < m; i++) {
      const tok = tokens[i];
      let rEnd = rawR[i];
      if (i + 1 < m && rEnd - rawL[i] > 1.0) {
        rEnd -= Math.min(0.28, (rEnd - rawL[i]) * 0.06);
      }
      const bx = round2(Math.max(0, rawL[i]));
      const limitR = i + 1 < m ? round2(Math.max(bx + 0.03, rawL[i + 1] - 0.02)) : round2(Math.min(PAGE_WIDTH, right));
      const br = Math.max(bx + 0.02, Math.min(limitR, round2(rEnd)));
      const bw = round2(Math.max(0.02, br - bx));

      const th = Math.max(0.6, Math.min(availH, availH * tok.cat.hScale));
      const idealY = cy + availH * tok.cat.yOff - th * 0.5;
      const by = round2(clamp(idealY, lineTop, Math.max(lineTop, lineBot - th)));
      const bh = round2(Math.max(0.4, Math.min(PAGE_HEIGHT - by, lineBot - by, th)));
      tok.assign([bx, by, bw, bh]);
    }
  }

  function assertCleanPayload(page) {
    if (!page || typeof page !== 'object' || Array.isArray(page)) {
      throw new Error('Invalid LINE11 page payload');
    }
    for (const k of Object.keys(page)) {
      if (FORBIDDEN_KEYS.has(k)) {
        throw new Error('Forbidden coordinate key in LINE11 page: ' + k);
      }
    }
  }

  // The printed slot index deliberately leaves literal numbers and some
  // punctuation untyped. A page number or parallel heading can also interrupt
  // one verse in OCR order. Require two real body anchors, one print column
  // and a unique, exact match in that verse, including any proof insertions.
  // Bind for selection only: the original tags, IDs and glyph metrics stay put.
  function linkInlineInk(words, tags, pre, post, getCanon) {
    const unowned = w => w.inkOwner == null && !w.hideHatch && !w.paperApparatus &&
      !w.superscription && /^[0-9“”‘’（），、。：；？！]+$/u.test(w.text);
    const literal = i => tags[i]?.role === 'other' && !tags[i].ref && unowned(words[i]);
    for (let i = 1; i < words.length - 1; i++) {
      if (!literal(i) || tags[i-1].role !== 'body') continue;
      const a = i-1, ref = tags[a].ref, left = words[a];
      let b = i+1;
      while (literal(b)) b++;
      const right = words[b], col = left.printColumn;
      if (!ref || tags[b]?.role !== 'body' || tags[b].ref !== ref ||
          (col !== 0 && col !== 1) || right.printColumn !== col ||
          left.hideHatch || right.hideHatch || left.superscription || right.superscription) continue;

      const gap = [];
      for (let j = a; j < b; j++) {
        if (j > a) gap.push(words[j]);
        if (post.has(j)) gap.push(...post.get(j));
        if (pre.has(j+1)) gap.push(...pre.get(j+1));
      }
      if (gap.some(w => w.printColumn !== col || !unowned(w))) continue;
      const ink = gap.map(w => w.text).join('');
      const source = getCanon(ref).join('').replace(/[\s\u200B\u2060]/gu, '');
      const match = left.text + ink + right.text, at = source.indexOf(match);
      if (at < 0 || source.indexOf(match, at+1) !== -1) continue;
      // Keep unrelated quote corrections outside parenthetical notes untouched.
      if (!/[0-9（）]/u.test(ink) &&
          source.lastIndexOf('（', at) <= source.lastIndexOf('）', at)) continue;
      for (const w of gap) w.selectionOwner = a;
    }
  }

  function decode(page, scripture, tags) {
    assertCleanPayload(page);
    if (page.v !== VERSION) throw new Error('Unsupported LINE11 version: ' + String(page.v));
    if (!Number.isInteger(page.n) || page.n < 0) throw new Error('Invalid page number');
    if (!Number.isInteger(page.count) || page.count < 0) throw new Error('Invalid slot count');
    if (!scripture || typeof scripture.resolve !== 'function') throw new Error('Invalid scripture view');
    if (!Array.isArray(tags) || tags.length !== page.count) throw new Error('Tags count mismatch');
    if (!Number.isInteger(page.sig) || hashTags(tags) !== (page.sig >>> 0)) {
      throw new Error('Tags signature mismatch for page ' + page.n);
    }
    if (!Array.isArray(page.tok) || !Array.isArray(page.rows)) throw new Error('Missing LINE11 streams');

    const count = page.count;
    const code = typeof page.code === 'string' ? page.code : '';
    const canonMap = new Map();
    const getCanon = (ref) => {
      if (!ref) return [];
      let arr = canonMap.get(ref);
      if (!arr) {
        const res = scripture.resolve({ code, ref }) || [];
        let s = '';
        for (let i = 0; i < res.length; i++) {
          if (res[i] && typeof res[i].text === 'string') s += res[i].text;
        }
        arr = Array.from(s);
        canonMap.set(ref, arr);
      }
      return arr;
    };

    const texts = new Array(count);
    let cursor = 0;
    for (let i = 0; i < page.tok.length; i++) {
      const t = page.tok[i];
      if (typeof t === 'string') {
        const cps = Array.from(t);
        if (cursor + cps.length > count) throw new Error('Literal stream overflow');
        for (let k = 0; k < cps.length; k++) texts[cursor++] = cps[k];
      } else if (Array.isArray(t) && t.length === 1) {
        if (cursor >= count) throw new Error('Single token stream overflow');
        texts[cursor++] = String(t[0]);
      } else if (Array.isArray(t) && t.length === 2) {
        const len = t[0];
        const off = t[1];
        if (!Number.isInteger(len) || !Number.isInteger(off) || len <= 0 || off < 0 || cursor + len > count) {
          throw new Error('Invalid scripture slice');
        }
        for (let k = 0; k < len; k++) {
          const ref = tags[cursor] && tags[cursor].ref;
          const canon = getCanon(ref);
          if (off + k >= canon.length) throw new Error('Scripture slice out of bounds');
          texts[cursor++] = canon[off + k];
        }
      } else {
        throw new Error('Unknown token in LINE11 stream');
      }
    }
    if (cursor !== count) throw new Error('Decoded slot count mismatch');

    const rawTexts = texts.slice();
    if (page.rawDiff) {
      for (let i = 0; i < page.rawDiff.length; i++) {
        const [idx, orig] = page.rawDiff[i];
        if (!Number.isInteger(idx) || idx < 0 || idx >= count) throw new Error('rawDiff index out of bounds');
        rawTexts[idx] = String(orig);
      }
    }

    const boldArr = decodeBoolRle(page.bold, count);
    const hideArr = new Array(count).fill(false);
    if (page.hide) {
      for (const idx of decodeIdxList(page.hide, count)) hideArr[idx] = true;
    }
    const inkArr = new Int32Array(count).fill(-1);
    const selfInkArr = decodeBoolRle(page.selfInk, count);
    for (let j = 0; j < count; j++) {
      if (selfInkArr[j]) inkArr[j] = j;
    }
    if (page.ink) {
      if (!Array.isArray(page.ink) || page.ink.length % 2 !== 0) throw new Error('Invalid ink map');
      for (let i = 0; i < page.ink.length; i += 2) {
        const j = page.ink[i];
        const owner = page.ink[i + 1];
        if (!Number.isInteger(j) || j < 0 || j >= count || !Number.isInteger(owner)) throw new Error('Invalid ink entry');
        inkArr[j] = owner;
      }
    }
    const appArr = new Array(count).fill(false);
    if (page.app) {
      for (const idx of decodeIdxList(page.app, count)) appArr[idx] = true;
    }
    const dashMap = new Map();
    if (page.dash) {
      for (const [idx, dStr] of page.dash) {
        if (!Number.isInteger(idx) || idx < 0 || idx >= count) throw new Error('Invalid dash index');
        dashMap.set(idx, String(dStr));
      }
    }

    const slotBoxes = new Array(count).fill(null);
    const words = new Array(count);
    for (let j = 0; j < count; j++) {
      const w = {
        text: texts[j],
        box: null,
        bold: boldArr[j],
        hideHatch: hideArr[j],
      };
      if (inkArr[j] >= 0) w.inkOwner = inkArr[j];
      if (appArr[j]) w.paperApparatus = true;
      if (dashMap.has(j)) w.rangeDash = dashMap.get(j);
      words[j] = w;
    }

    const decodedRows = new Array(page.rows.length);
    const rowFor = new Array(count).fill(null);
    const layoutLines = [];

    const makeSlotToken = (j, rank, printColumn) => {
      words[j].printColumn = printColumn;
      const role = tags[j] && tags[j].role;
      const w = words[j];
      return {
        j,
        rank,
        text: w.text,
        cat: classifyToken(w.text, role, w.hideHatch, w.rangeDash),
        assign(b) {
          slotBoxes[j] = b;
        },
      };
    };

    for (let i = 0; i < page.rows.length; i++) {
      const rt = page.rows[i];
      if (!Array.isArray(rt) || rt.length < 7) throw new Error('Malformed row tuple');
      const [column, row, left, right, centerY, memEnc, ancEnc, meta] = rt;
      const members = decodeIdxList(memEnc, count);
      const anchors = decodeIdxList(ancEnc, count);
      const rowObj = {
        column,
        row,
        key: meta && meta.k !== undefined ? meta.k : column + ':' + row,
        anchors,
        members,
        first: meta && meta.f !== undefined ? meta.f : members.length ? members[0] : 0,
        last: meta && meta.l !== undefined ? meta.l : members.length ? members[members.length - 1] : 0,
        left,
        right,
        centerY,
      };
      decodedRows[i] = rowObj;
      for (let m = 0; m < members.length; m++) rowFor[members[m]] = rowObj;

      const slotRank = new Map();
      const items = [];
      for (let m = 0; m < members.length; m++) {
        const rank = m * 100000;
        slotRank.set(members[m], rank);
        items.push(makeSlotToken(members[m], rank, column));
      }
      layoutLines.push({
        isBody: true,
        col: column,
        availLeft: left,
        availRight: right,
        centerY,
        layoutCY: centerY,
        seedSlots: members,
        slotRank,
        items,
        hasExtraInline: false,
        hangLeft: [],
        hangRight: [],
      });
    }

    if (page.rfDiff) {
      for (const [j, rIdx] of page.rfDiff) {
        if (!Number.isInteger(j) || j < 0 || j >= count) throw new Error('Invalid rfDiff index');
        rowFor[j] = rIdx >= 0 && rIdx < decodedRows.length ? decodedRows[rIdx] : null;
      }
    }

    let gutter = typeof page.gutter === 'number' && Number.isFinite(page.gutter) ? page.gutter : NaN;
    if (!Number.isFinite(gutter)) {
      const r0 = decodedRows.filter((r) => r.column === 0).map((r) => r.right);
      const l1 = decodedRows.filter((r) => r.column === 1).map((r) => r.left);
      gutter = r0.length && l1.length ? round2((Math.max(...r0) + Math.min(...l1)) * 0.5) : 789;
    }

    const bodyLineCount = layoutLines.length;
    const auxSrc = page.aux || [];
    for (let i = 0; i < auxSrc.length; i++) {
      const at = auxSrc[i];
      if (!Array.isArray(at) || at.length < 5) throw new Error('Malformed aux line');
      const [col, left, right, centerY, memEnc] = at;
      const members = decodeIdxList(memEnc, count);
      const slotRank = new Map();
      const items = [];
      for (let m = 0; m < members.length; m++) {
        const rank = m * 100000;
        slotRank.set(members[m], rank);
        items.push(makeSlotToken(members[m], rank, col));
      }
      layoutLines.push({
        isBody: false,
        col,
        availLeft: left,
        availRight: right,
        centerY,
        layoutCY: centerY,
        seedSlots: members,
        slotRank,
        items,
        hasExtraInline: false,
        hangLeft: [],
        hangRight: [],
      });
    }

    const resolveLineRef = (ref) => {
      if (ref === null || ref === undefined) return null;
      if (!Number.isInteger(ref)) throw new Error('Invalid line reference');
      if (ref >= 0) {
        if (ref >= bodyLineCount) throw new Error('Body line reference out of range');
        return layoutLines[ref];
      }
      const auxIdx = ~ref;
      if (auxIdx < 0 || bodyLineCount + auxIdx >= layoutLines.length) throw new Error('Aux line reference out of range');
      return layoutLines[bodyLineCount + auxIdx];
    };

    const pre = new Map();
    const post = new Map();
    let insSeq = 0;
    if (page.ins) {
      for (let i = 0; i < page.ins.length; i++) {
        const tup = page.ins[i];
        const anchorJ = tup[0];
        const side = tup[1];
        const lineRef = tup[2];
        const spec = tup[3];
        const flags = tup[4] || 0;
        const inkOwner = tup[5];
        const dash = tup[6];
        const roleDiff = tup[7];
        const refDiff = tup[8];
        const groupDiff = tup[9];

        if (!Number.isInteger(anchorJ) || anchorJ < 0 || anchorJ >= count || (side !== 0 && side !== 1)) {
          throw new Error('Invalid insertion tuple');
        }
        const targetLine = resolveLineRef(lineRef);
        if (!targetLine) throw new Error('Insertion missing target line');

        const aTag = tags[anchorJ] || {};
        const effRole = flags & 8 ? (roleDiff !== null && roleDiff !== undefined ? roleDiff : aTag.role) : undefined;
        const effRef = flags & 16 ? (refDiff !== null && refDiff !== undefined ? refDiff : aTag.ref) : undefined;
        const effGroup = flags & 32 ? (groupDiff !== null && groupDiff !== undefined ? groupDiff : aTag.group) : undefined;

        let itemTexts;
        if (typeof spec === 'string') {
          itemTexts = Array.from(spec);
        } else if (Array.isArray(spec) && spec.length === 1) {
          itemTexts = [String(spec[0])];
        } else if (Array.isArray(spec) && spec.length === 2) {
          const [len, off] = spec;
          const canon = getCanon(effRef || aTag.ref);
          if (!Number.isInteger(len) || !Number.isInteger(off) || len <= 0 || off < 0 || off + len > canon.length) {
            throw new Error('Insertion scripture slice out of bounds');
          }
          itemTexts = canon.slice(off, off + len);
        } else {
          throw new Error('Invalid insertion text spec');
        }

        const mapDest = side === 0 ? pre : post;
        if (!mapDest.has(anchorJ)) mapDest.set(anchorJ, []);
        const bucket = mapDest.get(anchorJ);

        for (let k = 0; k < itemTexts.length; k++) {
          const txt = itemTexts[k];
          const obj = {
            printColumn: targetLine.col,
            text: txt,
            box: null,
            bold: Boolean(flags & 1),
            hideHatch: Boolean(flags & 2),
          };
          if (typeof inkOwner === 'number') obj.inkOwner = inkOwner;
          if (flags & 4) obj.paperApparatus = true;
          if (typeof dash === 'string') obj.rangeDash = dash;
          if (effRole !== undefined) obj.role = effRole;
          if (effRef !== undefined) obj.ref = effRef;
          if (effGroup !== undefined) obj.group = effGroup;
          bucket.push(obj);

          targetLine.hasExtraInline = true;
          targetLine.items.push({
            rank: computeItemRank(targetLine, anchorJ, side === 0 ? -1 : 1, insSeq++),
            text: txt,
            cat: classifyToken(txt, effRole || aTag.role, obj.hideHatch, obj.rangeDash),
            assign(b) {
              obj.box = [b[0], b[1], b[2], b[3], txt];
            },
          });
        }
      }
    }

    // A psalm's printed preface can share v1's legacy ID, but it is
    // separate small type on the paper. Require the complete superscription
    // in the content layer, ending immediately before its chapter number.
    // Compare letters, not editorial brackets/quotes. Never classify a
    // cramped verse or a partial match as a preface to make it fit.
    if (code === 'PSA' && typeof scripture.headings === 'function' && page.chapters) {
      const letters = s => s.replace(/[^\p{Script=Han}]/gu,'');
      for (const [encoded] of page.chapters) {
        const chapter = decodeIdxList(encoded, count);
        const ref = chapter.map(j=>texts[j]).join('') + ':1';
        const title = scripture.headings({code,ref}).find(h=>h.kind==='superscription');
        if (!title) continue;
        const expected = letters(title.text);
        const end = chapter[0];
        let start = end, found = '';
        while (start > 0 && found.length < expected.length) {
          const j = start-1, tag = tags[j];
          if (tag.role!=='other' && !(tag.role==='body' && tag.ref===ref)) break;
          if (!hideArr[j]) found = letters(texts[j])+found;
          start--;
        }
        if (!expected || found!==expected) continue;
        const lines = new Set();
        for (let j=start;j<end;j++) if (rowFor[j]) lines.add(rowFor[j]);
        if (!lines.size || [...lines].some(r=>r.members.some(j=>
          (j<start || j>=end) && !hideArr[j] && letters(texts[j])))) continue;
        for (let j=start;j<end;j++) words[j].superscription=true;
      }
      for (const L of layoutLines) {
        if (L.isBody && L.seedSlots.some(j=>words[j].superscription)) L.rubric=true;
      }
    }

    const dys = [];
    const emSamples = [];
    for (const col of [0, 1]) {
      const cr = decodedRows.filter((r) => r.column === col).sort((a, b) => a.centerY - b.centerY);
      for (let i = 1; i < cr.length; i++) {
        const dy = cr[i].centerY - cr[i - 1].centerY;
        if (dy >= 28 && dy <= 95) dys.push(dy);
      }
    }
    for (let i = 0; i < bodyLineCount; i++) {
      const L = layoutLines[i];
      if (decodedRows[i].anchors.length >= 10) {
        let wSum = 0;
        for (const it of L.items) wSum += it.cat.weight;
        if (wSum >= 8) emSamples.push((L.availRight - L.availLeft) / wSum);
      }
    }
    const lineStep = median(dys, 62);
    const baseEm = clamp(median(emSamples, 35.5), 24, 48);
    const baseCharH = Math.min(baseEm * 0.96, lineStep * 0.84);

    const c0Rows = decodedRows.filter((r) => r.column === 0);
    const c1Rows = decodedRows.filter((r) => r.column === 1);
    const col0Left = clamp(percentile(c0Rows.map((r) => r.left), 0.1, 138), 16, gutter - 120);
    const col0Right = clamp(percentile(c0Rows.map((r) => r.right), 0.9, gutter - 24), col0Left + 100, gutter - 3);
    const col1Left = clamp(percentile(c1Rows.map((r) => r.left), 0.1, gutter + 24), gutter + 3, PAGE_WIDTH - 140);
    const col1Right = clamp(percentile(c1Rows.map((r) => r.right), 0.9, 1440), col1Left + 100, PAGE_WIDTH - 16);

    const chapterBoxes = [];
    if (page.chapters) {
      for (let i = 0; i < page.chapters.length; i++) {
        const [memEnc, col, refLineRef, mode] = page.chapters[i];
        const members = decodeIdxList(memEnc, count);
        const refL = resolveLineRef(refLineRef);
        const cMinX = col === 0 ? col0Left : col1Left;
        const cMaxX = col === 0 ? col0Right : col1Right;
        const chapW = Math.min(2.0 * baseEm, 84);
        const colLines = layoutLines.filter((L) => L.col === col && L.items.length > 0).sort((a, b) => a.layoutCY - b.layoutCY);

        let cLeft = cMinX;
        let cTop;
        let cBot;

        if (mode === 1 || mode === 2 || !refL) {
          let nextL = null;
          if (refL && mode === 2) {
            for (const L of colLines) {
              if (L.layoutCY > refL.layoutCY + 4 && L.layoutCY - refL.layoutCY <= lineStep * 1.65) {
                nextL = L;
                break;
              }
            }
          }
          if (refL && nextL) {
            cTop = refL.layoutCY - baseCharH * 0.46;
            cBot = nextL.layoutCY + baseCharH * 0.46;
          } else if (refL) {
            cTop = refL.layoutCY - baseCharH * 0.48;
            cBot = cTop + (mode === 2 ? Math.min(2 * baseCharH, lineStep * 1.42) : baseCharH * 0.96);
          } else {
            cTop = 180;
            cBot = 180 + 2 * baseCharH;
          }

          const firstAnchorY = refL ? refL.layoutCY : cTop + baseCharH * 0.5;
          const lastAnchorY = nextL ? nextL.layoutCY : refL ? refL.layoutCY : cBot - baseCharH * 0.5;
          let adjLeft = Infinity;
          for (const L of colLines) {
            if (L.layoutCY >= cTop - 4 && L.layoutCY <= cBot + 4) adjLeft = Math.min(adjLeft, L.availLeft);
          }
          if (Number.isFinite(adjLeft) && adjLeft > cMinX + chapW + 6) {
            cLeft = Math.max(cMinX, adjLeft - chapW - 4);
          }
          const cRightTmp = cLeft + chapW;

          for (const L of layoutLines) {
            if (!L.items.length) continue;
            if (L.availLeft < cRightTmp && L.availRight > cLeft) {
              if (L.layoutCY < firstAnchorY - 6) {
                cTop = Math.max(cTop, (L.layoutCY + firstAnchorY) * 0.5 + 0.6);
              } else if (L.layoutCY > lastAnchorY + 6) {
                cBot = Math.min(cBot, (lastAnchorY + L.layoutCY) * 0.5 - 0.6);
              }
            }
          }
        } else if (mode === 3) {
          const cy = refL.layoutCY - lineStep * 0.92;
          cTop = cy - baseCharH * 0.46;
          cBot = Math.min(cy + baseCharH * 0.46, (cy + refL.layoutCY) * 0.5 - 0.6);
          cLeft = (cMinX + cMaxX - chapW) * 0.5;
          for (const L of layoutLines) {
            if (L.items.length && L.layoutCY < cy - 4 && L.availRight > cLeft && L.availLeft < cLeft + chapW) {
              cTop = Math.max(cTop, (L.layoutCY + cy) * 0.5 + 0.6);
            }
          }
        } else {
          const cy = refL.layoutCY + lineStep * 0.95;
          cTop = Math.max(cy - baseCharH * 0.46, (refL.layoutCY + cy) * 0.5 + 0.6);
          cBot = cy + baseCharH * 0.46;
          cLeft = cMinX;
          for (const L of layoutLines) {
            if (L.items.length && L.layoutCY > cy + 4 && L.availRight > cLeft && L.availLeft < cLeft + chapW) {
              cBot = Math.min(cBot, (cy + L.layoutCY) * 0.5 - 0.6);
            }
          }
        }

        for (const prevC of chapterBoxes) {
          if (prevC.col === col && prevC.right > cLeft && prevC.left < cLeft + chapW && prevC.bot >= cTop - 0.8 && prevC.top < cTop) {
            cTop = prevC.bot + 0.8;
          }
        }

        cLeft = clamp(cLeft, 2, PAGE_WIDTH - chapW - 2);
        cTop = clamp(cTop, 2, PAGE_HEIGHT - 12);
        cBot = clamp(Math.max(cTop + 6, cBot), cTop + 6, PAGE_HEIGHT - 2);
        const cRight = cLeft + chapW;

        for (const L of layoutLines) {
          if (L.col === col && L.layoutCY >= cTop - baseCharH * 0.45 && L.layoutCY <= cBot + baseCharH * 0.45) {
            if (L.availLeft < cRight + 2.5) {
              L.availLeft = cRight + 2.5;
              if (L.availRight < L.availLeft + 16) {
                L.availRight = Math.min(col === 0 ? gutter - 2 : PAGE_WIDTH - 4, Math.max(cMaxX, L.availLeft + Math.max(18, L.items.length * baseEm * 0.75)));
              }
            }
          }
        }

        chapterBoxes.push({ col, left: cLeft, right: cRight, top: cTop, bot: cBot, members });
      }
    }

    for (const L of layoutLines) {
      const limL = L.col === 1 ? gutter + 1.5 : 2;
      const limR = L.col === 0 ? gutter - 1.5 : PAGE_WIDTH - 2;
      if (L.hasExtraInline) {
        let wSum = 0;
        for (const it of L.items) wSum += it.cat.weight;
        const needed = wSum * (L.isBody ? baseEm : baseEm * 0.9);
        if (needed > L.availRight - L.availLeft) {
          const stdR = L.col === 0 ? col0Right : L.col === 1 ? col1Right : limR;
          L.availRight = Math.min(limR, Math.max(L.availRight, Math.min(stdR, L.availLeft + needed)));
        }
      }
      L.availLeft = clamp(L.availLeft, limL, limR - 4);
      L.availRight = clamp(Math.max(L.availLeft + 4, L.availRight), L.availLeft + 4, limR);
      L.totalLeft = L.availLeft;
      L.totalRight = L.availRight;
    }

    if (page.attach) {
      let attSeq = 40000;
      for (const [slotIdx, lineRef, side] of page.attach) {
        if (!Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= count) throw new Error('Invalid attach slot');
        const L = resolveLineRef(lineRef);
        if (!L) throw new Error('Invalid attach lineRef');
        let limL = L.col === 1 ? gutter + 1.5 : 2;
        const limR = L.col === 0 ? gutter - 1.5 : PAGE_WIDTH - 2;
        for (const C of chapterBoxes) {
          if (L.layoutCY >= C.top - baseCharH * 0.45 && L.layoutCY <= C.bot + baseCharH * 0.45 && C.right <= L.availLeft) {
            limL = Math.max(limL, C.right + 1.5);
          }
        }
        const tok = makeSlotToken(slotIdx, computeItemRank(L, slotIdx, side === 0 ? -1 : 1, attSeq++), L.col);
        const hw = Math.min(baseEm * 0.62, 22);
        if (side === 0 && L.totalLeft - 0.5 - hw >= limL) {
          const rx = L.totalLeft - 0.5;
          const lx = rx - hw;
          L.hangLeft.push({ tok, lx, rx });
          L.totalLeft = lx;
        } else if (side === 2 && L.totalRight + 0.5 + hw <= limR) {
          const lx = L.totalRight + 0.5;
          const rx = lx + hw;
          L.hangRight.push({ tok, lx, rx });
          L.totalRight = rx;
        } else {
          L.items.push(tok);
        }
      }
    }

    // Printed endpoints are typically the outer Han ink, not the width of
    // the leading verse marker and hanging punctuation. Use available
    // whitespace on the same line before tightening the inter-letter gaps.
    // In particular, a dropped chapter number cannot eat the next short line.
    for (const L of layoutLines) {
      if (!L.isBody || !L.items.length) continue;
      L.items.sort((a,b)=>a.rank-b.rank);
      const low = L.col === 0 ? 2 : gutter+2;
      const high = L.col === 0 ? gutter-2 : PAGE_WIDTH-2;
      const normalEnd = L.col === 0 ? col0Right : col1Right;
      let lo = low, hi = high, units=0, lead=0, started=false;
      for(const C of chapterBoxes) {
        if(C.col===L.col && L.layoutCY>=C.top-baseCharH*.45 && L.layoutCY<=C.bot+baseCharH*.45)
          lo=Math.max(lo,C.right+2.5);
      }
      for(const t of L.items) {
        units+=t.cat.weight;
        if(t.cat.han)started=true;
        if(!started)lead+=t.cat.weight;
      }
      if(!started) continue;
      if(L.hangLeft.length)lo=L.availLeft;
      // A hanging mark follows a short line when it uses extra space;
      // reserve the mark's width at the column edge, not the old endpoint.
      const oldRight=L.availRight, overhang=L.totalRight-oldRight;
      hi=Math.max(oldRight,hi-overhang);
      const pitch=L.rubric ? RUBRIC_PITCH : BODY_PITCH;
      const preferred=units*pitch, minimum=units*(L.rubric ? RUBRIC_PITCH : TIGHT_PITCH);
      const desired=Math.min(preferred,Math.max(minimum,normalEnd-L.availLeft));
      const extra=Math.max(0,desired-(L.availRight-L.availLeft));
      L.availLeft=Math.max(lo,L.availLeft-Math.min(lead*pitch,extra));
      L.availRight=Math.min(hi,Math.max(L.availRight,L.availLeft+desired));
      if(L.availRight-L.availLeft<minimum) L.availLeft=Math.max(lo,L.availRight-minimum);
      if(!L.hangLeft.length) L.totalLeft=L.availLeft;
      for(const h of L.hangRight){
        h.lx+=L.availRight-oldRight;
        h.rx+=L.availRight-oldRight;
      }
      L.totalRight=L.availRight+overhang;
    }

    const activeLines = layoutLines.filter((L) => L.items.length > 0 || L.hangLeft.length > 0 || L.hangRight.length > 0);
    activeLines.sort((a, b) => a.layoutCY - b.layoutCY || a.totalLeft - b.totalLeft);

    const foldHangs = (L) => {
      for (const h of L.hangLeft) L.items.push(h.tok);
      for (const h of L.hangRight) L.items.push(h.tok);
      L.hangLeft.length = 0;
      L.hangRight.length = 0;
      L.totalLeft = L.availLeft;
      L.totalRight = L.availRight;
    };

    for (let i = 0; i < activeLines.length; i++) {
      for (let k = i + 1; k < activeLines.length; k++) {
        const A = activeLines[i];
        const B = activeLines[k];
        if (Math.abs(A.layoutCY - B.layoutCY) >= 10) continue;
        if (A.totalRight <= B.totalLeft + 0.4 || B.totalRight <= A.totalLeft + 0.4) continue;
        const cA = (A.totalLeft + A.totalRight) * 0.5;
        const cB = (B.totalLeft + B.totalRight) * 0.5;
        const leftL = cA <= cB ? A : B;
        const rightL = cA <= cB ? B : A;
        const splitX = (leftL.totalRight + rightL.totalLeft) * 0.5;
        if (splitX - 0.5 - leftL.availLeft >= 10 && rightL.availRight - (splitX + 0.5) >= 10) {
          foldHangs(leftL);
          foldHangs(rightL);
          leftL.availRight = splitX - 0.5;
          leftL.totalRight = leftL.availRight;
          rightL.availLeft = splitX + 0.5;
          rightL.totalLeft = rightL.availLeft;
        } else {
          A.layoutCY -= 5.2;
          B.layoutCY += 5.2;
        }
      }
    }

    for (const L of activeLines) {
      L.bookTitle = L.col === 2 && L.layoutCY >= 175 && L.layoutCY < 400 &&
        L.items.length >= 2 && L.items.every(t => t.j != null && tags[t.j].role === 'other');
      const nom = L.bookTitle ? baseCharH * 2 : L.isBody ? baseCharH : baseCharH * 0.9;
      L.halfH = clamp(nom * 0.5, 2, Math.min(L.layoutCY - 1.2, PAGE_HEIGHT - 1.2 - L.layoutCY));
      for (const C of chapterBoxes) {
        if (L.totalRight > C.left - 0.2 && L.totalLeft < C.right + 0.2) {
          if (C.bot <= L.layoutCY) L.halfH = Math.min(L.halfH, Math.max(1.2, L.layoutCY - C.bot - 0.5));
          else if (C.top >= L.layoutCY) L.halfH = Math.min(L.halfH, Math.max(1.2, C.top - L.layoutCY - 0.5));
        }
      }
    }

    for (let i = 0; i < activeLines.length; i++) {
      const A = activeLines[i];
      for (let k = i + 1; k < activeLines.length; k++) {
        const B = activeLines[k];
        if (A.totalRight <= B.totalLeft + 0.1 || B.totalRight <= A.totalLeft + 0.1) continue;
        const dy = Math.abs(B.layoutCY - A.layoutCY);
        const capH = Math.max(1.0, dy * 0.46);
        if (A.halfH > capH) A.halfH = capH;
        if (B.halfH > capH) B.halfH = capH;
      }
    }

    for (const C of chapterBoxes) {
      for (const j of C.members) words[j].printColumn = C.col;
      const chapTokens = C.members.map((j, idx) => ({
        j,
        rank: idx,
        text: words[j].text,
        cat: { weight: 1, hScale: 0.96, yOff: 0, visible: !words[j].hideHatch && words[j].text.length > 0 },
        assign(b) {
          slotBoxes[j] = b;
        },
      }));
      const cy = (C.top + C.bot) * 0.5;
      const hh = (C.bot - C.top) * 0.5;
      allocateSpanBoxes(chapTokens, C.left, C.right, cy, hh, (C.right - C.left) / Math.max(1, chapTokens.length), true);
    }

    for (const L of activeLines) {
      L.items.sort((a, b) => a.rank - b.rank);
      const lineEm = L.bookTitle ? baseEm * 2 : L.rubric ? RUBRIC_PITCH : L.isBody ? BODY_PITCH : baseEm * 0.9;
      for (const h of L.hangLeft) {
        allocateSpanBoxes([h.tok], h.lx, h.rx, L.layoutCY, L.halfH, lineEm, false);
      }
      for (const h of L.hangRight) {
        allocateSpanBoxes([h.tok], h.lx, h.rx, L.layoutCY, L.halfH, lineEm, false);
      }
      if (!L.items.length) continue;

      let totalW = 0;
      let visCount = 0;
      for (const it of L.items) {
        totalW += it.cat.weight;
        if (it.cat.visible) visCount++;
      }
      const span = L.availRight - L.availLeft;
      // In long justified rows let punctuation take back some of its
      // side bearings before opening up the Han-to-Han gaps. Short rows
      // keep the narrower marks; never pull their last word to the margin.
      if (L.isBody && !L.rubric && span > totalW*lineEm) {
        const marks=L.items.filter(t=>t.cat.visible && /^[，。、；：？！“”‘’（）]+$/u.test(t.text));
        const count=marks.reduce((n,t)=>n+t.text.length,0);
        if (count) {
          const extra=Math.min(.12,(span/lineEm-totalW)/count);
          for (const mark of marks) mark.cat.weight+=extra*mark.text.length;
          totalW+=extra*count;
        }
      }
      const natW = totalW * lineEm;

      if (L.col === 2 && !L.bookTitle && visCount >= 2 && span > natW * 1.35) {
        // In the running head the centre folio and the outer book/chapter
        // label are distinct, even if chapter and folio are adjacent digits.
        const edge = page.n % 2 ? 0 : L.items.length - 1;
        const folio = L.layoutCY < 175 && /^[0-9]+$/.test(L.items[edge].text);
        const cut = edge === 0 ? 1 : edge;
        const groups = folio ? [L.items.slice(0,cut),L.items.slice(cut)] : splitHeaderGroups(L.items, tags);
        if (groups.length >= 2) {
          const gWidths = groups.map((g) => g.reduce((acc, x) => acc + x.cat.weight, 0) * lineEm);
          const sumGW = gWidths.reduce((a, b) => a + b, 0);
          if (sumGW + (groups.length - 1) * 14 <= span) {
            const g0End = L.availLeft + gWidths[0];
            allocateSpanBoxes(groups[0], L.availLeft, g0End, L.layoutCY, L.halfH, lineEm, true);
            if (groups.length === 2) {
              allocateSpanBoxes(groups[1], L.availRight - gWidths[1], L.availRight, L.layoutCY, L.halfH, lineEm, true);
            } else {
              const g2Start = L.availRight - gWidths[2];
              const midCenter = (L.availLeft + L.availRight) * 0.5;
              const g1Left = clamp(midCenter - gWidths[1] * 0.5, g0End + 6, g2Start - 6 - gWidths[1]);
              allocateSpanBoxes(groups[1], g1Left, g1Left + gWidths[1], L.layoutCY, L.halfH, lineEm, true);
              allocateSpanBoxes(groups[2], g2Start, L.availRight, L.layoutCY, L.halfH, lineEm, true);
            }
            continue;
          }
        }
      }

      allocateSpanBoxes(L.items, L.availLeft, L.availRight, L.layoutCY, L.halfH, lineEm, true);
    }

    linkInlineInk(words, tags, pre, post, getCanon);
    const raw = new Array(count);
    for (let j = 0; j < count; j++) {
      const b = slotBoxes[j] || [1, 1, 8, 8];
      // Historical IDs use raw text. Renderers read corrected text. Share
      // the immutable geometry tuple only when both representations agree.
      raw[j] = Object.freeze([b[0], b[1], b[2], b[3], rawTexts[j]]);
      words[j].box = rawTexts[j] === words[j].text ? raw[j]
        : Object.freeze([b[0], b[1], b[2], b[3], words[j].text]);
    }

    const p = [page.n, PAGE_WIDTH, PAGE_HEIGHT, raw];
    p.line11 = {
      words,
      pre,
      post,
      rows: {
        rows: decodedRows,
        rowFor,
        gutter,
      },
    };
    return p;
  }

  return {
    VERSION,
    PRINT_WIDTH,
    PRINT_VIEW,
    BODY_EM,
    PAGE_WIDTH,
    PAGE_HEIGHT,
    hashTags,
    classifyToken,
    decode,
  };
});
