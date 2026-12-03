/**
 * Textes de secours : utilisés quand l'IA est coupée, en panne, hors quota ou que sa réponse est rejetée.
 * Le direct ne doit jamais rester muet. Variables : {who} (groupe ou LOCALHOST), {actor}, {repo}, {n}, {title}, {stat}, {team}, {adv}.
 */

export type FallbackKind =
  | 'push'
  | 'pr_merged'
  | 'pr_opened'
  | 'branch_created'
  | 'objective_done'
  | 'deploy'
  | 'ci_failed'
  | 'deploy_failed'
  | 'repo_created'
  | 'review_approved'
  | 'ci_fixed'
  | 'player_entry'
  | 'revert'
  | 'photo_caption'
  | 'idle_comment'
  | 'stat_moment'
  | 'fatigue_alert'
  | 'flashback'
  | 'night_wear'
  | 'kickoff'
  | 'final_whistle'
  | 'energy_max'
  | 'prediction_result'
  | 'generic';

export const FALLBACKS: Record<FallbackKind, string[]> = {
  push: [
    '⚽ {who} fait circuler le ballon : {n} commit(s) de plus pour LOCALHOST.',
    'Petite passe propre de {who}, le jeu collectif de LOCALHOST continue de tourner.',
    'Ça construit patiemment côté {who} : {n} commit(s), le compteur avance.',
    '{actor} remet le ballon en jeu, LOCALHOST garde la possession.',
    'Le milieu de terrain de LOCALHOST récupère et relance : {n} commit(s) signés {who}.',
    'Encore une transmission réussie grâce à {who}. La Fatigue regarde passer le train.',
    'On sent la maîtrise : {who} pousse {n} commit(s) sans trembler.',
    'Le collectif LOCALHOST avance ligne par ligne, porté par {who}.',
    "{who} entretient la flamme : {n} commit(s) et l'équipe reste dans le match.",
    'Une combinaison de plus pour LOCALHOST, signée {actor}.',
    'Le jeu se fluidifie : {who} ajoute sa pierre à l’édifice commun.',
    "Possession LOCALHOST : {who} temporise, construit, et pousse {n} commit(s).",
  ],
  pr_merged: [
    '🎯 BUT ! La pull request « {title} » est fusionnée, LOCALHOST fait trembler les filets !',
    "BUT ! Grâce au travail de {who}, LOCALHOST ajoute 8 points d'un coup !",
    'Quelle action collective ! « {title} » rejoint la branche principale. BUT !',
    'Le ballon est au fond ! {actor} conclut une belle construction de toute l’équipe.',
    'BUT pour LOCALHOST ! La Fatigue et les Bugs n’ont rien vu venir.',
    'Fusion réussie, frappe imparable : {who} offre un but à toute l’équipe !',
    "Merge validé, tribunes debout ! LOCALHOST creuse l'écart.",
    "C'est au fond ! « {title} » : une action limpide, un but magnifique.",
    "BUT ! L'équipe LOCALHOST célèbre ensemble ce merge signé {who}.",
    'Le tableau d’affichage s’affole : BUT de LOCALHOST sur une passe de {who} !',
    'La défense des Bugs est transpercée : merge, et BUT !',
  ],
  pr_opened: [
    '{actor} ouvre une pull request : « {title} ». Une occasion se dessine…',
    'Une nouvelle action se prépare côté {who} : « {title} » attend sa relecture.',
    'Le ballon arrive dans la surface : pull request ouverte par {actor}.',
    '{who} tente sa chance : « {title} » est sur la table.',
    'Occasion pour LOCALHOST : une pull request vient d’être proposée.',
    "Ça s'approche du but : « {title} » attend le feu vert.",
    'Une relecture et ça peut faire mouche : PR ouverte par {who}.',
    '{actor} centre, qui va reprendre ? « {title} » en revue.',
    'Mouvement offensif de {who} : nouvelle pull request.',
    'Les tribunes retiennent leur souffle : PR « {title} » ouverte.',
  ],
  branch_created: [
    '{actor} ouvre un nouveau couloir de jeu : la branche est créée.',
    'Nouvelle branche côté {who} : un plan d’attaque se prépare.',
    "{who} change d'aile : une branche toute neuve vient d'apparaître.",
    'Mouvement tactique : {actor} crée une branche.',
    'Le coach dessine une nouvelle combinaison : branche créée par {who}.',
    "Une nouvelle piste s'ouvre pour LOCALHOST.",
    '{who} prépare quelque chose en coulisses… nouvelle branche !',
    'Placement intelligent de {actor} : une branche pour attaquer autrement.',
    'Variation tactique chez {who} : nouvelle branche.',
    'LOCALHOST élargit le jeu : une branche de plus.',
  ],
  objective_done: [
    '✅ OBJECTIF ATTEINT ! « {title} » est rayé de la liste. La mission avance !',
    "Objectif atteint ! Grâce à {who}, LOCALHOST se rapproche de l'objectif final.",
    'Une case de plus cochée sur la feuille de match : « {title} » ✅',
    'Mission en marche : « {title} » est bouclé, 12 points pour LOCALHOST !',
    "OBJECTIF ATTEINT ! Toute l'équipe peut souffler une seconde.",
    'Le plan se déroule : « {title} », c’est fait !',
    'LOCALHOST valide un objectif de la nuit. La Fatigue recule.',
    '« {title} » : terminé. Le collectif tient ses promesses.',
    'Objectif dans la poche ! {who} apporte une pierre essentielle à la mission.',
    "Une étape de plus franchie par LOCALHOST. On continue !",
    'Coche verte, tribunes en feu : « {title} » est atteint !',
  ],
  deploy: [
    '🚀 BUT EN LUCARNE ! Déploiement réussi, LOCALHOST est en ligne !',
    'Lucarne ! {who} envoie le projet en production, 15 points pour l’équipe !',
    "C'est en ligne ! Une frappe parfaite de LOCALHOST, BUT EN LUCARNE !",
    'Le déploiement passe au vert : magnifique geste collectif !',
    'BUT EN LUCARNE ! Le public peut maintenant voir le travail de toute l’équipe.',
    'Décollage réussi 🚀 LOCALHOST met la Fatigue et les Bugs à genoux.',
    'Production atteinte ! Le genre de but qui retourne un match.',
    'Un déploiement propre comme une reprise de volée : LUCARNE !',
    'LOCALHOST est en ligne ! Quelle frappe, quelle équipe !',
    'Le site décolle, les tribunes explosent : BUT EN LUCARNE !',
    'Mise en production réussie grâce à {who} : 15 points, rien que ça !',
  ],
  ci_failed: [
    "🐛 Les Bugs marquent… la CI tombe au rouge sur {repo}. LOCALHOST va réagir.",
    'Contre des Bugs : un test casse sur {repo}. On respire, on relit, on corrige.',
    "Les Bugs profitent d'un moment d'inattention : CI en échec.",
    'Petit coup dur : la CI de {repo} passe au rouge. Les Bugs prennent 5 points.',
    "Les Bugs trouvent la faille… mais LOCALHOST a les moyens de répondre.",
    "La CI siffle une faute. Rien d'irréparable pour LOCALHOST.",
    "But des Bugs ! Un échec de CI, et l'équipe se remobilise.",
    'Les Bugs réduisent l’écart : un pipeline est tombé sur {repo}.',
    'Un échec de CI qui pique… La riposte de LOCALHOST se prépare.',
    'Les Bugs marquent sur une erreur d’inattention. On ne lâche rien !',
  ],
  repo_created: [
    '🏟️ Nouveau terrain ouvert ! Le dépôt {repo} entre dans la nuit de LOCALHOST.',
    '🏟️ Un nouveau stade sort de terre : {repo} est prêt à accueillir le jeu.',
    'Nouveau dépôt, nouvelle aventure : {repo} rejoint le match.',
    '🏟️ La pelouse est tondue, les filets sont posés : bienvenue à {repo} !',
    'LOCALHOST agrandit son terrain de jeu avec {repo}.',
    '🏟️ Un nouveau terrain pour LOCALHOST : {repo}. Le match peut aussi se jouer ici.',
    'Coup de sifflet sur un nouveau terrain : {repo} est ouvert.',
    "{repo} vient d'être créé : les tribunes se remplissent déjà.",
    '🏟️ Ouverture officielle de {repo} ! Que le jeu commence.',
    'Nouvelle base pour LOCALHOST : {repo} est en ligne dans l’organisation.',
  ],
  review_approved: [
    '🤝 Passe décisive de {actor} ! La revue est approuvée, le but est tout proche.',
    "🤝 {actor} valide le travail d'un coéquipier : voilà l'esprit LOCALHOST.",
    'Une relecture approuvée : la balle est servie sur un plateau.',
    "🤝 Passe décisive ! {actor} donne le feu vert, il ne reste plus qu'à fusionner.",
    'Le jeu collectif en action : revue approuvée par {actor}.',
    '🤝 Relecture validée, confiance totale dans le collectif LOCALHOST.',
    "{actor} lit, vérifie, approuve : c'est ça, le travail d'équipe.",
    '🤝 Une passe parfaite dans la profondeur : la PR est approuvée !',
    "Revue approuvée ! L'équipe se fait des passes et avance ensemble.",
    '🤝 Feu vert de {actor} : LOCALHOST construit son action patiemment.',
  ],
  ci_fixed: [
    '💪 LOCALHOST ÉGALISE ! La CI repasse au vert sur {repo}.',
    '💪 Réaction immédiate : le pipeline de {repo} est de nouveau vert !',
    'Les Bugs avaient marqué, LOCALHOST répond : CI au vert !',
    '💪 Quelle remontada ! La CI de {repo} est réparée.',
    'Le bug est corrigé, la CI repasse au vert : la riposte est parfaite.',
    "💪 On efface l'erreur ! Tous les tests passent à nouveau sur {repo}.",
    'Retour au vert ! Les Bugs voient leur avantage fondre.',
    '💪 LOCALHOST ne lâche rien : CI réparée, 3 points de plus !',
    "La CI de {repo} reprend des couleurs : l'équipe a réagi en vrais pros.",
    '💪 Égalisation ! Le pipeline est vert, le stade se relève.',
  ],
  player_entry: [
    '👟 Entrée en jeu de {actor} ! Premier push de la nuit.',
    "👟 {actor} entre sur le terrain : LOCALHOST gagne un joueur de plus dans l'action.",
    "Changement tactique : {actor} fait son entrée et pousse son premier code.",
    '👟 {actor} chausse les crampons : premier commit de la nuit !',
    "Le banc se lève : {actor} entre en jeu pour LOCALHOST.",
    '👟 Premier ballon touché par {actor} cette nuit. Bienvenue sur la pelouse !',
    "{actor} rejoint l'action : le collectif est encore plus fort.",
    "👟 Entrée remarquée de {actor} ! Le public l'applaudit.",
    'Nouveau joueur sur le terrain : {actor} signe son premier push.',
    "👟 {actor} est dans le match ! LOCALHOST au complet, ou presque.",
  ],
  deploy_failed: [
    '🐛 Le déploiement échoue : les Bugs marquent. LOCALHOST va retenter sa chance.',
    'Frappe sur la barre ! Le déploiement de {repo} ne passe pas.',
    "Les Bugs repoussent la frappe : déploiement en échec.",
    'Raté de peu : le déploiement tombe, 5 points pour les Bugs.',
    'Le déploiement cale au décollage… LOCALHOST prépare un deuxième essai.',
    'Les Bugs profitent du déploiement manqué pour marquer.',
    "Tir contré par les Bugs ! Le déploiement n'aboutit pas.",
    'Contretemps en production : les Bugs encaissent la mise.',
    'La lucarne était trop haute cette fois : déploiement en échec.',
    "Échec du déploiement, mais l'équipe a déjà la tête au prochain essai.",
  ],
  revert: [
    "Retour en arrière chez {who} : un revert, et les Bugs grappillent 3 points.",
    'Un revert : parfois il faut reculer pour mieux sauter.',
    "Les Bugs forcent LOCALHOST à revenir en arrière… pour mieux repartir.",
    'Petit repli tactique : un commit est annulé.',
    "Revert ! On efface et on recommence, l'humilité des grands.",
    'Les Bugs obligent {who} à défaire une action. 3 points pour l’adversaire.',
    'Marche arrière enclenchée. La Fatigue sourit, pas pour longtemps.',
    "Un revert, c'est un carton jaune pour les Bugs, pas pour l'équipe.",
    'Retour au vestiaire pour ce commit : revert effectué.',
    "LOCALHOST corrige le tir avec un revert. L'adversaire en profite un peu.",
  ],
  photo_caption: [
    '📸 Instantané de la nuit chez LOCALHOST.',
    'Les coulisses du match, en direct de Nouakchott.',
    "Concentration maximale : la Fatigue n'a qu'à bien se tenir.",
    "L'équipe LOCALHOST, fidèle au poste.",
    'Un moment de la nuit, capturé pour la postérité.',
    'Pendant ce temps, au cœur du stade LOCALHOST…',
    'Le making-of continue, une image vaut mille commits.',
    'La nuit avance, LOCALHOST aussi.',
    'Vue imprenable sur le terrain de jeu de LOCALHOST.',
    'Scène de vestiaire : on recharge les batteries.',
  ],
  idle_comment: [
    '🌙 Le stade retient son souffle… LOCALHOST prépare sa prochaine action.',
    'Phase de réflexion : on lit, on teste, on réfléchit. Le calme avant le but ?',
    "Le ballon circule en silence. Les grandes actions naissent souvent ainsi.",
    "Moment de concentration totale chez LOCALHOST. La Fatigue rôde.",
    "Pas de bruit sur le terrain, mais les têtes travaillent à plein régime.",
    'Les claviers se font discrets… le public attend la prochaine étincelle.',
    'Temps calme dans la nuit de LOCALHOST. Un café, et on repart ?',
    "On n'entend plus que les ventilateurs. Que prépare l'équipe ?",
    'La nuit est longue, LOCALHOST gère son effort.',
    "Accalmie sur le terrain. Envoyez de l'énergie à l'équipe ⚡",
    'Le match marque une pause… mais personne n’a quitté le stade.',
  ],
  stat_moment: [
    '📊 Moment Stat : {stat}.',
    '📊 Le chiffre du moment : {stat}.',
    '📊 Pendant que le jeu se calme, un chiffre : {stat}.',
    '📊 Pour patienter, une stat de la nuit : {stat}.',
    '📊 Au tableau des statistiques : {stat}.',
    '📊 Le saviez-vous ? {stat}.',
    '📊 Petit point chiffré : {stat}.',
    '📊 Les données ne mentent pas : {stat}.',
    '📊 Arrêt sur image, côté chiffres : {stat}.',
    '📊 La stat qui fait plaisir : {stat}.',
  ],
  fatigue_alert: [
    '😴 Alerte Fatigue ! 20 minutes sans action, la Fatigue gagne du terrain.',
    "😴 La Fatigue marque : le terrain est trop calme. Public, envoyez de l'énergie !",
    '😴 Coup de barre détecté. La Fatigue prend 2 points, LOCALHOST doit réagir.',
    '😴 Silence prolongé… la Fatigue en profite. Un petit café et on repart ?',
    '😴 Alerte Fatigue ! Le public peut aider : un clic sur ⚡ !',
    "😴 La Fatigue s'invite sur le terrain. LOCALHOST, on se réveille !",
    "😴 Les paupières s'alourdissent… 2 points pour la Fatigue.",
    '😴 Trop de calme : la Fatigue grignote du terrain.',
    "😴 L'adversaire profite du silence. Encouragez LOCALHOST !",
    '😴 Alerte Fatigue : il est temps de relancer la machine.',
  ],
  flashback: [
    '⏪ Flashback : vous vous souvenez de « {title} » ? Quel moment pour LOCALHOST !',
    "⏪ Retour en arrière : « {title} », l'un des grands moments de la nuit.",
    '⏪ Ralenti sur une belle action : « {title} ».',
    '⏪ Les images de la nuit : « {title} », signé {who}.',
    '⏪ Petit flashback pour se remotiver : « {title} » !',
    '⏪ Souvenez-vous : « {title} ». LOCALHOST sait marquer.',
    '⏪ Moment rétro : « {title} ». Et si on recommençait ?',
    '⏪ Le meilleur de la nuit : « {title} ».',
    '⏪ Replay : « {title} ». Les tribunes en parlent encore.',
    '⏪ Retour vers le passé récent : « {title} », grâce à {who}.',
  ],
  night_wear: [
    '🌙 Une heure de plus après minuit : la nuit use, la Fatigue prend 1 point.',
    "🌙 L'horloge tourne… la Fatigue grappille un point.",
    '🌙 Il est tard. La Fatigue marque sur le temps qui passe.',
    '🌙 Nouvelle heure, nouveau défi : 1 point pour la Fatigue.',
    "🌙 La lune avance, la Fatigue aussi. LOCALHOST tient bon.",
    '🌙 Heure pleine : la nuit pèse un peu plus sur les épaules.',
    '🌙 Le temps joue pour la Fatigue… pour l’instant.',
    '🌙 Une heure de plus au compteur, 1 point pour l’adversaire.',
    '🌙 La nuit avance inexorablement : +1 pour la Fatigue.',
    "🌙 Tic-tac : la Fatigue profite de l'heure qui passe.",
  ],
  kickoff: [
    "📣 COUP D'ENVOI ! LOCALHOST entre sur le terrain face à la Fatigue et aux Bugs. One Team. One Mission. One Story.",
    "📣 C'est parti pour la Nuit de l'Info 2026 ! LOCALHOST contre la Fatigue et les Bugs, que le match commence !",
    "📣 Coup d'envoi donné à Nouakchott ! Une équipe, une mission, une histoire.",
    "📣 Le match commence ! LOCALHOST attaque la nuit avec toute son énergie.",
    "📣 Sifflet ! La Nuit de l'Info démarre, LOCALHOST est au complet.",
    "📣 Les projecteurs s'allument : LOCALHOST face à la Fatigue et aux Bugs, c'est parti !",
    "📣 Coup d'envoi ! Toute l'équipe LOCALHOST est sur le pont.",
    "📣 La nuit commence, et LOCALHOST a faim de buts.",
    "📣 C'est l'heure ! LOCALHOST lance la nuit, la Fatigue est prévenue.",
    "📣 Début du match : une seule équipe, une seule mission.",
  ],
  final_whistle: [
    '🏁 COUP DE SIFFLET FINAL ! Score : LOCALHOST {team} – {adv} Fatigue & Bugs. Bravo à toute l’équipe !',
    '🏁 Fin du match ! LOCALHOST {team}, Fatigue & Bugs {adv}. Quelle nuit !',
    "🏁 C'est terminé ! Score final {team} – {adv}. Merci au public !",
    '🏁 Le sifflet retentit : LOCALHOST {team} – {adv} Fatigue & Bugs. One Team. One Mission. One Story.',
    "🏁 Fin de la Nuit de l'Info ! LOCALHOST termine à {team} points.",
    '🏁 Dernier coup de sifflet : {team} – {adv}. Place au repos des héros.',
    '🏁 Le match est fini ! LOCALHOST {team}, adversaire {adv}. Fiers de cette équipe.',
    '🏁 Rideau ! {team} – {adv} : une nuit à raconter longtemps.',
    "🏁 C'est la fin ! Score final {team} – {adv}. Bravo LOCALHOST.",
    '🏁 Coup de sifflet final à 7h01 : {team} – {adv}.',
  ],
  energy_max: [
    '⚡ ÉNERGIE MAXIMALE ! Le public a rechargé LOCALHOST à 100 %.',
    '⚡ Jauge pleine ! LOCALHOST est survolté.',
    "⚡ 100 % d'énergie : la Fatigue recule de trois pas.",
    '⚡ Énergie maximale ! Merci au public !',
    '⚡ La jauge déborde ! LOCALHOST est au top.',
    '⚡ Batteries pleines pour LOCALHOST !',
    '⚡ Le stade vibre : énergie au maximum !',
    "⚡ Plein d'énergie : rien ne peut arrêter LOCALHOST.",
    '⚡ 100 % ! Le public fait la différence.',
    '⚡ Énergie maximale atteinte, merci à tous !',
  ],
  prediction_result: [
    '🔮 Pronostic terminé : « {title} ». {stat}',
    '🔮 Le verdict est tombé pour « {title} ». {stat}',
    '🔮 Fin de l’interruption de match : {stat}',
    '🔮 « {title} » : la réponse est connue. {stat}',
    '🔮 Résultat du pronostic : {stat}',
    '🔮 Les devins du public sont fixés : {stat}',
    '🔮 Pronostic clos. {stat}',
    '🔮 Et la réponse est… {stat}',
    '🔮 « {title} » : {stat}',
    '🔮 Fin du suspense. {stat}',
  ],
  generic: [
    'LOCALHOST continue sa nuit.',
    'Le match continue.',
    'Toujours en jeu, toujours ensemble.',
    'One Team. One Mission. One Story.',
    'La nuit avance, LOCALHOST aussi.',
    "L'équipe reste concentrée.",
    'Le direct continue.',
    "Rien n'arrête LOCALHOST.",
    "On reste branché sur la Nuit de l'Info.",
    'Le collectif avant tout.',
  ],
};

export type FallbackVars = Partial<Record<'who' | 'actor' | 'repo' | 'n' | 'title' | 'stat' | 'team' | 'adv', string | number>>;

const lastUsed = new Map<FallbackKind, number>();

export function fillTemplate(template: string, vars: FallbackVars): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k as keyof FallbackVars];
    if (v !== undefined && v !== null && v !== '') return String(v);
    if (k === 'who' || k === 'actor') return 'LOCALHOST';
    if (k === 'n') return '1';
    return '…';
  });
}

/** Choisit un texte au hasard, jamais le même deux fois de suite. */
export function fallbackText(kind: FallbackKind, vars: FallbackVars = {}, random = Math.random): string {
  const list = FALLBACKS[kind] ?? FALLBACKS.generic;
  let i = Math.floor(random() * list.length);
  if (list.length > 1 && lastUsed.get(kind) === i) i = (i + 1) % list.length;
  lastUsed.set(kind, i);
  return fillTemplate(list[i], vars);
}
