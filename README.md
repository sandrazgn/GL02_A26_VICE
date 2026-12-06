# projet de GL02 A26, équipe VICE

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

## Interface CLI — Association Adom

Application en ligne de commande (Node.js ESM ≥ 20) pour la gestion, l'analyse et l'échange des plannings hebdomadaires (`.pla` PlanInfo et `.ics` iCalendar RFC 5545).

### Installation et lancement

```bash
npm install
npm start
```

Modes de compatibilité terminal :

```powershell
# Désactiver les couleurs ANSI
$env:NO_COLOR="1"; npm start

# Remplacer les symboles Unicode par des caractères ASCII (anciens terminaux Windows)
$env:ADOM_ASCII="1"; npm start
```

### Fonctionnalités du menu principal

L'interface se parcourt entièrement aux flèches (`↑`/`↓` + `Entrée`, `Ctrl+C` pour annuler une saisie et revenir) :

1. **Mes plannings** *(SPEC 6)* — Scanne automatiquement `./data`, valide les grilles 48 × 7 via `#formats/pla`, permet d'ajouter/retirer un `.pla`, changer de dossier ou recharger.
2. **Consulter un planning** *(SPEC 5)* — Recherche filtrable en temps réel puis grille hebdomadaire interactive 7 × 48 (`↑↓` défilement 30 min, `PgUp/PgDn` ±4h, `←→` bascule de période, `g` génération et ouverture du graphique SVG, `q`/`Échap` retour).
3. **Statistiques d'un domicile** *(SPEC 4)* — Total d'interventions et volume horaire, histogramme en blocs par jour avec intervenants distincts, ouverture des graphiques Vega-Lite (barres empilées et donut SVG) et exports `.csv`, `.txt` ou `.svg`.
4. **Détecter les conflits** *(SPEC 3)* — Analyse croisée sur tous les plannings valides ou une sélection cochée (doubles affectations, incohérences domicile ⇄ intervenant, conflits internes, plannings manquants avec filtre rapide).
5. **Exporter en iCalendar** *(SPEC 1)* — Export RFC 5545 (`.ics`) via `#formats/ical` avec gestion des récurrences multi-semaines.
6. **Importer un iCalendar** *(SPEC 2, SPEC 3 & SPEC 7)* — Import d'un `.ics` (avec arrondi 30 min et avertissements), génération du `.pla` compatible PlanInfo, détection automatique des conflits et régénération des `.ics` des plannings impactés dans `./sortie/`.
7. **Quitter**.

### Architecture

```text
src/
├─ models/          Modèles métier pivot (Creneau, Domicilie, Intervenant)
├─ formats/
│  ├─ pla/          #formats/pla  — Parseur et sérialiseur .pla (PlaObject)
│  └─ ical/         #formats/ical — Parseur et sérialiseur .ics RFC 5545 (IcsObject)
├─ moteur/          Détection de conflits, statistiques et coordination SPEC 5/7
├─ rapport.js       Graphiques Vega-Lite (SVG) et exports CSV/TXT
└─ cli/             Interface utilisateur (index.js, screens.js, flow.js, ui.js, api.js)
```

### Tests

```bash
npm test
```

