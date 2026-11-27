import { initProject, buildProject, startServer } from './index.js';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';


const FRAMEWORK_REPOSITORY = 'github:luilautre/simplysite';
const UPDATE_CHECK_INTERVAL = 5 * 60 * 1000;

async function getInstalledCommit() {
  try {
    const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
    const resolved = lock.packages?.['node_modules/simplysite']?.resolved
      || lock.dependencies?.simplysite?.resolved
      || '';
    return resolved.match(/#([a-f0-9]{40})$/i)?.[1] || null;
  } catch {
    return null;
  }
}

async function getLatestCommit() {
  const response = await fetch('https://api.github.com/repos/luilautre/SimplySite/commits/main', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'SimplySite-Dev-Update-Checker' },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`GitHub a répondu HTTP ${response.status}`);
  return (await response.json()).sha;
}

function runNpmInstall() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm',
      ['install', FRAMEWORK_REPOSITORY], {
        cwd: process.cwd(), stdio: 'inherit', shell: process.platform === 'win32'
      });
    child.once('error', reject);
    child.once('close', code => code === 0
      ? resolve()
      : reject(new Error(`npm install s'est terminé avec le code ${code}`)));
  });
}

function restartDevServer(server) {
  console.log('\\n[SimplySite] Redémarrage avec la nouvelle version...');
  server.close(() => {
    const child = spawn(process.execPath, [process.argv[1], ...process.argv.slice(2)], {
      cwd: process.cwd(), env: process.env, stdio: 'inherit'
    });
    child.once('spawn', () => process.exit(0));
    child.once('error', error => {
      console.error('[SimplySite] Impossible de relancer le serveur :', error);
      process.exit(1);
    });
  });
  server.closeAllConnections?.();
}

function watchFrameworkUpdates(server) {
  let checking = false;
  let updating = false;
  async function check() {
    if (checking || updating) return;
    checking = true;
    try {
      const [installed, latest] = await Promise.all([getInstalledCommit(), getLatestCommit()]);
      if (!installed) {
        console.warn('[SimplySite] Version installée introuvable dans package-lock.json ; vérification ignorée.');
        return;
      }
      if (installed === latest) return;
      updating = true;
      console.log('[SimplySite] Mise à jour détectée sur GitHub.');
      await runNpmInstall();
      console.log('[SimplySite] Mise à jour installée.');
      restartDevServer(server);
    } catch (error) {
      console.warn('[SimplySite] Vérification/mise à jour impossible :', error.message);
    } finally {
      checking = false;
    }
  }
  const initialCheck = setTimeout(check, 30000);
  const interval = setInterval(check, UPDATE_CHECK_INTERVAL);
  initialCheck.unref?.();
  interval.unref?.();
}

export async function run(args) {
  const command = args[0] || 'help';
  if (command === 'init') return initProject(args[1] || '.');
  if (command === 'build') return buildProject();
  if (command === 'dev') {
    await buildProject({ mode: 'dev' });
    const server = startServer({ watch: true });
    watchFrameworkUpdates(server);
    return server;
  }
  if (command === 'start') {
    await buildProject({ mode: 'start' });
    return startServer();
  }
  console.log(`SimplySite ${command}\n\nCommands:\n  simplysite init [directory]  Create a project\n  simplysite build             Compile the project\n  simplysite dev               Build and serve (watch mode + framework updates)\n  simplysite start             Build and serve\n`);
}
