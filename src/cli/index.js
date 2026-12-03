#!/usr/bin/env node
import * as p from '@clack/prompts';
import {
  clearScreen,
  formatError,
  PALETTE,
  paint,
  renderBanner,
  renderBreadcrumb,
  renderCard,
  renderShortcutBar,
} from './ui.js';

const MENU_OPTIONS = [
  { value: 'workspace', label: 'Mes plannings' },
  { value: 'consult', label: 'Consulter un planning' },
  { value: 'stats', label: 'Statistiques d’un domicile' },
  { value: 'conflicts', label: 'Détecter les conflits' },
  { value: 'export', label: 'Exporter un planning en iCalendar' },
  { value: 'import', label: 'Importer un planning depuis un iCalendar' },
  { value: 'quit', label: 'Quitter' },
];

async function openScreen(label) {
  clearScreen();
  console.log(renderBreadcrumb(['Accueil', label]));
  console.log('');
  console.log(
    renderCard(label, [paint.muted('Écran non connecté.')], {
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
  let running = true;

  while (running) {
    try {
      clearScreen();
      console.log(renderBanner());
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
        options: MENU_OPTIONS,
      });

      if (p.isCancel(choice) || choice === 'quit') {
        running = false;
        break;
      }

      const selected = MENU_OPTIONS.find((item) => item.value === choice);
      await openScreen(selected ? selected.label : 'Accueil');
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
