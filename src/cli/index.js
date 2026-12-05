#!/usr/bin/env node
/**
 * Point d'entrée de la CLI Adom.
 * Gère la boucle du menu principal (7 entrées) et la capture globale des erreurs.
 */
import * as p from '@clack/prompts';
import { api } from './api.js';
import {
  screenConflicts,
  screenConsult,
  screenExport,
  screenImport,
  screenStats,
  screenWorkspace,
} from './screens.js';
import {
  clearScreen,
  formatError,
  getSymbols,
  PALETTE,
  paint,
  renderBanner,
  renderCard,
  renderWorkspaceStrip,
} from './ui.js';

/**
 * Construit les entrées du menu principal avec les compteurs à jour.
 */
function buildMainMenuOptions(summary) {
  const sym = getSymbols();
  const fileHint = `${summary.total} fichier${summary.total > 1 ? 's' : ''}${
    summary.erreurs > 0
      ? ` ${sym.sep} ${summary.erreurs} erreur${summary.erreurs > 1 ? 's' : ''}`
      : ''
  }`;

  const conflictHint =
    summary.conflits > 0
      ? paint.gold(`${sym.dot} ${summary.conflits} détecté${summary.conflits > 1 ? 's' : ''}`)
      : paint.mint('Aucun conflit');

  return [
    { value: 'workspace', label: 'Mes plannings', hint: fileHint },
    { value: 'consult', label: 'Consulter un planning', hint: 'Grille hebdo interactive' },
    { value: 'stats', label: 'Statistiques d’un domicile', hint: 'Histogramme et exports' },
    { value: 'conflicts', label: 'Détecter les conflits', hint: conflictHint },
    { value: 'export', label: 'Exporter en iCalendar', hint: 'Format .ics' },
    { value: 'import', label: 'Importer un iCalendar', hint: 'Mise à jour automatique' },
    { value: 'quit', label: 'Quitter' },
  ];
}

async function main() {
  await api.initWorkspace('./data');
  let running = true;

  while (running) {
    try {
      const summary = api.getWorkspaceSummary();
      const options = buildMainMenuOptions(summary);

      clearScreen();
      console.log(renderBanner({ dir: api.getCurrentDir() }));
      console.log('');
      console.log(
        renderCard('Espace de travail', [renderWorkspaceStrip(summary)], {
          accent: PALETTE.cyan,
        })
      );
      console.log('');

      const choice = await p.select({
        message: 'Que souhaitez-vous faire ?',
        options,
      });

      if (p.isCancel(choice) || choice === 'quit') {
        running = false;
        break;
      }

      if (choice === 'workspace') {
        await screenWorkspace();
      } else if (choice === 'consult') {
        await screenConsult();
      } else if (choice === 'stats') {
        await screenStats();
      } else if (choice === 'conflicts') {
        await screenConflicts();
      } else if (choice === 'export') {
        await screenExport();
      } else if (choice === 'import') {
        await screenImport();
      }
    } catch (err) {
      console.log('');
      console.log(
        renderCard('Erreur', [paint.coral(formatError(err))], {
          accent: PALETTE.coral,
        })
      );
      console.log('');
      const next = await p.select({
        message: 'Continuer',
        options: [
          { value: 'menu', label: 'Revenir au menu principal' },
          { value: 'quit', label: 'Quitter' },
        ],
      });
      if (p.isCancel(next) || next === 'quit') {
        running = false;
      }
    }
  }

  console.log('');
  p.outro(paint.mint('À bientôt sur Adom.'));
}

process.on('SIGINT', () => {
  console.log('');
  process.exit(0);
});

main().catch((err) => {
  console.error(formatError(err));
  process.exit(1);
});
