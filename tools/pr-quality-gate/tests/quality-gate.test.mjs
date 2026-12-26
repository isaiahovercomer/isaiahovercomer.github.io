import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const suite = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scripts = join(suite, 'scripts');
const installer = join(suite, 'install-quality-gate.sh');

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'quality-gate-'));
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 'test@example.org');
  git('config', 'user.name', 'Test');
  return {
    dir, git,
    put(p, s) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), s); },
    commit() { git('add', '-A', '-f', '.'); git('commit', '-qm', 'fixture'); },
    close() { rmSync(dir, { recursive: true, force: true }); },
  };
}
function run(script, dir, ...args) {
  return spawnSync(process.execPath, [join(scripts, script), '--root', dir, ...args], { encoding: 'utf8', env: { ...process.env, QG_BASE_SHA: '' } });
}
function out(r) { return r.stdout + r.stderr; }
const GOOD_HEADERS = "/*\n  Content-Security-Policy: default-src 'self'; object-src 'none'; frame-ancestors 'self'\n  X-Frame-Options: SAMEORIGIN\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n";

test('誤傳檔案：乾淨 repo 通過', () => {
  const f = fixture();
  try {
    f.put('index.html', '<p>ok</p>'); f.put('.env.example', 'KEY='); f.commit();
    const r = run('check-forbidden-files.mjs', f.dir);
    assert.equal(r.status, 0, out(r));
  } finally { f.close(); }
});

test('誤傳檔案：阻擋 .env、.wrangler、金鑰', () => {
  for (const bad of ['.env', '.env.production', '.wrangler/state/v3/d1.bin', 'certs/server.pem', 'private.key', 'id_rsa']) {
    const f = fixture();
    try {
      f.put('ok.txt', 'ok'); f.put(bad, 'x'); f.commit();
      const r = run('check-forbidden-files.mjs', f.dir);
      assert.equal(r.status, 1, bad + '\n' + out(r));
      assert.ok(out(r).includes(bad), out(r));
    } finally { f.close(); }
  }
});

test('誤傳檔案：大型媒體檔阻擋，白名單放行', () => {
  const f = fixture();
  try {
    f.put('ok.txt', 'ok'); f.commit();
    const base = f.git('rev-parse', 'HEAD').stdout.trim();
    f.put('media/big.mp4', Buffer.alloc(6 * 1024 * 1024)); f.commit();
    // PR 新增的大型媒體檔會被阻擋
    let r = run('check-forbidden-files.mjs', f.dir, '--base', base);
    assert.equal(r.status, 1, out(r));
    // 沒有 PR 基準時只提醒
    r = run('check-forbidden-files.mjs', f.dir);
    assert.equal(r.status, 0, out(r));
    // 既有的大型媒體檔不會擋住之後無關的 PR
    const base2 = f.git('rev-parse', 'HEAD').stdout.trim();
    f.put('ok2.txt', 'ok'); f.commit();
    r = run('check-forbidden-files.mjs', f.dir, '--base', base2);
    assert.equal(r.status, 0, out(r));
    assert.match(out(r), /big\.mp4/);
    f.put('.pr-quality-gate.json', JSON.stringify({ forbidden: { allowPaths: ['media/big.mp4'] } }));
    assert.equal(run('check-forbidden-files.mjs', f.dir, '--base', base).status, 0);
    f.put('.pr-quality-gate.json', JSON.stringify({ forbidden: { mediaMaxBytes: 10 * 1024 * 1024 } }));
    assert.equal(run('check-forbidden-files.mjs', f.dir, '--base', base).status, 0);
  } finally { f.close(); }
});

test('書房用字：正確用字通過', () => {
  const f = fixture();
  try {
    f.put('a.md', '我們在這裏，藉著禱告，知道甚麼是對的。\n'); f.commit();
    const r = run('check-tw-bookroom.mjs', f.dir, '--all');
    assert.equal(r.status, 0, out(r));
  } finally { f.close(); }
});

test('書房用字：三種誤用都會被抓出並附行號', () => {
  const f = fixture();
  try {
    f.put('a.md', '第一行\n這裏不對：裡\n');
    f.put('b.html', '<p>藉着</p>');
    f.put('c.txt', '什麼');
    f.commit();
    const r = run('check-tw-bookroom.mjs', f.dir, '--all');
    assert.equal(r.status, 1, out(r));
    assert.match(out(r), /a\.md:2:/);
    assert.match(out(r), /b\.html:1:/);
    assert.match(out(r), /c\.txt:1:/);
  } finally { f.close(); }
});

test('書房用字：略過程式碼、註解與程式檔', () => {
  const f = fixture();
  try {
    f.put('a.md', '\`裡\`\n\n\`\`\`js\nconst a = "裡";\n\`\`\`\n');
    f.put('b.html', '<!-- 裡 --><script>var x = "什麼";<\/script><style>.裡{}</style><p>裏</p>');
    f.put('app.js', 'const s = "裡什麼";');
    f.commit();
    const r = run('check-tw-bookroom.mjs', f.dir, '--all');
    assert.equal(r.status, 0, out(r));
  } finally { f.close(); }
});

test('書房用字：白名單路徑、詞與行內豁免', () => {
  const f = fixture();
  try {
    f.put('docs/quote.md', '裡');
    f.put('x.md', '專有名詞裡山\n這行豁免 裡 bookroom-ignore\n');
    f.commit();
    let r = run('check-tw-bookroom.mjs', f.dir, '--all');
    assert.equal(r.status, 1, out(r));
    f.put('.pr-quality-gate.json', JSON.stringify({ bookroom: { allowPaths: ['docs/**'], allowWords: ['裡山'] } }));
    r = run('check-tw-bookroom.mjs', f.dir, '--all');
    assert.equal(r.status, 0, out(r));
  } finally { f.close(); }
});

test('書房用字：規則可改為警告，也可只看指定檔案', () => {
  const f = fixture();
  try {
    f.put('a.md', '裡'); f.put('b.md', '正確'); f.commit();
    f.put('.pr-quality-gate.json', JSON.stringify({ bookroom: { rules: [{ id: 'li', from: '裡', to: '裏', severity: 'warning' }] } }));
    let r = run('check-tw-bookroom.mjs', f.dir, '--all');
    assert.equal(r.status, 0, out(r));
    assert.match(out(r), /警告/);
    r = run('check-tw-bookroom.mjs', f.dir, '--files', 'b.md');
    assert.equal(r.status, 0, out(r));
  } finally { f.close(); }
});

test('書房用字：PR 模式只檢查變更檔', () => {
  const f = fixture();
  try {
    f.put('old.md', '裡'); f.commit();
    const base = f.git('rev-parse', 'HEAD').stdout.trim();
    f.put('new.md', '裏'); f.commit();
    let r = run('check-tw-bookroom.mjs', f.dir, '--base', base);
    assert.equal(r.status, 0, out(r));
    f.put('new.md', '裡'); f.commit();
    r = run('check-tw-bookroom.mjs', f.dir, '--base', base);
    assert.equal(r.status, 1, out(r));
  } finally { f.close(); }
});

test('安全標頭：完整設定通過（含 public/_headers）', () => {
  const f = fixture();
  try {
    f.put('public/_headers', GOOD_HEADERS); f.commit();
    const r = run('check-headers-csp.mjs', f.dir);
    assert.equal(r.status, 0, out(r));
    assert.equal(/缺少/.test(out(r)), false, out(r));
  } finally { f.close(); }
});

test('安全標頭：缺少 CSP 會阻擋', () => {
  const f = fixture();
  try {
    f.put('_headers', '/\*\n  X-Frame-Options: DENY\n'.replace('/\\*', '/*')); f.commit();
    const r = run('check-headers-csp.mjs', f.dir);
    assert.equal(r.status, 1, out(r));
    assert.match(out(r), /Content-Security-Policy/);
  } finally { f.close(); }
});

test('安全標頭：缺少其他標頭預設為警告', () => {
  const f = fixture();
  try {
    f.put('web/_headers', "/*\n  Content-Security-Policy: default-src 'self'; object-src 'none'\n"); f.commit();
    let r = run('check-headers-csp.mjs', f.dir);
    assert.equal(r.status, 0, out(r));
    assert.match(out(r), /Referrer-Policy/);
    f.put('.pr-quality-gate.json', JSON.stringify({ headers: { required: { 'Referrer-Policy': 'error' } } }));
    r = run('check-headers-csp.mjs', f.dir);
    assert.equal(r.status, 1, out(r));
  } finally { f.close(); }
});

test('安全標頭：危險設定會阻擋', () => {
  const cases = [
    "/*\n  Content-Security-Policy: default-src 'self' 'unsafe-eval'\n",
    "/*\n  Content-Security-Policy: script-src *\n",
    "/*\n  Content-Security-Policy: default-src 'self'\n  X-Frame-Options: ALLOWALL\n",
    "/*\n  Content-Security-Policy: default-src 'self'\n  Access-Control-Allow-Origin: *\n  Access-Control-Allow-Credentials: true\n",
  ];
  for (const c of cases) {
    const f = fixture();
    try {
      f.put('_headers', c); f.commit();
      const r = run('check-headers-csp.mjs', f.dir);
      assert.equal(r.status, 1, c + '\n' + out(r));
    } finally { f.close(); }
  }
});

test('安全標頭：沒有 _headers 時警告並跳過，可設定為阻擋', () => {
  const f = fixture();
  try {
    f.put('index.html', '<p>x</p>'); f.commit();
    let r = run('check-headers-csp.mjs', f.dir);
    assert.equal(r.status, 0, out(r));
    f.put('.pr-quality-gate.json', JSON.stringify({ headers: { missingFile: 'error' } }));
    r = run('check-headers-csp.mjs', f.dir);
    assert.equal(r.status, 1, out(r));
  } finally { f.close(); }
});

test('資源預算：小檔通過', () => {
  const f = fixture();
  try {
    f.put('app.js', 'x'.repeat(1000)); f.commit();
    const r = run('check-asset-budget.mjs', f.dir);
    assert.equal(r.status, 0, out(r));
    assert.equal(/超過預算/.test(out(r)), false, out(r));
  } finally { f.close(); }
});

test('資源預算：超標預設警告，可改為阻擋或排除', () => {
  const f = fixture();
  try {
    f.put('big.js', 'x'.repeat(310000)); f.put('vendor/huge.css', 'x'.repeat(200000)); f.commit();
    let r = run('check-asset-budget.mjs', f.dir);
    assert.equal(r.status, 0, out(r));
    assert.match(out(r), /big\.js/);
    f.put('.pr-quality-gate.json', JSON.stringify({ assets: { severity: 'error' } }));
    assert.equal(run('check-asset-budget.mjs', f.dir).status, 1);
    f.put('.pr-quality-gate.json', JSON.stringify({ assets: { severity: 'error', ignorePaths: ['vendor/**'], budgets: { '.js': 400000 } } }));
    r = run('check-asset-budget.mjs', f.dir);
    assert.equal(r.status, 0, out(r));
  } finally { f.close(); }
});

const VP = '<meta name="viewport" content="width=device-width, initial-scale=1">';
test('手機檢查：正常頁面通過或無瀏覽器時跳過', () => {
  const f = fixture();
  try {
    f.put('index.html', '<!doctype html><html><head>' + VP + '</head><body><p>正常</p></body></html>'); f.commit();
    const r = run('check-mobile-390.mjs', f.dir);
    assert.equal(r.status, 0, out(r));
  } finally { f.close(); }
});

test('手機檢查：有 Playwright 時抓出橫向捲動', () => {
  const f = fixture();
  try {
    f.put('index.html', '<!doctype html><html><head>' + VP + '</head><body><div style="width:900px">過寬</div></body></html>'); f.commit();
    const r = run('check-mobile-390.mjs', f.dir);
    if (/跳過/.test(out(r))) assert.equal(r.status, 0, out(r));
    else { assert.equal(r.status, 1, out(r)); assert.match(out(r), /橫向捲動/); }
  } finally { f.close(); }
});

function install(target, ...args) { return spawnSync('bash', [installer, '--target', target, ...args], { encoding: 'utf8' }); }
function listAll(dir, prefix = '') {
  const res = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git') continue;
    if (e.isDirectory()) res.push(...listAll(join(dir, e.name), prefix + e.name + '/'));
    else res.push(prefix + e.name);
  }
  return res.sort();
}

test('導入腳本：--dry-run 不寫入任何檔案', () => {
  const f = fixture();
  try {
    f.put('README.md', 'x'); f.commit();
    const before = listAll(f.dir);
    const r = install(f.dir, '--dry-run');
    assert.equal(r.status, 0, out(r));
    assert.deepEqual(listAll(f.dir), before);
    assert.match(out(r), /pr-quality-gate\.yml/);
  } finally { f.close(); }
});

test('導入腳本：實際安裝並可重複執行', () => {
  const f = fixture();
  try {
    let r = install(f.dir);
    assert.equal(r.status, 0, out(r));
    for (const p of ['.github/workflows/pr-quality-gate.yml', 'tools/pr-quality-gate/scripts/lib.mjs', 'tools/pr-quality-gate/scripts/check-tw-bookroom.mjs', 'tools/pr-quality-gate/scripts/check-mobile-390.mjs', '.pr-quality-gate.json']) {
      assert.ok(existsSync(join(f.dir, p)), p);
    }
    JSON.parse(readFileSync(join(f.dir, '.pr-quality-gate.json'), 'utf8'));
    r = install(f.dir);
    assert.equal(r.status, 0, out(r));
  } finally { f.close(); }
});

test('導入腳本：不覆蓋自訂檔案，--force 才覆蓋', () => {
  const f = fixture();
  try {
    assert.equal(install(f.dir).status, 0);
    const dest = join(f.dir, 'tools/pr-quality-gate/scripts/lib.mjs');
    writeFileSync(dest, 'custom');
    let r = install(f.dir);
    assert.equal(r.status, 3, out(r));
    assert.equal(readFileSync(dest, 'utf8'), 'custom');
    assert.ok(existsSync(dest + '.new'));
    install(f.dir, '--dry-run');
    assert.equal(readFileSync(dest, 'utf8'), 'custom');
    r = install(f.dir, '--force');
    assert.equal(r.status, 0, out(r));
    assert.notEqual(readFileSync(dest, 'utf8'), 'custom');
  } finally { f.close(); }
});

test('導入腳本：目標不存在或未指定時失敗', () => {
  assert.notEqual(install('/tmp/quality-gate-does-not-exist-' + Date.now()).status, 0);
  assert.notEqual(spawnSync('bash', [installer], { encoding: 'utf8' }).status, 0);
});

test('workflow 範本包含必要步驟', () => {
  const y = readFileSync(join(suite, 'workflows/pr-quality-gate.yml'), 'utf8');
  for (const s of ['pull_request', 'workflow_call', 'gitleaks', 'check-forbidden-files.mjs', 'check-tw-bookroom.mjs', 'check-headers-csp.mjs', 'check-asset-budget.mjs', 'check-mobile-390.mjs', 'contents: read']) {
    assert.ok(y.includes(s), s);
  }
});
