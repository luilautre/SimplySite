import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildProject, startServer } from './index.js';
import { startComponentProxy } from './components.js';

export async function run(args) {
  const command = args[0] || 'help';
  if (command === 'init' || command === 'build') {
    const { run: originalRun } = await import('./cli.js');
    return originalRun(args);
  }
  if (command === 'dev' || command === 'start') {
    await buildProject({ mode: command });
    const config = JSON.parse(await readFile(path.join(process.cwd(), 'simplysite.json'), 'utf8'));
    const backend = startServer({ port: 0 });
    await new Promise((resolve, reject) => {
      backend.once('listening', resolve);
      backend.once('error', reject);
    });
    const proxy = startComponentProxy({
      port: Number(process.env.PORT || 3000),
      backend: backend.address().port,
      config
    });
    proxy.once('close', () => backend.close());
    return proxy;
  }
  console.log(`SimplySite ${command}\n\nCommands:\n  simplysite init [directory]  Create a project\n  simplysite build             Compile the project\n  simplysite dev               Build and serve with server-rendered components\n  simplysite start             Build and start the server`);
}
