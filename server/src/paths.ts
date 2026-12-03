import { fileURLToPath } from 'node:url';

/** Racine du dépôt (fonctionne depuis server/src en dev comme depuis server/dist en production). */
export const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
export const WEB_DIST_DIR = fileURLToPath(new URL('../../web/dist/', import.meta.url));
