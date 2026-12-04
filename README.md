# 🌙 La Nuit en Direct

**LOCALHOST contre la Fatigue et les Bugs** : le making-of automatisé de l'équipe LOCALHOST pour la Nuit de l'Info 2026 (défi CAPCOD « Making-of automatisé »).

> One Team. One Mission. One Story.

**Livraison du défi** (liens, réels, itérations) : voir [LIVRAISON.md](LIVRAISON.md).

La nuit est retransmise comme un **match en direct**, commenté par une **IA narratrice**. L'adversaire n'est pas un autre groupe : G1, G2 et G3 jouent ensemble et affrontent **la Fatigue et les Bugs**. Tout ce qui est raconté vient d'un vrai événement (GitHub, photo validée, vote du public…).

| Page | Rôle |
|---|---|
| `/` | Le direct : score, mission, énergie collective, fil commenté, pronostics, photos, ticker |
| `/tv` | Mode projection pour la salle (plein écran, rotation toutes les 20 s) |
| `/resume` | Le résumé de la nuit, généré au coup de sifflet final |
| `/regie` | Régie et centre de commande (protégée par `ADMIN_TOKEN`) |

---

## Sommaire

- [Démarrage local](#démarrage-local)
- [Guide de mise en place, pas à pas](#guide-de-mise-en-place-pas-à-pas)
- [Comment ça marche](#comment-ça-marche)
- [Règles du match](#règles-du-match)
- [Plan B le soir J](#plan-b-le-soir-j)
- [Sécurité et vie privée](#sécurité-et-vie-privée)
- [Structure du dépôt](#structure-du-dépôt)

---

## Démarrage local

Prérequis : **Node.js 22+**. PostgreSQL est facultatif en local : sans `DATABASE_URL`, tout reste en mémoire.

```bash
npm install
cp .env.example .env          # puis remplir au moins GITHUB_WEBHOOK_SECRET et ADMIN_TOKEN
npm run dev                   # serveur Express sur http://localhost:3000
npm run dev:web               # front Vite sur http://localhost:5173 (proxy vers l'API)
```

En production (et pour tester le build) : `npm run build && npm start`, tout est servi sur le port 3000.

### Démo devant le jury (sans attendre la vraie nuit)

Dans `.env`, placez la fenêtre de la nuit autour de maintenant et accélérez l'horloge des temps morts :

```bash
NIGHT_START=<maintenant moins 5 min, ex. 2026-12-02T20:00:00+00:00>
NIGHT_END=<maintenant plus 3 h>
TIME_SCALE=20          # 1 minute réelle = 20 minutes de nuit pour les temps morts et les pronostics
```

Puis, serveur lancé :

```bash
npm run simulate -- --count 40 --speed 4 --silence 65
```

Le simulateur envoie une nuit réaliste **via les vrais webhooks signés** : objectifs, pushes, PR, merges, déploiements, échecs de CI, reverts, photos de démo (`server/scripts/fixtures/`), et deux silences qui déclenchent commentaires d'ambiance, Moments Stat, Alertes Fatigue et Flashbacks.

### Tests

```bash
npm test               # 72 tests : score, temps morts, modération IA, routes, limites par visiteur…
npm run typecheck
```

Le test de persistance PostgreSQL (écriture puis rechargement complet après « redémarrage ») ne tourne que si `TEST_DATABASE_URL` est défini, sur une base **jetable** (elle est vidée) :

```bash
docker run -d --rm --name nuit-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=nuit -p 55432:5432 postgres:16-alpine
TEST_DATABASE_URL=postgres://postgres:test@localhost:55432/nuit npm test
```

---

## Guide de mise en place, pas à pas

### 1. La base de données (Neon recommandé, ou Supabase)

1. Créez un projet gratuit sur [Neon](https://neon.tech) (ou Supabase).
2. Avec la CLI Neon (`npm i -g neon`) : `neon login`, puis `neon deploy` à la racine du dépôt (le projet est décrit dans `neon.ts`). Elle remplit `DATABASE_URL` (connexion via le pooler, pour l'application) et `DATABASE_URL_UNPOOLED` (connexion directe, pour les migrations) dans `.env`. Sans la CLI : copiez la chaîne de connexion dans `DATABASE_URL`.
3. Sur Render, recopiez ces deux valeurs dans les variables d'environnement du service.
4. Rien d'autre à faire : les migrations s'appliquent toutes seules au démarrage.

> Pas de SQLite ni de fichier local : le disque de Render est effacé à chaque redémarrage. Les photos sont stockées en base (WebP, 1280 px max, ~200 Ko).

### 2. Les clés d'IA (Gemini principal, Groq secours)

1. Créez une clé sur Google AI Studio → `GEMINI_API_KEY`, et une sur la console Groq → `GROQ_API_KEY`.
2. **Vérifiez les noms de modèles actuels** chez chaque fournisseur et renseignez `AI_MODEL_TEXT`, `AI_MODEL_VISION` (Gemini) et `GROQ_MODEL_TEXT`, `GROQ_MODEL_VISION`. Ils changent souvent : ils ne sont pas codés en dur.
3. Sans clé ou sans nom de modèle, le fournisseur est ignoré et le direct utilise ses **textes de secours** (plus de 10 par type d'événement). Le direct ne plante jamais.

### 3. Le bot Telegram (photos de Mariem)

1. Créez le bot avec **@BotFather** → `TELEGRAM_BOT_TOKEN`. Choisissez une longue chaîne aléatoire pour `TELEGRAM_WEBHOOK_SECRET`.
2. Une fois le service en ligne (étape 5) : `npm run telegram:set-webhook` (utilise `PUBLIC_BASE_URL`).
3. Mariem et la personne de secours envoient `/id` au bot ; mettez leurs identifiants dans `TELEGRAM_ALLOWED_USER_IDS` (séparés par des virgules).
4. Parcours : photo envoyée → recompression → légende proposée par l'IA → aperçu avec **✅ Publier / ✏️ Ma légende / ❌ Annuler** et le rappel « Toutes les personnes visibles sont d'accord ? » → publication en direct.
5. Commande `/annonce <texte>` : publie une annonce dans le direct.

### 4. Le webhook Discord (facultatif)

Paramètres du salon → Intégrations → Webhooks → copiez l'URL dans `DISCORD_WEBHOOK_URL`. Sont publiés : les moments forts, les photos, les journaux horaires, les pronostics, le coup d'envoi, la fin et le résumé (1 message toutes les 3 s au maximum). Vide = désactivé sans erreur.

> À vérifier : peut-on publier sur le Discord officiel de la Nuit de l'Info, ou faut-il votre propre serveur ?

#### Commandes Discord `/score`, `/energie`, `/encourager`, `/direct` (facultatif)

La communauté agit sur le direct **sans quitter Discord** : `/energie` remplit la jauge, `/encourager` affiche un message prédéfini dans le direct (« Depuis Discord : … »), `/score` et `/direct` donnent le score et le lien. Mêmes limites que sur le site (une énergie toutes les 10 s, un encouragement toutes les 15 s, par compte Discord). Aucun bot à faire tourner : Discord appelle le serveur, qui vérifie la signature Ed25519.

1. https://discord.com/developers/applications → **New Application** (« La Nuit en Direct »).
2. Onglet **General Information** : copiez **Application ID** dans `DISCORD_APP_ID` et **Public Key** dans `DISCORD_PUBLIC_KEY`.
3. Onglet **Bot** → **Reset Token** : copiez-le dans `DISCORD_BOT_TOKEN` (sur votre machine seulement, il ne sert qu'à l'étape 4).
4. `npm run discord:register` enregistre les commandes (ajoutez `DISCORD_GUILD_ID` pour qu'elles apparaissent tout de suite sur votre serveur) et affiche le lien d'invitation.
5. Une fois le site en ligne : **General Information → Interactions Endpoint URL** = `https://<votre-app>.onrender.com/webhooks/discord`, puis **Save** (Discord vérifie l'adresse immédiatement).
6. Ouvrez le lien d'invitation affiché à l'étape 4 pour ajouter l'application au serveur Discord.

### 5. Le déploiement sur Render

1. Sur Render : **New → Blueprint**, choisissez ce dépôt : `render.yaml` crée le service.
2. Remplissez les variables marquées « sync: false » (base, clés, URL publique…). `ADMIN_TOKEN`, `IP_HASH_SALT`, `GITHUB_WEBHOOK_SECRET` et `TELEGRAM_WEBHOOK_SECRET` sont générés : copiez-les depuis le tableau de bord.
3. Renseignez `PUBLIC_BASE_URL` (ex. `https://la-nuit-en-direct.onrender.com`).

### 6. Le webhook d'organisation GitHub

Dans l'organisation `localhost-nuitinfo26` → **Settings → Webhooks → Add webhook** :

- URL : `https://<service>.onrender.com/webhooks/github`
- Content type : `application/json`
- Secret : la valeur de `GITHUB_WEBHOOK_SECRET`
- Événements : *Pushes, Pull requests, Pull request reviews, Issues, Branch or tag creation, Repositories, Releases, Deployment statuses, Workflow runs*

GitHub envoie un `ping` : il doit recevoir `200`.

### 7. Les objectifs de la nuit

Créez le label **`objectif`** dans les dépôts, puis une issue par objectif dès l'annonce du sujet. Progression de la mission = objectifs fermés / total. Si `GITHUB_TOKEN` (lecture seule) est fourni, les issues existantes sont importées au démarrage.

### 8. La sonde UptimeRobot

Une sonde HTTP sur `https://<service>.onrender.com/healthz` toutes les 5 minutes : elle garde le service gratuit éveillé.

### 9. Le test final

`npm run simulate -- --url https://<service>.onrender.com` **avant la nuit** (avec `ALLOW_SIMULATE=true` temporairement pour les photos), puis videz la base (ou recréez la branche Neon) avant le coup d'envoi.

### Groupes et membres

`config/teams.json` (copie de `config/teams.example.json`) : groupes, couleurs, dépôts et **logins GitHub** des membres. Remplacez chaque `TODO`. L'équipe d'un événement est trouvée d'abord par le login de l'auteur, puis par le dépôt, sinon il est attribué à « LOCALHOST ». Le dépôt `nuitinfo26-making-of` est rattaché à la Régie et ne compte pas.

---

## Comment ça marche

```
GitHub (webhook d'organisation) ─┐
Telegram (webhook du bot) ───────┤
Public (énergie, pronostics…) ───┼─► Express ─► état en mémoire ─► PostgreSQL (écriture au fil de l'eau)
Horloge (chaque minute) ─────────┤        │
Régie ───────────────────────────┘        ├─► file IA (concurrence 1) ─► Gemini → Groq → textes de secours
                                          ├─► SSE /api/stream ─► /, /tv, /regie
                                          └─► Discord (moments forts)
```

- Les webhooks répondent **202 immédiatement** ; l'IA et Discord travaillent en tâche de fond.
- L'état de la nuit est tenu en mémoire (un seul serveur) et **écrit en base au fil de l'eau** ; au redémarrage il est rechargé, et les commentaires ou légendes non terminés sont relancés. Si la base tombe, le direct continue en mémoire et la Régie affiche l'erreur.
- **IA narratrice** : chaque appel reçoit la mémoire narrative de la nuit (réécrite à chaque journal horaire et après chaque moment fort), le score, l'énergie, la mission, l'heure, les 8 derniers événements et les 8 derniers commentaires (pour éviter les répétitions). 15 s de délai, 2 essais, puis fournisseur de secours, puis texte de secours. Toute réponse vide, trop longue, grossière ou **qui met les groupes en rivalité** est rejetée.
- **Temps morts** (silence de toute l'équipe) : commentaire d'ambiance à 8-12 min, Moment Stat à 15 min, Alerte Fatigue à 20 min (+2 pour la Fatigue, pronostic ouvert), Flashback à partir de 30 min. Une animation toutes les 6 min au maximum, aucune si un vrai événement arrive.
- **Énergie collective** (0 à 100) : +3 par commit, +10 par moment fort, +1 par clic du public (1 toutes les 10 s), +2 par encouragement ; −1 par minute, −2 après 2h du matin.
- **Pronostics** (« Interruptions de match ») : ouverts automatiquement (Alerte Fatigue ou toutes les 45 min) ou par la Régie, résolus automatiquement par les vrais événements.
- **Votes de fin de nuit** (90 dernières minutes) : MVP de LOCALHOST et moment marquant, dévoilés dans le résumé.
- **Horloge** : compte à rebours avant le match, coup d'envoi, journal « Le point de 3h » chaque heure pile, +1 pour la Fatigue à chaque heure pleine après minuit, coup de sifflet final et résumé.

---

## Pour la salle et le public

- **Voix du commentateur** : chaque nouveau commentaire est lu à voix haute par la synthèse vocale du navigateur (gratuite, sans serveur). Sur `/tv`, un clic sur l'écran l'active (touche **V** pour couper ou rallumer) ; sur la page publique, bouton **🎙️ Écouter**. Les emojis ne sont pas lus, et la voix saute les commentaires en retard pour rester en phase avec le direct.
- **Spectateurs en direct** : « 👀 37 en direct » en haut de la page et sur `/tv` (pages ouvertes en ce moment, mis à jour toutes les 2 s). Le record est visible dans la Régie.
- **QR code** sur `/tv` : la salle rejoint le direct avec son téléphone.

## Règles du match

| Pour LOCALHOST | Points |
|---|---|
| Commit | 1 (max 5 par groupe et par heure) |
| Commit `feat:` / `fix:` | +2 (dans le même plafond) |
| Pull request fusionnée : **BUT !** | 8 |
| Objectif atteint (issue `objectif` fermée) | 12 |
| Déploiement réussi ou release : **BUT EN LUCARNE !** | 15 |
| Revue de PR approuvée : **passe décisive** 🤝 | 2 |
| CI de nouveau verte après un échec : **LOCALHOST égalise !** 💪 | 3 |

Sans points mais racontés dans le direct : nouveau dépôt dans l'organisation (🏟️ « Nouveau terrain ouvert »), nouvelle branche (🌿), premier push de la nuit de chaque membre (👟 « Entrée en jeu de … »).

| Pour la Fatigue et les Bugs | Points |
|---|---|
| CI ou déploiement en échec | +5 |
| Commit `revert` | +3 |
| 20 minutes sans activité | +2 |
| Chaque heure pleine après minuit | +1 |

Les points ne comptent que pendant la nuit (15h39 → 7h01, heure de Nouakchott). Les règles sont affichées sur la page (« Règles du match »).

---

## Plan B le soir J

| Si… | Alors… |
|---|---|
| **L'IA** tombe ou dépasse le quota | Rien à faire : bascule automatique vers Groq, puis textes de secours. Pour économiser le quota : Régie → « Couper l'IA ». |
| **Le webhook GitHub** ne livre plus | Vérifiez les « Recent deliveries » de l'organisation. Sinon activez la lecture régulière : `GITHUB_POLLING=true` + `GITHUB_TOKEN` (lecture seule) ; l'API Events de l'organisation est lue toutes les 2 min, sans doublon avec le webhook. |
| **Render** redémarre ou s'endort | Tout est rechargé depuis la base. UptimeRobot garde le service éveillé. Les pages se reconnectent seules (indicateur « Reconnexion… »). |
| **La base** est inaccessible | Le direct continue en mémoire (2 essais par écriture) ; la Régie affiche l'erreur. Ne redémarrez pas le service avant le retour de la base, sinon l'intervalle est perdu. |
| **Telegram** ne répond plus | Vérifiez `npm run telegram:set-webhook`. En attendant, annonces depuis la Régie. |
| **Un contenu déplacé** apparaît | Régie → « Modération du fil » → Masquer : il disparaît de tous les écrans en direct. |
| **Le direct est trop calme** | Régie → Moment Stat, Flashback, commentaire, journal, pronostic. |

---

## Sécurité et vie privée

- Aucun secret dans le code : tout passe par les variables d'environnement (`.env` est ignoré par git, le dépôt est **public**).
- Signatures vérifiées : `X-Hub-Signature-256` (HMAC SHA-256 sur le corps brut, comparaison à temps constant) et `X-Telegram-Bot-Api-Secret-Token`. Jeton Bearer pour la Régie.
- `helmet` (CSP stricte), limites de débit sur les routes publiques, validation `zod` de toutes les entrées.
- **Aucun email** stocké ni affiché (retiré des payloads, masqué même dans les messages de commit). IP jamais stockées : un hash salé (`IP_HASH_SALT`) identifie le visiteur.
- Aucun texte libre du public : encouragements prédéfinis, réactions parmi 🔥 😂 👏 ☕ 😴 🚀.
- Photos publiées seulement après validation par Mariem, avec rappel de consentement ; masquables à tout moment.
- Les textes de GitHub et de l'IA sont toujours échappés (aucun `dangerouslySetInnerHTML`).

---

## Structure du dépôt

```
├─ package.json            workspaces server + web
├─ render.yaml             déploiement Render
├─ config/teams.json       groupes, membres, dépôts
├─ server/src
│  ├─ index.ts, app.ts     démarrage, Express, fichiers statiques
│  ├─ env.ts               variables d'environnement (zod)
│  ├─ live.ts, state.ts    cœur du direct : événements, énergie, narration
│  ├─ db/                  pool, migrations SQL, persistance
│  ├─ webhooks/            GitHub, Telegram, signatures
│  ├─ domain/              score, mission, énergie, stats, équipes, extraction GitHub
│  ├─ story/               mémoire narrative, temps morts
│  ├─ community/           photos, pronostics, encouragements, votes, annonces
│  ├─ ai/                  Gemini, Groq, prompts, textes de secours, modération
│  ├─ jobs/                tâche de chaque minute, fenêtre de la nuit, journaux, résumé
│  ├─ integrations/        Discord, API Telegram, API GitHub (synchronisation, plan B)
│  └─ routes/              API publique, Régie
├─ server/scripts          simulateur, webhook Telegram, photos de démo
├─ server/test             tests vitest + supertest
└─ web/src                 React : pages (direct, TV, résumé, régie), composants, flux SSE
```

Stack : Node.js 22, TypeScript, Express 5, PostgreSQL (`pg`), `node-cron`, `sharp`, `pino`, `@google/genai`, `groq-sdk`, Vite, React 19, Tailwind CSS 4, Motion, `canvas-confetti`, `lucide-react`, Vitest.
