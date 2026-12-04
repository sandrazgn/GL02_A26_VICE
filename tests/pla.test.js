import test from "node:test";
import assert from "node:assert/strict";
import pla, { parse, write } from "../src/io/pla.js";
import { PlaObject } from "../src/io/PlaObject.js";
import fs from "fs/promises";

/** @type {string[]} */
const plaFiles = await Array.fromAsync(fs.glob("data/**/*.pla"));

await test("parse all .pla files in data/", async () => {
  console.log(`parsing ${plaFiles.length} files`);

  const errorReport = {};

  for (const name of plaFiles) {
    const content = await fs.readFile(name, "utf-8");
    const result = parse(content, { showParsedSymbols: false });
    assert.ok(result instanceof PlaObject);
    errorReport[name] = result.errors;
  }

  console.log("errorReport:", errorReport);
});

await test("parse returns a valid PlaObject", async () => {
  const content = await fs.readFile("data/data_SujetA/planningDom/S20_Dom_Alberti.pla", "utf-8");
  const result = pla.parse(content);
  assert.ok(result instanceof PlaObject);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.validate(), { valid: true, errors: [] });
  assert.equal(result.entete.type, "beneficiaire");
  assert.equal(result.planning.length, 48);
});

await test("validate rejects invalid objects", () => {
  const r = new PlaObject({ entete: { nom: "x", type: "foo" }, semaine: [], planning: [] }).validate();
  assert.equal(r.valid, false);
  assert.equal(r.errors.length, 3);
});

for (const file of [
  "data/data_SujetA/planningDom/S20_Dom_Alberti.pla",
  "data/data_SujetA/planningInterv/S20_Int_Gross.pla",
]) {
  await test(`write is the inverse of parse: ${file}`, async () => {
    const original = parse(await fs.readFile(file, "utf-8"));
    const reparsed = parse(write(original));
    assert.deepEqual(reparsed.errors, []);
    assert.deepEqual(reparsed.entete, original.entete);
    assert.deepEqual(reparsed.semaine, original.semaine);
    assert.deepEqual(reparsed.planning, original.planning);
  });
}
