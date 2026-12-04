import * as p from '@clack/prompts';
import { api } from './api.js';
import { askConfirm, askEndAction, isCancelled, pickPlanningFlow } from './flow.js';
import {
  clearScreen,
  formatError,
  PALETTE,
  paint,
  renderBreadcrumb,
  renderCard,
  renderShortcutBar,
  renderStatusBadge,
  renderTable,
  renderWorkspaceStrip,
  runGridViewer,
  selectFilterable,
} from './ui.js';

function formatTypeLabel(type) {
  if (type === 'beneficiaire') return paint.cyan('Bénéficiaire');
  if (type === 'intervenant') return paint.lavender('Intervenant');
  return paint.muted('Inconnu');
}

export async function screenWorkspace() {
  let feedback = null;

  while (true) {
    const items = api.listWorkspace();
    const summary = api.getWorkspaceSummary();
    const dir = api.getCurrentDir();

    clearScreen();
    console.log(renderBreadcrumb(['Accueil', 'Mes plannings']));
    console.log('');
    console.log(
      renderCard(`Dossier : ${dir}`, [renderWorkspaceStrip(summary)], {
        accent: PALETTE.cyan,
      })
    );
    console.log('');

    if (items.length === 0) {
      console.log(
        renderCard('Espace vide', [
          paint.gold('Aucun fichier .pla trouvé dans ce dossier.'),
          paint.muted('Ajoutez un fichier ou changez de dossier ci-dessous.'),
        ], { accent: PALETTE.gold })
      );
    } else {
      const rows = items.map((item) => [
        item.fichier,
        formatTypeLabel(item.type),
        item.nom,
        item.periodeLabel,
        renderStatusBadge(item.statut, item.nbErreurs),
      ]);
      console.log(
        renderTable(['Fichier', 'Type', 'Propriétaire', 'Période', 'Statut'], rows)
      );

      const invalids = items.filter((item) => item.statut !== 'ok');
      if (invalids.length > 0) {
        console.log('');
        console.log(
          renderCard(
            'Fichiers en erreur',
            invalids.map(
              (inv) => `${paint.coral(inv.fichier)} : ${paint.muted(inv.messageErreur || 'Format invalide')}`
            ),
            { accent: PALETTE.coral }
          )
        );
      }
    }

    if (feedback) {
      console.log('');
      console.log(
        feedback.kind === 'ok'
          ? paint.mint(feedback.text)
          : paint.coral(feedback.text)
      );
      feedback = null;
    }

    console.log('');
    console.log(
      renderShortcutBar([
        ['↑↓', 'Choisir une action'],
        ['⏎', 'Valider'],
      ])
    );
    console.log('');

    const options = [
      { value: 'add', label: 'Ajouter un fichier .pla' },
      { value: 'dir', label: 'Changer de dossier' },
      { value: 'reload', label: 'Recharger le dossier' },
      ...(items.length > 0 ? [{ value: 'remove', label: 'Retirer un fichier' }] : []),
      { value: 'back', label: 'Retour au menu principal' },
    ];

    const action = await p.select({
      message: 'Actions sur l’espace de travail',
      options,
    });

    if (isCancelled(action) || action === 'back') {
      return;
    }

    try {
      if (action === 'add') {
        const filePath = await p.text({
          message: 'Chemin du fichier .pla à ajouter',
          placeholder: './data/data_SujetA/planningDom/S20_Dom_Alberti.pla',
        });
        if (!isCancelled(filePath)) {
          const added = await api.addFile(filePath);
          feedback = {
            kind: added.statut === 'ok' ? 'ok' : 'err',
            text: added.statut === 'ok'
              ? `Fichier ajouté : ${added.fichier} (${added.nom}, ${added.periodeLabel}).`
              : `Fichier ajouté avec erreur : ${added.fichier} (${added.messageErreur}).`,
          };
        }
      } else if (action === 'dir') {
        const nextDir = await p.text({
          message: 'Chemin du nouveau dossier',
          defaultValue: dir,
          placeholder: dir,
        });
        if (!isCancelled(nextDir)) {
          const loaded = await api.scanFolder(nextDir);
          feedback = {
            kind: 'ok',
            text: `Dossier chargé : ${loaded.length} fichier${loaded.length > 1 ? 's' : ''} trouvé${loaded.length > 1 ? 's' : ''}.`,
          };
        }
      } else if (action === 'reload') {
        const loaded = await api.reloadWorkspace();
        feedback = {
          kind: 'ok',
          text: `Dossier rechargé : ${loaded.length} fichier${loaded.length > 1 ? 's' : ''}.`,
        };
      } else if (action === 'remove') {
        const targetId = await selectFilterable({
          message: 'Choisissez le fichier à retirer',
          breadcrumb: ['Accueil', 'Mes plannings', 'Retirer'],
          items: items.map((it) => ({
            value: it.id,
            label: it.fichier,
            hint: `${it.nom} · ${it.periodeLabel}`,
          })),
        });
        if (!isCancelled(targetId)) {
          const target = items.find((it) => it.id === targetId);
          const confirmed = await askConfirm(`Retirer « ${target.fichier} » de l’espace de travail ?`);
          if (confirmed) {
            api.removeFile(targetId);
            feedback = { kind: 'ok', text: `Fichier retiré : ${target.fichier}.` };
          }
        }
      }
    } catch (err) {
      feedback = { kind: 'err', text: formatError(err) };
    }
  }
}

export async function screenConsult() {
  const breadcrumb = ['Accueil', 'Consulter un planning'];

  while (true) {
    clearScreen();
    console.log(renderBreadcrumb(breadcrumb));
    console.log('');

    const type = await p.select({
      message: 'Quel type de planning souhaitez-vous consulter ?',
      options: [
        { value: 'intervenant', label: 'Intervenant', hint: 'Planning par professionnel' },
        { value: 'beneficiaire', label: 'Bénéficiaire', hint: 'Planning par domicile' },
        { value: 'back', label: 'Retour au menu principal' },
      ],
    });

    if (isCancelled(type) || type === 'back') return;

    const picked = await pickPlanningFlow({
      type,
      breadcrumb: [...breadcrumb, type === 'intervenant' ? 'Intervenant' : 'Bénéficiaire'],
    });

    if (!picked) continue;

    await runGridViewer({
      loadById: (id) => api.loadPlanning(id),
      initialId: picked.period.id,
      slotToTime: (slot) => api.slotToTime(slot),
      onOpenChart: (id) => api.exportAndOpenGridChart(id),
    });

    clearScreen();
    console.log(renderBreadcrumb(breadcrumb));
    console.log('');
    const next = await askEndAction();
    if (next !== 'again') return;
  }
}
