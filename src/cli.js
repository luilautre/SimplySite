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
  console.log(`Simplicity ${command}\n\nCommands:\n  simplicity init [directory]  Create a project\n  simplicity build             Compile the project\n  simplicity dev               Build and serve (watch mode)\n  simplicity start             Build and serve\n`);
}
