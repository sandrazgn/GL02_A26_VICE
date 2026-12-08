/**
 * Flux commun factorisé utilisé par Consulter, Statistiques et Exporter :
 * sélection filtrable du nom → confirmation → choix de la période → confirmation.
 */
import * as p from '@clack/prompts';
import { api } from './api.js';
import {
  CANCEL,
  clearScreen,
  PALETTE,
  paint,
  renderBreadcrumb,
  renderCard,
  selectFilterable,
} from './ui.js';

export function isCancelled(val) {
  return val === CANCEL || p.isCancel(val);
}

export async function askConfirm(message) {
  const res = await p.confirm({
    message,
    active: 'Oui',
    inactive: 'Non',
  });
  return isCancelled(res) ? null : res;
}

export async function pickOwner({ type, breadcrumb, emptyMessage }) {
  const owners = api.listOwners(type);
  if (owners.length === 0) {
    clearScreen();
    console.log(renderBreadcrumb(breadcrumb));
    console.log('');
    console.log(
      renderCard('Aucun planning disponible', [
        paint.gold(emptyMessage || 'Aucun planning valide n’est chargé pour cette catégorie.'),
        paint.muted('Ajoutez des fichiers .pla dans « Mes plannings ».'),
      ], { accent: PALETTE.gold })
    );
    console.log('');
    await p.select({
      message: 'Navigation',
      options: [{ value: 'back', label: 'Retour' }],
    });
    return null;
  }

  const items = owners.map((owner) => ({
    value: owner,
    label: owner.nom,
    hint: `${owner.detail ? `${owner.detail} · ` : ''}${owner.periodes.length} période${owner.periodes.length > 1 ? 's' : ''}`,
  }));

  while (true) {
    const selected = await selectFilterable({
      message: type === 'intervenant'
        ? 'Choisissez un intervenant'
        : type === 'beneficiaire'
          ? 'Choisissez un bénéficiaire'
          : 'Choisissez un planning',
      items,
      breadcrumb,
    });

    if (isCancelled(selected)) return null;

    clearScreen();
    console.log(renderBreadcrumb([...breadcrumb, selected.nom], { showCancelHint: true }));
    console.log('');
    const confirmed = await askConfirm(`Confirmer la sélection de « ${selected.nom} » ?`);
    if (confirmed === true) return selected;
    if (confirmed === null) return null;

    p.log.warn('Sélection annulée. Choisissez un autre nom.');
  }
}

export async function pickPeriod(owner, { breadcrumb }) {
  while (true) {
    clearScreen();
    console.log(renderBreadcrumb([...breadcrumb, owner.nom], { showCancelHint: true }));
    console.log('');

    const periodId = await p.select({
      message: `Choisissez une période pour ${owner.nom}`,
      options: owner.periodes.map((per) => ({
        value: per.id,
        label: per.periodeLabel,
        hint: per.fichier,
      })),
    });

    if (isCancelled(periodId)) return null;

    const chosen = owner.periodes.find((per) => per.id === periodId);
    const confirmed = await askConfirm(`Confirmer la période ${chosen.periodeLabel} ?`);
    if (confirmed === true) return chosen;
    if (confirmed === null) return null;

    p.log.warn('Période annulée. Choisissez-en une autre.');
  }
}

/**
 * Flux commun factorisé : nom → confirmation → période/semaine → confirmation.
 */
export async function pickPlanningFlow({ type = null, breadcrumb, emptyMessage } = {}) {
  while (true) {
    const owner = await pickOwner({ type, breadcrumb, emptyMessage });
    if (!owner) return null;

    const period = await pickPeriod(owner, { breadcrumb });
    if (period) return { owner, period };
  }
}

export async function askEndAction() {
  const action = await p.select({
    message: 'Suite',
    options: [
      { value: 'again', label: 'Recommencer' },
      { value: 'menu', label: 'Retour au menu principal' },
    ],
  });
  return isCancelled(action) ? 'menu' : action;
}
