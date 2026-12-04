# Livraison : défi CAPCOD « Making-of automatisé »

**Équipe LOCALHOST** (G1, G2 et G3), Nuit de l'Info 2026, du 3 décembre 15h39 au 4 décembre 7h01 (heure de Nouakchott).

Notre accroche : la nuit est retransmise comme un **match de foot en direct**. LOCALHOST joue contre **la Fatigue et les Bugs** ; chaque commit, PR, bug ou photo devient une action du match, commentée par une IA.

## Liens

| Quoi | Lien |
|---|---|
| Le direct (site public) | https://la-nuit-en-direct.onrender.com |
| Le résumé automatique de la nuit | https://la-nuit-en-direct.onrender.com/resume |
| Le mode écran de salle | https://la-nuit-en-direct.onrender.com/tv |
| Le code (ce dépôt) | https://github.com/localhost-nuitinfo26/nuitinfo26-g1-s2/tree/defi-making-of |
| Réel / vidéo 1 | _à compléter_ |
| Réel / vidéo 2 | _à compléter_ |
| Posts réseaux sociaux | _à compléter_ |

## Ce qui est automatique

L'équipe code et prend des photos ; tout le reste se fait seul.

| Source | Ce qui se passe | Ressource dans ce dépôt |
|---|---|---|
| GitHub (push, PR, review, CI, déploiement, issues « objectif ») | Un événement du match, des points, un commentaire de l'IA | Hook : `server/src/webhooks/github.ts`, `server/src/domain/githubParse.ts` |
| Telegram | Une photo envoyée au bot reçoit une légende proposée par l'IA, puis elle est publiée en un clic | Bot : `server/src/webhooks/telegram.ts`, `server/scripts/set-telegram-webhook.ts` |
| Discord | Les commandes `/score`, `/energie` et `/encourager` depuis le serveur Discord | Plugin Discord : `server/src/webhooks/discord.ts`, `server/scripts/register-discord-commands.ts` |
| IA narratrice | Les commentaires, le journal chaque heure, le résumé final ; des textes de secours si l'IA tombe | `server/src/ai/` (prompts, modération, Gemini/Groq, secours) |
| Silence et heures de nuit | L'Alerte Fatigue (20 min sans activité), les animations de temps mort, l'usure de la nuit | `server/src/story/`, `server/src/jobs/scheduler.ts` |
| Public | Les votes, l'énergie collective, les pronostics, la voix du commentateur, le QR code | `web/src/` |

Le détail technique, l'installation et les règles du score sont dans le [README](README.md).

## Itérations

Chaque itération est un commit de la branche `defi-making-of` (heure UTC, soit l'heure de Nouakchott).

| Quand | Ajustement | Pourquoi |
|---|---|---|
| 03/12 01h04 | Première version : le direct, la TV, la Régie, GitHub, Telegram, Discord, l'IA | La base du making-of automatisé |
| 03/12 01h16 | Base de données Neon (Postgres) | Ne rien perdre si le serveur redémarre |
| 03/12 01h36 | Script `db:reset` | Effacer les données de test avant le coup d'envoi |
| 03/12 10h46 | Courbe du score « Le film du match » | Voir l'histoire de la nuit d'un coup d'œil : nous contre les bugs |
| 03/12 11h07 | Courbe visible avant le coup d'envoi | Le public voyait un trou à la place de la courbe |
| 03/12 11h17 | QR code de la TV déplacé | Il cachait la courbe sur l'écran de salle |
| 03/12 11h57 | La TV s'adapte à toutes les tailles d'écran | Sur un petit écran, le bas passait sous le bandeau |
| 03/12 12h11 | Maintien en éveil du serveur | L'hébergeur gratuit endormait le site, et le bot Telegram répondait en retard |

_À compléter avec ce qui a changé pendant la nuit._

## Ce que nous avons appris

_À compléter le matin : les échecs, les succès, les hauts et les bas de la nuit._
