import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { extractVersion, loadManifest, checkSite } from '../scripts/check-version-parity.mjs';
const base=resolve('tools/gas-clasp-sync');
const sitesRoot=process.env.GAS_SITES_ROOT || (existsSync('/tmp/prop3-gas-clasp/inspect') ? '/tmp/prop3-gas-clasp/inspect' : join(base,'tests/fixtures'));
const manifest=loadManifest();
test('設定表完整且不含 ID',()=>{ assert.equal(manifest.sites.length,6); for(const s of manifest.sites){ for(const k of ['name','repo','title','codeGs','extraBackendFiles','frontendFiles','apiUrlFile','apiUrlPattern','frontendVersion','backendVersion','requiresSetup','setupNote','scriptId','deploymentId','notes']) assert.ok(k in s,k); assert.equal(s.scriptId,''); assert.equal(s.deploymentId,''); new RegExp(s.apiUrlPattern); new RegExp(s.frontendVersion.regex); }});
test('六站版本擷取與實際版本一致',()=>{const expected=['aq-v11','v1.23.5','v1.46.3','1.21.3','1.31.2','1.70.3']; manifest.sites.forEach((s,i)=>assert.equal(extractVersion(readFileSync(join(sitesRoot,s.repo,s.frontendVersion.file),'utf8'),s.frontendVersion.regex),expected[i]));});
test('備份狀態辨識',()=>{const root=mkdtempSync(join(tmpdir(),'gas-test-')); const s=manifest.sites[0]; const repo=join(root,s.repo); mkdirSync(join(repo,'backend'),{recursive:true}); writeFileSync(join(repo,s.codeGs),'one'); let r=checkSite(s,root,join(root,'backup'),{}); assert.equal(r.backupStatus,'尚無備份'); const b=join(root,'backup',s.name,'20260101-000000'); mkdirSync(b,{recursive:true}); writeFileSync(join(b,'Code.gs'),'one'); assert.equal(checkSite(s,root,join(root,'backup'),{}).backupStatus,'一致'); writeFileSync(join(repo,s.codeGs),'two'); assert.equal(checkSite(s,root,join(root,'backup'),{}).backupStatus,'本機已變更'); assert.equal(checkSite(s,join(root,'missing'),join(root,'backup'),{}).backupStatus,'找不到本機 repo');});
test('dry-run 各命令不洩漏 ID 或修改站點',()=>{const t=mkdtempSync(join(tmpdir(),'gas-cli-')); const root=join(t,'repos'); mkdirSync(root); cpSync(sitesRoot,root,{recursive:true}); const fake=join(t,'clasp'); writeFileSync(fake,'#!/bin/sh\necho invoked >> "$FAKE_LOG"\nexit 0\n',{mode:0o755}); const before=readFileSync(join(root,manifest.sites[0].repo,manifest.sites[0].codeGs)); for(const cmd of ['backup','status','push','deploy','rollback-info']) for(const site of ['all',manifest.sites[0].name]){const r=spawnSync('bash',[join(base,'scripts/gas-clasp-sync.sh'),cmd,'--dry-run','--site',site,'--sites-root',root,'--backup-dir',join(t,'backups')],{encoding:'utf8',env:{...process.env,CLASP_BIN:fake,FAKE_LOG:join(t,'log'),GAS_SCRIPT_ID_AI_QUOTA_DASHBOARD_SITE:'TESTSCRIPTID0000'}}); assert.equal(r.status,0,r.stderr); assert.ok(!(r.stdout+r.stderr).includes('TESTSCRIPTID0000'));} assert.deepEqual(readFileSync(join(root,manifest.sites[0].repo,manifest.sites[0].codeGs)),before); assert.ok(!existsSync(join(t,'log'))); assert.ok(!existsSync(join(t,'backups'))); assert.notEqual(spawnSync('bash',[join(base,'scripts/gas-clasp-sync.sh'),'status','--unknown']).status,0);});
test('忽略本機敏感檔案',()=>{const x=readFileSync(join(base,'.gitignore'),'utf8'); for(const p of ['local-script-ids.json','.clasp.json','**/.clasp.json','.clasprc.json','**/.clasprc.json','backups/','.work/','*.log']) assert.ok(x.split(/\r?\n/).includes(p));});

// ── 追加測試：樣本備援、前端版本一致性、離線備份／推送流程（全部使用假的 clasp，不連線）──
import { rmSync } from 'node:fs';

const fixtureRoot = join(base, 'tests/fixtures');

test('樣本結構也能擷取六站版本', () => {
  const expected = ['aq-v11', 'v1.23.5', 'v1.46.3', '1.21.3', '1.31.2', '1.70.3'];
  manifest.sites.forEach((s, i) => assert.equal(extractVersion(readFileSync(join(fixtureRoot, s.repo, s.frontendVersion.file), 'utf8'), s.frontendVersion.regex), expected[i]));
});

test('六站前端版本來源彼此一致，且後端沒有版本常數', () => {
  for (const s of manifest.sites) {
    const r = checkSite(s, sitesRoot, join(tmpdir(), 'gas-none-' + process.pid), {});
    assert.equal(r.frontendConsistent, true, s.name);
    assert.equal(s.backendVersion, null, s.name);
    assert.equal(r.backendVersion, null, s.name);
  }
});

function fakeClasp(dir, loggedIn = true) {
  const p = join(dir, 'clasp');
  writeFileSync(p, '#!/bin/sh\necho "$(basename "$PWD") :: $*" >> "$FAKE_LOG"\ncase "$1" in\n  show-authorized-user) ' + (loggedIn ? 'echo "You are logged in as fake"' : 'echo "Not logged in."') + ';;\n  pull) printf "// remote\\n" > Code.gs;;\n  deployments) echo "Found 1 deployment.";;\n  versions) echo "Found 1 version.";;\nesac\nexit 0\n', { mode: 0o755 });
  return p;
}

function cliEnv(t, loggedIn = true) {
  return { ...process.env, CLASP_BIN: fakeClasp(t, loggedIn), FAKE_LOG: join(t, 'log'), GAS_SCRIPT_ID_LINE_SIGNUP: 'TESTSCRIPTID0000' };
}

test('離線備份會保存本機與遠端 Code.gs 及部署清單，且不洩漏 scriptId', () => {
  const t = mkdtempSync(join(tmpdir(), 'gas-bk-'));
  const bk = join(t, 'backups');
  const r = spawnSync('bash', [join(base, 'scripts/gas-clasp-sync.sh'), 'backup', '--site', 'line-signup', '--sites-root', sitesRoot, '--backup-dir', bk], { encoding: 'utf8', env: cliEnv(t) });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(!(r.stdout + r.stderr).includes('TESTSCRIPTID0000'));
  const dirs = readdirSyncSafe(join(bk, 'line-signup'));
  assert.equal(dirs.length, 1);
  const d = join(bk, 'line-signup', dirs[0]);
  for (const f of ['Code.gs', 'local/Code.gs', 'remote/Code.gs', 'deployments.txt', 'versions.txt', 'meta.txt']) assert.ok(existsSync(join(d, f)), f);
  assert.equal(readFileSync(join(d, 'remote/Code.gs'), 'utf8'), '// remote\n');
  const log = readFileSync(join(t, 'log'), 'utf8');
  assert.match(log, /pull/);
  assert.match(log, /deployments/);
  assert.ok(!log.includes('push'));
  // 備份後，狀態應顯示本機與備份不同或一致，而不是尚無備份
  const st = spawnSync('bash', [join(base, 'scripts/gas-clasp-sync.sh'), 'status', '--dry-run', '--site', 'line-signup', '--sites-root', sitesRoot, '--backup-dir', bk], { encoding: 'utf8', env: cliEnv(t) });
  assert.equal(st.status, 0);
  assert.ok(!st.stdout.includes('尚無備份'));
  const rb = spawnSync('bash', [join(base, 'scripts/gas-clasp-sync.sh'), 'rollback-info', '--site', 'line-signup', '--backup-dir', bk], { encoding: 'utf8', env: cliEnv(t) });
  assert.equal(rb.status, 0);
  assert.match(rb.stdout, /含遠端副本/);
  rmSync(t, { recursive: true, force: true });
});

function readdirSyncSafe(p) {
  try { return requireFsReaddir(p); } catch { return []; }
}
import { readdirSync as requireFsReaddir } from 'node:fs';

test('push 會先備份再推送，並提醒 setup()', () => {
  const t = mkdtempSync(join(tmpdir(), 'gas-push-'));
  const bk = join(t, 'backups');
  const r = spawnSync('bash', [join(base, 'scripts/gas-clasp-sync.sh'), 'push', '--site', 'line-signup', '--sites-root', sitesRoot, '--backup-dir', bk], { encoding: 'utf8', env: cliEnv(t) });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /setup\(\)/);
  assert.ok(!(r.stdout + r.stderr).includes('TESTSCRIPTID0000'));
  const log = readFileSync(join(t, 'log'), 'utf8');
  assert.ok(log.indexOf('pull') < log.indexOf('push -f'), log);
  assert.equal(readdirSyncSafe(join(bk, 'line-signup')).length, 1);
  rmSync(t, { recursive: true, force: true });
});

test('未登入時 push 停止並提示 clasp login', () => {
  const t = mkdtempSync(join(tmpdir(), 'gas-nologin-'));
  const r = spawnSync('bash', [join(base, 'scripts/gas-clasp-sync.sh'), 'push', '--site', 'line-signup', '--sites-root', sitesRoot, '--backup-dir', join(t, 'backups')], { encoding: 'utf8', env: cliEnv(t, false) });
  assert.equal(r.status, 3);
  assert.match(r.stdout + r.stderr, /clasp login/);
  assert.ok(!existsSync(join(t, 'backups')));
  rmSync(t, { recursive: true, force: true });
});

test('deploy 在非互動環境需要 --yes', () => {
  const t = mkdtempSync(join(tmpdir(), 'gas-deploy-'));
  const args = ['deploy', '--site', 'line-signup', '--sites-root', sitesRoot, '--backup-dir', join(t, 'backups')];
  const r = spawnSync('bash', [join(base, 'scripts/gas-clasp-sync.sh'), ...args], { encoding: 'utf8', env: cliEnv(t), input: '' });
  assert.notEqual(r.status, 0);
  assert.ok(!existsSync(join(t, 'log')) || !readFileSync(join(t, 'log'), 'utf8').includes('deploy'));
  const ok = spawnSync('bash', [join(base, 'scripts/gas-clasp-sync.sh'), ...args, '--deployment-id', 'FAKEDEPLOY', '--yes'], { encoding: 'utf8', env: cliEnv(t), input: '' });
  assert.equal(ok.status, 0, ok.stderr + ok.stdout);
  assert.match(readFileSync(join(t, 'log'), 'utf8'), /deploy -i FAKEDEPLOY/);
  rmSync(t, { recursive: true, force: true });
});

test('dry-run 的 push 會提醒需要 setup() 的站點', () => {
  const t = mkdtempSync(join(tmpdir(), 'gas-setup-'));
  const r = spawnSync('bash', [join(base, 'scripts/gas-clasp-sync.sh'), 'push', '--dry-run', '--site', 'all', '--sites-root', sitesRoot, '--backup-dir', join(t, 'b')], { encoding: 'utf8', env: cliEnv(t) });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /fulltime-weekly-report：需要/);
  assert.match(r.stdout, /line-outreach：需要/);
  assert.ok(!existsSync(join(t, 'log')));
  rmSync(t, { recursive: true, force: true });
});
