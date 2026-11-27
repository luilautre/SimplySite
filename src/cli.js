import { initProject, buildProject, startServer } from './index.js';

export async function run(args) {
  const command = args[0] || 'help';
  if (command === 'init') return initProject(args[1] || '.');
  if (command === 'build') return buildProject();
  if (command === 'dev') {
    await buildProject({ mode: 'dev' });
    return startServer({ watch: true });
  }
  if (command === 'start') {
    await buildProject({ mode: 'start' });
    return startServer();
  }
  console.log(`SimplySite ${command}\n\nCommands:\n  simplysite init [directory]  Create a project\n  simplysite build             Compile the project\n  simplysite dev               Build and serve (watch mode)\n  simplysite start             Build and serve\n`);
}
