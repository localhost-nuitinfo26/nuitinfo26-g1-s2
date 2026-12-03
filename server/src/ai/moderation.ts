/**
 * Modération des textes produits par l'IA, avant tout affichage.
 * Une réponse rejetée est remplacée par un texte de secours.
 */

const BLACKLIST = [
  'connard',
  'connasse',
  'salope',
  'pute',
  'putain',
  'merde',
  'enculé',
  'encule',
  'nique',
  'batard',
  'bâtard',
  'abruti',
  'débile',
  'debile',
  'crétin',
  'cretin',
  'idiot',
  'nul à chier',
  'fuck',
  'shit',
  'bitch',
  'nazi',
  'suicide',
  'drogue',
];

const GROUP = String.raw`(?:\bG[123]\b|\bgroupe\s*[123]\b|\bgroupe\s+(?:un|deux|trois)\b)`;
const RIVALRY_VERBS = String.raw`(?:bat|battent|battu|battre|devance|devancent|devancé|écrase|écrasent|écrasé|ecrase|domine|dominent|dominé|surclasse|surclassé|dépasse|dépassent|dépassé|depasse|humilie|vainc|vaincu|gagne\s+contre|l'emporte\s+sur|plus\s+fort\s+que|meilleur\s+que|meilleurs\s+que|mieux\s+que|en\s+tête\s+devant|leader|premier\s+du\s+classement|classement|rival|rivaux|rivalité|adversaire\s+de)`;

/** Phrase qui met en concurrence des groupes (« G1 bat G2 », « G2 devance G3 », « G3 est leader »…). */
const RIVALRY_PATTERNS = [
  new RegExp(`${GROUP}[^.!?]{0,60}${RIVALRY_VERBS}`, 'i'),
  new RegExp(`${RIVALRY_VERBS}[^.!?]{0,60}${GROUP}`, 'i'),
];

export function hasGroupRivalry(text: string): boolean {
  return RIVALRY_PATTERNS.some((r) => r.test(text));
}

export function hasBlacklistedWord(text: string): boolean {
  const t = text.toLowerCase();
  return BLACKLIST.some((w) => new RegExp(`(^|[^\\p{L}])${w}([^\\p{L}]|$)`, 'u').test(t));
}

/** Nettoyage : guillemets autour, préfixes du type « Commentaire : », espaces multiples, markdown. */
export function cleanAiText(text: string): string {
  const stripQuotes = (s: string) => s.replace(/^["«“'\s]+|["»”'\s]+$/g, '');
  // « Voici une proposition :\n"La légende" » → on ne garde que la légende.
  const lines = text.trim().split('\n');
  if (lines.length > 1 && /:\s*$/.test(lines[0])) text = lines.slice(1).join(' ');
  return stripQuotes(stripQuotes(text.replace(/\*\*|__|`/g, '')).replace(/^\s*(commentaire|légende|legende|réponse|reponse)\s*:\s*/i, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ModerationResult {
  ok: boolean;
  text: string;
  reason?: 'empty' | 'too_long' | 'blacklist' | 'rivalry' | 'email';
}

export function moderate(raw: string | null | undefined, maxLength: number): ModerationResult {
  const text = cleanAiText(raw ?? '');
  if (!text) return { ok: false, text, reason: 'empty' };
  if (text.length > maxLength) return { ok: false, text, reason: 'too_long' };
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text)) return { ok: false, text, reason: 'email' };
  if (hasBlacklistedWord(text)) return { ok: false, text, reason: 'blacklist' };
  if (hasGroupRivalry(text)) return { ok: false, text, reason: 'rivalry' };
  return { ok: true, text };
}
