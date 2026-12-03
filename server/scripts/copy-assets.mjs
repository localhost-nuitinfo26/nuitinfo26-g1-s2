// Copie les migrations SQL à côté du code compilé (tsc ne copie que le TypeScript).
import { cpSync } from 'node:fs';
cpSync(new URL('../src/db/migrations', import.meta.url), new URL('../dist/db/migrations', import.meta.url), { recursive: true });
console.log('Migrations SQL copiées dans dist/db/migrations');
