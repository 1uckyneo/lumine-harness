// Run with Node >=22.18 from the source checkout. Set LUMINE_PREVIOUS_PACKAGE
// to an unpacked legacy skills/lumine-harness for the upgrade case. As in
// build-hook-configs.test.ts, optionally supply unsupported Node paths as JSON.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const dist = path.resolve('skills/lumine-harness');
const previous = process.env.LUMINE_PREVIOUS_PACKAGE;
const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'lumine-git-')));
const home = path.join(tmp, '空用户 home');
mkdirSync(home);
const windows = process.platform === 'win32';
const env: NodeJS.ProcessEnv = {
  ...process.env, HOME: home, USERPROFILE: home, XDG_CACHE_HOME: path.join(home, 'cache'),
  GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig'), GIT_TERMINAL_PROMPT: '0', LUMINE_NODE: process.execPath
};
delete env.LUMINE_READER_DIR;
delete env.NODE_PATH;
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const digest = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
function run(cwd: string, command: string, args: string[], input?: string, verbatim = false) {
  const r = spawnSync(command, args, {
    cwd, env, encoding: 'utf8', maxBuffer: 96 * 1024 * 1024, input, windowsVerbatimArguments: verbatim,
  });
  if (r.error) throw r.error;
  assert.equal(r.status, 0, [command, ...args.map(s => s.slice(0, 60)), r.stderr.slice(-900), r.stdout.slice(-400)].join(' '));
  return r.stdout;
}
const git = (root: string, ...args: string[]) => run(root, 'git', ['-c', 'core.autocrlf=true', ...args]);
function provision(old?: string) {
  const kind = old ? '升级' : '新建';
  let target = path.join(tmp, kind + ' project'), clone = path.join(tmp, kind + ' 成员检出');
  git(tmp, 'init', '-q', target);
  const manager = (src: string, ...args: string[]) =>
    run(tmp, process.execPath, [path.join(src, 'scripts/harness-manager.mjs'), ...args]);
  const proposal = target + '.json';
  manager(old ?? dist, 'inspect', target);
  manager(old ?? dist, 'proposal', target, '--locale', 'zh-CN', '--adapters', 'none', '--output', proposal);
  manager(old ?? dist, 'adopt', '--proposal', proposal);
  manager(old ?? dist, 'finalize', '--proposal', proposal);
  assert.equal(existsSync(path.join(target, '.lumine/wiki-reader/index.html')), !old);
  if (old) assert.equal(read(path.join(target, '.lumine/root.json')).distributionVersion, '4.4.1');
  const reader = (op: string, ...args: string[]) => JSON.parse(run(target, process.execPath,
    ['.lumine/wiki.mjs','reader', op, ...args, '--json']));
  let previousReader: {pid: number; port: number} | undefined;
  if (old) {
    // Simulate a Windows user checking out text originally committed on a Unix machine.
    git(target, 'add', '--all');
    git(target, '-c', 'user.name=delivery', '-c', 'user.email=delivery@example.invalid', 'commit', '-qm', 'Previous version');
    git(tmp, 'clone', '-q', '--no-local', target, target + ' CRLF');
    target += ' CRLF';
    assert(readFileSync(path.join(target, '.agents/skills/lumine-plan/SKILL.md')).includes('\r\n'));
    // The old project needed external assets. Leave that daemon running across the upgrade.
    env.LUMINE_READER_DIR = path.join(old, 'assets/wiki-reader');
    try { previousReader = reader('start', '--port', '0'); } finally { delete env.LUMINE_READER_DIR; }
    assert(previousReader?.pid);
  }
  const upgrade = target + '-upgrade.json';
  try {
    manager(dist, 'inspect', target);
    manager(dist, 'upgrade', '--plan', target, '--locale', 'zh-CN', '--adapters',
      'codex,antigravity,trae,qoder,opencode,deepseek-harness', '--output', upgrade);
    const p = read(upgrade);
    console.log(kind, 'upgrade', { git: p.inspect.hasGit, hostEvidenceRequired: p.requiresHostVerification,
      mode: p.knowledgeMode, files: p.reader?.files });
    if (!p.inspect.hasGit) {
      const top = git(target, 'rev-parse', '--show-toplevel').replace(/\r?\n$/, '');
      console.log('Git root check', { target, top, relative: path.relative(target,top) });
    }
    assert.equal(p.inspect.hasGit, true);
    assert.equal(p.requiresHostVerification, false);
    assert(p.reader.files > 0);
    manager(dist, 'upgrade', '--apply', '--proposal', upgrade);
    manager(dist, 'finalize', '--proposal', upgrade);
    if (previousReader) {
      const original = reader('status');
      console.log('Live upgrade probe', original.status, original.pid, previousReader.pid);
      assert.equal(original.running, true);
      assert.equal(original.pid, previousReader.pid);
      const current = reader('restart');
      assert.equal(current.port, previousReader.port);
      assert.notEqual(current.pid, previousReader.pid);
      assert.deepEqual(current.stoppedPids, [previousReader.pid]);
      console.log('CRLF upgrade with a live previous reader passed');
    }
  } finally {
    if (previousReader) {
      const stopped = reader('stop');
      assert.equal(stopped.status, 'stopped');
    }
  }
  const p = read(upgrade);
  const doc = path.join(target, 'docs/repowiki/overview.md');
  mkdirSync(path.dirname(doc), {recursive: true});
  writeFileSync(path.join(target, 'example.ts'), 'export const deliveryExample = 42;\r\n');
  writeFileSync(doc, [
    '---', 'id: overview', 'title: 项目示例', 'summary: 一次交付', 'type: architecture', 'status: current', '---',
    '# 项目示例', '', '交付检查 [源码](source://example.ts#deliveryExample)', '',
    '```mermaid', 'flowchart TD', '  A[起点] --> B[终点]', '```', ''
  ].join('\r\n'));
  git(target, 'add', '--all');
  git(target, '-c', 'user.name=delivery', '-c', 'user.email=delivery@example.invalid', 'commit', '-qm', 'Public fixture');
  git(tmp, 'clone', '-q', '--no-local', target, clone);
  const files = git(clone, 'ls-files', '-z').split('\0');
  assert(!files.some(f => /^\.lumine(?:\/local\/|-migrations\/)/.test(f)));
  assert.equal(files.filter(f => f.startsWith('.lumine/wiki-reader/')).length, p.reader.files);
  const marker = read(path.join(clone, '.lumine/root.json'));
  assert.equal(marker.migrationStatus, 'complete');
  const managed = read(path.join(clone, '.lumine/managed.json')).files;
  for (const file of Object.keys(managed)) assert.equal(digest(path.join(clone, file)), managed[file].hash, file);
  console.log(kind, marker.distributionVersion, 'Git checkout matches', Object.keys(managed).length, 'fingerprints, reader', p.reader);
  return clone;
}

function checkOlderNodes(root: string) {
  const binaries: string[] = JSON.parse(process.env.LUMINE_TEST_UNSUPPORTED_NODE_BINARIES || '[]');
  for (const binary of binaries) {
    const result = spawnSync(binary, ['.lumine/wiki.mjs', 'reader', 'start', '--json'], {
      cwd: root, encoding: 'utf8', env: { ...env, LUMINE_NODE: binary },
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, '');
    const diagnostic = JSON.parse(result.stderr);
    assert.equal(diagnostic.code, 'UNSUPPORTED_NODE_RUNTIME');
    assert.equal(diagnostic.supportedRange, '>=22.18.0');
    assert(!existsSync(path.join(root, '.lumine/local')));
    console.log('Unsupported Node rejected before reader startup', diagnostic.currentVersion);
  }
}

async function hooks(root: string) {
  const cwd = path.join(root, 'docs', 'repowiki');
  for (const file of ['.codex/hooks.json', '.agents/hooks.json', '.trae/hooks.json', '.qoder/settings.json', '.lumine/adapters/deepseek-harness/hooks.json']) {
    const config = read(path.join(root, file));
    const start = (config.hooks ?? config['lumine-harness']).SessionStart[0];
    const handler = start.hooks?.[0] ?? start;
    const input = JSON.stringify({ cwd, session_id: 'protocol', sessionId: 'protocol', hook_event_name: 'SessionStart', source: 'startup' }) + '\r\n';
    const command = windows ? handler.commandWindows ?? handler.command : handler.command;
    const outputs = handler.args ? [run(cwd, command, handler.args, input)] : windows
      ? [run(cwd, 'cmd.exe', ['/d', '/c', command], input, true),
         run(cwd, 'pwsh.exe', ['-NoProfile', '-NonInteractive', '-Command', command], input)]
      : [run(cwd, '/bin/sh', ['-c', command], input)];
    for (const output of outputs) assert.match(file.includes("deepseek-harness") ? output : JSON.stringify(JSON.parse(output)), /lumine-knowledge/, file);
    console.log(file, 'generated SessionStart passed', outputs.length);
  }
  const { HarnessPlugin } = await import(pathToFileURL(path.join(root, '.opencode/plugins/harness.js')).href);
  const plugin = await HarnessPlugin({ directory: cwd });
  const ctx = { system: [] as string[] };
  await plugin['experimental.chat.system.transform']({sessionID:'protocol'}, ctx);
  assert.match(ctx.system.join(''), /lumine-knowledge/);
  await plugin.event({event:{type:'session.idle'}});
  assert.equal(read(path.join(root,'.lumine/local/runtime/opencode/latest-audit.json')).action, 'audit_only');
  console.log('OpenCode plugin events passed');
}

async function browserCheck(url: string, output?: string) {
  const from = process.env.LUMINE_TEST_TOOLS || import.meta.dirname;
  const {chromium} = createRequire(path.resolve(from, 'package.json'))('@playwright/test') as typeof import('@playwright/test');
  const browser = await chromium.launch({executablePath:process.env.READER_BROWSER_EXECUTABLE,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  try {
    const offline = url.startsWith('file:');
    const context = await browser.newContext({offline,locale:'zh-CN',serviceWorkers:'block'});
    const errors: string[] = [];
    await context.route('**/*', route => {
      const uri = new URL(route.request().url());
      if (uri.protocol === 'file:' && offline || !offline && uri.origin === new URL(url).origin) return route.continue();
      errors.push(uri.origin);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url + '?doc=overview');
    await page.locator('main .prose').getByText('交付检查', {exact:false}).first().waitFor();
    const diagram = page.locator('.diagram-canvas svg[viewBox]').first();
    await page.locator('.diagram').first().scrollIntoViewIfNeeded();
    await diagram.waitFor();
    await page.locator('.top-search').click();
    await page.locator('#wiki-query').fill('交付检查');
    await page.locator('.result-card a').first().click();
    await page.getByRole('link', {name:'源码',exact:true}).first().click();
    await page.locator('.evidence-dialog .source-lines').getByText(/deliveryExample/).first().waitFor();
    await page.keyboard.press('Escape');
    if (output) {
      const wait = page.waitForEvent('download');
      await page.getByRole('button',{name:'导出离线版'}).click();
      await (await wait).saveAs(output);
      assert.equal(readFileSync(output).readUInt32LE(0),0x04034b50);
    }
    assert.deepEqual(errors, []);
    console.log('browser: document, diagram, search, source', offline ? 'offline' : 'online + download');
  } finally { await browser.close(); }
}

// Exercise the shipped CLI on Windows and POSIX without changing machine policies.
function checkListenDiagnostics(root: string, pid: number) {
  const preload = path.join(tmp, 'restricted-listener.mjs');
  writeFileSync(preload, `
    import net from 'node:net';
    if (!process.env.LUMINE_TEST_WORKER_ONLY || process.argv[2] === 'serve') {
      if (process.env.LUMINE_TEST_WORKER_ONLY) {
        console.error('[READER_PORT_CONFLICT] unrelated preflight warning');
        console.error('w'.repeat(4096));
      }
      net.Server.prototype.listen = function () {
        queueMicrotask(() => this.emit('error', Object.assign(new Error('restricted'), {code: process.env.LUMINE_TEST_BIND_ERROR})));
        return this;
      };
    }
  `);
  for (const [args, code, expected] of [
    [['serve','--port','0'], 'EACCES', 'READER_LISTEN_DENIED'],
    [['reader','restart'], 'EPERM', 'READER_LISTEN_DENIED'],
    [['reader','start','--port','1'], 'EADDRNOTAVAIL', 'READER_LISTEN_FAILED'],
    [['serve','--port','65536'], 'EPERM', 'READER_PORT_INVALID'],
  ] as const) {
    const result = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, '.lumine/wiki.mjs', ...args, '--json'], {
      cwd: root, env: { ...env, LUMINE_TEST_BIND_ERROR: code }, encoding: 'utf8', timeout: 30_000,
    });
    assert.equal(result.status, 1, result.stderr);
    assert.equal(JSON.parse(result.stderr).code, expected);
  }
  const status = () => JSON.parse(run(root, process.execPath, ['.lumine/wiki.mjs','reader','status','--json']));
  assert.equal(status().pid, pid);
  console.log('simulated listener rejection, invalid port and original PID checks passed');
}

async function lifecycle(root: string) {
  const wiki = (...args: string[]) => run(root, process.execPath, ['.lumine/wiki.mjs', ...args, '--json']);
  const reader = (op: string, ...args: string[]) => JSON.parse(wiki('reader', op, ...args));
  const project = read(path.join(root,'.lumine/root.json'));
  const busy = createServer();
  busy.listen(0,'127.0.0.1');
  await once(busy, 'listening');
  const addr = busy.address();
  assert(addr && typeof addr === 'object');
  const folder = root + ' 离线版';
  let running: {pid: number; url: string} | undefined;
  try {
    const first = reader('start','--port',String(addr.port));
    assert(first.running && first.port !== addr.port);
    console.log('start with port conflict passed', first.pid);
    assert.equal(reader('start').pid, first.pid);
    assert.equal(reader('status').pid, first.pid);
    checkListenDiagnostics(root, first.pid);
    if (windows) {
      const command = 'node .lumine/wiki.mjs reader status --json';
      for (const r of [run(root,'pwsh.exe',['-NoProfile','-Command',command]),run(root,'cmd.exe',['/d','/c',command],undefined,true)])
        assert.equal(JSON.parse(r).pid,first.pid, r);
      assert.equal(JSON.parse(run(realpathSync.native(root), process.execPath, ['.lumine/wiki.mjs','reader','status','--json'])).pid, first.pid);
      console.log('status from PowerShell, cmd and long path passed');
    }
    const second = reader('restart');
    running = second;
    assert(second.running && second.pid !== first.pid);
    assert.deepEqual(second.stoppedPids, [first.pid]);
    console.log('reader restart passed', second.pid);
    const config = await (await fetch(second.url + '/api/config')).json() as {projectId: string; pid: number};
    assert.equal(config.projectId,project.projectId);
    assert.equal(config.pid, second.pid);
    assert.equal(digest(path.join(root,'.lumine/wiki-reader/reader.js')),
      createHash('sha256').update(new Uint8Array(await (await fetch(second.url + '/reader.js')).arrayBuffer())).digest('hex'));
    await browserCheck(second.url + '/', root + '.zip');
    wiki('export','--offline','--out',folder);
  } finally {
    busy.close();
    const stopped = reader('stop');
    console.log('stop',stopped.status);
    if (running) {
      assert.equal(stopped.status, 'stopped');
      assert.deepEqual(stopped.stoppedPids, [running.pid]);
      await assert.rejects(fetch(running.url + '/api/config', {signal: AbortSignal.timeout(2000)}));
    }
    assert.equal(reader('status').running,false);
  }
  // The port probe succeeds, but the newly launched worker cannot bind.
  const preload = pathToFileURL(path.join(tmp, 'restricted-listener.mjs')).href;
  const denied = spawnSync(process.execPath, ['.lumine/wiki.mjs','reader','start','--port','0','--json'], {
    cwd: root, env: { ...env, NODE_OPTIONS: `--import=${preload}`, LUMINE_TEST_WORKER_ONLY: '1', LUMINE_TEST_BIND_ERROR: 'EACCES' },
    encoding: 'utf8', timeout: 30_000,
  });
  assert.equal(denied.status, 1, denied.stderr);
  assert.equal(JSON.parse(denied.stderr).code, 'READER_LISTEN_DENIED');
  assert.equal(reader('status').running, false);
  console.log('simulated worker-only listen denial passed');
  await browserCheck(pathToFileURL(path.join(folder,'index.html')).href);
  const foreground = spawn(process.execPath, ['.lumine/wiki.mjs','serve','--port',String(addr.port),'--json'], {cwd:root,env,stdio:['ignore','pipe','inherit']});
  try {
    let log = '';
    foreground.stdout.on('data', d => log += d);
    for (let i=0; i<150 && foreground.exitCode === null && !log.includes('"url"'); i++) await delay(100);
    const {url} = JSON.parse(log);
    const res = await fetch(url + '/api/config');
    assert.equal(((await res.json()) as {pid:number}).pid, foreground.pid);
  } finally {
    if (foreground.exitCode === null) { const done = once(foreground,'exit'); foreground.kill(); await done; }
  }
  assert.equal(git(root,'status','--porcelain').trim(),'');
  console.log('reader lifecycle, port conflict, foreground and clean tree passed');
}

console.log(process.platform, process.version);
try {
  for (const old of previous ? [undefined,previous] : [undefined]) {
    const root = provision(old);
    checkOlderNodes(root);
    await hooks(root);
    await lifecycle(root);
  }
} catch (error) {
  console.error('Delivery verification failed:', error);
  throw error;
} finally {
  rmSync(tmp, {recursive:true,force:true,maxRetries:6,retryDelay:200});
}
