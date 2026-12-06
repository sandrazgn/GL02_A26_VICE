import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PlaObject } from '#formats/pla';
import { statsDomicilie } from '../../src/moteur/verification.js';
import {
  exportChart,
  exportSummary,
  gridSpec,
  renderSvg,
  statsBarSpec,
  statsDonutSpec,
} from '../../src/rapport.js';

async function loadAlbertiStats() {
  const content = await fs.readFile('data/data_SujetA/planningDom/S20_Dom_Alberti.pla', 'utf-8');
  const { result: pla } = PlaObject.parse(content);
  const dom = pla.toModel({ semaineDebut: 20, semaineFin: 20 });
  return statsDomicilie(dom);
}

await test('statsBarSpec et statsDonutSpec compilent et génèrent un SVG valide', async () => {
  const stats = await loadAlbertiStats();

  const barSvg = await renderSvg(statsBarSpec(stats, { titre: 'M. Alberti (S20)' }));
  assert.ok(barSvg.trim().startsWith('<svg'));
  assert.ok(barSvg.length > 500);

  const donutSvg = await renderSvg(statsDonutSpec(stats, { titre: 'M. Alberti (S20)' }));
  assert.ok(donutSvg.trim().startsWith('<svg'));
  assert.match(donutSvg, /Total : 19/);
});

await test('gridSpec compile et génère un SVG de grille hebdomadaire', async () => {
  const cells = [
    { jour: 'lundi', creneau: '08h00', label: 'Infirmière (C. Gross)', detail: 'C. Gross' },
    { jour: 'vendredi', creneau: '08h30', label: 'Ménage (A. Marie)', detail: 'A. Marie' },
  ];
  const svg = await renderSvg(gridSpec(cells, { titre: 'Planning hebdo — Test' }));
  assert.ok(svg.trim().startsWith('<svg'));
  assert.ok(svg.length > 500);
});

await test('exportChart écrit un fichier .svg et rejette .png / extensions inconnues', async () => {
  const stats = await loadAlbertiStats();
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'adom-rapport-'));
  try {
    const svgPath = path.join(tmp, 'barres.svg');
    const saved = await exportChart(statsBarSpec(stats), svgPath);
    const content = await fs.readFile(saved, 'utf-8');
    assert.ok(content.trim().startsWith('<svg'));

    await assert.rejects(
      () => exportChart(statsBarSpec(stats), path.join(tmp, 'barres.png')),
      /canvas/i
    );
    await assert.rejects(
      () => exportChart(statsBarSpec(stats), path.join(tmp, 'barres.pdf')),
      /Extension graphique/i
    );
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

await test('exportSummary écrit correctement les fichiers .csv et .txt', async () => {
  const stats = await loadAlbertiStats();
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'adom-summary-'));
  try {
    const csvPath = await exportSummary(stats, path.join(tmp, 'resume.csv'));
    const csv = await fs.readFile(csvPath, 'utf-8');
    assert.match(csv, /^jour;interventions;nb_intervenants;intervenants/);
    assert.match(csv, /lundi;5;4;/);

    const txtPath = await exportSummary(stats, path.join(tmp, 'resume.txt'));
    const txt = await fs.readFile(txtPath, 'utf-8');
    assert.match(txt, /M\. Alberti/);
    assert.match(txt, /Total d’interventions : 19/);

    await assert.rejects(
      () => exportSummary(stats, path.join(tmp, 'resume.json')),
      /Extension non supportée/i
    );
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
