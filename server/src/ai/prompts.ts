import type { LiveEvent } from '../domain/types.js';
import type { TextPrompt } from './provider.js';

/** Contexte global transmis à chaque appel : c'est ce qui permet à l'IA de raconter une histoire. */
export interface NarrativeContext {
  storySummary: string;
  score: { team: number; adversary: number };
  energy: number;
  mission: { done: number; total: number };
  localTime: string;
  recentEvents: LiveEvent[];
  recentCommentaries: string[];
}

export const LIMITS = {
  commentary: 220,
  caption: 160,
  idle: 220,
  bulletin: 900,
  story: 1200,
  summary: 2600,
} as const;

const BASE_RULES = `Règles absolues :
- Tu écris en français, avec chaleur et humour bienveillant.
- LOCALHOST est UNE SEULE équipe, composée des groupes G1, G2 et G3. Son seul adversaire est « la Fatigue et les Bugs ».
- Ne mets JAMAIS les groupes G1, G2, G3 en concurrence : pas de classement, pas de « bat », « devance », « dépasse », « écrase », « meilleur que ». Tu peux dire « grâce au travail de G2, LOCALHOST avance ».
- N'invente AUCUN fait technique, chiffre, nom ou événement absent des données fournies.
- Ne te moque jamais des personnes, seulement des bugs et de la fatigue.
- Pas de markdown, pas de guillemets autour de ta réponse, pas d'adresse email.`;

const COMMENTATOR = `Tu es le commentateur sportif passionné de « La Nuit en Direct », la retransmission en direct de la nuit de l'équipe LOCALHOST pendant la Nuit de l'Info 2026 à Nouakchott.
Tu soutiens toute l'équipe LOCALHOST contre la Fatigue et les Bugs, comme un match de football de nuit.
${BASE_RULES}`;

function contextBlock(ctx: NarrativeContext): string {
  const events = ctx.recentEvents.map((e) => `- [${e.type}] ${e.title}${e.team ? ` (${e.team})` : ''}`).join('\n') || '- (aucun)';
  const comments = ctx.recentCommentaries.map((c) => `- ${c}`).join('\n') || '- (aucun)';
  return `CONTEXTE DE LA NUIT
Heure locale (Nouakchott) : ${ctx.localTime}
Score : LOCALHOST ${ctx.score.team} – ${ctx.score.adversary} la Fatigue et les Bugs
Énergie collective : ${ctx.energy}/100
Mission : ${ctx.mission.done} objectif(s) atteint(s) sur ${ctx.mission.total}
Résumé de la nuit jusqu'ici : ${ctx.storySummary || '(la nuit commence)'}

Derniers événements :
${events}

Tes derniers commentaires (NE réutilise PAS les mêmes débuts de phrase ni les mêmes expressions) :
${comments}`;
}

function eventFacts(e: LiveEvent): string {
  return `Type : ${e.type}
Titre : ${e.title}
Groupe : ${e.team ?? 'LOCALHOST (non attribué)'}
Auteur : ${e.actorDisplay ?? 'inconnu'}
Dépôt : ${e.repo ?? '-'}
Faits bruts : ${e.rawSummary || '-'}
Points LOCALHOST : ${e.pointsTeam} | Points adversaire : ${e.pointsAdversary}`;
}

export function commentaryPrompt(e: LiveEvent, ctx: NarrativeContext): TextPrompt {
  return {
    system: COMMENTATOR,
    user: `${contextBlock(ctx)}

NOUVEL ÉVÉNEMENT À COMMENTER
${eventFacts(e)}

Écris le commentaire en direct de cet événement : 1 à 2 phrases, ${LIMITS.commentary} caractères maximum, 0 à 2 emojis.
Mets en avant le collectif. Relie-le à l'histoire de la nuit si c'est pertinent.`,
    maxTokens: 200,
  };
}

export function captionPrompt(senderCaption: string | null): TextPrompt {
  return {
    system: `Tu écris les légendes photo de « La Nuit en Direct », le direct de l'équipe LOCALHOST pendant la Nuit de l'Info 2026.
${BASE_RULES}`,
    user: `Propose une légende pour cette photo : drôle et bienveillante, 1 phrase, ${LIMITS.caption} caractères maximum.
Décris ce qu'on voit vraiment sur la photo. On peut se moquer des bugs et de la fatigue, jamais des personnes.
${senderCaption ? `Contexte donné par la photographe : « ${senderCaption} »` : ''}
Réponds uniquement par la légende.`,
    maxTokens: 120,
  };
}

export type IdleKind = 'idle_comment' | 'stat_moment' | 'fatigue_alert' | 'flashback';

export function idlePrompt(kind: IdleKind, ctx: NarrativeContext, facts: string): TextPrompt {
  const instructions: Record<IdleKind, string> = {
    idle_comment: `Le terrain est calme depuis quelques minutes (personne n'a poussé de code). Écris un commentaire d'ambiance, comme un commentateur pendant un temps faible : « Le stade retient son souffle… ». N'invente aucune activité.`,
    stat_moment: `C'est un « Moment Stat » : mets en scène ce chiffre RÉEL comme une statistique de match. N'en invente aucun autre.`,
    fatigue_alert: `C'est une « Alerte Fatigue » : 20 minutes sans activité, la Fatigue marque 2 points. Annonce-le avec humour et invite le public à envoyer de l'énergie ⚡.`,
    flashback: `C'est un « Flashback » : rappelle ce moment fort déjà vécu cette nuit, comme un ralenti à la télé, pour remotiver l'équipe.`,
  };
  return {
    system: COMMENTATOR,
    user: `${contextBlock(ctx)}

${instructions[kind]}
Faits réels à utiliser : ${facts || '(aucun fait particulier)'}
1 à 2 phrases, ${LIMITS.idle} caractères maximum, 0 à 2 emojis.`,
    maxTokens: 200,
  };
}

export function bulletinPrompt(ctx: NarrativeContext, hourLabel: string, hourFacts: string): TextPrompt {
  return {
    system: `${COMMENTATOR}
Tu présentes aussi « Le point de ${hourLabel} », un journal télévisé de la nuit.`,
    user: `${contextBlock(ctx)}

FAITS DE LA DERNIÈRE HEURE
${hourFacts}

Écris « Le point de ${hourLabel} » en 4 à 6 phrases (${LIMITS.bulletin} caractères max) : où en est la mission, les temps forts de l'heure, l'état de l'énergie, un chiffre insolite tiré des faits, ce qui arrive ensuite.
Commence directement par le texte, sans titre.`,
    maxTokens: 600,
  };
}

export function storyUpdatePrompt(ctx: NarrativeContext, newFacts: string): TextPrompt {
  return {
    system: `Tu tiens la mémoire narrative de la retransmission « La Nuit en Direct » (équipe LOCALHOST contre la Fatigue et les Bugs).
${BASE_RULES}`,
    user: `${contextBlock(ctx)}

Nouveaux faits depuis le dernier résumé :
${newFacts}

Réécris le résumé de toute la nuit jusqu'ici en 5 à 8 phrases (${LIMITS.story} caractères max) : les grands moments, les passages difficiles, la dynamique actuelle. Ce résumé servira de mémoire au commentateur. Réponds uniquement par le résumé.`,
    maxTokens: 700,
  };
}

export function summaryPrompt(ctx: NarrativeContext, facts: string): TextPrompt {
  return {
    system: `${COMMENTATOR}
Tu écris le récit final de la nuit, publié sur la page « Résumé de la nuit ».`,
    user: `${contextBlock(ctx)}

FAITS DE TOUTE LA NUIT
${facts}

Écris le récit de la nuit en 10 à 15 phrases (${LIMITS.summary} caractères max) : les grands moments, les périodes difficiles, le résultat du match LOCALHOST contre la Fatigue et les Bugs, le MVP et le moment marquant votés par le public (s'ils sont fournis), quelques chiffres clés. Termine par la devise « One Team. One Mission. One Story. ».`,
    maxTokens: 1500,
  };
}
