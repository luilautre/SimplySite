#!/usr/bin/env node
import { run } from '../src/component-cli.js';
run(process.argv.slice(2)).catch(err => {
  console.error(`\n[SimplySite] ${err.message}`);
  process.exitCode = 1;
});
