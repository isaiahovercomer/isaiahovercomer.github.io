#!/usr/bin/env node
// 比對 6 個 Apps Script 站點的前端版本、Code.gs 與備份狀態。零外部依賴。
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TOOL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_DIR = resolve(TOOL_DIR, '..', '..');

export function loadManifest(path = join(TOOL_DIR, 'gas-manifest.json')) {
  const m = JSON.parse(readFileSync(path, 'utf8'));
  if (!m || !Array.isArray(m.sites)) throw new Error('gas-manifest.json 格式不正確');
  return m;
}

export function extractVersion(text, regex) {
  if (text == null || !regex) return null;
  const m = new RegExp(regex, 'm').exec(String(text));
  return m && m[1] != null ? m[1].trim() : null;
}

export function normalizeVersion(v) {
  return v == null ? null : String(v).replace(/^v/, '');
}

// 合併 manifest 內的佔位與本機 local-script-ids.json、環境變數。回傳值只在程式內部使用。
export function resolveScriptIds(manifest, localPath = join(TOOL_DIR, 'local-script-ids.json'), env = process.env) {
  let local = {};
  if (localPath && existsSync(localPath)) {
    try { local = JSON.parse(readFileSync(localPath, 'utf8')); } catch { local = {}; }
  }
  const out = {};
  for (const s of manifest.sites) {
    const entry = local[s.name];
    let scriptId = '';
    let deploymentId = '';
    if (typeof entry === 'string') scriptId = entry;
    else if (entry && typeof entry === 'object') {
      scriptId = entry.scriptId || '';
      deploymentId = entry.deploymentId || '';
    }
    if (!scriptId) scriptId = s.scriptId || '';
    if (!deploymentId) deploymentId = s.deploymentId || '';
    const envKey = 'GAS_SCRIPT_ID_' + s.name.toUpperCase().replace(/[^A-Z0-9]/g, '_');
    if (!scriptId && env[envKey]) scriptId = env[envKey];
    const envDep = 'GAS_DEPLOYMENT_ID_' + s.name.toUpperCase().replace(/[^A-Z0-9]/g, '_');
    if (!deploymentId && env[envDep]) deploymentId = env[envDep];
    const clean = (v) => (typeof v === 'string' && v.trim() && !v.includes('<')) ? v.trim() : '';
    out[s.name] = { scriptId: clean(scriptId), deploymentId: clean(deploymentId) };
  }
  return out;
}

export function defaultSitesRoot(env = process.env) {
  if (env.GAS_SITES_ROOT) return resolve(env.GAS_SITES_ROOT);
  return resolve(REPO_DIR, '..');
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function listBackups(backupDir, siteName) {
  const dir = join(backupDir, siteName);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => /^\d{8}-\d{6}/.test(n))
    .filter((n) => { try { return statSync(join(dir, n)).isDirectory(); } catch { return false; } })
    .sort();
}

function backupCodePath(dir) {
  for (const c of ['remote/Code.gs', 'Code.gs', 'local/Code.gs']) {
    const p = join(dir, c);
    if (existsSync(p)) return { path: p, kind: c.startsWith('remote/') ? '遠端' : '本機' };
  }
  return null;
}

export function checkSite(site, sitesRoot, backupDir, ids = {}) {
  const repoDir = join(sitesRoot, site.repo);
  const codePath = join(repoDir, site.codeGs);
  const result = {
    name: site.name,
    title: site.title || site.name,
    frontendVersion: null,
    frontendVersions: {},
    frontendConsistent: true,
    backendVersion: null,
    codeGsExists: false,
    codeSha256: null,
    scriptIdConfigured: Boolean(ids[site.name] && ids[site.name].scriptId),
    latestBackup: null,
    backupKind: null,
    backupStatus: '',
    requiresSetup: site.requiresSetup,
    todos: [],
  };

  const repoExists = existsSync(repoDir);
  if (repoExists && existsSync(codePath)) {
    result.codeGsExists = true;
    result.codeSha256 = sha256File(codePath);
    if (site.backendVersion && site.backendVersion.regex) {
      const bp = join(repoDir, site.backendVersion.file || site.codeGs);
      if (existsSync(bp)) result.backendVersion = extractVersion(readFileSync(bp, 'utf8'), site.backendVersion.regex);
    }
  }

  const sources = site.frontendVersionSources && site.frontendVersionSources.length
    ? site.frontendVersionSources
    : (site.frontendVersion ? [site.frontendVersion] : []);
  if (repoExists) {
    for (const src of sources) {
      const p = join(repoDir, src.file);
      result.frontendVersions[src.file] = existsSync(p) ? extractVersion(readFileSync(p, 'utf8'), src.regex) : null;
    }
    if (site.frontendVersion) {
      const p = join(repoDir, site.frontendVersion.file);
      result.frontendVersion = existsSync(p) ? extractVersion(readFileSync(p, 'utf8'), site.frontendVersion.regex) : null;
    }
    const vals = Object.values(result.frontendVersions).filter((v) => v != null).map(normalizeVersion);
    result.frontendConsistent = new Set(vals).size <= 1;
  }

  if (!repoExists || !result.codeGsExists) {
    result.backupStatus = '找不到本機 repo';
    result.todos.push('找不到 ' + site.codeGs);
    return result;
  }

  const backups = listBackups(backupDir, site.name);
  if (!backups.length) {
    result.backupStatus = '尚無備份';
    result.todos.push('先執行 backup');
  } else {
    const latest = backups[backups.length - 1];
    result.latestBackup = latest;
    const bc = backupCodePath(join(backupDir, site.name, latest));
    if (!bc) {
      result.backupStatus = '備份缺少 Code.gs';
    } else {
      result.backupKind = bc.kind;
      result.backupStatus = sha256File(bc.path) === result.codeSha256 ? '一致' : '本機已變更';
      if (result.backupStatus === '本機已變更') result.todos.push('本機 Code.gs 與最近備份不同，待同步');
    }
  }

  if (!result.frontendConsistent) result.todos.push('前端版本來源不一致');
  if (result.backendVersion && result.frontendVersion &&
      normalizeVersion(result.backendVersion) !== normalizeVersion(result.frontendVersion)) {
    result.todos.push('前後端版本不一致');
  }
  if (site.requiresSetup === true) result.todos.push('推送後需手動執行 setup()');
  else if (site.requiresSetup === 'conditional') result.todos.push('視情況執行 setup()');
  if (!result.scriptIdConfigured) result.todos.push('尚未設定 scriptId');
  return result;
}

export function checkAll(options = {}) {
  const manifest = options.manifest || loadManifest();
  const sitesRoot = options.sitesRoot || defaultSitesRoot();
  const backupDir = options.backupDir || join(TOOL_DIR, 'backups');
  const ids = options.ids || resolveScriptIds(manifest);
  const wanted = options.site && options.site !== 'all' ? options.site : null;
  const sites = manifest.sites.filter((s) => !wanted || s.name === wanted);
  if (wanted && !sites.length) throw new Error('未知站點：' + wanted);
  return sites.map((s) => checkSite(s, sitesRoot, backupDir, ids));
}

function pad(s, n) {
  s = String(s ?? '');
  let w = 0;
  for (const ch of s) w += ch.charCodeAt(0) > 0x2e80 ? 2 : 1;
  return s + ' '.repeat(Math.max(0, n - w));
}

export function formatTable(rows) {
  const head = ['站點', '前端版本', '後端版本', 'Code.gs', 'scriptId', '最新備份', '備份狀態', '待辦'];
  const lines = [head.map((h, i) => pad(h, [26, 10, 10, 8, 8, 17, 14, 0][i])).join(' ')];
  for (const r of rows) {
    lines.push([
      pad(r.name, 26),
      pad(r.frontendVersion ?? '—', 10),
      pad(r.backendVersion ?? '—', 10),
      pad(r.codeGsExists ? '存在' : '缺少', 8),
      pad(r.scriptIdConfigured ? '已設定' : '未設定', 8),
      pad(r.latestBackup ?? '—', 17),
      pad(r.backupStatus + (r.backupKind ? '(' + r.backupKind + ')' : ''), 14),
      r.todos.join('；'),
    ].join(' '));
  }
  return lines.join('\n');
}

function parseArgs(argv) {
  const o = { site: 'all', json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--sites-root') o.sitesRoot = resolve(argv[++i] ?? '');
    else if (a === '--site') o.site = argv[++i];
    else if (a === '--backup-dir') o.backupDir = resolve(argv[++i] ?? '');
    else if (a === '--json') o.json = true;
    else if (a === '-h' || a === '--help') o.help = true;
    else { o.bad = a; }
  }
  return o;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) {
    console.log('用法：node scripts/check-version-parity.mjs [--sites-root <dir>] [--site <name|all>] [--backup-dir <dir>] [--json]');
    return 0;
  }
  if (o.bad) { console.error('未知參數：' + o.bad); return 2; }
  try {
    const rows = checkAll(o);
    if (o.json) console.log(JSON.stringify(rows, null, 2));
    else {
      console.log(formatTable(rows));
      console.log('說明：6 站的 Code.gs 目前都沒有版本常數，後端版本顯示「—」；備份狀態以 Code.gs 的 sha256 比對。');
    }
    return 0;
  } catch (e) {
    console.error('錯誤：' + e.message);
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
