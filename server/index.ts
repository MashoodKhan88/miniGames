import { existsSync } from 'node:fs';
import { createApp } from './app.ts';
import { lanOrigin } from './lan.ts';

const dev = process.argv.includes('--dev');
const port = Number(process.env.PORT ?? 3000);

if (!dev && !existsSync(new URL('../dist/index.html', import.meta.url))) {
  console.error('The game has not been built yet. Run "npm run build" first, or "npm run dev" to work on it.');
  process.exit(1);
}

try {
  const app = await createApp({ port, mode: dev ? 'dev' : 'production' });
  console.log(`\n  Paint Arena is running\n\n  On this computer:    http://localhost:${app.port}`);
  const lan = lanOrigin(app.port);
  if (lan) console.log(`  On the same network: ${lan}`);
  console.log('');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
  console.error(`Port ${port} is already in use. Stop whatever is using it, or set PORT to another number.`);
  process.exit(1);
}
