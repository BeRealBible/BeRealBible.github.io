'use strict';
// Run with node test-v25-pair-marks.cjs [--all] from either reader tree.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const layout = require('./v25/line-layout.js');
const content = require('./v25/scripture.js').createContent(require('./data/bible-source.js'));
const sandbox = {atob};
sandbox.window = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'v25-original-data.js'), 'utf8'), sandbox);
const index = sandbox.V25OriginalData;
const load = file => JSON.parse(fs.readFileSync(path.join(__dirname, 'paper-pages', file), 'utf8'));
const classify = (text, role = 'body') => layout.classifyToken(text, role, false, false);

// A single physical slot can hold several punctuation classes. Its text, source
// index and owner must stay intact even though it advances less than two Han.
const page = load(index.packs[Math.floor(1169 / 32)])[1168][1];
const tags = index.tags(page.n);
const {words} = layout.decode(page, content, tags).line11;
const pair = words[49];
assert.equal(words[48].text, '名');
assert.equal(pair.text, '），');
assert.equal(tags[49].role, 'other');
assert.equal(pair.inkOwner, 48);
assert.equal(tags[pair.inkOwner].ref, '3:15');
assert.equal(words[50].text, '16');
assert.equal(words.length, tags.length);
assert(Math.abs(layout.BODY_EM * 704 / 2442 - 11.8) < 1e-8);
assert(pair.box[2] < 1.6 * layout.BODY_EM, 'EPH 3:15 mixed mark allocated ' + pair.box[2] + ' instead of a compact slot');

for (const role of ['body', 'other']) {
  for (const text of ['），', '。”', '！”', '“？', '。）', '；》', '】、', '：（', '。”）']) {
    const parts = Array.from(text, c => classify(c, role));
    const mixed = classify(text, role);
    assert(Math.abs(mixed.weight - parts.reduce((n, p) => n + p.weight, 0)) < 1e-9, text);
    assert.equal(mixed.hScale, parts[0].hScale);
    assert(mixed.visible && mixed.knownCat);
  }
}
for (const [text, weight] of [['，', .46], ['）', .5], ['？！', .92], ['”）', 1], ['……', 1.9], ['——', 1.9], ['名，', 2]]) {
  assert.equal(classify(text).weight, weight, text);
}
assert.equal(classify('16', 'verse').weight, .82);
assert.equal(layout.classifyToken('），', 'other', true).visible, false);
assert.equal(layout.classifyToken('），', 'other', false, true).weight, 1.9);

if (process.argv.includes('--all')) {
  let pages = 0, count = 0, owned = 0, widest = 0;
  for (const file of Object.values(index.packs)) {
    for (const spread of Object.values(load(file))) for (const p of spread) {
      if (!p) continue;
      pages++;
      const t = index.tags(p.n);
      const data = layout.decode(p, content, t).line11;
      for (const [i, w] of data.words.entries()) {
        if (w.hideHatch || w.text !== '），') continue;
        count++;
        if (Number.isInteger(w.inkOwner)) {
          assert(t[w.inkOwner]?.ref, 'Missing verse for owned mark on page ' + p.n);
          owned++;
        }
        assert(w.box[2] > 0 && w.box[2] < 1.6 * layout.BODY_EM, p.n + ':' + i + ' width ' + w.box[2]);
        widest = Math.max(widest, w.box[2]);
      }
    }
  }
  assert.deepEqual([pages, count, owned], [1233, 120, 105]);
  console.log(JSON.stringify({pages, count, owned, widest}));
}
console.log(JSON.stringify({ref: 'EPH.3:15', slot: 49, inkOwner: pair.inkOwner, text: pair.text, width: pair.box[2]}));
