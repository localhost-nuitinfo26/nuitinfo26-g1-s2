import type { Live } from './live.js';
import { registerPredictionHooks } from './community/predictions.js';
import { registerPhotoResume } from './community/photos.js';

/** Branche les modules qui réagissent aux événements (utilisé par le serveur et par les tests). */
export function wireLive(live: Live) {
  registerPredictionHooks(live);
  registerPhotoResume(live);
  return live;
}
