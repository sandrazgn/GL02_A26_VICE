# Projet GL02 A26 — Association Adom (Équipe VICE)

## VICE : équipe de développement

- Vianney JACQUEMOT
- Sandra NYETAM
- Yohan MBIDA
- Rayan AKIL

## CAYOMINE : équipe du Cahier des Charges

- Oriane MAINGUY CHANCOGNE
- Younes AOURAGH
- Inès EKWESSA NGWA

---

## Présentation

Outil en ligne de commande (JavaScript ESM) conçu pour l'association **Adom** (aide au maintien à domicile, Tiloint). Il complète le logiciel existant **PlanInfo** (fichiers `.pla`) en apportant :

- la validation de la grille hebdomadaire 48 créneaux × 7 jours (**SPEC 6**) ;
- la consultation interactive des plannings en grille texte et en graphique SVG (**SPEC 5**) ;
- les statistiques d'activité hebdomadaire par domicile avec graphiques Vega-Lite et exports CSV/TXT/SVG (**SPEC 4**) ;
- la détection croisée de conflits et d'incohérences entre plannings (**SPEC 3**) ;
- l'export et l'import au format standard iCalendar RFC 5545 (`.ics`) (**SPEC 1**, **SPEC 2**) ;
- la mise à jour et la régénération automatique des plannings impactés dans `./sortie/` (**SPEC 7**).

La logique métier (`models/`, `formats/`, `moteur/`, `rapport.js`) est entièrement découplée de l'interface CLI (`cli/`) afin de faciliter une intégration future à un portail web (**NF 3**).

---

## Installation et prérequis

- **Node.js** version **20 ou supérieure** (testé sur Node v22, projet ESM `"type": "module"` sans transpilation).
- **npm** (fourni avec Node.js).

```bash
npm install
```

---

## Dépendances

| Paquet | Rôle dans le projet |
|---|---|
| `@clack/prompts` | Menus interactifs aux flèches, confirmations, listes à cocher, saisies et spinners |
| `picocolors` | Mise en forme texte ANSI légère respectant `NO_COLOR` |
| `gradient-string` | Bandeau d'accueil en dégradé |
| `cli-table3` | Tableaux lisibles (espace de travail et rapport de conflits) |
| `vega` & `vega-lite` | Compilation et rendu SVG des graphiques (barres empilées, donut, grille hebdomadaire) |
| `ical-generator` | Génération de fichiers iCalendar conformes RFC 5545 (`.ics`) |
| `node-ical` | Lecture et parsing de fichiers iCalendar (`.ics`) |
| `@caporal/core` & `colors` | Présents dans le socle initial du projet |

Les tests utilisent le runner intégré **`node:test`** et **`node:assert/strict`** (aucune dépendance de test externe).

---

## Aide et utilisation du logiciel

### Lancer l'application

```bash
npm start
```

### Modes de compatibilité terminal

| Variable d'environnement | Effet |
|---|---|
| `NO_COLOR=1` | Désactive toutes les couleurs ANSI |
| `ADOM_ASCII=1` | Remplace les symboles Unicode (`█ ❯ ✔ ⚠ ✖ ╭╮╰╯│─`) par des caractères ASCII (`# > + ! x +|-`) pour les anciens terminaux Windows |

Exemples :

```powershell
# PowerShell (Windows)
$env:NO_COLOR="1"; npm start
$env:ADOM_ASCII="1"; npm start
```

```bash
# Bash / Zsh (Linux / macOS)
NO_COLOR=1 npm start
ADOM_ASCII=1 npm start
```

### Navigation générale

L'interface se pilote entièrement au clavier sans commande à mémoriser :

- **`↑` / `↓`** : naviguer dans les menus et listes ;
- **`Entrée`** : valider le choix ou accepter la valeur par défaut ;
- **Saisie directe dans les listes filtrables** : filtre en temps réel (insensible à la casse et aux accents) ;
- **`Ctrl+C`** : annuler l'opération en cours et revenir en arrière (ou quitter depuis l'accueil) ;
- **`Échap` / `q`** : quitter les vues plein écran (liste filtrable et grille 7 × 48).

### Détail des 7 entrées du menu principal

1. **Mes plannings *(SPEC 6)***  
   Scanne automatiquement `./data` au lancement et valide chaque `.pla` (48 lignes × 7 colonnes). Affiche un tableau avec le statut (`✔ Valide` / `✖ N erreur(s)`) et le détail des lignes en erreur. Permet d'ajouter un fichier `.pla`, changer de dossier, recharger ou retirer un fichier.

2. **Consulter un planning *(SPEC 5)***  
   Choix du type (*Intervenant* ou *Bénéficiaire*) → sélection filtrable du nom → confirmation → choix de la période (`S1–S19`, `S20`, `S21–S52`) → confirmation.  
   Ouvre la **grille texte interactive 7 × 48** (à partir de `07h00`, une couleur et un motif par adresse ou service + légende) :
   - `↑` / `↓` : défiler par pas de 30 min (`00h00` → `23h30`) ;
   - `PageUp` / `PageDown` : sauter de ±4h (`Home`/`End` pour les extrémités) ;
   - `←` / `→` : basculer directement entre les périodes disponibles d'une même personne ;
   - `g` : générer le graphique Vega-Lite SVG de la grille dans `./sortie/` et l'ouvrir dans le navigateur par défaut ;
   - `q` ou `Échap` : revenir.

3. **Statistiques d'un domicile *(SPEC 4)***  
   Sélection d'un domicile et d'une période → affiche le total d'interventions et le volume horaire hebdomadaire, puis un histogramme en blocs par jour avec les intervenants distincts.  
   Permet d'ouvrir les graphiques Vega-Lite (**barres empilées** et **donut avec total au centre**) en `.svg`, et d'exporter le résumé en **`.csv`** ou **`.txt`** ainsi que les graphiques en **`.svg`**.

4. **Détecter les conflits *(SPEC 3)***  
   Analyse croisée sur tous les plannings valides chargés ou sur une sélection cochée (`Espace` pour cocher). Détecte 6 règles :
   - `CONFLIT_INTERNE` : plusieurs affectations sur le même créneau dans un planning ;
   - `DOUBLE_AFFECTATION_INTERVENANT` / `DOUBLE_AFFECTATION_DOMICILE` : double affectation simultanée ;
   - `INCOHERENCE_DOM_INT` / `INCOHERENCE_INT_DOM` : désaccord entre le planning du domicile et celui de l'intervenant ;
   - `PERSONNE_INTROUVABLE` : personne citée sans fichier de planning couvrant la période (masquable d'un clic dans l'écran pour isoler les conflits directs).

5. **Exporter en iCalendar *(SPEC 1)***  
   Sélection d'un planning → saisie de l'année de référence (année courante par défaut) → chemin de sortie `.ics` proposé dans `./sortie/`. Regroupe les créneaux consécutifs en événements complets (`VEVENT`) et ajoute une règle `RRULE:FREQ=WEEKLY;COUNT=N` pour les plannings multi-semaines.

6. **Importer un iCalendar *(SPEC 2, SPEC 3 & SPEC 7)***  
   Saisie du chemin du `.ics` et de ses métadonnées (type, nom, adresse/profession, semaines). L'application :
   - convertit les événements en créneaux de 30 min (avec arrondi et avertissements si un horaire n'est pas multiple de 30 min) ;
   - génère le fichier **`.pla`** compatible PlanInfo dans `./sortie/` ;
   - intègre/remplace le planning dans l'espace de travail et lance automatiquement la détection de conflits (**SPEC 3**) ;
   - régénère automatiquement les fichiers **`.ics`** de tous les plannings impactés dans `./sortie/` (**SPEC 7**).

7. **Quitter** — Ferme proprement l'application.

### Exemple de prise en main rapide

1. Lancez `npm start` : les 6 fichiers de `./data` sont chargés (`5 valides ✔ · 1 erreur ✖`).
2. Ouvrez **Mes plannings** pour voir le détail de l'erreur détectée sur `S20_Int_Gross.pla` (ligne 18).
3. Ouvrez **Consulter un planning → Bénéficiaire → M. Alberti → S20**, utilisez `←`/`→` pour parcourir `S1–S19`, `S20`, `S21–S52`, puis appuyez sur `g` pour ouvrir le graphique SVG.
4. Ouvrez **Statistiques d'un domicile → M. Alberti → S20** pour afficher l'histogramme (19 interventions / 12h) et exporter en `.csv` ou `.svg`.
5. Ouvrez **Exporter en iCalendar** pour générer un `.ics` dans `./sortie/`, puis **Importer un iCalendar** sur ce même fichier pour vérifier la génération du `.pla` et la transmission SPEC 7.

---

## Jeux de données fournis

Le dossier `data/data_SujetA/` contient 6 fichiers `.pla` réels issus du sujet :

| Fichier | Type | Propriétaire | Période | Particularité |
|---|---|---|---|---|
| `planningDom/S1_19_Dom_Alberti.pla` | Domicile | M. Alberti | S1–S19 | Valide (`✔`) |
| `planningDom/S20_Dom_Alberti.pla` | Domicile | M. Alberti | S20 | Valide (`✔`), 19 interventions / 12h |
| `planningDom/S21_52_Dom_Alberti.pla` | Domicile | M. Alberti | S21–S52 | Valide (`✔`) |
| `planningInterv/S1_19_Int_Gros.pla` | Intervenant | C. Gross | S1–S19 | Valide (`✔`), nom de fichier `Gros` vs en-tête `C. Gross` |
| `planningInterv/S20_Int_Gross.pla` | Intervenant | C. Gross | S20 | **Invalide (`✖`)** : jeton `8h` en trop à la ligne 18 (détecté par `#formats/pla`) |
| `planningInterv/S21_52_Int_Gross.pla` | Intervenant | C. Gross | S21–S52 | Valide (`✔`) |

Les fichiers générés par l'utilisateur (graphiques `.svg`, résumés `.csv`/`.txt`, exports `.ics`, fichiers `.pla` reconstruits et mises à jour SPEC 7) sont écrits par défaut dans `./sortie/` (créé automatiquement au besoin).

---

## Architecture du code

```text
src/
├─ models/                Modèles métier pivot (Creneau.js, Domicilie.js, Intervenant.js)
├─ formats/
│  ├─ pla/                Alias #formats/pla  — Parseur et sérialiseur .pla pur en mémoire (PlaObject)
│  └─ ical/               Alias #formats/ical — Parseur et sérialiseur .ics RFC 5545 pur en mémoire (IcsObject)
├─ moteur/
│  ├─ verification.js     Détection de conflits (SPEC 3) et statistiques (SPEC 4)
│  └─ coordination.js     Recherche (SPEC 5), intégration et plannings impactés (SPEC 7)
├─ rapport.js             Specs Vega-Lite, rendu SVG et exports CSV/TXT/SVG (aucun console.log)
└─ cli/
   ├─ index.js            Point d'entrée, boucle du menu principal et gestion globale des erreurs
   ├─ screens.js          Les 6 écrans fonctionnels
   ├─ flow.js             Flux commun factorisé (nom → confirmation → période → confirmation)
   ├─ ui.js               Thème Aurora, NO_COLOR/ADOM_ASCII, filtre temps réel et grille 7×48
   └─ api.js              Couche d'adaptation unique entre les écrans, le disque et les modules métier
```

---

## Tests automatisés

Exécuter l'ensemble de la suite (**38 tests**) :

```bash
npm test
```

| Fichier de test | Couverture |
|---|---|
| `tests/formats/pla/PlaObject.test.js` | Parsing des 6 `.pla` réels, validation stricte, sérialisation inverse, round-trip `toModel`/`fromModel` |
| `tests/formats/ical/IcsObject.test.js` | Export RFC 5545, récurrence `RRULE`, round-trip `PlaObject → Model → IcsObject → Model`, arrondi 30 min avec warnings |
| `tests/moteur/verification.test.js` | Modèles `Creneau`/`Domicilie`/`Intervenant`, normalisation des noms, 6 règles de conflits, statistiques |
| `tests/moteur/coordination.test.js` | Recherche SPEC 5, plannings impactés SPEC 7, `integrerPlanning`, chaîne complète bout-en-bout |
| `tests/rapport/rapport.test.js` | Compilation Vega-Lite et rendu `<svg` des 3 graphiques, exports `.svg`, `.csv` et `.txt` |
| `tests/cli/cli.test.js` | Fonctions pures UI (`NO_COLOR`, `ADOM_ASCII`, filtre, histogramme, erreurs) et chaîne complète `api.js` (`.pla` → `.ics` → `.pla` + SPEC 7) |

---

## Écarts et choix par rapport au cahier des charges

| Point du cahier des charges | Choix retenu et justification |
|---|---|
| **SPEC 7 — Transmission automatique des plannings mis à jour** | Les plannings impactés sont automatiquement régénérés au format `.ics` dans `./sortie/` (et le planning importé est aussi exporté en `.pla`), sans envoi d'e-mail SMTP. Cela garantit un fonctionnement 100 % hors ligne sans serveur mail à configurer, tout en isolant la couche de transport pour le futur portail web (**NF 3**). |
| **SPEC 4 — Visualisation graphique SVG / PNG** | L'export **SVG** (vectoriel, ouvrable directement dans tout navigateur) est implémenté pour les 3 graphiques. L'export **PNG** n'a pas été activé afin d'éviter la dépendance native `canvas` (compilation C++ fragile selon les OS) ; un message explicite oriente l'utilisateur vers `.svg` s'il saisit `.png`. |
| **SPEC 6 — Horaires hors multiples de 30 min à l'import `.ics`** | Les horaires non alignés sur une demi-heure (ex. `09h15`) sont arrondis automatiquement au créneau de 30 min le plus proche avec un avertissement affiché à l'utilisateur, plutôt que de rejeter l'ensemble du fichier. |
| **Métadonnées absentes des formats** | Le format `.pla` ne contenant pas l'année (et le format `.ics` ne contenant ni le type bénéficiaire/intervenant ni la plage de semaines), le CLI demande ces valeurs avec des propositions par défaut (année courante, etc.). |
| **Interface interactive aux flèches** | Plutôt que des commandes à paramètres longs à mémoriser, la CLI est entièrement pilotée aux flèches avec recherche filtrable en direct. Les modules métier restant totalement indépendants, une interface non interactive (drapeaux CLI) ou web peut être ajoutée sans modifier le cœur métier. |
| **Limites connues du parseur `.pla`** | Les expressions régulières actuelles de `src/formats/pla/grammar.js` n'acceptent pas certains caractères spéciaux (traits d'union, apostrophes dans les noms/professions/adresses) et exigent l'absence de saut de ligne final après la 48e ligne. En cas d'import `.ics` contenant un de ces caractères, le planning reste utilisable en mémoire et un avertissement signale que le `.pla` n'a pas pu être sérialisé. |
