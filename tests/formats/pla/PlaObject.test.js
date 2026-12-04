import test from "node:test";
import assert from "node:assert/strict";
import { PlaObject } from "#formats/pla";
import fs from "fs/promises";
import { Creneau } from "../../../src/models/Creneau.js";
import { Domicilie } from "../../../src/models/Domicilie.js";
import { Intervenant } from "../../../src/models/Intervenant.js";

/** @type {string[]} */
const plaFiles = await Array.fromAsync(fs.glob("data/**/*.pla"));

await test("parse all .pla files in data/", async () => {
  console.log(`parsing ${plaFiles.length} files`);

  const errorReport = {};

  for (const name of plaFiles) {
    const content = await fs.readFile(name, "utf-8");
    const { result, errors } = PlaObject.parse(content, { showParsedSymbols: false });
    assert.equal(result === null, errors.length > 0);
    errorReport[name] = errors;
  }

  console.log("errorReport:", errorReport);
});

await test("parse returns a PlaObject when there are no errors", async () => {
  const content = await fs.readFile("data/data_SujetA/planningDom/S20_Dom_Alberti.pla", "utf-8");
  const { result, errors } = PlaObject.parse(content);
  assert.deepEqual(errors, []);
  assert.ok(result instanceof PlaObject);
  assert.equal(result.entete.type, "beneficiaire");
  assert.equal(result.planning.length, 48);
});

await test("parse returns no PlaObject when there are errors", () => {
  const { result, errors } = PlaObject.parse("### x -- ");
  assert.equal(result, null);
  assert.ok(errors.length > 0);
});

for (const file of [
  "data/data_SujetA/planningDom/S20_Dom_Alberti.pla",
  "data/data_SujetA/planningInterv/S21_52_Int_Gross.pla",
]) {
  await test(`serialize is the inverse of parse: ${file}`, async () => {
    const { result: original } = PlaObject.parse(await fs.readFile(file, "utf-8"));
    const { result: reparsed, errors } = PlaObject.parse(original.serialize());
    assert.deepEqual(errors, []);
    assert.deepEqual(reparsed.entete, original.entete);
    assert.deepEqual(reparsed.semaine, original.semaine);
    assert.deepEqual(reparsed.planning, original.planning);
  });
}

for (const [file, Model] of [
  ["data/data_SujetA/planningDom/S20_Dom_Alberti.pla", Domicilie],
  ["data/data_SujetA/planningInterv/S21_52_Int_Gross.pla", Intervenant],
]) {
  await test(`toModel / fromModel round trip: ${file}`, async () => {
    const { result: original } = PlaObject.parse(await fs.readFile(file, "utf-8"));
    const model = original.toModel({ semaineDebut: 20, semaineFin: 20 });
    assert.ok(model instanceof Model);
    assert.equal(model.semaineDebut, 20);
    assert.ok(model.creneaux.length > 0);

    const { result: back, errors } = PlaObject.fromModel(model);
    assert.deepEqual(errors, []);
    assert.deepEqual(back.entete, original.entete);
    assert.deepEqual(back.planning, original.planning);
  });
}

await test("fromModel rejects unknown models", () => {
  const { result, errors } = PlaObject.fromModel({});
  assert.equal(result, null);
  assert.match(errors[0].msg, /Domicilie or an Intervenant/);
});

await test("fromModel rejects models that don't respect the PLA grammar", () => {
  const model = new Intervenant("x", "Infirmier 2", [new Creneau("lundi", 99, "vide"), new Creneau("mardi", 0, "pas un creneau")]);
  const { result, errors } = PlaObject.fromModel(model);
  assert.equal(result, null);
  assert.deepEqual(errors.map((e) => e.msg), ["Invalid profession", "Creneau outside the week grid", "Invalid creneau"]);
});

await test("constructor can't be called directly", () => {
  assert.throws(() => new PlaObject(), /PlaObject.parse or PlaObject.fromModel/);
});
