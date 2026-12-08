/**
 * Ensemble des 6 écrans fonctionnels de la CLI Adom.
 * Chaque écran passe uniquement par api.js, flow.js et ui.js (aucun calcul métier ici).
 */
import path from 'node:path';
import * as p from '@clack/prompts';
import { api } from './api.js';
import { askConfirm, askEndAction, isCancelled, pickPlanningFlow } from './flow.js';
import {
  bold,
  clearScreen,
  formatError,
  getSymbols,
  PALETTE,
  paint,
  renderBreadcrumb,
  renderCard,
  renderConflictBadge,
  renderHistogram,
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

/**
 * Écran 1 — Mes plannings (gestion de l'espace de travail et validation SPEC 6).
 */
export async function screenWorkspace() {
  let feedback = null;

  while (true) {
    const items = api.listWorkspace();
    const summary = api.getWorkspaceSummary();
    const dir = api.getCurrentDir();

    clearScreen();
    console.log(renderBreadcrumb(['Accueil', 'Mes plannings'], { showCancelHint: true }));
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

/**
 * Écran 2 — Consulter un planning (SPEC 5 : grille 7×48 interactive et export SVG).
 */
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

/**
 * Écran 3 — Statistiques d'un domicile (SPEC 4 : histogramme, graphiques SVG et exports).
 */
export async function screenStats() {
  const breadcrumb = ['Accueil', 'Statistiques d’un domicile'];

  while (true) {
    const picked = await pickPlanningFlow({
      type: 'beneficiaire',
      breadcrumb,
      emptyMessage: 'Aucun planning de domicile valide n’est chargé.',
    });

    if (!picked) return;

    let feedback = null;
    let stayOnDomicile = true;

    while (stayOnDomicile) {
      const stats = api.weeklyStats(picked.period.id);
      const sym = getSymbols();

      clearScreen();
      console.log(renderBreadcrumb([...breadcrumb, stats.nom, stats.periodeLabel]));
      console.log('');
      console.log(
        renderCard(
          `${stats.nom} (${stats.periodeLabel})`,
          [
            `${bold(paint.mint(`${stats.totalInterventions} intervention${stats.totalInterventions > 1 ? 's' : ''}`))}  ${paint.muted(sym.sep)}  ${bold(paint.cyan(`${stats.totalHeures}h`))} d’aide hebdomadaire`,
            ...(stats.adresse ? [paint.muted(stats.adresse)] : []),
          ],
          { accent: PALETTE.cyan }
        )
      );
      console.log('');
      console.log(renderHistogram(stats.parJour));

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
      const action = await p.select({
        message: 'Actions sur ces statistiques',
        options: [
          { value: 'open-bar', label: 'Ouvrir le graphique barres empilées (SVG)' },
          { value: 'open-donut', label: 'Ouvrir le graphique donut (SVG)' },
          { value: 'export-csv', label: 'Exporter le résumé (.csv ou .txt)' },
          { value: 'export-svg', label: 'Exporter un graphique (.svg)' },
          { value: 'again', label: 'Consulter un autre domicile' },
          { value: 'menu', label: 'Retour au menu principal' },
        ],
      });

      if (isCancelled(action) || action === 'menu') return;
      if (action === 'again') {
        stayOnDomicile = false;
        continue;
      }

      try {
        if (action === 'open-bar' || action === 'open-donut') {
          const kind = action === 'open-donut' ? 'donut' : 'bar';
          const res = await api.exportStatsChart(stats.id, kind, null, { open: true });
          feedback = { kind: 'ok', text: `Graphique généré et ouvert : ${res.outPath}` };
        } else if (action === 'export-csv') {
          const defaultPath = path.join('./sortie', `stats_${stats.slug}.csv`);
          const outPath = await p.text({
            message: 'Fichier de sortie (.csv ou .txt)',
            defaultValue: defaultPath,
            placeholder: defaultPath,
          });
          if (!isCancelled(outPath)) {
            const res = await api.exportStatsSummary(stats.id, outPath);
            feedback = { kind: 'ok', text: `Résumé enregistré : ${res.outPath}` };
          }
        } else if (action === 'export-svg') {
          const kind = await p.select({
            message: 'Quel graphique exporter ?',
            options: [
              { value: 'bar', label: 'Barres empilées (jour × intervenant)' },
              { value: 'donut', label: 'Donut (répartition par jour + total)' },
            ],
          });
          if (!isCancelled(kind)) {
            const defaultPath = path.join('./sortie', `stats_${kind}_${stats.slug}.svg`);
            const outPath = await p.text({
              message: 'Fichier graphique de sortie (.svg)',
              defaultValue: defaultPath,
              placeholder: defaultPath,
            });
            if (!isCancelled(outPath)) {
              const res = await api.exportStatsChart(stats.id, kind, outPath, { open: false });
              feedback = { kind: 'ok', text: `Graphique enregistré : ${res.outPath}` };
            }
          }
        }
      } catch (err) {
        feedback = { kind: 'err', text: formatError(err) };
      }
    }
  }
}

/**
 * Écran 4 — Détecter les conflits (SPEC 3 : analyse globale ou sélection cochée).
 */
export async function screenConflicts() {
  const breadcrumb = ['Accueil', 'Détecter les conflits'];

  while (true) {
    const validItems = api.listWorkspace().filter((it) => it.statut === 'ok');

    if (validItems.length === 0) {
      clearScreen();
      console.log(renderBreadcrumb(breadcrumb));
      console.log('');
      console.log(
        renderCard('Aucun planning à analyser', [
          paint.gold('Aucun planning valide n’est chargé dans l’espace de travail.'),
          paint.muted('Ajoutez des fichiers .pla depuis « Mes plannings ».'),
        ], { accent: PALETTE.gold })
      );
      console.log('');
      await p.select({
        message: 'Navigation',
        options: [{ value: 'back', label: 'Retour au menu principal' }],
      });
      return;
    }

    clearScreen();
    console.log(renderBreadcrumb(breadcrumb));
    console.log('');

    const scope = await p.select({
      message: 'Quels plannings analyser ?',
      options: [
        {
          value: 'all',
          label: `Tous les plannings valides (${validItems.length})`,
          hint: 'Analyse croisée complète',
        },
        {
          value: 'select',
          label: 'Sélectionner des plannings précis',
          hint: 'Liste à cocher',
        },
        { value: 'back', label: 'Retour au menu principal' },
      ],
    });

    if (isCancelled(scope) || scope === 'back') return;

    let selectedIds = null;
    if (scope === 'select') {
      const pickedIds = await p.multiselect({
        message: 'Cochez les plannings à inclure (Espace pour cocher, Entrée pour valider)',
        options: validItems.map((it) => ({
          value: it.id,
          label: `${it.nom} (${it.periodeLabel})`,
          hint: it.fichier,
        })),
        required: true,
      });
      if (isCancelled(pickedIds)) continue;
      selectedIds = pickedIds;
    }

    const allConflicts = api.detectConflicts(selectedIds);
    let hideMissing = false;

    while (true) {
      const directCount = allConflicts.filter((c) => c.regle !== 'PERSONNE_INTROUVABLE').length;
      const missingCount = allConflicts.length - directCount;
      const visible = hideMissing
        ? allConflicts.filter((c) => c.regle !== 'PERSONNE_INTROUVABLE')
        : allConflicts;

      clearScreen();
      console.log(renderBreadcrumb(breadcrumb));
      console.log('');

      if (allConflicts.length === 0) {
        const sym = getSymbols();
        console.log(
          renderCard('Résultat de l’analyse', [
            paint.mint(`${sym.ok} Aucun conflit détecté sur les plannings analysés.`),
          ], { accent: PALETTE.mint })
        );
      } else {
        const sym = getSymbols();
        console.log(
          renderCard(
            'Synthèse des conflits',
            [
              `${bold(paint.coral(`${directCount} conflit${directCount > 1 ? 's' : ''} direct${directCount > 1 ? 's' : ''}`))}  ${paint.muted(sym.sep)}  ${bold(paint.lavender(`${missingCount} planning${missingCount > 1 ? 's' : ''} manquant${missingCount > 1 ? 's' : ''}`))}`,
              paint.muted(
                hideMissing
                  ? 'Filtre actif : seuls les conflits directs entre fichiers chargés sont affichés.'
                  : 'Affichage complet (conflits directs et personnes citées sans fichier .pla).'
              ),
            ],
            { accent: directCount > 0 ? PALETTE.coral : PALETTE.gold }
          )
        );
        console.log('');

        if (visible.length === 0) {
          console.log(
            renderCard('Conflits directs', [
              paint.mint(`${sym.ok} Aucun conflit direct entre les plannings présents.`),
            ], { accent: PALETTE.mint })
          );
        } else {
          const rows = visible.map((c) => [
            renderConflictBadge(c.regle),
            c.semaines || '—',
            `${c.jour || ''} ${c.heure || ''}`.trim() || '—',
            c.message,
          ]);
          console.log(
            renderTable(['Type', 'Période', 'Créneau', 'Détail'], rows, {
              colWidths: [26, 11, 16, 52],
              wordWrap: true,
            })
          );
        }
      }

      console.log('');
      const options = [
        ...(missingCount > 0
          ? [{
              value: 'toggle',
              label: hideMissing
                ? `Afficher aussi les plannings manquants (${missingCount})`
                : `Masquer les plannings manquants (${missingCount})`,
            }]
          : []),
        { value: 'again', label: 'Relancer une analyse' },
        { value: 'menu', label: 'Retour au menu principal' },
      ];

      const next = await p.select({
        message: 'Suite',
        options,
      });

      if (isCancelled(next) || next === 'menu') return;
      if (next === 'toggle') {
        hideMissing = !hideMissing;
        continue;
      }
      if (next === 'again') break;
    }
  }
}

/**
 * Écran 5 — Exporter en iCalendar (SPEC 1).
 */
export async function screenExport() {
  const breadcrumb = ['Accueil', 'Exporter en iCalendar'];

  while (true) {
    clearScreen();
    console.log(renderBreadcrumb(breadcrumb));
    console.log('');

    const type = await p.select({
      message: 'Quel type de planning souhaitez-vous exporter ?',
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

    const currentYear = String(new Date().getFullYear());
    clearScreen();
    console.log(renderBreadcrumb([...breadcrumb, picked.owner.nom, picked.period.periodeLabel], { showCancelHint: true }));
    console.log('');

    const yearInput = await p.text({
      message: 'Année de référence pour le calendrier',
      defaultValue: currentYear,
      placeholder: currentYear,
      validate: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1970 || n > 2100) {
          return 'Saisissez une année valide (ex. 2026).';
        }
      },
    });
    if (isCancelled(yearInput)) continue;

    const slug = `${picked.owner.nom}_${picked.period.periodeLabel}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_');
    const defaultOut = path.join('./sortie', `${slug}_${yearInput}.ics`);

    const outPath = await p.text({
      message: 'Fichier de sortie (.ics)',
      defaultValue: defaultOut,
      placeholder: defaultOut,
    });
    if (isCancelled(outPath)) continue;

    const spin = p.spinner();
    spin.start('Génération du fichier iCalendar...');
    try {
      const res = await api.exportIcs(picked.period.id, outPath, { annee: Number(yearInput) });
      spin.stop('Export terminé.');
      const sym = getSymbols();
      console.log('');
      console.log(
        renderCard(
          'Export iCalendar',
          [
            paint.mint(`${sym.ok} Fichier généré : ${res.outPath}`),
            `${bold(res.nom)} (${res.periodeLabel}, ${res.annee}) ${paint.muted(sym.sep)} ${res.nbEvenements} événement${res.nbEvenements > 1 ? 's' : ''}`,
          ],
          { accent: PALETTE.mint }
        )
      );
    } catch (err) {
      spin.stop('Échec de l’export.');
      console.log('');
      console.log(
        renderCard('Erreur', [paint.coral(formatError(err))], { accent: PALETTE.coral })
      );
    }

    console.log('');
    const next = await askEndAction();
    if (next !== 'again') return;
  }
}

/**
 * Écran 6 — Importer un iCalendar (SPEC 2, SPEC 3 et transmission SPEC 7).
 */
export async function screenImport() {
  const breadcrumb = ['Accueil', 'Importer un iCalendar'];

  while (true) {
    clearScreen();
    console.log(renderBreadcrumb(breadcrumb, { showCancelHint: true }));
    console.log('');

    const filePath = await p.text({
      message: 'Chemin du fichier .ics à importer',
      placeholder: './sortie/M_Alberti_S20_2026.ics',
    });
    if (isCancelled(filePath)) return;

    const type = await p.select({
      message: 'Type de planning importé',
      options: [
        { value: 'beneficiaire', label: 'Bénéficiaire (domicile)' },
        { value: 'intervenant', label: 'Intervenant' },
      ],
    });
    if (isCancelled(type)) return;

    const nom = await p.text({
      message: type === 'beneficiaire' ? 'Nom du bénéficiaire' : 'Nom de l’intervenant',
      placeholder: type === 'beneficiaire' ? 'M. Alberti' : 'C. Gross',
      validate: (v) => (!v || !v.trim() ? 'Le nom est requis.' : undefined),
    });
    if (isCancelled(nom)) return;

    const detail = await p.text({
      message: type === 'beneficiaire' ? 'Adresse du domicile' : 'Profession de l’intervenant',
      placeholder: type === 'beneficiaire' ? '55 bis, rue Pinel, 99117 Tiloint' : 'Infirmière',
    });
    if (isCancelled(detail)) return;

    const sDebutInput = await p.text({
      message: 'Semaine de début (1–53)',
      defaultValue: '20',
      placeholder: '20',
      validate: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 53) return 'Saisissez un numéro entre 1 et 53.';
      },
    });
    if (isCancelled(sDebutInput)) return;

    const sFinInput = await p.text({
      message: 'Semaine de fin (1–53)',
      defaultValue: sDebutInput,
      placeholder: sDebutInput,
      validate: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < Number(sDebutInput) || n > 53) {
          return `Saisissez un numéro entre ${sDebutInput} et 53.`;
        }
      },
    });
    if (isCancelled(sFinInput)) return;

    const spin = p.spinner();
    spin.start('Importation, analyse des conflits et mise à jour des plannings...');
    try {
      const res = await api.importIcs(filePath, {
        type,
        nom: nom.trim(),
        detail: (detail ?? '').trim(),
        semaineDebut: Number(sDebutInput),
        semaineFin: Number(sFinInput),
      });
      spin.stop('Import terminé.');

      const sym = getSymbols();
      const directConflicts = res.conflits.filter((c) => c.regle !== 'PERSONNE_INTROUVABLE');

      clearScreen();
      console.log(renderBreadcrumb([...breadcrumb, res.entry.nom]));
      console.log('');
      console.log(
        renderCard(
          res.remplace ? 'Planning mis à jour' : 'Planning importé',
          [
            `${paint.mint(sym.ok)} ${bold(res.entry.nom)} (${res.entry.periodeLabel}) — ${res.nbCreneaux} créneau${res.nbCreneaux > 1 ? 'x' : ''} chargé${res.nbCreneaux > 1 ? 's' : ''}`,
            ...(res.plaOutPath ? [`${paint.cyan('Fichier .pla généré :')} ${res.plaOutPath}`] : []),
            directConflicts.length > 0
              ? paint.coral(`${sym.dot} ${directConflicts.length} conflit${directConflicts.length > 1 ? 's' : ''} direct${directConflicts.length > 1 ? 's' : ''} détecté${directConflicts.length > 1 ? 's' : ''} (voir « Détecter les conflits »)`)
              : paint.mint(`${sym.ok} Aucun conflit direct détecté`),
          ],
          { accent: directConflicts.length > 0 ? PALETTE.gold : PALETTE.mint }
        )
      );

      if (res.warnings.length > 0) {
        console.log('');
        console.log(
          renderCard(
            `Avertissements (${res.warnings.length})`,
            res.warnings.map((w) => paint.gold(`${sym.warn} ${w.message}`)),
            { accent: PALETTE.gold }
          )
        );
      }

      console.log('');
      const transmittedLines = [
        bold(
          paint.cyan(
            `Plannings mis à jour : ${res.transmittedFiles.length} fichier${res.transmittedFiles.length > 1 ? 's' : ''} transmis dans ${res.outputDir}`
          )
        ),
        ...res.transmittedFiles.map(
          (f) => `${paint.mint(sym.ok)} ${f.nom} (${f.periode}) ${paint.muted(`→ ${f.fichier}`)}`
        ),
      ];
      if (res.personnesSansPlanning.length > 0) {
        transmittedLines.push(
          paint.muted(`Sans planning chargé : ${res.personnesSansPlanning.join(', ')}`)
        );
      }
      console.log(
        renderCard('Transmission automatique (SPEC 7)', transmittedLines, {
          accent: PALETTE.lavender,
        })
      );
    } catch (err) {
      spin.stop('Échec de l’import.');
      console.log('');
      console.log(
        renderCard('Erreur', [paint.coral(formatError(err))], { accent: PALETTE.coral })
      );
    }

    console.log('');
    const next = await askEndAction();
    if (next !== 'again') return;
  }
}
