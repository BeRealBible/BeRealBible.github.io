'use strict';
// Run from the V25 web checkout. Only the local SQL file and a fresh in-memory
// PGlite instance are used. No browser storage, tokens, or network requests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {PGlite} = require(process.env.PGLITE_MODULE ||
  '@electric-sql/pglite');
const migration = 'supabase/migrations/20261123000100_v25_account.sql';
const mem = 'memory-v1', paper = 'physical-821d';
const trail = 'paper-bible-v25-trails-v1:';
const bookmark = id => trail + 'memory:' + id + ':' + mem;
const pin = id => trail + 'memory:pin:' + id + ':' + mem;
const first = 'GEN.1:1–2'; // U+2013, not a hyphen.
const shared = bookmark(first), flag = pin(first);
const webOnly = bookmark('PSA.23:1'), appOnly = bookmark('JHN.3:16–17');
const A = 'aaaa1234-0000-4000-8000-000000000001';
const B = 'bbbb1234-0000-4000-8000-000000000002';
const paperState = {['paper-bible-position-v1:' + paper]:'1', [trail + paper]:'ordinary'};
async function main() {
  assert.equal(first.codePointAt(7), 0x2013);
  const sql = fs.readFileSync(migration, 'utf8');
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create schema auth;" +
      "create table auth.users(id uuid primary key); grant usage on schema auth to anon, authenticated;" +
      "create function auth.uid() returns uuid language sql stable as $$" +
      "select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid$$;");
    await db.query('insert into auth.users(id) values ($1),($2)', [A,B]);
    await db.exec(sql);
    async function login(id) {
      await db.exec('reset role; set role ' + (id === null ? 'anon' : 'authenticated'));
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id || '']);
    }
    async function rpc(edition, changes = {}, imports = {}) {
      const r = await db.query('select public.paper_v25_sync(edition_key => $1::text, changes => $2::jsonb, guest_import => $3::jsonb) as state',
        [edition, JSON.stringify(changes), JSON.stringify(imports)]);
      return r.rows[0].state;
    }
    const deck = (changes, imports) => rpc(mem, changes, imports);
    const denied = promise => assert.rejects(promise, {code:'42501'});
    const invalid = promise => assert.rejects(promise, {code:'22023'});
    await login(null);
    await denied(deck());
    await denied(deck({}, {[shared]:'1'}));
    await denied(db.query('select * from public.paper_v25_profiles'));
    await login('');
    await denied(deck());
    await login(A);
    assert.deepEqual(await rpc(paper, paperState), paperState);
    assert.deepEqual(await deck(), {});
    // The payloads are *old account-scoped local cards*, not the guest deck.
    // Both were prepared before either device made its first sync request.
    const web = {[shared]:'100', [webOnly]:'101'};
    const app = {[shared]:'200', [appOnly]:'201', [flag]:'1'};
    const merged = {...app, ...web};
    assert.deepEqual(await deck({}, web), web);
    assert.deepEqual(await deck({}, app), merged);
    assert.deepEqual(await deck({}, web), merged);
    assert.deepEqual(await deck({}, app), merged);
    assert.deepEqual(await deck(), merged);
    assert.equal(Object.keys(merged).length, 4);
    const unpinned = {...merged, [flag]:'0'};
    assert.deepEqual(await deck({[flag]:'0'}), unpinned);
    assert.deepEqual(await deck({}, app), unpinned);
    const deleted = {...unpinned, [shared]:'0'};
    assert.deepEqual(await deck({[shared]:'0',[flag]:'0'}), deleted);
    assert.deepEqual(await deck({}, web), deleted);
    assert.deepEqual(await deck({}, app), deleted);
    // A delayed pin affects only that pin, never the deleted membership.
    assert.deepEqual(await deck({[flag]:'1'}), {...deleted, [flag]:'1'});
    assert.deepEqual(await deck({[flag]:'0'}), deleted);
    await invalid(rpc(paper, {[shared]:'misrouted'}));
    await invalid(deck({}, paperState));
    await invalid(deck({[shared]:false}));
    await invalid(deck({'paper:v25:memory:1:guest':'invalid'}));
    assert.deepEqual(await rpc(paper), paperState);
    assert.deepEqual(await deck(), deleted);
    await login(B);
    assert.deepEqual(await deck(), {});
    assert.deepEqual(await rpc(paper), {});
    assert.deepEqual((await db.query('select * from public.paper_v25_profiles')).rows, []);
    assert.equal((await db.query("update public.paper_v25_profiles set state = '{}' where user_id=$1", [A])).affectedRows, 0);
    await denied(db.query('insert into public.paper_v25_profiles(user_id,edition) values ($1,$2)',[A,'forged']));
    // Reverse the two imports on a second account to confirm first value wins.
    assert.deepEqual(await deck({}, app), app);
    assert.deepEqual(await deck({}, web), {...web,...app});
    const nestedPin = trail + 'memory:pin:' + first + ':' + mem;
    assert.deepEqual(await deck({[nestedPin]:'0'}), {...web,...app,[nestedPin]:'0'});
    assert.deepEqual(await rpc(paper), {});
    await login(A);
    assert.deepEqual(await deck(), deleted);
    assert.deepEqual(await rpc(paper), paperState);
    // Explicit changes, unlike import, can intentionally recreate a card.
    assert.deepEqual(await deck({[shared]:'300'}, app), {...deleted,[shared]:'300'});
    assert.deepEqual(await rpc(paper), paperState);
    console.log('PASS: real v25_account.sql in PGlite; memory-v1, U+2013, per-card first-import union in both orders, independent pins, stale import vs tombstone, explicit re-add, auth/RLS and reading edition isolation.');
  } finally { await db.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });