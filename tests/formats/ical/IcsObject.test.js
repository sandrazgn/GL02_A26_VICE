import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { PlaObject } from '#formats/pla';
import { IcsObject } from '#formats/ical';
import { Domicilie } from '../../../src/models/Domicilie.js';
import { Intervenant } from '../../../src/models/Intervenant.js';

await test('fromModel + serialize génère un iCalendar RFC 5545 valide pour un Domicilie', async () => {
  const content = await fs.readFile('data/data_SujetA/planningDom/S20_Dom_Alberti.pla', 'utf-8');
  const { result: pla } = PlaObject.parse(content);
  const dom = pla.toModel({ semaineDebut: 20, semaineFin: 20 });

  const { result: icsObj, errors } = IcsObject.fromModel(dom, { annee: 2026 });
  assert.deepEqual(errors, []);
  assert.ok(icsObj instanceof IcsObject);

  const icsText = icsObj.serialize();
  assert.match(icsText, /BEGIN:VCALENDAR/);
  assert.match(icsText, /BEGIN:VEVENT/);
  assert.match(icsText, /END:VCALENDAR/);
  assert.equal(icsObj.events.length, dom.interventions().length);
});

await test('round-trip PlaObject -> Model -> IcsObject -> Model conserve les créneaux', async () => {
  const content = await fs.readFile('data/data_SujetA/planningInterv/S21_52_Int_Gross.pla', 'utf-8');
  const { result: pla } = PlaObject.parse(content);
  const interv = pla.toModel({ semaineDebut: 21, semaineFin: 52 });

  const { result: icsObj, errors: exportErrors } = IcsObject.fromModel(interv, { annee: 2026 });
  assert.deepEqual(exportErrors, []);

  const icsText = icsObj.serialize();
  assert.match(icsText, /RRULE:FREQ=WEEKLY;COUNT=32/);

  const { result: parsed, errors: parseErrors } = IcsObject.parse(icsText);
  assert.deepEqual(parseErrors, []);
  assert.ok(parsed instanceof IcsObject);

  const { model: back, warnings } = parsed.toModel({
    type: 'intervenant',
    nom: interv.nom,
    profession: interv.metier,
    semaineDebut: 21,
    semaineFin: 52,
  });

  assert.ok(back instanceof Intervenant);
  assert.deepEqual(warnings, []);
  assert.equal(back.creneauxOccupes().length, interv.creneauxOccupes().length);
});

await test('toModel arrondit les horaires hors tranches de 30 min avec un warning', () => {
  const rawIcs = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Test//Test//FR',
    'BEGIN:VEVENT',
    'UID:test-1@adom',
    'DTSTAMP:20260511T080000Z',
    'DTSTART:20260511T091500',
    'DTEND:20260511T101500',
    'SUMMARY:Infirmière (C. Gross)',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const { result, errors } = IcsObject.parse(rawIcs);
  assert.deepEqual(errors, []);

  const { model, warnings } = result.toModel({
    type: 'beneficiaire',
    nom: 'M. Alberti',
    adresse: '55 bis, rue Pinel, 99117 Tiloint',
    semaineDebut: 20,
    semaineFin: 20,
  });

  assert.ok(model instanceof Domicilie);
  assert.ok(warnings.length >= 1);
  assert.ok(model.creneauxOccupes().length >= 2);
});

await test('parse rejette un contenu non iCalendar', () => {
  const { result, errors } = IcsObject.parse('pas un calendrier');
  assert.equal(result, null);
  assert.ok(errors.length > 0);
});

await test('constructeur privé interdit en direct', () => {
  assert.throws(() => new IcsObject(), /IcsObject\.parse or IcsObject\.fromModel/);
});
