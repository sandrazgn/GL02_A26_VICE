import test from 'node:test';
import assert from 'node:assert/strict';
import { Creneau } from '../../src/models/Creneau.js';
import { Domicilie } from '../../src/models/Domicilie.js';
import { Intervenant } from '../../src/models/Intervenant.js';
import {
  normaliserNom,
  memeNom,
  indexerParNom,
  periodePourSemaine,
  detecterConflits,
  statsIntervenant,
  statsDomicilie,
} from '../../src/moteur/verification.js';

test('Creneau décode heure, service, personne et cellules vides', () => {
  assert.equal(Creneau.slotVersHeure(0), '00h00');
  assert.equal(Creneau.slotVersHeure(13), '06h30');
  assert.equal(Creneau.slotVersHeure(47), '23h30');

  const c1 = new Creneau('lundi', 13, 'Infirmière (C. Gross)');
  assert.equal(c1.vide, false);
  assert.equal(c1.service, 'Infirmière');
  assert.equal(c1.personne, 'C. Gross');
  assert.equal(c1.heure, '06h30');

  const c2 = new Creneau('mardi', 0, 'vide');
  assert.equal(c2.vide, true);
  assert.equal(c2.service, null);
  assert.equal(c2.personne, null);
});

test('Domicilie et Intervenant : creneauxOccupes, interventions groupées, volumeHoraire', () => {
  const dom = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [
    new Creneau('vendredi', 17, 'Ménage (A. Marie)'),
    new Creneau('vendredi', 18, 'Ménage (A. Marie)'),
    new Creneau('vendredi', 19, 'Ménage (A. Marie)'),
    new Creneau('vendredi', 20, 'Ménage (A. Marie)'),
    new Creneau('lundi', 13, 'Infirmière (C. Gross)'),
    new Creneau('lundi', 14, 'vide'),
    new Creneau('lundi', 22, 'Repas(Sodoxa)'),
    new Creneau('lundi', 36, 'Repas(Sodoxa)'),
  ], 20, 20);

  assert.equal(dom.creneauxOccupes().length, 7);
  assert.equal(dom.creneauxParJour('lundi').length, 3);
  assert.equal(dom.creaneauxParJour('lundi').length, 3);
  assert.equal(dom.volumeHoraire(), 3.5);
  assert.deepEqual(dom.intervenantsDistincts(), ['A. Marie', 'C. Gross', 'Sodoxa']);
  assert.deepEqual(Object.keys(dom.parTypeDeService()), ['Ménage', 'Infirmière', 'Repas']);

  const intervs = dom.interventions();
  assert.equal(intervs.length, 4);
  const menage = intervs.find(i => i.service === 'Ménage');
  assert.equal(menage.nbCreneaux, 4);
  assert.equal(menage.dureeMinutes, 120);
  assert.equal(menage.dureeHeures, 2);
  assert.equal(menage.heureDebut, '08h30');
  assert.equal(menage.heureFin, '10h30');

  const interv = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('lundi', 13, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
    new Creneau('lundi', 14, 'vide'),
    new Creneau('lundi', 18, 'M. Dumont (7, rue Tierce, 99120 Yers)'),
    new Creneau('lundi', 19, 'M. Dumont (7, rue Tierce, 99120 Yers)'),
  ], 1, 19);

  assert.equal(interv.creneauxOccupes().length, 3);
  assert.equal(interv.volumeHoraire(), 1.5);
  assert.deepEqual(interv.domiciliesDistincts(), ['M. Alberti', 'M. Dumont']);
  assert.equal(interv.interventions().length, 2);
  assert.equal(interv.interventions()[1].domicilie, 'M. Dumont');
  assert.equal(interv.interventions()[1].dureeHeures, 1);
});

test('normaliserNom et memeNom gèrent accents, points et civilités sans faux positifs', () => {
  assert.equal(normaliserNom('Mme. Valérie'), 'mme valerie');
  assert.equal(memeNom('Mme. Val', 'Mme Val'), true);
  assert.equal(memeNom('M. Alberti', 'Alberti'), true);
  assert.equal(memeNom('M. Dupont', 'Mme Dupont'), false);
});

test('indexerParNom et periodePourSemaine sélectionnent la bonne période', () => {
  const d1 = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [], 1, 19);
  const d2 = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [], 20, 20);
  const map = indexerParNom([d2, d1]);
  const periodes = map.get('m alberti');
  assert.equal(periodes.length, 2);
  assert.equal(periodePourSemaine(periodes, 10), d1);
  assert.equal(periodePourSemaine(periodes, 20), d2);
  assert.equal(periodePourSemaine(periodes, 25), null);
});

test('detecterConflits : cohérence parfaite = 0 conflit (tableaux ou Maps ou mixte)', () => {
  const dom = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [
    new Creneau('lundi', 13, 'Infirmière (C. Gross)'),
  ], 1, 19);
  const interv = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('lundi', 13, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
  ], 1, 19);

  assert.deepEqual(detecterConflits([dom, interv]), []);
  assert.deepEqual(detecterConflits([dom], [interv]), []);
  assert.deepEqual(detecterConflits(indexerParNom([dom]), indexerParNom([interv])), []);
});

test('detecterConflits détecte R1, R2, R3, R4, R5 et R6', () => {
  const domA = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [
    new Creneau('lundi', 13, 'Infirmière (C. Gross)'),
    new Creneau('mardi', 14, 'Repas(Sodoxa)'),
  ], 1, 19);
  const domB = new Domicilie('Mme Auban', '53, rue Untel, 99117 Tiloint', [
    new Creneau('lundi', 13, 'Infirmière (C. Gross)'),
  ], 1, 19);
  const intGross = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('lundi', 13, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
    new Creneau('mercredi', 10, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
  ], 1, 19);
  const intChamps = new Intervenant('M. Champs', 'Infirmier', [
    new Creneau('lundi', 13, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
  ], 1, 19);

  const conflits = detecterConflits([domA, domB, intGross, intChamps]);
  const regles = new Set(conflits.map(c => c.regle));

  assert.ok(regles.has('PERSONNE_INTROUVABLE')); // Sodoxa sans planning
  assert.ok(regles.has('INCOHERENCE_DOM_INT'));  // Auban attend C. Gross qui attend Alberti
  assert.ok(regles.has('INCOHERENCE_INT_DOM'));  // C. Gross mercredi 10 + M. Champs lundi 13
  assert.ok(regles.has('DOUBLE_AFFECTATION_INTERVENANT')); // C. Gross chez Alberti et Auban
  assert.ok(regles.has('DOUBLE_AFFECTATION_DOMICILE'));    // Alberti dans Gross et Champs
});

test('statsDomicilie retourne un format compatible rapport.js avec les 7 jours', () => {
  const dom = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [
    new Creneau('lundi', 13, 'Infirmière (C. Gross)'),
    new Creneau('lundi', 21, 'Infirmière (M. Champs)'),
    new Creneau('vendredi', 17, 'Ménage (A. Marie)'),
    new Creneau('vendredi', 18, 'Ménage (A. Marie)'),
  ], 20, 20);

  const stats = statsDomicilie(dom);
  assert.equal(stats.domicilie, 'M. Alberti');
  assert.equal(stats.totalInterventions, 3);
  assert.equal(stats.totalHeures, 2);
  assert.equal(stats.parJour.length, 7);

  const lundi = stats.parJour.find(j => j.jour === 'lundi');
  assert.equal(lundi.nbInterventions, 2);
  assert.equal(lundi.nbIntervenants, 2);
  assert.deepEqual(lundi.parIntervenant, { 'C. Gross': 1, 'M. Champs': 1 });

  const mercredi = stats.parJour.find(j => j.jour === 'mercredi');
  assert.equal(mercredi.nbInterventions, 0);
  assert.equal(mercredi.nbIntervenants, 0);
});

test('statsIntervenant calcule le volume horaire et la répartition par domicilié', () => {
  const i1 = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('lundi', 13, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
    new Creneau('lundi', 14, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
  ], 1, 19);
  const i2 = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('mardi', 15, 'Mme. Val (32, rue Bel, 99120 Yers)'),
  ], 21, 52);

  const stats = statsIntervenant([i1, i2]);
  assert.equal(stats.nom, 'C. Gross');
  assert.equal(stats.volumeTotal, 1.5);
  assert.equal(stats.totalInterventions, 2);
  assert.deepEqual(stats.parDomicilie, { 'M. Alberti': 1, 'Mme. Val': 0.5 });
});
