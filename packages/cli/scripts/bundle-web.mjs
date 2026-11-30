import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const webDist = resolve(here, '../../web/dist');
const target = resolve(here, '../dist/web');

if (!existsSync(join(webDist, 'index.html'))) {
  process.stderr.write(
    `Built web app not found at ${webDist}. Run "pnpm --filter @cooperationai/web build" first.\n`,
  );
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(webDist, target, { recursive: true });
