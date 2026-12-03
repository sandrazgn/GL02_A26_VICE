# AGENTS.md — Projet GL02 A26, sujet A « Adom »

Ce fichier donne à l'agent tout le contexte nécessaire pour m'aider à développer ma partie du projet. Lis-le en entier avant d'écrire du code, et relis la section « Règles absolues » avant chaque modification.

---

## 1. Contexte

- Projet universitaire (UTT, UE GL02, semestre A26), équipe de 4, en **JavaScript**.
- Client fictif : l'association Adom (aide au maintien à domicile, ville imaginaire de Tiloint). ~300 bénéficiaires, 34 salariés, ~50 prestataires libéraux.
- Le logiciel existant **PlanInfo** produit des plannings hebdomadaires en fichiers texte `.pla`. Il ne détecte pas les conflits, n'exporte pas vers les agendas et ne produit pas de statistiques.
- Notre livrable : une brique logicielle **en ligne de commande** (CLI), qui sera plus tard intégrée à un portail web départemental. La logique métier doit donc rester indépendante de l'interface.

### Exigences fonctionnelles

| ID | Exigence |
|---|---|
| SPEC1 | Exporter les plannings au format iCalendar (RFC 5545) |
| SPEC2 | Importer des plannings depuis iCalendar |
| SPEC3 | Détecter et signaler les conflits entre plannings |
| SPEC4 | Statistiques d'activité hebdomadaire par domicile (nombre d'interventions de la semaine, nombre d'intervenants distincts par jour) avec visualisation graphique (SVG/PNG) et export csv/txt |
| SPEC5 | Rechercher et afficher le planning hebdomadaire d'un intervenant ou d'un bénéficiaire (grille texte dans le CLI + visualisation graphique) |
| SPEC6 | Structurer et valider les plannings en 48 créneaux d'une demi-heure (00h00 à 23h30) |
| SPEC7 | Transmettre automatiquement les plannings mis à jour aux intervenants et bénéficiaires |

Non fonctionnelles : compatibilité PlanInfo (NF1), JavaScript (NF2), intégration future à un portail web (NF3).

---

## 2. Mon périmètre

Je suis responsable de **deux fichiers** : `src/cli.js` (avec le dossier `src/cli/`) et `src/rapport.js`.

Les trois autres développeurs écrivent en parallèle `model.js`, `pla.js`, `ical.js` et `analyse.js`. **Je n'ai pas leur code.** L'agent doit donc :

1. Travailler uniquement dans mon périmètre (voir « Fichiers que l'agent peut modifier »).
2. Passer par la couche d'adaptation `src/cli/api.js`, qui est le **seul** endroit où le CLI parle aux autres modules. Au départ, elle renvoie des **données factices (mocks)**. Quand les vrais modules arrivent, on ne change que ce fichier.
3. Ne jamais inventer ni réécrire le contenu des modules des autres. Si un contrat manque, l'ajouter dans la section « Questions ouvertes » et utiliser un mock.

### Fichiers que l'agent peut modifier

```
src/cli.js            point d'entrée
src/cli/**            écrans, composants, api.js, mocks
src/rapport.js        graphiques Vega-Lite et exports
test/cli/**           tests du CLI
test/rapport/**       tests des rapports
package.json         seulement pour ajouter des dépendances de mon périmètre
README.md            section CLI
```

### Fichiers à ne PAS modifier

`src/model.js`, `src/pla.js`, `src/ical.js`, `src/analyse.js`, et leurs tests. Si une modification y semble nécessaire, la proposer dans la réponse, sans l'appliquer.

---

## 3. Architecture globale

```
.pla  ⇄  pla.js  ⇄  [ planning ]  ⇄  ical.js  ⇄  .ics
                    (model.js)
                        │
             analyse.js · rapport.js
                        │
                     cli.js
```

`model.js` est le pivot : les formats ne se convertissent **jamais** directement entre eux.

| Fichier | Responsable | Rôle |
|---|---|---|
| `model.js` | A | Objet planning, `getInterventions()`, conversion créneau ⇄ heure, `normalizeAddress()` |
| `pla.js` | A | Lire/écrire `.pla`, valider (48 × 7), parser les noms de fichiers, scanner un dossier |
| `ical.js` | B | Planning ⇄ `.ics` via une librairie existante, SPEC7 |
| `analyse.js` | C | `detectConflicts()`, `weeklyStats()` : calcul pur, aucun affichage |
| `rapport.js` | **moi** | Specs Vega-Lite, rendu SVG/PNG, exports csv/txt/svg/png |
| `cli.js` | **moi** | Seule interface utilisateur |

### Règles de dépendance

- Seul `model.js` est importé par les autres modules.
- `pla`, `ical`, `analyse`, `rapport` ne s'importent jamais entre eux.
- Seul `cli.js` assemble les modules et écrit sur la sortie (`console.log`, prompts).
- Les modules retournent des données ou lèvent une exception. Les problèmes non bloquants sont placés dans `planning.warnings`.

---

## 4. Modèle de données partagé

```js
planning = {
  type: 'domicile' | 'intervenant',
  nom: 'M. Alberti',                 // propriétaire du planning
  adresse: '55 bis, rue Pinel, 99117 Tiloint',   // si domicile
  profession: 'Infirmière',                      // si intervenant
  semaine: 52,
  annee: 2026,                       // optionnel, peut venir d'un argument
  creneaux: [ /* 7 jours (lundi → dimanche) × 48 créneaux */
    // chaque case : null (vide) ou
    // { libelle: 'C. Gross', profession: 'Infirmière' }      (planning de domicile)
    // { libelle: 'M. Jeannot', adresse: '5, rue Parnas, 99117 Tiloint' } (planning d'intervenant)
  ],
  warnings: [ { ligne: 12, message: 'Début à 10h15, arrondi à 10h00' } ],
  fichier: 'S21_52_Int_Gross.pla'
}

intervention = {
  jour: 0..6,          // 0 = lundi
  debut: 0..47,        // 0 = 00h00, 47 = 23h30
  duree: 1..48,        // nombre de créneaux de 30 min
  libelle: 'M. Jeannot',
  adresse: '5, rue Parnas, 99117 Tiloint' | null,
  profession: 'Infirmière' | null
}
```

Une intervention est un groupe de créneaux identiques consécutifs dans une même colonne (ex. 1h30 de ménage = 3 créneaux).

### Format `.pla` (pour comprendre les fixtures et les mocks)

```
### C. Gross -- Infirmière
lundi;mardi;mercredi;jeudi;vendredi;samedi;dimanche
vide;vide;vide;vide;vide;vide;vide;
...(48 lignes au total)
M. Jeannot (5, rue Parnas, 99117 Tiloint);M. Jeannot (...);vide;vide;vide;vide;vide;
```

- Ligne 1 : `### nom -- adresse` (domicile) ou `### nom -- profession` (intervenant).
- Ligne 2 : les 7 jours, séparés par `;`.
- Puis **exactement 48 lignes** de 7 cellules séparées par `;` (ligne 1 = 00h00 … ligne 48 = 23h30).
- Cellule : `vide`, ou `profession (nom)` (planning de domicile), ou `nom (adresse)` (planning d'intervenant).
- Nom de fichier : `S20_Dom_Alberti.pla`, `S21_52_Int_Gross.pla`. Il porte le type (`Dom`/`Int`), le propriétaire et la semaine. Le format exact est à confirmer avec le jeu de données Moodle : le parseur doit être tolérant.

---

## 5. Contrats des autres modules

Ces signatures sont convenues avec l'équipe. L'agent les utilise **uniquement via `src/cli/api.js`**.

```js
// model.js (A)
getInterventions(planning)       -> intervention[]
slotToTime(i)                    -> '10h30'
timeToSlot('10h30')              -> 21
normalizeAddress(str)            -> string
JOURS                            -> ['lundi', ..., 'dimanche']

// pla.js (A)
read(path)                       -> planning            (lève PlanFormatError si structure cassée)
write(planning, path)            -> void
parseFilename(name)              -> { type, nom, semaine } | null
scanFolder(dir)                  -> [{ fichier, statut: 'ok'|'avertissement'|'erreur', planning?, message? }]

// ical.js (B)
toIcs(planning, { annee })       -> string (.ics)
fromIcs(text, { type, nom })     -> planning            (lève IcsFormatError)
// SPEC7 : régénération des .ics des personnes concernées dans un dossier de sortie

// analyse.js (C)
detectConflicts(plannings)       -> conflit[]
//   { type: 'double-affectation', intervenant, jour, creneau, lieux: [..] }
//   { type: 'incoherence', domicile, intervenant, jour, creneau }
weeklyStats(planningDomicile)    -> { total, parJour: { lundi: { interventions, intervenants: [..] }, ... } }
```

### `src/cli/api.js` (ma couche d'adaptation)

```js
export const api = {
  listWorkspace(),                  // plannings chargés + statut de validation
  scanFolder(dir),
  addFile(path), removeFile(ref),
  loadPlanning(ref),
  detectConflicts(refs),
  weeklyStats(ref),
  exportIcs(ref, outPath, annee),
  importIcs(path, { type, nom }),
};
```

- Version initiale : **mocks** dans `src/cli/mocks.js` (jeu de données basé sur les annexes du cahier : Domicile Bertrand semaine 54, Planning C. Gross semaine 52).
- Un drapeau `USE_MOCKS` (variable d'environnement `ADOM_MOCKS=1`, vrai par défaut tant que les modules n'existent pas) bascule entre mocks et vrais modules.
- Tous les écrans appellent `api.*` et rien d'autre.

---

## 6. Spécification du CLI

### Principe

Interface **entièrement navigable aux flèches**. Aucune commande à retenir. La seule saisie au clavier concerne :

- le chemin d'un fichier ou d'un dossier à ajouter ;
- le nom du fichier de sortie d'un export (avec une valeur par défaut proposée, validée par Entrée) ;
- le texte de filtrage dans les listes de recherche.

### Bibliothèques (option retenue)

- `@clack/prompts` : menus, listes, confirmations, spinners
- `picocolors` (ou `chalk`) : couleurs
- `gradient-string` : titre en dégradé
- `cli-table3` : tableau des conflits (optionnel)
- Projet en **ESM** : `"type": "module"` dans `package.json`.
- Respecter `NO_COLOR` et prévoir un mode ASCII (`ADOM_ASCII=1`) qui remplace les caractères `█ ❯ ✔ ⚠ ✖` par `# > + ! x`, pour les terminaux Windows anciens.

### Menu principal (7 entrées)

1. Mes plannings (espace de travail)
2. Consulter un planning
3. Statistiques d'un domicile
4. Détecter les conflits
5. Exporter en iCalendar
6. Importer un iCalendar
7. Quitter

Chaque écran affiche un **fil d'Ariane** (`Accueil › Statistiques › Domicile Bertrand`). Le bandeau d'accueil utilise un dégradé teal → orange.

### Flux commun (à écrire UNE SEULE FOIS, dans `src/cli/flow.js`)

`nom (ou identifiant) → confirmation → semaine → confirmation`, utilisé par les commandes 2, 3 et 5.

- Le nom est choisi dans une **liste filtrable** construite à partir de l'espace de travail (pas de saisie libre sauf filtre).
- La semaine est choisie dans la liste des semaines disponibles pour ce nom.
- Nom ou semaine invalide : message d'erreur + nouvelle sélection.
- Refus de confirmer : message d'annulation + nouvelle sélection.
- Fonctions attendues : `askConfirm(question)`, `pickPlanning({ type })`, `pickWeek(nom)`.

### Écrans

**1. Mes plannings (espace de travail)**
- Scanne `./data` au démarrage ; chaque fichier est validé (SPEC6) et affiché avec ✔ (ok), ⚠ (avertissements, avec leur nombre) ou ✖ (invalide, avec le motif : « 47 lignes au lieu de 48 »).
- Actions : ajouter un fichier (saisie du chemin), changer de dossier, recharger, retirer un fichier.
- **Tous les plannings valides sont chargés en mémoire simultanément.** Il n'y a pas de « planning actif » unique.

**2. Consulter un planning (SPEC5)**
- D'abord le choix du type (intervenant ou bénéficiaire), puis le flux commun.
- Affiche la grille texte 7 colonnes × 48 lignes, avec une couleur par adresse et une légende. Défilement avec les flèches (fenêtre d'environ 20 créneaux, ouverte à 07h00 par défaut), `←/→` pour changer de semaine, `q` ou Échap pour revenir.
- Option « Ouvrir le graphique » : génère le SVG de la grille hebdo et l'ouvre dans le navigateur par défaut.

**3. Statistiques d'un domicile (SPEC4)**
- Flux commun (domicile uniquement).
- Encadré avec le total, puis un histogramme en blocs par jour, avec les intervenants distincts.
- Propose d'ouvrir les graphiques Vega-Lite et d'**exporter** le résumé (csv ou txt) et le graphique (svg ou png) : demander le nom du fichier de sortie, puis confirmer la réussite et proposer de recommencer.

**4. Détecter les conflits (SPEC3)**
- Travaille sur tous les plannings chargés (ou une sélection cochée).
- Affiche une liste ou un tableau : ● rouge = double affectation, ● orange = incohérence. Message vert « Aucun conflit détecté » sinon.
- Lancé aussi automatiquement après un import.

**5. Exporter en iCalendar (SPEC1)**
- Flux commun, année demandée (valeur par défaut = année courante), nom de fichier proposé par défaut, spinner pendant la conversion, confirmation à la fin.

**6. Importer un iCalendar (SPEC2)**
- Saisie du chemin du `.ics`, puis choix du type et du nom du propriétaire (le `.ics` ne les contient pas).
- Affiche un récapitulatif et les warnings, ajoute le planning à l'espace de travail, lance la détection de conflits (SPEC3), puis régénère les `.ics` concernés dans `./sortie/` (SPEC7) en affichant « Plannings mis à jour : N fichiers transmis ».

### Menus de fin d'écran

Quitter l'affichage, recommencer, retour au menu principal.

### Style des messages (français)

- Phrases courtes, à la forme active, sans « veuillez », sans « avec succès », sans point d'exclamation sur les messages système.
- Libellés d'actions : verbe d'abord, majuscule seulement au début (« Exporter en iCalendar »).
- Erreur : dire ce qui s'est passé, puis ce qu'on peut faire. Exemple : « Le fichier a 47 lignes au lieu de 48. Corrigez-le ou choisissez-en un autre. »
- Ne **jamais** afficher une trace d'exception brute. Les exceptions des modules sont attrapées dans `cli.js` et converties en messages lisibles.

### Erreur ou avertissement

| Situation | Traitement |
|---|---|
| Structure cassée (≠ 48 lignes, ≠ 7 colonnes), `.ics` illisible | **Erreur** : le module lève une exception, le CLI affiche le message et revient au menu |
| Variante de nom acceptée (accents, « Mme Auban » sans point) | Accepté, rien à afficher |
| Valeur corrigée automatiquement (horaire arrondi) | **Warning** dans `planning.warnings`, affiché après l'opération |
| Donnée ignorée | **Warning** |

---

## 7. Spécification de `rapport.js`

Entrées : des **données** (jamais un fichier de planning). Sorties : un objet de spec Vega-Lite, un SVG (chaîne) ou un fichier écrit. Aucun `console.log`.

### Fonctions

```js
statsBarSpec(stats, { titre })        -> spec Vega-Lite (barres empilées jour × intervenant)   // annexe 1
statsDonutSpec(stats, { titre })      -> spec Vega-Lite (donut + total au centre)               // annexe 2
gridSpec(interventions, { titre })    -> spec Vega-Lite (grille hebdo 48 créneaux × 7 jours)    // annexe 3
renderSvg(spec)                       -> Promise<string>
renderPng(spec)                       -> Promise<Buffer>   (optionnel, dépend du paquet canvas)
exportSummary(stats, outPath)         -> écrit .csv ou .txt selon l'extension
exportChart(spec, outPath)            -> écrit .svg ou .png selon l'extension
```

Une **seule** fonction d'export de fichiers, pas de doublon dans le CLI.

### Graphiques attendus (cf. annexes du cahier)

| Graphique | Mark | Encodage |
|---|---|---|
| Annexe 1, barres empilées | `bar` | `x` = jour (ordre lundi → dimanche), `y` = nombre d'interventions, `color` = intervenant. Titre : « Domicile Bertrand (Semaine 54) » |
| Annexe 2, donut | `arc` avec `innerRadius` | `theta` = interventions, `color` = jour. Libellés = valeurs, total au centre (« Total : 17 ») |
| Annexe 3, grille hebdo | `rect` | `x` = jour, `y` = créneau (00h00 → 23h30), `color` = adresse, légende des adresses. Titre : « Planning hebdomadaire complet — C. Gross (Semaine 52) » |

Palette inspirée des annexes (valeurs approximatives) : `#1c7685`, `#ff6f2c`, `#00465f`, `#5690ab`, `#3fd88a`, `#0f3fa8`, `#86aec4`.

### Rendu

```js
import * as vega from 'vega';
import * as vl from 'vega-lite';

export async function renderSvg(vlSpec) {
  const spec = vl.compile(vlSpec).spec;
  const view = new vega.View(vega.parse(spec), { renderer: 'none' });
  return await view.toSVG();   // asynchrone
}
```

- Faire le **SVG en priorité**. Le PNG demande le paquet `canvas` (plus lourd à installer) : ne l'ajouter que si l'équipe le décide.
- Le projet de départ fourni par le prof (VpfParser) utilise déjà `vega` + `vega-lite` avec une fonction `averageChart` ; s'en inspirer, sans le copier tel quel.

---

## 8. Règles absolues

1. **Aucun calcul métier dans le CLI** : pas de regroupement de créneaux, de comparaison d'adresses ou de statistiques. Tout cela vient de `model`/`analyse`, via `api.js`.
2. **Aucun `console.log` ni prompt hors de `src/cli/**`.** `rapport.js` ne s'affiche rien.
3. **Pas de duplication** : le flux nom/semaine est écrit une fois (`flow.js`), l'export de fichier une fois (`rapport.js`), les helpers d'affichage (couleurs, encadrés, barres) une fois (`src/cli/ui.js`).
4. Ne **jamais** importer un autre module « du milieu » (`pla`, `ical`, `analyse`) directement depuis un écran : passer par `api.js`.
5. Les exceptions des modules sont attrapées dans un gestionnaire unique et affichées en français lisible.
6. ESM partout (`import`/`export`). Pas de `require`.
7. Pas de dépendance ajoutée sans la lister dans la réponse avec sa raison.
8. Pas de TypeScript, pas de transpilation : du JavaScript exécutable directement par Node (version ≥ 20).
9. Respecter le jeu de caractères : accents UTF-8, mais prévoir le mode ASCII pour les symboles.
10. Les écrans doivent fonctionner avec les **mocks seuls** : l'application doit se lancer et se parcourir entièrement sans les modules des autres.

---

## 9. Structure du dépôt (ma part en gras)

```
adom/
├─ package.json            "type": "module", scripts: start, test
├─ README.md
├─ data/                   fichiers .pla de travail (jeu de données Adom)
├─ sortie/                 .ics générés (SPEC7)
├─ src/
│  ├─ model.js             (A)
│  ├─ pla.js               (A)
│  ├─ ical.js              (B)
│  ├─ analyse.js           (C)
│  ├─ **rapport.js**
│  ├─ **cli.js**           point d'entrée, boucle du menu principal
│  └─ **cli/**
│     ├─ api.js            couche d'adaptation (mocks ⇄ vrais modules)
│     ├─ mocks.js          données factices basées sur les annexes
│     ├─ flow.js           flux commun nom → confirmation → semaine → confirmation
│     ├─ ui.js             couleurs, bandeau, encadrés, barres, grille, mode ASCII
│     ├─ errors.js         conversion exception → message lisible
│     └─ screens/          workspace.js, consult.js, stats.js, conflicts.js, export.js, import.js
└─ test/
   ├─ cli/
   └─ rapport/
```

---

## 10. Tests

- Runner : `node:test` (intégré à Node, sans dépendance).
- `rapport.js` : vérifier que chaque spec est valide (compile avec `vega-lite`), que `renderSvg` retourne une chaîne commençant par `<svg`, que les exports écrivent bien un fichier non vide.
- CLI : tester séparément les fonctions pures de `ui.js` (rendu d'une grille, d'un histogramme, d'un encadré) et le gestionnaire d'erreurs. Ne pas tester les prompts interactifs.
- Fournir des fixtures dans `test/fixtures/` : un planning valide, un planning de domicile, un `.pla` avec 47 lignes (invalide), un `.ics` d'exemple.

---

## 11. Ordre de travail recommandé

L'agent doit procéder par étapes, en s'arrêtant à la fin de chacune pour que je valide.

1. **Squelette** : `package.json` (ESM, scripts), arborescence, `api.js` + `mocks.js`, boucle du menu principal avec les 7 entrées (écrans vides).
2. **UI de base** (`ui.js`) : bandeau en dégradé, fil d'Ariane, encadrés, histogramme en blocs, mode `NO_COLOR` / ASCII.
3. **Flux commun** (`flow.js`) : `askConfirm`, `pickPlanning`, `pickWeek`, avec les cas d'erreur et d'annulation des SPEC.
4. **Écran « Mes plannings »** avec les mocks (liste ✔ ⚠ ✖, ajout, retrait).
5. **`rapport.js`** : d'abord le donut et les barres empilées (annexes 1 et 2) avec les données de l'annexe, puis exports csv/txt/svg, puis la grille hebdo (annexe 3).
6. **Écrans Statistiques et Consulter** (grille texte défilante + ouverture du graphique).
7. **Écrans Conflits, Export, Import** (avec les mocks).
8. **Branchement réel** : remplacer les mocks de `api.js` par les vrais modules, un par un, quand ils sont disponibles.
9. **Finitions** : gestion d'erreurs, README, tests, vérification du mode ASCII.

### Critères d'acceptation de chaque étape

- `npm start` lance l'application sans erreur avec les mocks seuls.
- Aucune exception non attrapée : les erreurs s'affichent en français et ramènent au menu.
- Les tests de l'étape passent (`npm test`).
- Aucun fichier hors de mon périmètre n'a été modifié.

---

## 12. Questions ouvertes (hypothèses par défaut)

| Sujet | Hypothèse par défaut |
|---|---|
| Format exact des noms de fichiers (`S20_Dom_…` contre `S21_52_Int_…`) | `pla.js` tolère les deux ; le CLI affiche ce que `parseFilename` retourne |
| Année des plannings (le `.pla` ne la contient pas) | Demandée à l'export, année courante par défaut |
| Règles de conflit (SPEC3 les laisse ouvertes) | Double affectation d'un intervenant + incohérence domicile ⇄ intervenant (voir contrats) |
| Import `.ics` : horaires hors multiples de 30 min | Arrondi avec warning (alternative : rejet) |
| SPEC7 « transmission automatique » | Export automatique des `.ics` concernés dans `./sortie/`, pas d'envoi de mail |
| Export PNG | Non fait tant que l'équipe n'a pas validé la dépendance `canvas` |
| Commandes non interactives (ex. `adom stats --domicile Alberti --semaine 52`) | Optionnelles, à ajouter en fin de projet avec Caporal ou Commander |
| Librairie iCalendar | À choisir en équipe (`ical-generator` + `node-ical` envisagés) |

Si l'agent bute sur un point qui dépend d'une de ces questions, il applique l'hypothèse par défaut, la signale dans sa réponse et continue.

---

## 13. Façon de répondre

- Répondre en **français**.
- Avant de coder, annoncer en 3 à 5 lignes ce qui va être fait et quels fichiers seront touchés.
- Après chaque étape, résumer : fichiers créés/modifiés, comment lancer et tester, hypothèses prises.
- Ne pas générer de gros blocs de code non demandés ; privilégier des fonctions courtes et commentées seulement là où l'intention n'est pas évidente.
- En cas de doute entre deux options, proposer la plus simple et lister l'autre en une ligne.
