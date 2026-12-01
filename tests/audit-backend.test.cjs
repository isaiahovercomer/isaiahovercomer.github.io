const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const crypto = require('node:crypto');
function backend() {
  const cache = new Map(), rows = [];
  const ctx = { Date, JSON, String, Number, Error,
    Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, computeDigest: (_, s) => [...crypto.createHash('sha256').update(s).digest()] },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k), put: (k,v) => cache.set(k,v), remove: k => cache.delete(k) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => k === 'ADMIN_PASSWORD' ? 'a-strong-password' : 'sheet' }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => ({ appendRow: r => rows.push(r), getLastRow: () => rows.length + 1, getRange: () => ({ getDisplayValues: () => rows }) }) }) },
  };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync('backend/toolbox-script/Code.gs', 'utf8'), ctx);
  return {ctx, rows};
}
test('submission retry keeps one row and status confirms it', () => {
  const {ctx, rows} = backend();
  const body = {requestId:'11111111-1111-4111-8111-111111111111', name:'測試', url:'https://example.org/', client:'abcdef0123456789'};
  assert.equal(ctx.submit_(body).ok, true);
  assert.equal(ctx.submit_(body).ok, true);
  assert.equal(rows.length, 1);
  assert.equal(ctx.submissionStatus_(body.requestId).ok, true);
});
test('failed logins from one browser do not lock another', () => {
  const {ctx} = backend();
  for (let i=0; i<8; i++) ctx.adminLogin('wrong', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert.equal(ctx.adminLogin('a-strong-password', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb').ok, true);
});
