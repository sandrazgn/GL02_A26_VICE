import test from "node:test";
import assert from "node:assert/strict";
import plaParser from "../src/io/plaParser.js";
import fs from "fs/promises";

/** @type {string[]} */
const plaFiles = await Array.fromAsync(fs.glob("data/**/*.pla"));
// const plaFiles = ['data/data_SujetA/planningInterv/S20_Int_Gross.pla'];


await test("parse all .pla files in data/", async () => {
  console.log(`parsing ${plaFiles.length} files`);

  const errorReport = {};

  for (const name of plaFiles) {
    console.log(`parsing ${name}`);
    const content = await fs.readFile(name, 'utf-8');
    const { errors, } = plaParser.parse(content, { showParsedSymbols: false })
    errorReport[name] = errors;
  }

  console.log("errorReport:", errorReport);

});
