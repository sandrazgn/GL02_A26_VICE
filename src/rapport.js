import fs from 'node:fs/promises';
import path from 'node:path';
import * as vega from 'vega';
import * as vl from 'vega-lite';

const JOURS_ORDRE = [
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
  'dimanche',
];

const CHART_PALETTE = [
  '#0d9488',
  '#0284c7',
  '#6366f1',
  '#d97706',
  '#e11d48',
  '#0891b2',
  '#65a30d',
  '#7c3aed',
];

function allSlotsOrder() {
  const slots = [];
  for (let i = 0; i < 48; i += 1) {
    const h = String(Math.floor(i / 2)).padStart(2, '0');
    const m = i % 2 === 0 ? '00' : '30';
    slots.push(`${h}h${m}`);
  }
  return slots;
}

/**
 * Annexe 1 — Barres empilées jour × intervenant.
 * Compatible avec le format retourné par statsDomicilie() ({ domicilie, totalInterventions, parJour }).
 */
export function statsBarSpec(stats, { titre } = {}) {
  const values = [];
  for (const jourObj of stats?.parJour ?? []) {
    const parInt = jourObj.parIntervenant ?? {};
    const entries = Object.entries(parInt);
    if (entries.length === 0) {
      values.push({
        jour: jourObj.jour,
        intervenant: 'Aucune intervention',
        interventions: 0,
      });
    } else {
      for (const [intervenant, nb] of entries) {
        values.push({
          jour: jourObj.jour,
          intervenant,
          interventions: nb,
        });
      }
    }
  }

  return {
    $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
    background: '#ffffff',
    padding: 16,
    width: 620,
    height: 360,
    title: {
      text: titre || stats?.domicilie || 'Statistiques hebdomadaires',
      fontSize: 16,
      color: '#0f172a',
      anchor: 'start',
    },
    data: { values },
    mark: { type: 'bar', cornerRadiusTopLeft: 3, cornerRadiusTopRight: 3 },
    encoding: {
      x: {
        field: 'jour',
        type: 'nominal',
        sort: JOURS_ORDRE,
        title: 'Jour',
        axis: { labelAngle: 0 },
      },
      y: {
        field: 'interventions',
        type: 'quantitative',
        title: 'Nombre d’interventions',
        axis: { tickMinStep: 1 },
      },
      color: {
        field: 'intervenant',
        type: 'nominal',
        title: 'Intervenant',
        scale: { range: CHART_PALETTE },
      },
      tooltip: [
        { field: 'jour', title: 'Jour' },
        { field: 'intervenant', title: 'Intervenant' },
        { field: 'interventions', title: 'Interventions' },
      ],
    },
  };
}

/**
 * Annexe 2 — Graphique donut avec total au centre.
 */
export function statsDonutSpec(stats, { titre } = {}) {
  const total = stats?.totalInterventions ?? 0;
  const values = (stats?.parJour ?? [])
    .filter((j) => (j.nbInterventions ?? 0) > 0)
    .map((j) => ({
      jour: j.jour,
      interventions: j.nbInterventions,
    }));

  return {
    $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
    background: '#ffffff',
    padding: 16,
    width: 420,
    height: 360,
    title: {
      text: titre || stats?.domicilie || 'Répartition hebdomadaire',
      fontSize: 16,
      color: '#0f172a',
    },
    layer: [
      {
        data: { values },
        mark: { type: 'arc', innerRadius: 68, outerRadius: 125, stroke: '#ffffff', strokeWidth: 2 },
        encoding: {
          theta: { field: 'interventions', type: 'quantitative', stack: true },
          color: {
            field: 'jour',
            type: 'nominal',
            sort: JOURS_ORDRE,
            title: 'Jour',
            scale: { range: CHART_PALETTE },
          },
          tooltip: [
            { field: 'jour', title: 'Jour' },
            { field: 'interventions', title: 'Interventions' },
          ],
        },
      },
      {
        data: { values },
        mark: { type: 'text', radius: 96, fill: '#ffffff', fontWeight: 'bold', fontSize: 13 },
        encoding: {
          theta: { field: 'interventions', type: 'quantitative', stack: true },
          text: { field: 'interventions', type: 'quantitative' },
        },
      },
      {
        data: { values: [{ label: `Total : ${total}` }] },
        mark: { type: 'text', fontSize: 18, fontWeight: 'bold', fill: '#0f172a' },
        encoding: {
          text: { field: 'label', type: 'nominal' },
        },
      },
    ],
    view: { stroke: null },
  };
}

/**
 * Annexe 3 — Grille hebdomadaire complète (48 créneaux × 7 jours).
 * @param {Array<{jour: string, creneau: string, label: string, detail?: string}>} cells
 */
export function gridSpec(cells, { titre = 'Planning hebdomadaire', legendTitle = 'Intervention' } = {}) {
  const slots = allSlotsOrder();

  return {
    $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
    background: '#ffffff',
    padding: 16,
    width: 560,
    height: 760,
    title: {
      text: titre,
      fontSize: 16,
      color: '#0f172a',
      anchor: 'start',
    },
    data: { values: cells },
    mark: {
      type: 'rect',
      cornerRadius: 3,
      stroke: '#ffffff',
      strokeWidth: 1,
    },
    encoding: {
      x: {
        field: 'jour',
        type: 'nominal',
        scale: { domain: JOURS_ORDRE },
        title: null,
        axis: { orient: 'top', labelAngle: 0, labelFontWeight: 'bold' },
      },
      y: {
        field: 'creneau',
        type: 'ordinal',
        scale: { domain: slots },
        title: 'Créneau (30 min)',
        axis: { labelFontSize: 10 },
      },
      color: {
        field: 'label',
        type: 'nominal',
        title: legendTitle,
        scale: { range: CHART_PALETTE },
        legend: { orient: 'right', labelLimit: 260 },
      },
      tooltip: [
        { field: 'jour', title: 'Jour' },
        { field: 'creneau', title: 'Heure' },
        { field: 'label', title: legendTitle },
        { field: 'detail', title: 'Détail' },
      ],
    },
    config: {
      axis: { grid: true, gridColor: '#e2e8f0' },
    },
  };
}

export async function renderSvg(vlSpec) {
  const compiled = vl.compile(vlSpec).spec;
  const view = new vega.View(vega.parse(compiled), { renderer: 'none' });
  try {
    return await view.toSVG();
  } finally {
    view.finalize();
  }
}

export async function exportChart(vlSpec, outPath) {
  const cleaned = (outPath ?? '').trim();
  if (!cleaned) {
    throw new Error('Le chemin du fichier graphique est vide.');
  }
  const ext = path.extname(cleaned).toLowerCase();
  if (ext === '.png') {
    throw new Error('L’export PNG n’est pas activé (module optionnel canvas requis). Utilisez .svg.');
  }
  if (ext !== '.svg') {
    throw new Error('Extension graphique non supportée. Utilisez .svg.');
  }

  const resolved = path.resolve(cleaned);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  const svg = await renderSvg(vlSpec);
  await fs.writeFile(resolved, svg, 'utf-8');
  return resolved;
}

export async function exportSummary(stats, outPath) {
  const cleaned = (outPath ?? '').trim();
  if (!cleaned) {
    throw new Error('Le chemin du fichier résumé est vide.');
  }
  const ext = path.extname(cleaned).toLowerCase();
  const resolved = path.resolve(cleaned);
  await fs.mkdir(path.dirname(resolved), { recursive: true });

  const parJour = stats?.parJour ?? [];
  if (ext === '.csv') {
    const lines = [
      'jour;interventions;nb_intervenants;intervenants',
      ...parJour.map(
        (j) =>
          `${j.jour};${j.nbInterventions ?? 0};${j.nbIntervenants ?? 0};"${(j.intervenants ?? []).join(', ')}"`
      ),
    ];
    await fs.writeFile(resolved, `${lines.join('\n')}\n`, 'utf-8');
    return resolved;
  }

  if (ext === '.txt') {
    const lines = [
      `Statistiques — ${stats?.domicilie ?? 'Domicile'}`,
      `Total d’interventions : ${stats?.totalInterventions ?? 0}`,
      '',
      ...parJour.map((j) => {
        const names = (j.intervenants ?? []).join(', ') || 'aucun';
        return `- ${j.jour.padEnd(9)} : ${j.nbInterventions ?? 0} intervention(s), ${j.nbIntervenants ?? 0} intervenant(s) (${names})`;
      }),
    ];
    await fs.writeFile(resolved, `${lines.join('\n')}\n`, 'utf-8');
    return resolved;
  }

  throw new Error('Extension non supportée pour le résumé. Utilisez .csv ou .txt.');
}
