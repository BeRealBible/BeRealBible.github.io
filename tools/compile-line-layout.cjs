'use strict';

const fs = require('fs');
const path = require('path');
const LineLayout = require(path.join(__dirname, '..', 'v25', 'line-layout.js'));

const KNOWN_ROLES = new Set(['body', 'heading', 'verse', 'chapter', 'other']);
const S_480 = 704 / 2442;
const OX_480 = (480 - 1578 * S_480) / 2;

function round2(v) {
  return Math.round(Number(v) * 100) / 100;
}

function from480Box(item) {
  const x = (Number(item.x || 0) - OX_480) / S_480;
  const y = Number(item.y || 0) / S_480;
  const w = Math.max(1, Number(item.w || 0) / S_480);
  const h = Math.max(1, Number(item.h || 0) / S_480);
  return [x, y, w, h];
}

function hasNonBmp(str) {
  for (const ch of Array.from(String(str || ''))) {
    if (ch.codePointAt(0) > 0xffff) return true;
  }
  return false;
}

function isPunctOrEmpty(str, hideHatch) {
  if (hideHatch) return true;
  const t = String(str || '').trim();
  if (!t) return true;
  return /^[\p{P}\p{S}]+$/u.test(t);
}

function median(vals, fallback) {
  if (!vals.length) return fallback;
  const s = vals.slice().sort((a, b) => a - b);
  return s[s.length >> 1];
}

function encodeIdxList(arr) {
  if (!arr || !arr.length) return [];
  let asc = true;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] <= arr[i - 1]) {
      asc = false;
      break;
    }
  }
  if (!asc) return [-1, ...arr];
  const out = [];
  let start = arr[0];
  let len = 1;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] === start + len) {
      len++;
    } else {
      out.push(start, len);
      start = arr[i];
      len = 1;
    }
  }
  out.push(start, len);
  return out;
}

function encodeBoolRle(arr) {
  const out = [];
  let i = 0;
  while (i < arr.length) {
    if (!arr[i]) {
      i++;
      continue;
    }
    const start = i;
    while (i < arr.length && arr[i]) i++;
    out.push(start, i - start);
  }
  return out;
}

function getMapEntries(m) {
  if (!m) return [];
  if (m instanceof Map) return Array.from(m.entries());
  if (typeof m === 'object') return Object.entries(m).map(([k, v]) => [Number(k), v]);
  return [];
}

function trimTuple(arr) {
  let end = arr.length;
  while (end > 4 && (arr[end - 1] === null || arr[end - 1] === undefined || (end === 5 && arr[4] === 0))) {
    if (end === 5 && arr[4] !== 0) break;
    end--;
  }
  return arr.slice(0, end);
}

function alignCapWords(cap, count) {
  const vmWords = Array.isArray(cap.vmWords) ? cap.vmWords : [];
  const cWords = Array.isArray(cap.words) ? cap.words : [];
  const preMap = new Map();
  const postMap = new Map();
  for (const [k, list] of getMapEntries(cap.pre)) {
    if (Array.isArray(list) && list.length) preMap.set(Number(k), list);
  }
  for (const [k, list] of getMapEntries(cap.post)) {
    if (Array.isArray(list) && list.length) postMap.set(Number(k), list);
  }

  const stream = [];
  for (let j = 0; j < count; j++) {
    const preList = preMap.get(j);
    if (preList) {
      for (let k = 0; k < preList.length; k++) stream.push({ kind: 'pre', j, k, src: preList[k] });
    }
    stream.push({ kind: 'slot', j, k: 0, src: cWords[j] || null });
    const postList = postMap.get(j);
    if (postList) {
      for (let k = 0; k < postList.length; k++) stream.push({ kind: 'post', j, k, src: postList[k] });
    }
  }

  let directOk = stream.length === vmWords.length;
  if (directOk) {
    for (let i = 0; i < stream.length; i++) {
      if (stream[i].kind === 'slot') {
        const vw = vmWords[i];
        if (!vw || (Number.isInteger(vw.index) && vw.index !== stream[i].j)) {
          directOk = false;
          break;
        }
      }
    }
  }

  const slotVm = new Array(count).fill(null);
  const preVm = new Map();
  const postVm = new Map();

  if (directOk) {
    for (let i = 0; i < stream.length; i++) {
      const e = stream[i];
      const vw = vmWords[i];
      if (e.kind === 'slot') slotVm[e.j] = vw;
      else if (e.kind === 'pre') {
        if (!preVm.has(e.j)) preVm.set(e.j, []);
        preVm.get(e.j)[e.k] = vw;
      } else {
        if (!postVm.has(e.j)) postVm.set(e.j, []);
        postVm.get(e.j)[e.k] = vw;
      }
    }
  } else {
    const used = new Uint8Array(vmWords.length);
    for (let i = 0; i < vmWords.length; i++) {
      const vw = vmWords[i];
      if (vw && Number.isInteger(vw.index) && vw.index >= 0 && vw.index < count && vw.physicalInk !== false && !slotVm[vw.index]) {
        slotVm[vw.index] = vw;
        used[i] = 1;
      }
    }
    const matchIns = (item) => {
      const [ix, iy] = from480Box(item);
      const t = String(item.text ?? '');
      let best = -1;
      let bestDist = Infinity;
      for (let i = 0; i < vmWords.length; i++) {
        if (used[i]) continue;
        const vw = vmWords[i];
        if (!vw || String(vw.text ?? '') !== t) continue;
        const bx = Array.isArray(vw.box) ? vw.box[0] : ix;
        const by = Array.isArray(vw.box) ? vw.box[1] : iy;
        const d = Math.abs(bx - ix) + Math.abs(by - iy);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      if (best >= 0) {
        used[best] = 1;
        return vmWords[best];
      }
      return null;
    };
    for (const [j, list] of preMap.entries()) preVm.set(j, list.map(matchIns));
    for (const [j, list] of postMap.entries()) postVm.set(j, list.map(matchIns));
  }

  const slots = new Array(count);
  for (let j = 0; j < count; j++) {
    const vw = slotVm[j];
    const cw = cWords[j];
    const rawEntry = cap.raw[j];
    const text = String(vw ? vw.text : cw ? cw.text : rawEntry[4]);
    const box = vw && Array.isArray(vw.box) ? vw.box : cw && typeof cw.x === 'number' ? from480Box(cw) : rawEntry;
    slots[j] = {
      j,
      text,
      rawText: String(rawEntry[4]),
      bold: Boolean((vw && vw.weight === 600) || (cw && (cw.weight === 600 || cw.bold))),
      hideHatch: Boolean(vw ? vw.hideHatch : cw && cw.hideHatch),
      inkOwner: vw && typeof vw.inkOwner === 'number' ? vw.inkOwner : cw && typeof cw.inkOwner === 'number' ? cw.inkOwner : undefined,
      paperApparatus: (vw && vw.paperApparatus === true) || (cw && cw.paperApparatus === true) ? true : undefined,
      rangeDash: vw && typeof vw.rangeDash === 'string' ? vw.rangeDash : cw && typeof cw.rangeDash === 'string' ? cw.rangeDash : undefined,
      x: Number(box[0]),
      y: Number(box[1]),
      w: Math.max(1, Number(box[2])),
      h: Math.max(1, Number(box[3])),
    };
    slots[j].cx = slots[j].x + slots[j].w * 0.5;
    slots[j].cy = slots[j].y + slots[j].h * 0.5;
  }

  const extractIns = (mapSrc, mapVm, side) => {
    const out = [];
    const keys = Array.from(mapSrc.keys()).sort((a, b) => a - b);
    for (const j of keys) {
      const list = mapSrc.get(j);
      const vms = mapVm.get(j) || [];
      for (let k = 0; k < list.length; k++) {
        const src = list[k];
        const vw = vms[k];
        const b = vw && Array.isArray(vw.box) ? vw.box : from480Box(src);
        const item = {
          anchorJ: j,
          side,
          subIdx: k,
          text: String(vw ? vw.text : src.text ?? ''),
          bold: Boolean((vw && vw.weight === 600) || src.weight === 600 || src.bold),
          hideHatch: Boolean(vw ? vw.hideHatch : src.hideHatch),
          inkOwner: vw && typeof vw.inkOwner === 'number' ? vw.inkOwner : typeof src.inkOwner === 'number' ? src.inkOwner : undefined,
          paperApparatus: (vw && vw.paperApparatus === true) || src.paperApparatus === true ? true : undefined,
          rangeDash: vw && typeof vw.rangeDash === 'string' ? vw.rangeDash : typeof src.rangeDash === 'string' ? src.rangeDash : undefined,
          role: vw && vw.role !== undefined ? vw.role : src.role,
          ref: vw && vw.ref !== undefined ? vw.ref : src.ref,
          group: vw && vw.group !== undefined ? vw.group : src.group,
          x: Number(b[0]),
          y: Number(b[1]),
          w: Math.max(1, Number(b[2])),
          h: Math.max(1, Number(b[3])),
        };
        item.cx = item.x + item.w * 0.5;
        item.cy = item.y + item.h * 0.5;
        out.push(item);
      }
    }
    return out;
  };

  const preItems = extractIns(preMap, preVm, 0);
  const postItems = extractIns(postMap, postVm, 1);
  return { slots, preItems, postItems };
}

function clusterHorizontalLines(items, yTol, blockingRows) {
  if (!items.length) return [];
  const sorted = items.slice().sort((a, b) => a.cy - b.cy || a.x - b.x);
  const clusters = [];
  for (const it of sorted) {
    let best = null;
    let bestDy = Infinity;
    for (let i = clusters.length - 1; i >= 0; i--) {
      const c = clusters[i];
      const dy = Math.abs(it.cy - c.meanY);
      if (dy > yTol * 1.45) {
        if (it.cy - c.meanY > yTol * 2) break;
        continue;
      }
      if (dy > yTol) continue;
      let verticalStack = false;
      for (const m of c.items) {
        const ox = Math.min(it.x + it.w, m.x + m.w) - Math.max(it.x, m.x);
        if (Math.abs(it.cy - m.cy) > 15 && ox > 0.5 * Math.min(it.w, m.w)) {
          verticalStack = true;
          break;
        }
      }
      if (verticalStack) continue;
      if (blockingRows && blockingRows.length) {
        const nLeft = Math.min(c.left, it.x);
        const nRight = Math.max(c.right, it.x + it.w);
        let straddles = false;
        for (const br of blockingRows) {
          if (Math.abs(br.centerY - c.meanY) <= yTol * 1.2 && nLeft < br.left - 4 && nRight > br.right + 4) {
            straddles = true;
            break;
          }
        }
        if (straddles) continue;
      }
      if (dy < bestDy) {
        bestDy = dy;
        best = c;
      }
    }
    if (best) {
      best.items.push(it);
      best.sumY += it.cy;
      best.meanY = best.sumY / best.items.length;
      best.left = Math.min(best.left, it.x);
      best.right = Math.max(best.right, it.x + it.w);
    } else {
      clusters.push({
        items: [it],
        sumY: it.cy,
        meanY: it.cy,
        left: it.x,
        right: it.x + it.w,
      });
    }
  }
  for (const c of clusters) {
    c.items.sort((a, b) => a.x - b.x || (a.j ?? a.subIdx) - (b.j ?? b.subIdx));
  }
  clusters.sort((a, b) => a.meanY - b.meanY || a.left - b.left);
  return clusters;
}

function encodeTextTokens(slots, tags, getCanon, stats) {
  const count = slots.length;
  const tok = [];
  let litBuf = '';
  const flush = () => {
    if (litBuf.length) {
      tok.push(litBuf);
      litBuf = '';
    }
  };
  const refPos = new Map();
  let j = 0;
  while (j < count) {
    const ref = tags[j] && tags[j].ref;
    const cps0 = Array.from(slots[j].text);
    if (ref && cps0.length === 1) {
      const canon = getCanon(ref);
      if (canon.length >= 2) {
        let maxRun = 1;
        while (j + maxRun < count && (tags[j + maxRun] && tags[j + maxRun].ref) === ref && Array.from(slots[j + maxRun].text).length === 1) {
          maxRun++;
        }
        if (maxRun >= 2) {
          const startAt = refPos.get(ref) || 0;
          let bestLen = 0;
          let bestOff = -1;
          const searchRange = (from, to) => {
            for (let off = from; off <= to; off++) {
              if (canon[off] !== slots[j].text || canon[off + 1] !== slots[j + 1].text) continue;
              let len = 2;
              while (len < maxRun && off + len < canon.length && canon[off + len] === slots[j + len].text) len++;
              if (len > bestLen) {
                bestLen = len;
                bestOff = off;
                if (bestLen === maxRun) break;
              }
            }
          };
          if (startAt <= canon.length - 2) searchRange(startAt, canon.length - 2);
          if (bestLen < 2 && startAt > 0) searchRange(0, Math.min(startAt - 1, canon.length - 2));
          if (bestLen >= 2) {
            flush();
            tok.push([bestLen, bestOff]);
            refPos.set(ref, bestOff + bestLen);
            stats.canonSlicedChars += bestLen;
            j += bestLen;
            continue;
          }
        }
      }
    }
    stats.literalChars += cps0.length;
    if (cps0.length === 1) {
      litBuf += slots[j].text;
    } else {
      flush();
      tok.push([slots[j].text]);
    }
    j++;
  }
  flush();
  return tok;
}

function compilePage(cap, tags, S, stats) {
  const n = cap.n;
  const count = cap.raw.length;
  const code = typeof cap.code === 'string' ? cap.code : '';
  const sig = LineLayout.hashTags(tags);
  if (!cap.linkOk) stats.linkNotOkPages.push(n);

  const canonCache = new Map();
  const getCanon = (ref) => {
    if (!ref) return [];
    let arr = canonCache.get(ref);
    if (!arr) {
      const res = S.resolve({ code, ref }) || [];
      let s = '';
      for (let i = 0; i < res.length; i++) {
        if (res[i] && typeof res[i].text === 'string') s += res[i].text;
      }
      arr = Array.from(s);
      canonCache.set(ref, arr);
    }
    return arr;
  };

  const { slots, preItems, postItems } = alignCapWords(cap, count);
  const srcRows = Array.isArray(cap.rows) ? cap.rows : cap.rows && Array.isArray(cap.rows.rows) ? cap.rows.rows : [];
  const srcRowFor = Array.isArray(cap.rowFor) ? cap.rowFor : cap.rows && Array.isArray(cap.rows.rowFor) ? cap.rows.rowFor : [];

  let gutter = typeof cap.gutter === 'number' ? cap.gutter : cap.rows && typeof cap.rows.gutter === 'number' ? cap.rows.gutter : NaN;
  if (!Number.isFinite(gutter)) {
    const r0 = srcRows.filter((r) => r.column === 0).map((r) => r.right);
    const l1 = srcRows.filter((r) => r.column === 1).map((r) => r.left);
    gutter = r0.length && l1.length ? (Math.max(...r0) + Math.min(...l1)) * 0.5 : 789;
  }
  gutter = round2(Math.min(980, Math.max(600, gutter)));

  const dys = [];
  for (const col of [0, 1]) {
    const cr = srcRows.filter((r) => r.column === col).sort((a, b) => a.centerY - b.centerY);
    for (let i = 1; i < cr.length; i++) {
      const dy = cr[i].centerY - cr[i - 1].centerY;
      if (dy >= 28 && dy <= 95) dys.push(dy);
    }
  }
  const lineStep = median(dys, 62);
  const yTol = Math.min(21, lineStep * 0.36);

  const inBody = new Uint8Array(count);
  const rowObjToIdx = new Map();
  const expectedRf = new Int32Array(count).fill(-1);
  const rowsOut = new Array(srcRows.length);

  for (let idx = 0; idx < srcRows.length; idx++) {
    const r = srcRows[idx];
    rowObjToIdx.set(r, idx);
    for (const m of r.members) {
      inBody[m] = 1;
      expectedRf[m] = idx;
    }
    const tup = [
      r.column,
      r.row,
      round2(r.left),
      round2(r.right),
      round2(r.centerY),
      encodeIdxList(r.members),
      encodeIdxList(r.anchors),
    ];
    const expKey = r.column + ':' + r.row;
    const expFirst = r.members.length ? r.members[0] : 0;
    const expLast = r.members.length ? r.members[r.members.length - 1] : 0;
    if (r.key !== expKey || r.first !== expFirst || r.last !== expLast) {
      const meta = {};
      if (r.key !== expKey) meta.k = r.key;
      if (r.first !== expFirst) meta.f = r.first;
      if (r.last !== expLast) meta.l = r.last;
      tup.push(meta);
    }
    rowsOut[idx] = tup;
  }

  const rfDiff = [];
  if (srcRowFor.length === count) {
    for (let j = 0; j < count; j++) {
      const actual = srcRowFor[j] && rowObjToIdx.has(srcRowFor[j]) ? rowObjToIdx.get(srcRowFor[j]) : -1;
      if (actual !== expectedRf[j]) rfDiff.push([j, actual]);
    }
  }

  for (let j = 0; j < count; j++) {
    const role = String((tags[j] && tags[j].role) ?? 'undefined');
    stats.roleCounts[role] = (stats.roleCounts[role] || 0) + 1;
    if (!KNOWN_ROLES.has(role)) stats.unknownRoles[role] = (stats.unknownRoles[role] || 0) + 1;
    if (!inBody[j]) stats.unrowedByRole[role] = (stats.unrowedByRole[role] || 0) + 1;
    if (hasNonBmp(slots[j].text) || hasNonBmp(slots[j].rawText)) stats.nonBmpSlots++;
    const cat = LineLayout.classifyToken(slots[j].text, role, slots[j].hideHatch, slots[j].rangeDash);
    if (!cat.knownCat) stats.unknownCharCategories++;
  }

  const chapSlots = [];
  const otherOrphans = [];
  for (let j = 0; j < count; j++) {
    if (inBody[j]) continue;
    const role = tags[j] && tags[j].role;
    if (role === 'chapter') chapSlots.push(slots[j]);
    else otherOrphans.push(slots[j]);
  }

  const floatChapSlots = [];
  for (const cs of chapSlots) {
    let hasLeft = false;
    let hasRight = false;
    for (const os of otherOrphans) {
      if (Math.abs(os.cy - cs.cy) <= 16 && (os.cx < gutter) === (cs.cx < gutter || Math.abs(cs.cx - gutter) < 80)) {
        if (os.x + os.w <= cs.x + 8) hasLeft = true;
        if (os.x >= cs.x + cs.w - 8) hasRight = true;
      }
    }
    if (hasLeft && hasRight && cs.h < lineStep * 0.95) otherOrphans.push(cs);
    else floatChapSlots.push(cs);
  }

  const minBodyY = srcRows.length ? Math.min(...srcRows.map((r) => r.centerY)) : Infinity;
  const maxBodyY = srcRows.length ? Math.max(...srcRows.map((r) => r.centerY)) : -Infinity;

  const topCands = [];
  const botCands = [];
  const midCands = [];
  for (const s of otherOrphans) {
    if (s.cy < minBodyY - lineStep * 0.48) topCands.push(s);
    else if (s.cy > maxBodyY + lineStep * 0.48) botCands.push(s);
    else midCands.push(s);
  }

  const auxClusters = [];
  const colPools = [[], []];
  // A shared baseline is not a shared line. Separate two headings when the
  // paper gutter runs through open space. Keep true centred titles intact.
  function separateColumns(c) {
    // A spaced, oversized book name spans both columns. It must never be
    // split into singleton lines such as two halves of a two-character title.
    if (c.meanY < 175 || c.items.some(it => it.h > lineStep * 1.04)) return false;
    const cut = c.items.findIndex(it => it.cx >= gutter);
    if (cut < 1) return false;
    const a = c.items[cut - 1], b = c.items[cut];
    if (b.x - a.x - a.w < lineStep * 0.85) return false;
    for (const it of c.items) colPools[it.cx < gutter ? 0 : 1].push(it);
    return true;
  }

  for (const c of clusterHorizontalLines(topCands, yTol, null)) {
    if (separateColumns(c)) continue;
    const crossesGutter = c.left < gutter - 8 && c.right > gutter + 8;
    const nearCenter = Math.abs((c.left + c.right) * 0.5 - gutter) < 130;
    const isTopHeader = c.meanY < 175 && minBodyY > 185;
    if (crossesGutter || nearCenter || isTopHeader) {
      c.col = 2;
      auxClusters.push(c);
    } else {
      for (const it of c.items) colPools[it.cx < gutter ? 0 : 1].push(it);
    }
  }

  for (const c of clusterHorizontalLines(botCands, yTol, null)) {
    if (separateColumns(c)) continue;
    const crossesGutter = c.left < gutter - 8 && c.right > gutter + 8;
    const nearCenter = Math.abs((c.left + c.right) * 0.5 - gutter) < 140;
    const isPageNumBand = c.meanY > maxBodyY + lineStep * 0.72 && c.items.length <= 6;
    if (crossesGutter || nearCenter || isPageNumBand) {
      c.col = 2;
      auxClusters.push(c);
    } else {
      for (const it of c.items) colPools[it.cx < gutter ? 0 : 1].push(it);
    }
  }

  for (const c of clusterHorizontalLines(midCands, yTol, null)) {
    if (separateColumns(c)) continue;
    const noBodyAtY = !srcRows.some((r) => Math.abs(r.centerY - c.meanY) <= lineStep * 0.52);
    if (noBodyAtY && c.left < gutter - 10 && c.right > gutter + 10) {
      c.col = 2;
      auxClusters.push(c);
    } else {
      for (const it of c.items) colPools[it.cx < gutter ? 0 : 1].push(it);
    }
  }

  for (const col of [0, 1]) {
    const colRows = srcRows.filter((r) => r.column === col);
    for (const c of clusterHorizontalLines(colPools[col], yTol, colRows)) {
      c.col = col;
      auxClusters.push(c);
    }
  }

  const realAux = [];
  const punctClusters = [];
  const allLines = [];
  const attachOut = [];
  {
    const isPunctItem = (it) => isPunctOrEmpty(it.text, it.hideHatch);
    const isVerseItem = (it) => Boolean(tags && tags[it.j] && /^verse/i.test(String(tags[it.j].role || '')));
    const isVerseOnly = (items) => items.some(isVerseItem) && items.every((it) => isVerseItem(it) || isPunctItem(it));
    const sameRowDist = Math.max(26.5, (lineStep || 59) * 0.45);
    const nearVerseDist = Math.max(33, (lineStep || 59) * 0.56);
    const findBodyRow = (col, y, allowCross) => {
      let idx = -1;
      let dist = Infinity;
      for (let i = 0; i < srcRows.length; i++) {
        const r = srcRows[i];
        if (!allowCross && r.column !== col) continue;
        const d = Math.abs(r.centerY - y) + (r.column === col ? 0 : 400);
        if (d < dist) {
          dist = d;
          idx = i;
        }
      }
      return { idx, dist };
    };
    const matchBodyRow = (items, col, meanY) => {
      if (srcRows.length === 0) return -1;
      const nb = findBodyRow(col, meanY, false);
      if (nb.idx >= 0 && nb.dist < sameRowDist) return nb.idx;
      if (isVerseOnly(items)) return nb.idx >= 0 ? nb.idx : findBodyRow(col, meanY, true).idx;
      if (
        nb.idx >= 0 &&
        nb.dist <= nearVerseDist &&
        items.some((it) => !isPunctItem(it)) &&
        items.every((it) => isVerseItem(it) || isPunctItem(it) || /^[0-9]+$/.test(String(it.text || '').trim()))
      ) {
        return nb.idx;
      }
      return -1;
    };

    const rawPunctClusters = [];
    const bodyAttaches = [];
    for (const c of auxClusters) {
      if (c.items.every(isPunctItem)) {
        rawPunctClusters.push(c);
        continue;
      }
      if (srcRows.length > 0 && c.col !== 2) {
        const rowIdx = matchBodyRow(c.items, c.col, c.meanY);
        if (rowIdx >= 0) {
          bodyAttaches.push({ rowIdx, items: c.items });
          continue;
        }
        realAux.push(c);
      } else if (srcRows.length > 0 && c.col === 2) {
        const sub0 = c.items.filter((it) => it.cx < gutter);
        const sub1 = c.items.filter((it) => it.cx >= gutter);
        const y0 = sub0.length ? sub0.reduce((s, x) => s + x.cy, 0) / sub0.length : 0;
        const y1 = sub1.length ? sub1.reduce((s, x) => s + x.cy, 0) / sub1.length : 0;
        const r0 = sub0.length && !sub0.every(isPunctItem) ? matchBodyRow(sub0, 0, y0) : -1;
        const r1 = sub1.length && !sub1.every(isPunctItem) ? matchBodyRow(sub1, 1, y1) : -1;
        if (r0 < 0 && r1 < 0) {
          realAux.push(c);
        } else {
          for (const [sc, sub, sy, rIdx] of [[0, sub0, y0, r0], [1, sub1, y1, r1]]) {
            if (!sub.length) continue;
            if (rIdx >= 0) bodyAttaches.push({ rowIdx: rIdx, items: sub });
            else if (sub.every(isPunctItem)) rawPunctClusters.push({ items: sub });
            else {
              realAux.push({
                ...c,
                col: sc,
                left: Math.max(0, Math.round(Math.min(...sub.map((x) => x.x)))),
                right: Math.max(0, Math.round(Math.max(...sub.map((x) => x.x + x.w)))),
                meanY: sy,
                items: sub,
              });
            }
          }
        }
      } else {
        realAux.push(c);
      }
    }

    if (srcRows.length > 0 || realAux.length > 0) {
      punctClusters.push(...rawPunctClusters);
    } else {
      realAux.push(...rawPunctClusters);
    }
    realAux.sort((a, b) => a.col - b.col || a.meanY - b.meanY);

    const getMemberJ = (m) => (typeof m === 'number' ? m : (m && (m.j ?? m.slot ?? m.index)) ?? 0);
    for (let i = 0; i < srcRows.length; i++) {
      const r = srcRows[i];
      let minJ = Infinity;
      let maxJ = -Infinity;
      if (Array.isArray(r.members)) {
        for (const m of r.members) {
          const mj = getMemberJ(m);
          if (mj < minJ) minJ = mj;
          if (mj > maxJ) maxJ = mj;
        }
      }
      allLines.push({ ref: i, col: r.column, left: r.left, right: r.right, centerY: r.centerY, isAux: false, minJ, maxJ, attaches: [] });
    }
    for (let i = 0; i < realAux.length; i++) {
      const a = realAux[i];
      let minJ = Infinity;
      let maxJ = -Infinity;
      for (const it of a.items) {
        if (it.j < minJ) minJ = it.j;
        if (it.j > maxJ) maxJ = it.j;
      }
      allLines.push({ ref: ~i, col: a.col, left: a.left, right: a.right, centerY: a.meanY, isAux: true, auxObj: a, minJ, maxJ, attaches: [] });
    }

    for (const ba of bodyAttaches) {
      for (const it of ba.items) {
        allLines[ba.rowIdx].attaches.push(it);
      }
    }
    for (const pc of punctClusters) {
      for (const it of pc.items) {
        const col = it.cx < gutter ? 0 : 1;
        let bestL = null;
        let bestDist = Infinity;
        for (const L of allLines) {
          const colPenalty = L.col === col || L.col === 2 ? 0 : 400;
          const d = Math.abs(L.centerY - it.cy) + colPenalty;
          if (d < bestDist) {
            bestDist = d;
            bestL = L;
          }
        }
        bestL.attaches.push(it);
      }
    }

    for (const L of allLines) {
      if (L.attaches.length === 0) continue;
      L.attaches.sort((a, b) => a.j - b.j);
      const origLeft = L.left;
      const origRight = L.right;
      const leftItems = [];
      const midItems = [];
      const rightItems = [];
      for (const it of L.attaches) {
        if (it.x + it.w <= origLeft + 6) leftItems.push(it);
        else if (it.x >= origRight - 6) rightItems.push(it);
        else midItems.push(it);
      }
      const sideMap = new Map();
      for (const it of midItems) sideMap.set(it, 1);
      if (leftItems.length === 1) {
        const it = leftItems[0];
        sideMap.set(it, (isPunctItem(it) && origLeft - it.x <= 36) || it.j >= L.minJ ? 0 : 1);
      } else if (leftItems.length > 1) {
        const after = leftItems.filter((it) => it.j >= L.minJ);
        if (after.length === 1) {
          for (const it of leftItems) sideMap.set(it, it === after[0] ? 0 : 1);
        } else {
          for (const it of leftItems) sideMap.set(it, 1);
        }
      }
      if (rightItems.length === 1) {
        const it = rightItems[0];
        sideMap.set(it, (isPunctItem(it) && it.x + it.w - origRight <= 36) || it.j <= L.maxJ ? 2 : 1);
      } else if (rightItems.length > 1) {
        const before = rightItems.filter((it) => it.j <= L.maxJ);
        if (before.length === 1) {
          for (const it of rightItems) sideMap.set(it, it === before[0] ? 2 : 1);
        } else {
          for (const it of rightItems) sideMap.set(it, 1);
        }
      }
      let newLeft = origLeft;
      let newRight = origRight;
      for (const it of L.attaches) {
        const side = sideMap.get(it);
        if (side === 1) {
          const ix0 = Math.max(0, Math.round(it.x));
          const ix1 = Math.max(ix0, Math.round(it.x + it.w));
          if (ix0 < newLeft) newLeft = ix0;
          if (ix1 > newRight) newRight = ix1;
        }
        attachOut.push([it.j, L.ref, side]);
        stats.attachedPunct++;
      }
      if (newLeft !== L.left || newRight !== L.right) {
        L.left = newLeft;
        L.right = newRight;
        if (L.isAux) {
          L.auxObj.left = newLeft;
          L.auxObj.right = newRight;
        } else if (rowsOut[L.ref]) {
          rowsOut[L.ref][2] = newLeft;
          rowsOut[L.ref][3] = newRight;
        }
      }
    }
    attachOut.sort((a, b) => a[0] - b[0]);
  }

  const chapGroups = [];
  const sortedChaps = floatChapSlots.slice().sort((a, b) => (a.cx < gutter ? 0 : 1) - (b.cx < gutter ? 0 : 1) || a.cy - b.cy || a.x - b.x);
  for (const cs of sortedChaps) {
    const col = cs.cx < gutter ? 0 : 1;
    const tag = tags[cs.j] || {};
    const prev = chapGroups.length ? chapGroups[chapGroups.length - 1] : null;
    const sameRef = prev && prev.col === col && ((tag.group && tag.group === prev.group) || (tag.ref && tag.ref === prev.ref)) && Math.abs(cs.cy - prev.cy) <= lineStep;
    const closeBox = prev && prev.col === col && Math.abs(cs.cy - prev.cy) <= 24 && cs.x - prev.right <= 60 && prev.left - (cs.x + cs.w) <= 60;
    if (sameRef || closeBox) {
      prev.items.push(cs);
      prev.left = Math.min(prev.left, cs.x);
      prev.right = Math.max(prev.right, cs.x + cs.w);
      prev.top = Math.min(prev.top, cs.y);
      prev.bot = Math.max(prev.bot, cs.y + cs.h);
      prev.cy = (prev.top + prev.bot) * 0.5;
    } else {
      chapGroups.push({
        col,
        ref: tag.ref || '',
        group: tag.group || '',
        items: [cs],
        left: cs.x,
        right: cs.x + cs.w,
        top: cs.y,
        bot: cs.y + cs.h,
        cy: cs.cy,
      });
    }
  }

  const chaptersOut = [];
  for (const cg of chapGroups) {
    cg.items.sort((a, b) => a.x - b.x || a.j - b.j);
    const memEnc = encodeIdxList(cg.items.map((x) => x.j));
    const colLines = allLines.filter((L) => L.col === cg.col).sort((a, b) => a.centerY - b.centerY);
    const beside = colLines.filter((L) => L.centerY >= cg.top - 10 && L.centerY <= cg.bot + 10 && L.left >= cg.right - 18);
    let refLine = null;
    let mode = 2;
    if (beside.length > 0) {
      refLine = beside[0].ref;
      mode = beside.length >= 2 || cg.bot - cg.top >= lineStep * 1.12 ? 2 : 1;
    } else if (colLines.length > 0) {
      const below = colLines.find((L) => L.centerY > cg.cy);
      const above = colLines.slice().reverse().find((L) => L.centerY <= cg.cy);
      if (below && (!above || below.centerY - cg.cy <= cg.cy - above.centerY + lineStep * 0.4)) {
        refLine = below.ref;
        mode = 3;
      } else {
        refLine = above.ref;
        mode = 4;
      }
    }
    chaptersOut.push([memEnc, cg.col, refLine, mode]);
    stats.chapterObjects++;
  }

  const allIns = [...preItems, ...postItems];
  stats.insertedPre += preItems.length;
  stats.insertedPost += postItems.length;
  const unmatchedIns = [];
  for (const ins of allIns) {
    if (hasNonBmp(ins.text)) stats.nonBmpSlots++;
    const roleStr = String(ins.role ?? (tags[ins.anchorJ] && tags[ins.anchorJ].role) ?? 'undefined');
    if (!KNOWN_ROLES.has(roleStr)) stats.unknownRoles[roleStr] = (stats.unknownRoles[roleStr] || 0) + 1;
    const col = ins.cx < gutter ? 0 : 1;
    let bestL = null;
    let bestDy = Infinity;
    for (const L of allLines) {
      if (L.col !== col && L.col !== 2) continue;
      const dy = Math.abs(L.centerY - ins.cy);
      if (dy <= Math.min(26, lineStep * 0.44) && dy < bestDy) {
        bestDy = dy;
        bestL = L;
      }
    }
    if (bestL) {
      ins.lineRef = bestL.ref;
      if (bestL.isAux) {
        bestL.auxObj.left = Math.min(bestL.auxObj.left, ins.x);
        bestL.auxObj.right = Math.max(bestL.auxObj.right, ins.x + ins.w);
      }
    } else {
      unmatchedIns.push(ins);
    }
  }

  if (unmatchedIns.length) {
    const byCol = [[], []];
    for (const ins of unmatchedIns) byCol[ins.cx < gutter ? 0 : 1].push(ins);
    for (const col of [0, 1]) {
      for (const c of clusterHorizontalLines(byCol[col], yTol, null)) {
        if (c.items.length === 1 && isPunctOrEmpty(c.items[0].text, c.items[0].hideHatch) && allLines.length) {
          let near = allLines[0];
          let bestD = Infinity;
          for (const L of allLines) {
            const d = Math.abs(L.centerY - c.meanY) + (L.col === col ? 0 : 300);
            if (d < bestD) {
              bestD = d;
              near = L;
            }
          }
          if (bestD <= lineStep * 0.85) {
            c.items[0].lineRef = near.ref;
            continue;
          }
        }
        const auxIdx = realAux.length;
        const auxEntry = { col, items: [], meanY: c.meanY, left: c.left, right: c.right };
        realAux.push(auxEntry);
        const ref = ~auxIdx;
        allLines.push({ ref, col, left: c.left, right: c.right, centerY: c.meanY, isAux: true, auxObj: auxEntry });
        for (const it of c.items) it.lineRef = ref;
        stats.discoveredInsertLines++;
      }
    }
  }

  const auxOut = realAux.map((a) => [
    a.col,
    round2(a.left),
    round2(a.right),
    round2(a.meanY),
    encodeIdxList(a.items.map((x) => x.j)),
  ]);

  const orderedIns = allIns.slice().sort((a, b) => a.anchorJ - b.anchorJ || a.side - b.side || a.subIdx - b.subIdx);
  const insRuns = [];
  for (const it of orderedIns) {
    const aTag = tags[it.anchorJ] || {};
    const flags =
      (it.bold ? 1 : 0) |
      (it.hideHatch ? 2 : 0) |
      (it.paperApparatus ? 4 : 0) |
      (it.role !== undefined ? 8 : 0) |
      (it.ref !== undefined ? 16 : 0) |
      (it.group !== undefined ? 32 : 0);
    const ink = typeof it.inkOwner === 'number' ? it.inkOwner : null;
    const dash = typeof it.rangeDash === 'string' ? it.rangeDash : null;
    const roleDiff = it.role !== undefined && it.role !== aTag.role ? it.role : null;
    const refDiff = it.ref !== undefined && it.ref !== aTag.ref ? it.ref : null;
    const groupDiff = it.group !== undefined && it.group !== aTag.group ? it.group : null;
    const key = [it.anchorJ, it.side, it.lineRef, flags, ink, dash, roleDiff, refDiff, groupDiff].join('\x1f');
    const prev = insRuns.length ? insRuns[insRuns.length - 1] : null;
    if (prev && prev.key === key) {
      prev.texts.push(it.text);
    } else {
      insRuns.push({
        key,
        anchorJ: it.anchorJ,
        side: it.side,
        lineRef: it.lineRef,
        flags,
        ink,
        dash,
        roleDiff,
        refDiff,
        groupDiff,
        effRef: it.ref !== undefined ? it.ref : aTag.ref,
        texts: [it.text],
      });
    }
  }

  const insOut = [];
  for (const run of insRuns) {
    const emitSpec = (spec) => {
      insOut.push(trimTuple([
        run.anchorJ,
        run.side,
        run.lineRef,
        spec,
        run.flags,
        run.ink,
        run.dash,
        run.roleDiff,
        run.refDiff,
        run.groupDiff,
      ]));
    };
    const allSingle = run.texts.every((t) => Array.from(t).length === 1);
    if (allSingle && run.texts.length >= 3 && run.effRef) {
      const canon = getCanon(run.effRef);
      let foundOff = -1;
      for (let off = 0; off <= canon.length - run.texts.length; off++) {
        let ok = true;
        for (let k = 0; k < run.texts.length; k++) {
          if (canon[off + k] !== run.texts[k]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          foundOff = off;
          break;
        }
      }
      if (foundOff >= 0) {
        emitSpec([run.texts.length, foundOff]);
        continue;
      }
    }
    if (allSingle) {
      emitSpec(run.texts.join(''));
    } else {
      let buf = '';
      for (const t of run.texts) {
        if (Array.from(t).length === 1) {
          buf += t;
        } else {
          if (buf) {
            emitSpec(buf);
            buf = '';
          }
          emitSpec([t]);
        }
      }
      if (buf) emitSpec(buf);
    }
  }

  const tok = encodeTextTokens(slots, tags, getCanon, stats);
  const rawDiff = [];
  const boldBools = new Array(count);
  const hideList = [];
  const selfInkBools = new Array(count);
  const inkPairs = [];
  const appList = [];
  const dashList = [];

  for (let j = 0; j < count; j++) {
    const s = slots[j];
    if (s.rawText !== s.text) rawDiff.push([j, s.rawText]);
    boldBools[j] = s.bold;
    if (s.hideHatch) hideList.push(j);
    if (s.inkOwner === j) {
      selfInkBools[j] = true;
    } else {
      selfInkBools[j] = false;
      if (typeof s.inkOwner === 'number') inkPairs.push(j, s.inkOwner);
    }
    if (s.paperApparatus) appList.push(j);
    if (s.rangeDash !== undefined) dashList.push([j, s.rangeDash]);
  }

  stats.rawDiffSlots += rawDiff.length;
  stats.pages++;
  stats.totalSlots += count;
  stats.bodyRows += rowsOut.length;
  stats.auxLines += auxOut.length;

  const pageObj = {
    v: 'LINE11',
    n,
    count,
    sig,
    code,
    gutter,
    tok,
    rows: rowsOut,
  };
  if (rfDiff.length) pageObj.rfDiff = rfDiff;
  if (rawDiff.length) pageObj.rawDiff = rawDiff;
  const boldRle = encodeBoolRle(boldBools);
  if (boldRle.length) pageObj.bold = boldRle;
  if (hideList.length) pageObj.hide = encodeIdxList(hideList);
  const selfInkRle = encodeBoolRle(selfInkBools);
  if (selfInkRle.length) pageObj.selfInk = selfInkRle;
  if (inkPairs.length) pageObj.ink = inkPairs;
  if (appList.length) pageObj.app = encodeIdxList(appList);
  if (dashList.length) pageObj.dash = dashList;
  if (auxOut.length) pageObj.aux = auxOut;
  if (chaptersOut.length) pageObj.chapters = chaptersOut;
  if (attachOut.length) pageObj.attach = attachOut;
  if (insOut.length) pageObj.ins = insOut;

  const check = LineLayout.decode(pageObj, S, tags);
  if (check[3].length !== count || check.line11.rows.rows.length !== rowsOut.length) {
    throw new Error('Compile verification failed on page ' + n);
  }
  return pageObj;
}

function main() {
  if (process.argv.length < 5) {
    throw new Error('Usage: node tools/compile-line-layout.cjs <oldRepo> <labModulePath> <outDir>');
  }
  const repoDir = path.resolve(process.argv[2]);
  const labPath = path.resolve(process.argv[3]);
  const outDir = path.resolve(process.argv[4]);
  if (outDir === repoDir) {
    throw new Error('Output directory must be distinct from old repo directory');
  }

  const outPagesDir = path.join(outDir, 'paper-pages');
  fs.mkdirSync(outPagesDir, { recursive: true });

  const { d, S, capturePage } = require(labPath).createCollectorEnv(repoDir);
  const packEntries = Object.entries(d.packs).sort((a, b) => Number(a[0]) - Number(b[0]));
  const loadedPacks = [];

  for (const [k, name] of packEntries) {
    const srcPath = path.join(repoDir, 'paper-pages', name);
    const src = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
    d.installPack(k, src);
    loadedPacks.push([k, name, src]);
  }

  const stats = {
    version: 'LINE11',
    packs: loadedPacks.length,
    pages: 0,
    nullSlotsInPacks: 0,
    totalSlots: 0,
    bodyRows: 0,
    auxLines: 0,
    chapterObjects: 0,
    attachedPunct: 0,
    insertedPre: 0,
    insertedPost: 0,
    discoveredInsertLines: 0,
    canonSlicedChars: 0,
    literalChars: 0,
    rawDiffSlots: 0,
    nonBmpSlots: 0,
    roleCounts: {},
    unrowedByRole: {},
    unknownRoles: {},
    unknownCharCategories: 0,
    linkNotOkPages: [],
    bytesTotal: 0,
  };

  for (const [, name, src] of loadedPacks) {
    const outPack = {};
    for (const [spreadKey, pair] of Object.entries(src)) {
      if (!Array.isArray(pair)) {
        outPack[spreadKey] = pair;
        continue;
      }
      outPack[spreadKey] = pair.map((slot) => {
        if (slot === null || slot === undefined) {
          stats.nullSlotsInPacks++;
          return null;
        }
        const n = slot[0];
        const cap = capturePage(n);
        const tags = d.tags(n);
        return compilePage(cap, tags, S, stats);
      });
    }
    const json = JSON.stringify(outPack);
    stats.bytesTotal += Buffer.byteLength(json, 'utf8');
    fs.writeFileSync(path.join(outPagesDir, name), json, 'utf8');
  }

  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(stats, null, 2), 'utf8');
  process.stdout.write(JSON.stringify({ ok: true, pages: stats.pages, bodyRows: stats.bodyRows, totalSlots: stats.totalSlots, bytesTotal: stats.bytesTotal }) + '\n');
}

if (require.main === module) {
  main();
}
