import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { json } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const tauri = join(root, 'src-tauri');
const assets = join(root, 'assets');
const levels = join(assets, 'levels');
const host = '127.0.0.1';
const port = 1420;
const origin = `http://${host}:${port}`;
const levelId = /^[a-z0-9_-]{1,80}$/;
const optional = new Set(['scene.json', 'story.json']);
const run = promisify(execFile);
const shutdown = new AbortController();
const { signal } = shutdown;

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function checkId(level, id) {
  if (level?.['@id'] !== `it:level/${id}`) fail(422, `level.jsonld 的 @id 必须为 it:level/${id}`);
}

async function readLevel(dir, id = basename(dir)) {
  if (!(await fs.lstat(dir)).isDirectory()) fail(400, '关卡必须是普通目录');
  const files = {};
  const hash = createHash('sha256');
  for (const name of (await fs.readdir(dir)).sort()) {
    if (!name.endsWith('.jsonld') && !optional.has(name)) continue;
    const path = join(dir, name);
    if (!(await fs.lstat(path)).isFile()) fail(400, `不是普通文件：${name}`);
    const data = await fs.readFile(path);
    files[name] = JSON.parse(data);
    hash.update(name).update('\0').update(data).update('\0');
  }
  checkId(files['level.jsonld'], id);
  return { files, revision: hash.digest('hex') };
}

async function scratch(base, work) {
  const dir = await fs.mkdtemp(join(base, '.studio-'));
  try {
    return await work(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

function copyLevel(from, to) {
  return fs.cp(from, to, {
    recursive: true,
    async filter(path) {
      const stat = await fs.lstat(path);
      if (!stat.isFile() && !stat.isDirectory()) fail(400, '不允许复制链接或特殊文件');
      return true;
    },
  });
}

async function duplicate(id, source) {
  if (typeof source !== 'string' || !levelId.test(source)) fail(400, '无效的模板关卡 ID');
  if ((await fs.readdir(levels)).includes(id)) fail(409, '目标关卡已存在');
  return scratch(assets, async stage => {
    await copyLevel(join(levels, source), stage);
    const { files } = await readLevel(stage, source);
    files['level.jsonld'].label = id;
    files['level.jsonld'].presentationId ??= source;
    const ref = new RegExp(`^it:level/${source}(?=/|$)`);
    const rebase = (_, value) => typeof value === 'string' ? value.replace(ref, `it:level/${id}`) : value;
    for (const [name, doc] of Object.entries(files)) {
      await fs.writeFile(join(stage, name), `${JSON.stringify(doc, rebase, 2)}\n`);
    }
    const result = await readLevel(stage, id);
    await fs.rename(stage, join(levels, id));
    return result;
  });
}

async function save(vite, executable, id, { files, revision }) {
  const dir = join(levels, id);
  const current = await readLevel(dir);
  const conflict = () => fail(409, '关卡已被修改，请重新加载');
  if (current.revision !== revision) conflict();
  checkId(files?.['level.jsonld'], id);
  for (const name of Object.keys(current.files)) {
    if (!Object.hasOwn(files, name)) fail(400, `不能删除文件：${name}`);
  }
  for (const name of Object.keys(files)) {
    if (!Object.hasOwn(current.files, name) && !optional.has(name)) fail(400, `不允许新增文件：${name}`);
  }

  const { validate } = await vite.ssrLoadModule('/src/studio/validate.ts');
  const errors = validate(files);
  if (errors.length) fail(422, errors.join('\n'));
  // Compare in the wire format: JSON round-trips -0 as 0.
  const changed = Object.keys(files).filter(name => JSON.stringify(files[name]) !== JSON.stringify(current.files[name]));
  if (!changed.length) {
    await run(executable, ['--check-level', dir], { cwd: tauri, signal });
    return { revision };
  }
  return scratch(tmpdir(), async temp => {
    await copyLevel(dir, temp);
    for (const name of changed) {
      await fs.writeFile(join(temp, name), `${JSON.stringify(files[name], null, 2)}\n`);
    }
    try {
      await run(executable, ['--check-level', temp], { cwd: tauri, signal });
    } catch (error) {
      fail(422, error.stderr?.trim() || error.message);
    }

    // tmpdir may be on a different filesystem. Stage only edits next to the levels for atomic renames.
    return scratch(assets, async stage => {
      for (const name of changed) await fs.copyFile(join(temp, name), join(stage, name));
      if ((await readLevel(dir)).revision !== revision) conflict();
      for (const name of changed) await fs.rename(join(stage, name), join(dir, name));
      return { revision: (await readLevel(dir)).revision };
    });
  });
}

async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    fail(415, '需要 application/json');
  }
  try {
    return (await json(req)) ?? {};
  } catch {
    fail(400, '无效的 JSON');
  }
}

function studioApi(vite, executable) {
  let pending = Promise.resolve();
  return async (req, res, next) => {
    const path = req.url.split('?')[0];
    if (path !== '/__studio' && !path.startsWith('/__studio/')) return next();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { headers, method } = req;
      if (req.socket.remoteAddress !== host || headers.host !== `${host}:${port}`
        || ((method !== 'GET' || headers.origin) && headers.origin !== origin)
        || (headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin')) {
        fail(403, '只接受本机同源请求');
      }
      const id = path.slice('/__studio/'.length);
      if (path !== '/__studio' && !levelId.test(id)) fail(400, '无效的关卡 ID');
      if (method !== 'GET' && !(id && ['PUT', 'POST'].includes(method))) fail(405, '不支持的操作');
      const body = method === 'GET' ? null : await readBody(req);

      // Include reads so an editor never observes a partially installed set of files.
      const result = pending.then(async () => {
        if (!id) {
          const entries = await fs.readdir(levels, { withFileTypes: true });
          return entries.filter(e => e.isDirectory() && levelId.test(e.name)).map(e => e.name).sort();
        }
        if (method === 'GET') return readLevel(join(levels, id));
        const saved = method === 'POST'
          ? await duplicate(id, body.source)
          : await save(vite, executable, id, body);
        vite.moduleGraph.invalidateAll();
        return saved;
      });
      pending = result.catch(() => {});
      res.end(JSON.stringify(await result));
    } catch (error) {
      res.statusCode = error.status ?? (error.code === 'ENOENT' ? 404 : 500);
      res.end(JSON.stringify({ error: error.message }));
    }
  };
}

async function buildExample() {
  const example = 'intention-tower-mcp';
  const { stdout } = await run('cargo', [
    'build', '--locked', '--no-default-features', '--features', 'test-server',
    '--example', example, '--message-format=json',
  ], { cwd: tauri, signal, maxBuffer: 32 * 1024 * 1024 });
  for (const line of stdout.trim().split('\n')) {
    const msg = JSON.parse(line);
    if (msg.reason === 'compiler-artifact' && msg.target.name === example && msg.executable) {
      return msg.executable;
    }
  }
  throw new Error('Cargo 未返回试玩程序路径');
}

let server;
let game;
async function stop(code) {
  if (signal.aborted) return;
  process.exitCode = code;
  shutdown.abort();
  game?.kill();
  await server?.close();
}

for (const event of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(event, () => stop(0));
process.once('exit', () => game?.kill());

try {
  if (await fs.realpath(levels) !== levels) fail(400, '关卡根目录不能经过符号链接');
  const executable = process.env.STUDIO_ENGINE ?? await buildExample();
  server = await createServer({
    root,
    mode: 'studio',
    // A code edit in another window must not reload the author's unsaved draft.
    server: { host, port, strictPort: true, hmr: false, watch: null },
    plugins: [{
      name: 'studio',
      configureServer(vite) {
        vite.middlewares.use(studioApi(vite, executable));
      },
    }],
  });
  if (signal.aborted) await server.close();
  signal.throwIfAborted();
  game = spawn(executable, [], {
    cwd: tauri,
    env: { ...process.env, CARGO_MANIFEST_DIR: tauri, TEST_PORT: '9222' },
    stdio: 'inherit',
  });
  game.once('error', error => {
    console.error(error);
    stop(1);
  });
  game.once('exit', () => stop(1));
  await server.listen();
  console.log(`Studio: ${origin}/studio.html`);
} catch (error) {
  if (!signal.aborted) console.error(error);
  await stop(1);
}
