/**
 * Point d'entrée production : `npm run build` puis `node server.js` (ou `npm start`).
 * Développement : `npm run dev` (tsx + rechargement).
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const distEntry = join(__dirname, 'dist', 'server.js');

if (!existsSync(distEntry)) {
  console.error(
    '[stagestock-backend] Fichier dist/server.js introuvable.\n' +
      '  → Compilez avec : npm run build\n' +
      '  → Ou en dev : npm run dev'
  );
  process.exit(1);
}

await import(pathToFileURL(distEntry).href);
