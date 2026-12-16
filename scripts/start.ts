// `npm start`: runs the app in production mode (serves the built files from dist/).
// Run `npm run build` first. For day-to-day work use `npm run dev` instead.
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'production';

const indexFile = path.resolve(process.cwd(), 'dist', 'index.html');
if (!fs.existsSync(indexFile)) {
  console.error('No production build found. Run "npm run build" first, then "npm start".');
  process.exit(1);
}

await import('../server.ts');
