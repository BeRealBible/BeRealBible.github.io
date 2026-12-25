'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const LineLayout = require(path.join(__dirname, 'v25', 'line-layout.js'));

const KNOWN_ROLES = new Set(['body', 'heading', 'verse', 'chapter', 'other']);
const FORBIDDEN_KEYS = new Set([
  'x', 'y', 'w', 'h', 'width', 'height', 'box', 'boxes', 'coords', 'xy',
  'dx', 'dy', 'dw', 'widths', 'charWidths', 'glyph', 'glyphs', 'bitmap',
  'svg', 'path', 'segments', 'endpoints',
]);
const LONE_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const S_480 = 704 / 2442;
const OX_480 = (480 - 1578 * S_480) / 2;

function hasNonBmp(str) {
  for (const ch of Array.from(String(str || ''))) {
    if (ch.codePointAt(0) > 0xffff) return true;
  }
  return false;
}

function getMapEntries(m) {
  if (!m) return [];
  if (m instanceof Map) return Array.from(m.entries()).filter(([, v]) => Array.isArray(v) && v.length > 0);
  if (typeof m === 'object') return Object.entries(m).map(([k, v]) => [Number(k), v]).filter(([, v]) => Array.isArray(v) && v.length > 0);
  return [];
}

function snapshotRepo(repoDir) {
  const names = fs.readdirSync(repoDir).sort();
  const pagesDir = path.join(repoDir, 'paper-pages');
  const packStats = fs.readdirSync(pagesDir).sort().map((f) => {
    const st = fs.statSync(path.join(pagesDir, f));
    return f + ':' + st.size + ':' + st.mtimeMs;
  });
  return JSON.stringify({ names, packStats });
}

function inspectNoCoordContract(node, stats) {
  if (node === null || node === undefined) return;
  if (typeof node === 'number') {
    stats.persistedNumbers++;
    return;
  }
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) inspectNoCoordContract(node[i], stats);
    return;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      assert(!FORBIDDEN_KEYS.has(k), 'Forbidden coordinate key found in JSON: ' + k);
      inspectNoCoordContract(v, stats);
    }
  }
}

function verifyPageSchemaContract(page, tags, origBodyRowCount, stats) {
  assert.strictEqual(page.v, 'LINE11');
  assert.strictEqual(page.rows.length, origBodyRowCount, 'Persisted body row count mismatch');
  inspectNoCoordContract(page, stats);

  for (const r of page.rows) {
    assert(r.length === 7 || r.length === 8, 'Body row must have single [col,row,L,R,Y,members,anchors] geometry');
  }
  if (page.aux) {
    for (const a of page.aux) {
      assert.strictEqual(a.length, 5, 'Aux line must have single [col,L,R,Y,members] geometry');
      const memEnc = a[4];
      if (memEnc.length > 0) {
        const idxs = [];
        if (memEnc[0] === -1) {
          for (let i = 1; i < memEnc.length; i++) idxs.push(memEnc[i]);
        } else {
          for (let i = 0; i < memEnc.length; i += 2) {
            for (let k = 0; k < memEnc[i + 1]; k++) idxs.push(memEnc[i] + k);
          }
        }
        const allChapter = idxs.every((j) => tags[j] && tags[j].role === 'chapter');
        assert(!allChapter, 'Chapter numbers must not be serialized as aux lines');
      }
    }
  }
  if (page.chapters) {
    for (const ch of page.chapters) {
      assert.strictEqual(ch.length, 4, 'Chapter object must only carry [members,col,refLine,mode]');
      assert(Number.isInteger(ch[1]) && (ch[2] === null || Number.isInteger(ch[2])) && Number.isInteger(ch[3]));
    }
  }
  if (page.attach) {
    for (const at of page.attach) {
      assert.strictEqual(at.length, 3);
      assert(Number.isInteger(at[0]) && Number.isInteger(at[1]) && Number.isInteger(at[2]));
    }
  }
  if (page.ins) {
    for (const ins of page.ins) {
      assert(Number.isInteger(ins[0]) && Number.isInteger(ins[1]) && Number.isInteger(ins[2]), 'Inserted items must not store coordinates');
    }
  }
}

function testWrongPackRejection(samplePage, S, sampleTags) {
  assert.throws(() => LineLayout.decode(null, S, sampleTags));
  assert.throws(() => LineLayout.decode([samplePage.n, 1578, 2442, []], S, sampleTags));
  assert.throws(() => LineLayout.decode({ ...samplePage, v: 'OLD' }, S, sampleTags));
  assert.throws(() => LineLayout.decode(samplePage, null, sampleTags));
  assert.throws(() => LineLayout.decode(samplePage, S, sampleTags.slice(0, -1)));
  if (sampleTags.length > 0) {
    const mutatedTags = sampleTags.slice();
    mutatedTags[0] = { ...mutatedTags[0], role: '__tampered__' };
    assert.throws(() => LineLayout.decode(samplePage, S, mutatedTags));
  }
  assert.throws(() => LineLayout.decode({ ...samplePage, tok: [[999999, 0]] }, S, sampleTags));
  assert.throws(() => LineLayout.decode({ ...samplePage, boxes: [] }, S, sampleTags));
}

function buildNewVmWords(words, pre, post, tags, include480XY) {
  const out = [];
  const wrap = (w, extra) => {
    const obj = {
      text: w.text,
      box: w.box,
      weight: w.bold ? 600 : 400,
      hideHatch: Boolean(w.hideHatch),
      ...extra,
    };
    if (include480XY) {
      obj.x = OX_480 + w.box[0] * S_480;
      obj.y = w.box[1] * S_480;
      obj.w = w.box[2] * S_480;
      obj.h = w.box[3] * S_480;
    }
    if (w.inkOwner !== undefined) obj.inkOwner = w.inkOwner;
    if (w.paperApparatus !== undefined) obj.paperApparatus = w.paperApparatus;
    if (w.rangeDash !== undefined) obj.rangeDash = w.rangeDash;
    return obj;
  };

  for (let j = 0; j < words.length; j++) {
    const tag = tags[j] || {};
    const preList = pre.get(j);
    if (preList) {
      for (const ins of preList) {
        const oTag = ins.inkOwner !== undefined && tags[ins.inkOwner] ? tags[ins.inkOwner] : tag;
        out.push(wrap(ins, {
          physicalInk: false,
          role: ins.role !== undefined ? ins.role : oTag.role,
          ref: ins.ref !== undefined ? ins.ref : oTag.ref,
          group: ins.group !== undefined ? ins.group : oTag.group,
        }));
      }
    }
    out.push(wrap(words[j], {
      physicalInk: true,
      index: j,
      role: tag.role,
      ref: tag.ref,
      group: tag.group,
    }));
    const postList = post.get(j);
    if (postList) {
      for (const ins of postList) {
        const oTag = ins.inkOwner !== undefined && tags[ins.inkOwner] ? tags[ins.inkOwner] : tag;
        out.push(wrap(ins, {
          physicalInk: false,
          role: ins.role !== undefined ? ins.role : oTag.role,
          ref: ins.ref !== undefined ? ins.ref : oTag.ref,
          group: ins.group !== undefined ? ins.group : oTag.group,
        }));
      }
    }
  }
  return out;
}

function main() {
  if (process.argv.length < 5) {
    throw new Error('Usage: node test-line-layout.cjs <oldRepo> <labModulePath> <outDir>');
  }
  const repoDir = path.resolve(process.argv[2]);
  const labPath = path.resolve(process.argv[3]);
  const outDir = path.resolve(process.argv[4]);

  const repoBefore = snapshotRepo(repoDir);
  const { d, S, sel, capturePage } = require(labPath).createCollectorEnv(repoDir);

  const packEntries = Object.entries(d.packs).sort((a, b) => Number(a[0]) - Number(b[0]));
  assert.strictEqual(packEntries.length, 39, 'Expected 39 registered packs');

  const pairs = [];
  for (const [k, name] of packEntries) {
    const oldSrc = JSON.parse(fs.readFileSync(path.join(repoDir, 'paper-pages', name), 'utf8'));
    const newPath = path.join(outDir, 'paper-pages', name);
    assert(fs.existsSync(newPath), 'Missing compiled pack: ' + name);
    const newSrc = JSON.parse(fs.readFileSync(newPath, 'utf8'));
    assert.deepStrictEqual(Object.keys(newSrc), Object.keys(oldSrc), 'Top-level spread keys changed in ' + name);
    d.installPack(k, oldSrc);
    pairs.push({ k, name, oldSrc, newSrc });
  }

  const stats = {
    pages: 0,
    nullSpreadSlots: 0,
    totalSlots: 0,
    bodyRows: 0,
    unitsChecked: 0,
    preEntries: 0,
    postEntries: 0,
    nonBmpWords: 0,
    persistedNumbers: 0,
    outOfBounds: 0,
    severeOcclusions: 0,
    minorOverlaps: 0,
    invisiblePunct: 0,
    unknownRoles: {},
    unrowedByRole: {},
    unknownCharCategories: 0,
  };

  let testedWrongPack = false;

  for (const { name, oldSrc, newSrc } of pairs) {
    for (const spreadKey of Object.keys(oldSrc)) {
      const oldPair = oldSrc[spreadKey];
      const newPair = newSrc[spreadKey];
      assert.strictEqual(Array.isArray(newPair), Array.isArray(oldPair));
      if (!Array.isArray(oldPair)) continue;
      assert.strictEqual(newPair.length, oldPair.length);

      for (let sideIdx = 0; sideIdx < oldPair.length; sideIdx++) {
        const oldSlot = oldPair[sideIdx];
        const newPage = newPair[sideIdx];
        if (oldSlot === null || oldSlot === undefined) {
          assert.strictEqual(newPage, null, 'Null page slot altered in ' + name);
          stats.nullSpreadSlots++;
          continue;
        }

        const n = oldSlot[0];
        assert.strictEqual(newSrc[n & ~1]?.[n & 1], newPage, 'Startup raw[n&~1]?.[n&1] lookup failed on page ' + n);

        const cap = capturePage(n);
        const tags = d.tags(n);
        const origRows = Array.isArray(cap.rows) ? cap.rows : cap.rows && Array.isArray(cap.rows.rows) ? cap.rows.rows : [];
        const origRowFor = Array.isArray(cap.rowFor) ? cap.rowFor : cap.rows && Array.isArray(cap.rows.rowFor) ? cap.rows.rowFor : [];

        verifyPageSchemaContract(newPage, tags, origRows.length, stats);
        if (!testedWrongPack && tags.length > 0) {
          testWrongPackRejection(newPage, S, tags);
          testedWrongPack = true;
        }

        const p = LineLayout.decode(newPage, S, tags);
        assert(Array.isArray(p) && p.length === 4);
        assert.strictEqual(p[0], n);
        assert.strictEqual(p[1], 1578);
        assert.strictEqual(p[2], 2442);
        assert.strictEqual(p[3].length, cap.raw.length);

        const { words, pre, post, rows } = p.line11;
        assert.strictEqual(words.length, cap.raw.length);
        assert(pre instanceof Map && post instanceof Map);

        assert.strictEqual(rows.rows.length, origRows.length);
        assert(typeof rows.gutter === 'number' && Number.isFinite(rows.gutter));
        assert.strictEqual(rows.rowFor.length, cap.raw.length);

        const origRowIdxMap = new Map();
        for (let r = 0; r < origRows.length; r++) {
          const or = origRows[r];
          const nr = rows.rows[r];
          origRowIdxMap.set(or, r);
          assert.strictEqual(nr.column, or.column);
          assert.strictEqual(nr.row, or.row);
          assert.strictEqual(nr.key, or.key);
          assert.deepStrictEqual(nr.anchors, Array.from(or.anchors));
          assert.deepStrictEqual(nr.members, Array.from(or.members));
          assert.strictEqual(nr.first, or.first);
          assert.strictEqual(nr.last, or.last);
          // The only legal additions to the measured endpoints are inline
          // members of this same row. Compare with the corrected source ink,
          // including attached titles, not the uncorrected OCR alone.
          const inline = (newPage.attach || []).filter(a => a[1] === r && a[2] === 1)
            .map(a => cap.vmWords[a[0]].box);
          const left = Math.min(or.left, ...inline.map(a => Math.round(a[0])));
          const right = Math.max(or.right, ...inline.map(a => Math.round(a[0]+a[2])));
          assert(Math.abs(nr.left-left) <= 0.05, 'Unexpected left edge: '+n+' / '+r);
          assert(Math.abs(nr.right-right) <= 0.05, 'Unexpected right edge: '+n+' / '+r);
          assert(Math.abs(nr.centerY - or.centerY) <= 0.05);
        }
        for (let j = 0; j < cap.raw.length; j++) {
          if (!origRowFor[j]) {
            assert.strictEqual(rows.rowFor[j], null);
            const role = String((tags[j] && tags[j].role) ?? 'undefined');
            stats.unrowedByRole[role] = (stats.unrowedByRole[role] || 0) + 1;
          } else {
            assert.strictEqual(rows.rowFor[j], rows.rows[origRowIdxMap.get(origRowFor[j])]);
          }
        }

        const include480XY = cap.vmWords.length > 0 && typeof cap.vmWords[0].x === 'number';
        const newVmWords = buildNewVmWords(words, new Map(), new Map(), tags, include480XY);
        assert.strictEqual(newVmWords.length, cap.vmWords.length, 'vmWords count mismatch on page ' + n);

        for (let i = 0; i < cap.vmWords.length; i++) {
          const ov = cap.vmWords[i];
          const nv = newVmWords[i];
          assert.strictEqual(nv.text, ov.text, 'Word text mismatch on page ' + n + ' idx ' + i);
          assert.strictEqual(nv.box[4], ov.text);
          assert.strictEqual(nv.weight === 600, ov.weight === 600, 'Bold mismatch on page ' + n);
          assert.strictEqual(Boolean(nv.hideHatch), Boolean(ov.hideHatch), 'hideHatch mismatch on page ' + n);
          assert.strictEqual(nv.inkOwner, ov.inkOwner, 'inkOwner mismatch on page ' + n);
          assert.strictEqual(Boolean(nv.paperApparatus), Boolean(ov.paperApparatus), 'paperApparatus mismatch on page ' + n);
          assert.strictEqual(nv.rangeDash, ov.rangeDash, 'rangeDash mismatch on page ' + n);
          if (!LONE_SURROGATE_RE.test(ov.text)) {
            assert(!LONE_SURROGATE_RE.test(nv.text), 'Corrupted UTF-16 surrogate on page ' + n);
          }
          if (hasNonBmp(nv.text)) stats.nonBmpWords++;
        }

        const capPreEntries = getMapEntries(cap.pre);
        const capPostEntries = getMapEntries(cap.post);
        assert.strictEqual(pre.size, capPreEntries.length, 'pre key count mismatch on page ' + n);
        assert.strictEqual(post.size, capPostEntries.length, 'post key count mismatch on page ' + n);
        for (const [aj, list] of capPreEntries) {
          const got = pre.get(Number(aj));
          assert(got && got.length === list.length);
          for (let k = 0; k < got.length; k++) {
            assert(!('index' in got[k]), 'Inserted pre item must not carry original slot index');
            assert.strictEqual(got[k].text, String(list[k].text));
          }
          stats.preEntries += got.length;
        }
        for (const [aj, list] of capPostEntries) {
          const got = post.get(Number(aj));
          assert(got && got.length === list.length);
          for (let k = 0; k < got.length; k++) {
            assert(!('index' in got[k]), 'Inserted post item must not carry original slot index');
            assert.strictEqual(got[k].text, String(list[k].text));
          }
          stats.postEntries += got.length;
        }

        const visibleBoxes = [];
        const checkBoxBounds = (b, text, hide, role) => {
          const [x, y, w, h] = b;
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) ||
              w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > 1578 || y + h > 2442) {
            stats.outOfBounds++;
          }
          const cat = LineLayout.classifyToken(text, role, hide, undefined);
          if (!cat.knownCat) stats.unknownCharCategories++;
          const trimmed = String(text || '').trim();
          if (!hide && trimmed.length > 0) {
            if (/^[\p{P}\p{S}]+$/u.test(trimmed) && (w < 2.5 || h < 5)) stats.invisiblePunct++;
            visibleBoxes.push(b);
          }
        };

        for (let j = 0; j < words.length; j++) {
          const w = words[j];
          const r = p[3][j];
          assert.strictEqual(r[4], cap.raw[j][4], 'Uncorrected raw text mismatch on page ' + n);
          assert.strictEqual(w.box[0], r[0]);
          assert.strictEqual(w.box[1], r[1]);
          assert.strictEqual(w.box[2], r[2]);
          assert.strictEqual(w.box[3], r[3]);
          assert(!('index' in w) && !('role' in w), 'words[j] must leave index/role/ref/group to caller');
          const role = String((tags[j] && tags[j].role) ?? 'undefined');
          if (!KNOWN_ROLES.has(role)) stats.unknownRoles[role] = (stats.unknownRoles[role] || 0) + 1;
          checkBoxBounds(w.box, w.text, w.hideHatch, role);
        }
        for (const list of pre.values()) {
          for (const ins of list) checkBoxBounds(ins.box, ins.text, ins.hideHatch, ins.role);
        }
        for (const list of post.values()) {
          for (const ins of list) checkBoxBounds(ins.box, ins.text, ins.hideHatch, ins.role);
        }

        visibleBoxes.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        for (let i = 0; i < visibleBoxes.length; i++) {
          const A = visibleBoxes[i];
          const aBot = A[1] + A[3];
          const aArea = A[2] * A[3];
          for (let m = i + 1; m < visibleBoxes.length; m++) {
            const B = visibleBoxes[m];
            if (B[1] >= aBot) break;
            const ix = Math.min(A[0] + A[2], B[0] + B[2]) - Math.max(A[0], B[0]);
            if (ix <= 0) continue;
            const iy = Math.min(aBot, B[1] + B[3]) - Math.max(A[1], B[1]);
            if (iy <= 0) continue;
            const ratio = (ix * iy) / Math.min(aArea, B[2] * B[3]);
            if (ratio > 0.15) stats.severeOcclusions++;
            else if (ratio > 0.01) stats.minorOverlaps++;
          }
        }

        const origUnits = sel.indexFace(cap.vmPage, cap.vmWords).units;
        const newUnits = sel.indexFace(cap.vmPage, newVmWords).units;
        assert.strictEqual(newUnits.length, origUnits.length, 'Unit count mismatch on page ' + n);
        for (let u = 0; u < origUnits.length; u++) {
          assert.strictEqual(newUnits[u].id, origUnits[u].id, 'Unit id mismatch on page ' + n);
          assert.strictEqual(newUnits[u].group, origUnits[u].group, 'Unit group mismatch on page ' + n);
          assert.strictEqual(newUnits[u].text, origUnits[u].text, 'Unit text mismatch on page ' + n);
        }

        stats.unitsChecked += origUnits.length;
        stats.pages++;
        stats.totalSlots += cap.raw.length;
        stats.bodyRows += origRows.length;
      }
    }
  }

  assert(testedWrongPack, 'Wrong pack rejection test did not execute');
  assert.strictEqual(stats.pages, 1233, 'Expected 1233 physical pages');
  assert.strictEqual(stats.bodyRows, 79229, 'Expected 79229 body rows');
  assert.strictEqual(stats.totalSlots, 1134776, 'Expected 1134776 total slots');
  assert(stats.persistedNumbers < stats.totalSlots, 'Persisted numeric count too large for line-only geometry');
  assert.strictEqual(stats.outOfBounds, 0, 'Found out-of-page boxes: ' + stats.outOfBounds);
  assert.strictEqual(stats.severeOcclusions, 0, 'Found severe box occlusions: ' + stats.severeOcclusions);
  assert.strictEqual(stats.invisiblePunct, 0, 'Found invisible punctuation boxes: ' + stats.invisiblePunct);
  assert.strictEqual(snapshotRepo(repoDir), repoBefore, 'Old repo directory was modified during test');

  process.stdout.write(JSON.stringify({ ok: true, ...stats }, null, 2) + '\n');
}

if (require.main === module) {
  main();
}
