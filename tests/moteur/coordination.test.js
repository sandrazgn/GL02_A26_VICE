import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { PlaObject } from '#formats/pla';
import { IcsObject } from '#formats/ical';
import { Creneau } from '../../src/models/Creneau.js';
import { Domicilie } from '../../src/models/Domicilie.js';
import { Intervenant } from '../../src/models/Intervenant.js';
import {
  integrerPlanning,
  listerPlanningsImpactes,
  modifierCreneau,
  personnesLiees,
  rechercherPlannings,
} from '../../src/moteur/coordination.js';

test('personnesLiees et rechercherPlannings filtrent par type, nom et semaine (SPEC 5)', () => {
  const dom = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [
    new Creneau('lundi', 13, 'Infirmière (C. Gross)'),
  ], 1, 19);
  const int1 = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('lundi', 13, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
  ], 1, 19);
  const int2 = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('mardi', 15, 'Mme. Val (32, rue Bel, 99120 Yers)'),
  ], 21, 52);

  assert.deepEqual(personnesLiees(dom), ['C. Gross']);
  assert.deepEqual(personnesLiees(int1), ['M. Alberti']);

  const modeles = [dom, int1, int2];
  assert.deepEqual(rechercherPlannings(modeles, { type: 'beneficiaire' }), [dom]);
  assert.deepEqual(rechercherPlannings(modeles, { type: 'intervenant', nom: 'gross', semaine: 25 }), [int2]);
  assert.deepEqual(rechercherPlannings(modeles, { nom: 'Alberti', semaine: 10 }), [dom]);
  assert.deepEqual(rechercherPlannings(modeles, { nom: 'Alberti', semaine: 25 }), []);
});

test('listerPlanningsImpactes repère les plannings miroirs sur semaines communes (SPEC 7)', () => {
  const domAlberti = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [
    new Creneau('lundi', 13, 'Infirmière (C. Gross)'),
  ], 1, 19);
  const intGrossS1 = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('lundi', 13, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
    new Creneau('vendredi', 17, 'Mme Auban (53, rue Untel, 99117 Tiloint)'),
  ], 1, 19);
  const intGrossS21 = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('mardi', 15, 'Mme. Val (32, rue Bel, 99120 Yers)'),
  ], 21, 52);

  const { personnesConcernees, planningsImpactes, personnesSansPlanning } =
    listerPlanningsImpactes(intGrossS1, [domAlberti, intGrossS1, intGrossS21]);

  assert.deepEqual(personnesConcernees, ['C. Gross', 'M. Alberti', 'Mme Auban']);
  assert.deepEqual(planningsImpactes, [intGrossS1, domAlberti]);
  assert.deepEqual(personnesSansPlanning, ['Mme Auban']);
});

test('integrerPlanning remplace l’ancien planning, détecte les conflits et liste les anciens + nouveaux impactés (SPEC 2/3/7)', () => {
  const domAlberti = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [
    new Creneau('lundi', 13, 'Infirmière (C. Gross)'),
  ], 1, 19);
  const domDumont = new Domicilie('M. Dumont', '7, rue Tierce, 99120 Yers', [
    new Creneau('mardi', 14, 'Infirmière (C. Gross)'),
  ], 1, 19);
  const ancienGross = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('lundi', 13, 'M. Alberti (55 bis, rue Pinel, 99117 Tiloint)'),
  ], 1, 19);

  // Nouveau planning importé pour C. Gross : retire Alberti (incohérence !) et ajoute Dumont
  const nouveauGross = new Intervenant('C. Gross', 'Infirmière', [
    new Creneau('mardi', 14, 'M. Dumont (7, rue Tierce, 99120 Yers)'),
  ], 1, 19);

  const res = integrerPlanning([domAlberti, domDumont, ancienGross], nouveauGross);

  assert.equal(res.remplace, ancienGross);
  assert.equal(res.modeles.length, 3);
  assert.equal(res.planningsImpactes.length, 3); // nouveauGross + domDumont (nouveau) + domAlberti (ancien)
  assert.deepEqual(res.personnesSansPlanning, []);

  // Alberti attend C. Gross lundi 06h30, mais le nouveau planning de C. Gross est vide à cette heure
  assert.ok(res.conflits.some(c => c.regle === 'INCOHERENCE_DOM_INT'));
});

test('modifierCreneau est immuable et compatible avec PlaObject.fromModel et IcsObject.fromModel', () => {
  const dom = new Domicilie('M. Alberti', '55 bis, rue Pinel, 99117 Tiloint', [
    new Creneau('lundi', 13, 'Infirmière (C. Gross)'),
  ], 20, 20);

  const modifie = modifierCreneau(dom, 'mardi', 16, 'Ménage (A. Marie)');
  assert.equal(dom.creneauxOccupes().length, 1);
  assert.equal(modifie.creneauxOccupes().length, 2);

  const vide = modifierCreneau(modifie, 'lundi', 13, 'vide');
  assert.equal(vide.creneauxOccupes().length, 1);

  const { result: pla, errors: plaErr } = PlaObject.fromModel(vide);
  assert.deepEqual(plaErr, []);
  assert.ok(pla instanceof PlaObject);

  const { result: ics, errors: icsErr } = IcsObject.fromModel(vide, { annee: 2026 });
  assert.deepEqual(icsErr, []);
  assert.ok(ics instanceof IcsObject);
  assert.match(ics.serialize(), /Ménage \(A\. Marie\)/);
});

test('chaîne complète PlaObject -> IcsObject (import) -> integrerPlanning -> régénération .ics (SPEC 2 + 3 + 7)', async () => {
  const txtDom = await fs.readFile('data/data_SujetA/planningDom/S1_19_Dom_Alberti.pla', 'utf-8');
  const txtInt = await fs.readFile('data/data_SujetA/planningInterv/S1_19_Int_Gros.pla', 'utf-8');

  const domAlberti = PlaObject.parse(txtDom).result.toModel({ semaineDebut: 1, semaineFin: 19 });
  const intGross = PlaObject.parse(txtInt).result.toModel({ semaineDebut: 1, semaineFin: 19 });

  // C. Gross exporte son planning en .ics puis le réimporte
  const icsText = IcsObject.fromModel(intGross, { annee: 2026 }).result.serialize();
  const { result: parsedIcs, errors } = IcsObject.parse(icsText);
  assert.deepEqual(errors, []);

  const { model: importe, warnings } = parsedIcs.toModel({
    type: 'intervenant',
    nom: 'C. Gross',
    profession: 'Infirmière',
    semaineDebut: 1,
    semaineFin: 19,
  });
  assert.deepEqual(warnings, []);

  const res = integrerPlanning([domAlberti], importe);
  assert.ok(res.planningsImpactes.includes(importe));
  assert.ok(res.planningsImpactes.includes(domAlberti));

  // Chaque planning impacté peut être converti en .ics pour transmission (SPEC 7)
  for (const m of res.planningsImpactes) {
    const { result: icsOut, errors: errOut } = IcsObject.fromModel(m, { annee: 2026 });
    assert.deepEqual(errOut, []);
    assert.match(icsOut.serialize(), /BEGIN:VCALENDAR/);
  }
});
