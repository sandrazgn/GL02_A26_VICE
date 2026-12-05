#!/usr/bin/env node
import * as p from '@clack/prompts';
import { api } from './api.js';
import {
  screenConflicts,
  screenConsult,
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
  renderBreadcrumb,
  renderCard,
  renderShortcutBar,
  renderWorkspaceStrip,
} from './ui.js';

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

async function openPendingScreen(label) {
  clearScreen();
  console.log(renderBreadcrumb(['Accueil', label]));
  console.log('');
  console.log(
    renderCard(label, [paint.muted('Cet écran sera connecté prochainement.')], {
      accent: PALETTE.lavender,
    })
  );
  console.log('');
  await p.select({
    message: 'Navigation',
    options: [{ value: 'back', label: 'Retour au menu principal' }],
  });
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
      console.log(
        renderShortcutBar([
          ['↑↓', 'Naviguer'],
          ['⏎', 'Valider'],
          ['Ctrl+C', 'Quitter'],
        ])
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
      } else {
        const selected = options.find((item) => item.value === choice);
        await openPendingScreen(selected ? selected.label : 'Accueil');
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
