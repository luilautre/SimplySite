import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { build as esbuild } from 'esbuild';

const ROOT = process.cwd();
const DEFAULT_CONFIG = {
  folders: { 'public/': 'static', 'api/': 'api', 'php/': 'php', 'src/': 'typescript', 'tsx/': 'tsx' },
  include: [['/public', 'jQuery', 'Bootstrap'], ['/src', 'jQuery']],
  priority: { 'api/': 0, 'public/': 1, 'src/': 2, 'tsx/': 3, 'php/': 4, default: 5 }
};
const LIBRARIES = {
  jQuery: ['<script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>'],
  Bootstrap: ['<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">', '<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>']
};
const BUILT_LANGS = new Set(['typescript', 'tsx']);
const API_EXTENSIONS = ['.js', '.mjs', '.cjs', '.py'];

async function exists(p) { try { await fs.access(p); return true; } catch { return false; } }
async function copyDir(src, dest) {
  if (!(await exists(src))) return;
  await fs.mkdir(dest, { recursive: true });
  for (const entry of await fs.readdir(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name), to = path.join(dest, entry.name);
    if (entry.isDirectory()) await copyDir(from, to); else await fs.copyFile(from, to);
  }
}
export async function initProject(directory = '.') {
  const target = path.resolve(ROOT, directory);
  await fs.mkdir(target, { recursive: true });
  const files = {
    'package.json': { name: path.basename(target), version: '1.0.0', private: true, type: 'module', scripts: { dev: 'simplysite dev', build: 'simplysite build', start: 'simplysite start' }, dependencies: { simplysite: 'github:luilautre/simplysite' } },
    'simplysite.json': DEFAULT_CONFIG,
    'public/index.html': '<!doctype html>\n<html lang="fr">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>SimplySite</title>\n</head>\n<body>\n  <main class="container py-4"><h1>SimplySite fonctionne !</h1></main>\n  <script src="/js/index.js"></script>\n</body>\n</html>\n',
    'public/404.html': '<!doctype html><html lang="fr"><meta charset="utf-8"><title>404</title><h1>404 - Introuvable</h1></html>\n',
    'public/styles/style.css': '/* Styles du projet */\n',
    'public/scripts/script.js': '// JavaScript du navigateur\n',
    'api/404.html': '<!doctype html><html lang="fr"><meta charset="utf-8"><title>404</title><h1>404 - API introuvable</h1></html>\n',
    'api/hello.js': 'export default function(req, res) { res.json({ message: "Hello from SimplySite API!", method: req.method, url: req.url }); }\n',
    'api/hello.py': 'import json\ndef handler(request):\n    return {"status": 200, "headers": {"Content-Type": "application/json"}, "body": json.dumps({"message": "Hello from Python API"})}\n',
    'php/blog/index.php': '<?php\necho "Blog PHP";\n',
    'src/ts/index.ts': 'console.log("SimplySite TypeScript ready");\n',
    'tsx/index.tsx': 'const element = <h2>TSX ready</h2>;\nconsole.log(element);\n'
  };
  for (const [relative, content] of Object.entries(files)) {
    const file = path.join(target, relative); await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n');
  }
  console.log(`Projet SimplySite initialisÃÂ© : ${target}`);
  console.log('ÃÂtapes suivantes : npm install, puis npm run dev');
}
function priorityFor(folder, priorities) {
  const normalized = folder.split(path.sep).join('/');
  for (const [prefix, value] of Object.entries(priorities || {})) if (prefix !== 'default' && normalized.startsWith(prefix)) return Number(value) || 0;
  return Number(priorities?.default ?? 5);
}
async function listFiles(dir, prefix = '') {
  if (!(await exists(dir))) return [];
  let files = [];
  for (const item of await fs.readdir(dir, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, item.name);
    if (item.isDirectory()) files.push(...await listFiles(path.join(dir, item.name), relative)); else files.push(relative);
  }
  return files;
}
function includesForHtml(html, sourceFolder, includeRules) {
  const matching = (includeRules || []).filter(rule => Array.isArray(rule) && rule[0] === `/${sourceFolder}`);
  const tags = matching.flatMap(rule => rule.slice(1).flatMap(name => LIBRARIES[name] || []));
  if (!tags.length) return html;
  const injection = [...new Set(tags)].join('\n');
  if (html.includes('<!-- simplysite:includes -->')) return html.replace('<!-- simplysite:includes -->', injection);
  if (html.includes('</head>')) return html.replace('</head>', `${injection}\n</head>`);
  return `${injection}\n${html}`;
}
export async function buildProject({ mode = 'build' } = {}) {
  const configPath = path.join(ROOT, 'simplysite.json');
  if (!(await exists(configPath))) throw new Error('simplysite.json introuvable. Lancez ÃÂ« simplysite init ÃÂ».');
  const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
  const output = path.join(ROOT, 'build');
  await fs.rm(output, { recursive: true, force: true }); await fs.mkdir(output, { recursive: true });
  const folders = config.folders || DEFAULT_CONFIG.folders;
  const entries = Object.keys(folders).sort((a, b) => priorityFor(a, config.priority) - priorityFor(b, config.priority));
  for (const folder of entries) {
    const source = path.join(ROOT, folder), type = folders[folder];
    if (type === 'static') await copyDir(source, path.join(output, 'public'));
    else if (type === 'api' || type === 'php') await copyDir(source, path.join(output, type));
    else if (BUILT_LANGS.has(type)) {
      const files = await listFiles(source);
      for (const file of files.filter(f => type === 'tsx' ? /\.(tsx|jsx)$/.test(f) : /\.(ts|tsx)$/.test(f))) {
        const outRelative = file.replace(/\.(tsx?|jsx?)$/, '.js');
        const outDir = type === 'tsx' ? path.join(output, 'public', 'js', 'tsx', path.dirname(outRelative)) : path.join(output, 'public', 'js', path.dirname(outRelative));
        await fs.mkdir(outDir, { recursive: true });
        await esbuild({ entryPoints: [path.join(source, file)], outfile: path.join(outDir, path.basename(outRelative)), bundle: true, platform: 'browser', format: 'iife', sourcemap: true, target: 'es2020', loader: { '.tsx': 'tsx' } });
      }
    }
  }
  const htmlFiles = await listFiles(path.join(output, 'public'));
  for (const relative of htmlFiles.filter(file => file.endsWith('.html'))) {
    let html = await fs.readFile(path.join(output, 'public', relative), 'utf8');
    html = includesForHtml(html, 'public', config.include);
    await fs.writeFile(path.join(output, 'public', relative), html);
  }
  console.log(`Build ${mode} terminÃÂ© : build/ (seuls TypeScript/TSX compilÃÂ©s)`);
}
function mime(file) {
  return ({ '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.gif':'image/gif', '.ico':'image/x-icon', '.wasm':'application/wasm' })[path.extname(file).toLowerCase()] || 'application/octet-stream';
}
function safeResolve(root, relative) {
  const candidate = path.resolve(root, relative);
  return candidate === root || candidate.startsWith(root + path.sep) ? candidate : null;
}
function responseFacade(res) {
  return {
    status(code) { res.statusCode = code; return this; },
    set(name, value) { res.setHeader(name, value); return this; },
    header(name, value) { res.setHeader(name, value); return this; },
    json(value) { if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(value)); },
    send(value) { res.end(value); },
    end(value) { res.end(value); },
    redirect(url, code = 302) { res.statusCode = code; res.setHeader('Location', url); res.end(); }
  };
}
async function runPython(scriptPath, requestInfo) {
  return new Promise((resolve, reject) => {
    const runner = `import json, runpy, sys
request = json.load(sys.stdin)
handler = runpy.run_path(sys.argv[1]).get("handler")
if not callable(handler):
    raise RuntimeError("Python API must define handler(request)")
result = handler(request)
print(json.dumps(result if result is not None else {}, ensure_ascii=False))
`;
    const child = spawn('python3', ['-c', runner, scriptPath], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => stdout += chunk); child.stderr.on('data', chunk => stderr += chunk);
    child.on('error', reject);
    child.on('close', code => {
      if (code !== 0) return reject(new Error(stderr || `Python exited (${code})`));
      try { resolve(JSON.parse(stdout)); } catch { reject(new Error(`Le script Python doit ÃÂ©crire un JSON sur stdout. Sortie: ${stdout}\n${stderr}`)); }
    });
    child.stdin.end(JSON.stringify(requestInfo));
  });
}
async function findApiScript(apiRoot, pathname) {
  const clean = pathname.replace(/^\/api\/?/, '').replace(/^\/+|\/+$/g, '');
  const parts = clean ? clean.split('/').filter(Boolean) : [];
  const candidates = [];
  if (clean) candidates.push(clean, `${clean}/index`); else candidates.push('index');
  for (let length = parts.length - 1; length >= 1; length--) candidates.push(`${parts.slice(0, length).join('/')}/404`);
  if (clean !== '404') candidates.push('404');
  for (const name of [...new Set(candidates)]) {
    const hasExtension = Boolean(path.extname(name));
    const extensions = hasExtension ? [''] : API_EXTENSIONS;
    for (const ext of extensions) {
      const file = safeResolve(apiRoot, name + ext);
      if (file && await exists(file) && (await fs.stat(file)).isFile()) return file;
    }
  }
  return null;
}
async function executeApi(script, req, res) {
  const parsed = new URL(req.url, 'http://localhost');
  const reqInfo = { method: req.method, url: req.url, path: parsed.pathname, query: Object.fromEntries(parsed.searchParams), headers: req.headers, body: req.body };
  if (path.extname(script) === '.py') {
    const result = await runPython(script, reqInfo);
    if (result.headers) for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
    res.statusCode = Number(result.status || 200); res.end(result.body ?? ''); return;
  }
  let module;
  if (path.extname(script) === '.cjs') module = createRequire(import.meta.url)(script);
  else module = await import(pathToFileURL(script).href + `?simplysite=${Date.now()}`);
  const handler = module.default || module.handler || module;
  if (typeof handler !== 'function') throw new Error(`API ${script} doit exporter une fonction (default ou handler).`);
  const facade = responseFacade(res);
  const returned = await handler(req, facade);
  if (!res.writableEnded && returned !== undefined) {
    if (typeof returned === 'object') facade.json(returned); else facade.send(String(returned));
  } else if (!res.writableEnded) res.end();
}
export function startServer({ port = Number(process.env.PORT || 3000) } = {}) {
  const publicDir = path.join(ROOT, 'build', 'public');
  const apiDir = path.join(ROOT, 'build', 'api');
  const phpDir = path.join(ROOT, 'build', 'php');
  const config = JSON.parse(readFileSync(path.join(ROOT, 'simplysite.json'), 'utf8'));
  const priority = config.priority || DEFAULT_CONFIG.priority;
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      req.body = await new Promise((resolve, reject) => {
        const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
          const raw = Buffer.concat(chunks).toString(); if (!raw) return resolve(null);
          if ((req.headers['content-type'] || '').includes('application/json')) { try { resolve(JSON.parse(raw)); } catch { resolve(raw); } } else resolve(raw);
        }); req.on('error', reject);
      });
      const routeOrder = Object.entries(config.folders || DEFAULT_CONFIG.folders).sort((a, b) => priorityFor(a[0], priority) - priorityFor(b[0], priority));
      for (const [folder, type] of routeOrder) {
        if (type === 'typescript' || type === 'tsx') {
          let relative;
          try { relative = decodeURIComponent(url.pathname).replace(/^\/+/, ''); }
          catch { res.statusCode = 400; res.end('Bad Request'); return; }
          if (!relative) relative = 'index';
          const extension = type === 'tsx' ? '.tsx' : '.ts';
          if (path.extname(relative) === extension) relative = relative.slice(0, -extension.length);
          const sourceFile = safeResolve(path.join(ROOT, folder), relative + extension);
          if (sourceFile && await exists(sourceFile) && (await fs.stat(sourceFile)).isFile()) {
            const outputRoot = path.join(publicDir, 'js', ...(type === 'tsx' ? ['tsx'] : []));
            const outputFile = safeResolve(outputRoot, relative + '.js');
            if (outputFile && await exists(outputFile) && (await fs.stat(outputFile)).isFile()) {
              res.writeHead(200, { 'Content-Type': mime(outputFile) });
              res.end(await fs.readFile(outputFile));
              return;
            }
          }
        }
        if (type === 'api') {
          const script = await findApiScript(apiDir, url.pathname);
          if (script) { await executeApi(script, req, res); return; }
        }
        if (type === 'php') {
          let relative;
          try { relative = decodeURIComponent(url.pathname).replace(/^\/+/, ''); }
          catch { res.statusCode = 400; res.end('Bad Request'); return; }
          if (!relative) relative = 'index.php';
          let requested = safeResolve(phpDir, relative);
          if (!requested) { res.statusCode = 403; res.end('Forbidden'); return; }
          if (await exists(requested) && (await fs.stat(requested)).isDirectory()) requested = path.join(requested, 'index.php');
          if (!(await exists(requested)) && !path.extname(relative)) {
            const phpCandidate = safeResolve(phpDir, relative + '.php');
            if (phpCandidate && await exists(phpCandidate)) requested = phpCandidate;
          }
          if (await exists(requested) && (await fs.stat(requested)).isFile()) {
            if (path.extname(requested).toLowerCase() === '.php') {
              res.statusCode = 501;
              res.setHeader('Content-Type', 'text/plain; charset=utf-8');
              res.end('PHP execution is not available yet. PHP files are mapped to the site root but require a PHP runtime.');
              return;
            }
            res.writeHead(200, { 'Content-Type': mime(requested) });
            res.end(await fs.readFile(requested));
            return;
          }
        }
        if (type === 'static') {
          let relative;
          try { relative = decodeURIComponent(url.pathname).replace(/^\/+/, ''); }
          catch { res.statusCode = 400; res.end('Bad Request'); return; }
          if (!relative) relative = 'index.html';
          let requested = safeResolve(publicDir, relative);
          if (!requested) { res.statusCode = 403; res.end('Forbidden'); return; }
          if (await exists(requested) && (await fs.stat(requested)).isDirectory()) requested = path.join(requested, 'index.html');
          if (!(await exists(requested)) && !path.extname(relative)) {
            const htmlCandidate = safeResolve(publicDir, relative + '.html');
            if (htmlCandidate && await exists(htmlCandidate) && (await fs.stat(htmlCandidate)).isFile()) requested = htmlCandidate;
          }
          if (await exists(requested) && (await fs.stat(requested)).isFile()) {
            res.writeHead(200, { 'Content-Type': mime(requested) });
            res.end(await fs.readFile(requested));
            return;
          }
        }
      }
      const apiNotFound = path.join(apiDir, '404.html');
      if (url.pathname.startsWith('/api/') && await exists(apiNotFound)) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(await fs.readFile(apiNotFound));
        return;
      }
      const notFound = path.join(publicDir, '404.html');
      res.statusCode = 404;
      if (await exists(notFound)) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(await fs.readFile(notFound));
      } else res.end('Not Found');
    } catch (error) { console.error('SimplySite request error:', error); if (!res.headersSent) res.statusCode = 500; res.end('Internal Server Error'); }
  });
  server.listen(port, () => console.log(`SimplySite server : http://localhost:${port}`));
  return server;
}
