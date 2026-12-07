import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.MINDMAP_PORT || 8765);
const host = '127.0.0.1';
const identityPath = '/_mindmap/status';
const projectId = createHash('sha256').update(process.platform === 'win32' ? root.toLowerCase() : root).digest('hex');
const mime = new Map([['.html', 'text/html'], ['.css', 'text/css'], ['.js', 'text/javascript'], ['.json', 'application/json']]);
const server = createServer(async (request, response) => {
  if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname); }
  catch { response.writeHead(400).end(); return; }
  if (pathname === identityPath) {
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : JSON.stringify({ app: 'mindmap-web', projectId }));
    return;
  }
  if (pathname === '/') pathname = '/index.html';
  const localPath = resolve(root, '.' + pathname);
  const relative = localPath.slice(root.length + 1).split(sep).join('/');
  const type = mime.get(extname(localPath));
  if (!localPath.startsWith(root + sep) || !type ||
      !(relative === 'index.html' || /^(app|assets|data|vendor)\//.test(relative))) {
    response.writeHead(404).end(); return;
  }
  try {
    const file = await stat(localPath);
    if (!file.isFile()) { response.writeHead(404).end(); return; }
    const etag = `W/"${file.size.toString(16)}-${Math.trunc(file.mtimeMs).toString(16)}"`;
    const caching = { 'Cache-Control': 'no-cache', ETag: etag };
    if (request.headers['if-none-match'] === etag) { response.writeHead(304, caching).end(); return; }
    response.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Content-Length': file.size,
      ...caching, 'X-Content-Type-Options': 'nosniff' });
    if (request.method === 'HEAD') response.end();
    else createReadStream(localPath).on('error', error => response.destroy(error)).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
});

async function isRunningMindmap(url) {
  try {
    const get = path => fetch(new URL(path, url), { redirect: 'manual', signal: AbortSignal.timeout(800) });
    const response = await get(identityPath);
    if (response.ok) {
      const identity = await response.json();
      return identity.app === 'mindmap-web' && identity.projectId === projectId;
    }
    if (response.status !== 404) return false;

    // Match the files served by installations opened before the status endpoint existed.
    const matches = await Promise.all(['index.html', 'data/catalog.json'].map(async file => {
      const [served, local] = await Promise.all([get(file), readFile(resolve(root, file))]);
      return served.ok && local.equals(Buffer.from(await served.arrayBuffer()));
    }));
    return matches.every(Boolean);
  } catch {
    return false;
  }
}

function listen(candidate) {
  return new Promise((resolve, reject) => {
    const onError = error => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(server.address().port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(candidate, host);
  });
}

function showAddress(actualPort, reused) {
  const url = `http://${host}:${actualPort}/`;
  if (port && actualPort !== port) {
    console.log(`Cổng ${port} đang bận. Dùng cổng ${actualPort}. Dữ liệu trình duyệt được lưu riêng theo địa chỉ.`);
  }
  console.log(reused ? `Mindmap đang chạy: ${url}` : `Mở mindmap: ${url}\nCtrl+C để dừng.`);
  if (process.argv.includes('--open') && process.platform === 'win32') {
    const launcher = spawn('explorer.exe', [url], { windowsHide: true, stdio: 'ignore', detached: true });
    launcher.on('error', () => console.log('Hãy mở địa chỉ trên trong trình duyệt.'));
    launcher.unref();
  }
}

async function start() {
  if (Number(process.versions.node.split('.')[0]) < 18) throw new Error('Cần Node.js 18 trở lên để chạy mindmap.');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('MINDMAP_PORT phải là một số cổng hợp lệ.');
  const lastPort = port ? Math.min(port + 9, 65535) : 0;
  for (let candidate = port; candidate <= lastPort; candidate++) {
    try {
      const actualPort = await listen(candidate);
      showAddress(actualPort, false);
      return;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
      if (await isRunningMindmap(`http://${host}:${candidate}/`)) {
        showAddress(candidate, true);
        return;
      }
    }
  }
  throw new Error(`Không tìm thấy cổng trống từ ${port} đến ${lastPort}.`);
}

start().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
