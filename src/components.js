import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import { build as esbuild } from 'esbuild';

const DEFAULT_COMPONENT_FOLDERS = ['public/', 'php/', 'src/'];
const EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx']);
const compiled = new Map();

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

const jsxBanner = `const __simplysite = {
  Fragment: Symbol.for('simplysite.fragment'),
  h(type, props, ...children) { return { type, props: props || {}, children }; }
};`;

function renderNode(node) {
  if (node === null || node === undefined || node === false || node === true) return '';
  if (Array.isArray(node)) return node.map(renderNode).join('');
  if (typeof node !== 'object') return escapeHtml(node);
  if (node.type === Symbol.for('simplysite.fragment')) return node.children.map(renderNode).join('');
  const attributes = Object.entries(node.props || {}).map(([rawName, value]) => {
    if (rawName === 'key' || rawName === 'ref' || /^on/i.test(rawName) || value == null || value === false) return '';
    const name = rawName === 'className' ? 'class' : rawName === 'htmlFor' ? 'for' : rawName;
    if (value === true) return ` ${name}`;
    return ` ${name}="${escapeHtml(value)}"`;
  }).join('');
  const voidElement = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i.test(node.type);
  return `<${node.type}${attributes}>${voidElement ? '' : `${node.children.map(renderNode).join('')}</${node.type}>`}`;
}

function parseAttributeValue(value) {
  if (value === undefined) return true;
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) return value.slice(1, -1);
  if (value.startsWith('{') && value.endsWith('}')) {
    const raw = value.slice(1, -1).trim();
    if (raw === 'true') return true;
    if (raw === 'false' || raw === 'null') return raw === 'false' ? false : null;
    if (/^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
    return raw;
  }
  return value;
}

function parseAttributes(source) {
  const attributes = [];
  const pattern = /([^\s=/>]+)(?:\s*=\s*("[^"]*"|'[^']*'|\{[^}]*\}|[^\s>]+))?/g;
  let match;
  while ((match = pattern.exec(source))) attributes.push([match[1], parseAttributeValue(match[2])]);
  return attributes;
}

async function componentFor(name, config, root) {
  const configured = config.componentFolders ?? DEFAULT_COMPONENT_FOLDERS;
  const folders = config.folders || {};
  for (const folder of configured) {
    if (!Object.hasOwn(folders, folder)) continue;
    const relative = `${name}`;
    for (const extension of EXTENSIONS) {
      const file = path.resolve(root, folder, relative + extension);
      if (!file.startsWith(path.resolve(root, folder) + path.sep)) continue;
      try {
        const stat = await fs.stat(file);
        if (!stat.isFile()) continue;
        const cacheKey = `${file}:${stat.mtimeMs}`;
        if (!compiled.has(cacheKey)) {
          const source = await fs.readFile(file, 'utf8');
          const functionDeclaration = new RegExp(`\\bfunction\\s+${name}\\s*\\(`).test(source);
          const hasDefaultExport = /export\s+default\s/.test(source);
          const contents = functionDeclaration && !hasDefaultExport
            ? `${source}\nexport { ${name} as default };`
            : source;
          const loader = extension === '.tsx' ? 'tsx' : extension === '.ts' ? 'ts' : extension === '.jsx' ? 'jsx' : 'jsx';
          const result = await esbuild({
            stdin: { contents, resolveDir: path.dirname(file), sourcefile: file, loader },
            bundle: true, write: false, platform: 'node', format: 'esm', target: 'node18',
            jsxFactory: '__simplysite.h', jsxFragment: '__simplysite.Fragment',
            banner: { js: jsxBanner }
          });
          const code = result.outputFiles[0].text;
          compiled.set(cacheKey, import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`));
        }
        const module = await compiled.get(cacheKey);
        const component = module.default || module[name];
        if (typeof component === 'function') return component;
      } catch (error) {
        throw new Error(`Impossible de charger le composant ${name} (${file}) : ${error.message}`);
      }
    }
  }
  return null;
}

async function renderComponents(html, config, root) {
  const token = /<\/?([A-Z][A-Za-z0-9_$]*)\b([^<>]*?)>/g;
  let result = '';
  let cursor = 0;
  let match;
  while ((match = token.exec(html))) {
    if (match[0].startsWith('</')) continue;
    const name = match[1];
    const isSelfClosing = /\/\s*>$/.test(match[0]);
    let body = '';
    let end = token.lastIndex;
    if (!isSelfClosing) {
      const closing = new RegExp(`<\\/?${name}\\b[^<>]*>`, 'g');
      closing.lastIndex = token.lastIndex;
      let depth = 1;
      let part;
      while ((part = closing.exec(html))) {
        if (part[0].startsWith('</')) depth--;
        else if (!/\/\s*>$/.test(part[0])) depth++;
        if (depth === 0) {
          body = html.slice(token.lastIndex, part.index);
          end = closing.lastIndex;
          break;
        }
      }
      if (depth !== 0) continue;
    }
    result += html.slice(cursor, match.index);
    const component = await componentFor(name, config, root);
    if (!component) {
      result += html.slice(match.index, end);
    } else {
      const children = body ? await renderComponents(body, config, root) : '';
      const args = parseAttributes(match[2].replace(/\/\s*$/, '')).map(([, value]) => value);
      if (body) args.push(children);
      result += renderNode(await component(...args));
    }
    cursor = end;
    token.lastIndex = end;
  }
  return result + html.slice(cursor);
}

export function startComponentProxy({ port = Number(process.env.PORT || 3000), backend, config, root = process.cwd() } = {}) {
  const proxy = http.createServer((req, res) => {
    const upstream = http.request({
      hostname: '127.0.0.1', port: backend, method: req.method, path: req.url, headers: req.headers
    }, upstreamResponse => {
      const chunks = [];
      upstreamResponse.on('data', chunk => chunks.push(chunk));
      upstreamResponse.on('end', async () => {
        const body = Buffer.concat(chunks);
        const contentType = String(upstreamResponse.headers['content-type'] || '');
        const headers = { ...upstreamResponse.headers };
        delete headers['transfer-encoding'];
        if (contentType.includes('text/html')) {
          try {
            const rendered = await renderComponents(body.toString('utf8'), config, root);
            const output = Buffer.from(rendered);
            headers['content-length'] = output.length;
            res.writeHead(upstreamResponse.statusCode || 200, headers);
            res.end(output);
          } catch (error) {
            console.error('[SimplySite] Erreur de rendu de composant :', error);
            res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Erreur lors du rendu du composant.');
          }
        } else {
          headers['content-length'] = body.length;
          res.writeHead(upstreamResponse.statusCode || 200, headers);
          res.end(body);
        }
      });
    });
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end('SimplySite backend unavailable');
    });
    req.pipe(upstream);
  });
  proxy.listen(port, () => console.log(`SimplySite server : http://localhost:${port}`));
  return proxy;
}
