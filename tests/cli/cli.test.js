import test, { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PlaObject } from '#formats/pla';
import { api } from '../../src/cli/api.js';
import {
  filterItems,
  formatError,
  getSymbols,
  renderBanner,
  renderBreadcrumb,
  renderCard,
  renderConflictBadge,
  renderGridFrame,
  renderHistogram,
  renderStatusBadge,
  stripAnsi,
} from '../../src/cli/ui.js';

describe('UI pure (Aurora, NO_COLOR, ADOM_ASCII, filtre, erreurs)', () => {
  const prevNoColor = process.env.NO_COLOR;
  const prevAscii = process.env.ADOM_ASCII;

  afterEach(() => {
    if (prevNoColor === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = prevNoColor;
    if (prevAscii === undefined) delete process.env.ADOM_ASCII;
    else process.env.ADOM_ASCII = prevAscii;
  });

  it('rend le bandeau et les cartes sans codes ANSI avec NO_COLOR=1', () => {
    process.env.NO_COLOR = '1';
    const banner = renderBanner({ dir: './data' });
    assert.equal(banner, stripAnsi(banner));
    assert.match(banner, /Association Adom/);

    const card = renderCard('Titre', ['Contenu']);
    assert.equal(card, stripAnsi(card));
  });

  it('remplace tous les symboles Unicode en mode ADOM_ASCII=1', () => {
    process.env.NO_COLOR = '1';
    process.env.ADOM_ASCII = '1';
    const sym = getSymbols();
    assert.equal(sym.ok, '+');
    assert.equal(sym.warn, '!');
    assert.equal(sym.err, 'x');
    assert.equal(sym.block, '#');

    const card = renderCard('Test', ['Ligne']);
    assert.match(card, /\+- Test/);
    assert.doesNotMatch(card, /[╭╮╰╯│─]/);

    const crumb = renderBreadcrumb(['Accueil', 'Mes plannings']);
    assert.equal(crumb, 'Accueil > Mes plannings');
  });

  it('filtre les listes sans tenir compte de la casse ni des accents', () => {
    const items = [
      { value: 1, label: 'M. Alberti', hint: '55 bis, rue Pinel' },
      { value: 2, label: 'C. Gross', hint: 'Infirmière' },
      { value: 3, label: 'A. Marie', hint: 'Ménage' },
    ];
    assert.equal(filterItems(items, 'infirmiere').length, 1);
    assert.equal(filterItems(items, 'MENAGE')[0].value, 3);
    assert.equal(filterItems(items, 'alberti')[0].value, 1);
    assert.equal(filterItems(items, '').length, 3);
  });

  it('rend un histogramme et les badges de statut / conflit', () => {
    process.env.NO_COLOR = '1';
    delete process.env.ADOM_ASCII;

    const hist = renderHistogram([
      { jour: 'lundi', nbInterventions: 5, nbIntervenants: 2, intervenants: ['C. Gross', 'Sodoxa'] },
      { jour: 'mardi', nbInterventions: 0, nbIntervenants: 0, intervenants: [] },
    ]);
    assert.match(hist, /Lundi/);
    assert.match(hist, /2 interv\. \(C\. Gross, Sodoxa\)/);
    assert.match(hist, /aucun intervenant/);

    assert.equal(renderStatusBadge('ok'), '✔ Valide');
    assert.equal(renderStatusBadge('erreur', 1), '✖ 1 erreur');
    assert.match(renderConflictBadge('DOUBLE_AFFECTATION_INTERVENANT'), /Double affect/);
    assert.match(renderConflictBadge('INCOHERENCE_DOM_INT'), /Incohérence/);
    assert.match(renderConflictBadge('PERSONNE_INTROUVABLE'), /Planning manquant/);
  });

  it('traduit les exceptions système en messages lisibles sans stacktrace', () => {
    const enoent = Object.assign(new Error('Fichier manquant.'), { code: 'ENOENT' });
    assert.match(formatError(enoent), /Vérifiez le chemin/);

    const eacces = Object.assign(new Error('EACCES'), { code: 'EACCES' });
    assert.match(formatError(eacces), /Accès refusé/);
  });
});

await test('api.js : chargement réel de data/, grille 7×48, stats et chaîne export/import .ics + .pla', async () => {
  await api.initWorkspace('./data');
  const summary = api.getWorkspaceSummary();
  assert.equal(summary.total, 6);
  assert.equal(summary.valides, 5);
  assert.equal(summary.erreurs, 1);

  const dom = api.listOwners('beneficiaire')[0];
  assert.equal(dom.nom, 'M. Alberti');
  assert.equal(dom.periodes.length, 3);

  const s20 = dom.periodes.find((per) => per.periodeLabel === 'S20');
  const planning = api.loadPlanning(s20.id);
  const frame = renderGridFrame(planning, {
    startSlot: 14,
    windowSize: 16,
    slotToTime: (s) => api.slotToTime(s),
  });
  assert.match(stripAnsi(frame), /07h00/);
  assert.match(stripAnsi(frame), /M\. Alberti/);

  const stats = api.weeklyStats(s20.id);
  assert.equal(stats.totalInterventions, 19);
  assert.equal(stats.totalHeures, 12);

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'adom-cli-e2e-'));
  try {
    const icsPath = path.join(tmp, 'alberti_s20.ics');
    const exp = await api.exportIcs(s20.id, icsPath, { annee: 2026 });
    assert.equal(exp.nbEvenements, 19);

    const outDir = path.join(tmp, 'sortie');
    const imp = await api.importIcs(exp.outPath, {
      type: 'beneficiaire',
      nom: 'M. Alberti',
      detail: '55 bis, rue Pinel, 99117 Tiloint',
      semaineDebut: 20,
      semaineFin: 20,
      annee: 2026,
      outputDir: outDir,
    });

    assert.equal(imp.remplace, true);
    assert.ok(imp.plaOutPath);
    const plaText = await fs.readFile(imp.plaOutPath, 'utf-8');
    const reparsed = PlaObject.parse(plaText);
    assert.deepEqual(reparsed.errors, []);
    assert.ok(reparsed.result instanceof PlaObject);
    assert.ok(imp.transmittedFiles.length >= 1);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
