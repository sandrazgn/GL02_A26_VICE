import { PlaObject, NOM_REGEX, PROFESSION_REGEX, ADRESSE_REGEX, JOUR_REGEX, NB_JOURS, NB_SLOTS, parseCellule, celluleToString } from "./PlaObject.js";

const SBL = {
  dieses: "###",
  tirets: "--",
  vide: "vide",
  crlf: "CRLF", // crlf or lf to support windows and unix
  eof: undefined, // end of file
};

const SEPARATOR = /(\r\n|\n|;|### | -- )/;

/**
 * Tokenize raw PLA file content into a list of tokens.
 * @param {string} data
 * @returns {{tokens: string[], lineIndexes: number[]}}
 */
function tokenize(data) {
  return data.split(SEPARATOR).reduce(({tokens, lineIndexes}, val) => {
    if (val === "\r\n" || val === "\n") {
      tokens.push(SBL.crlf);
      lineIndexes.push(tokens.length);
    } else if (val === "### ") {
      tokens.push(SBL.dieses);
    } else if (val === " -- ") {
      tokens.push(SBL.tirets);
    } else if (val !== ";" && val !== "") {
      tokens.push(val);
    }
    return {tokens, lineIndexes}
  }, {tokens: [], lineIndexes: [0]});
}

/**
 * @param {string[]} tokens
 * @param {number[]} lineIndexes
 * @param {{showParsedSymbols?: boolean}} [options]
 */
function newScanner(tokens, lineIndexes, { showParsedSymbols = false } = {}) {
  let index = 0;
  const errors = [];

  function peek() {
    return tokens[index];
  }

  function next() {
    const curS = tokens[index++];
    if (showParsedSymbols) {
      console.log(curS);
    }
    return curS;
  }

  function errMsg(msg) {
    const nextLine = lineIndexes.findIndex((lineIndex) => lineIndex > index);
    const line = (nextLine >= 0 ? nextLine : lineIndexes.length) - 1;

    const column = index - lineIndexes[line];

    const lineSlice = tokens.slice(lineIndexes[line], lineIndexes[line + 1]);

    const error = { line, column, value: tokens[index-1], msg, tokenLine: `${JSON.stringify(lineSlice)}` };

    console.log("Parsing Error !", error)
    // const formatted = `Parsing Error ! on line ${line}, column ${column}, value ${tokens[index]}\n`
    //   + `${lineSlice}\n`
    //   + `msg : ${msg}`;
    errors.push(error);
    // console.log(formatted);
  }

  function check(s) {
    return peek() === s;
  }

  function expect(s) {
    if (s === next()) {
      return true;
    }
    errMsg(`symbol ${s} doesn't match`);
    return false;
  }

  return {
    peek,
    next,
    errMsg,
    check,
    expect,
    getErrors: () => [...errors],
  };
}

/**
 * Parse a PLA string
 *
 * Parsing errors (if any) are available in the `errors` property of the returned object.
 *
 * @param {string} data
 * @param {{ showTokenize?: boolean, showParsedSymbols?: boolean }} [options]
 * @returns {PlaObject}
 */
export function parse(data, { showTokenize = false, showParsedSymbols = false } = {}) {
  const { tokens, lineIndexes } = tokenize(data);

  if (showTokenize) {
    console.log(tokens);
  }

  const scanner = newScanner(tokens, lineIndexes, { showParsedSymbols });

  const parseNom = () => {
    const curS = scanner.next();
    const matched = curS ? curS.match(NOM_REGEX) : null;
    if (matched) {
      return matched[0];
    }
    scanner.errMsg("Invalid nom");
    return curS;
  };

  const parseEntete = () => {
    scanner.expect(SBL.dieses);
    const nom = parseNom();
    scanner.expect(SBL.tirets);
    const curS = scanner.next();
    if (curS && curS.match(ADRESSE_REGEX)) {
      return { nom, type: "beneficiaire", adresse: curS };
    }
    if (curS && curS.match(PROFESSION_REGEX)) {
      return { nom, type: "intervenant", profession: curS };
    }
    scanner.errMsg("Invalid entete adresse or profession");
    return { nom, type: null };
  };

  const parseJour = () => {
    const curS = scanner.next();
    const matched = curS ? curS.match(JOUR_REGEX) : null;
    if (matched) {
      return matched[0];
    }
    scanner.errMsg("Invalid jour");
    return curS;
  };

  const parseSemaine = () => Array.from({ length: NB_JOURS }, () => parseJour());

  const parseCreneau = () => {
    if (scanner.check(SBL.vide)) {
      scanner.next();
      return { type: "vide" };
    }

    if (scanner.check(SBL.crlf) || scanner.check(SBL.eof)) {
      scanner.errMsg("Missing creneau before end of line or end of file");
      return { type: "missing" };
    }

    const curS = scanner.next();
    const creneau = parseCellule(curS);
    if (creneau.type === "invalid") {
      scanner.errMsg(`Invalid creneau: ${curS}`);
    }
    return creneau;
  };

  const parseLigneCreneau = () => {
    const creneaux = [];
    for (let i = 0; i < NB_JOURS; i++) {
      if (scanner.check(SBL.crlf) || scanner.check(SBL.eof)) {
        scanner.errMsg(`Incomplete ligne_creneau: expected ${NB_JOURS} creneaux, got ${i}`);
        break;
      }
      creneaux.push(parseCreneau());
    }
    while (!scanner.check(SBL.eof) && !scanner.check(SBL.crlf)) {
      const extra = scanner.next();
      scanner.errMsg(`Unexpected token in ligne_creneau: ${extra}`);
    }
    return creneaux;
  };

  const parsePlanning = () => {
    const lignes = [];
    for (let i = 0; i < NB_SLOTS; i++) {
      if (scanner.check(SBL.eof)) {
        scanner.errMsg(`Incomplete planning: expected ${NB_SLOTS} lines, got ${i}`);
        break;
      }
      lignes.push(parseLigneCreneau());
      if (i < NB_SLOTS - 1) {
        scanner.expect(SBL.crlf);
      }
    }
    return lignes;
  };

  const entete = parseEntete();
  scanner.expect(SBL.crlf);
  const semaine = parseSemaine();
  scanner.expect(SBL.crlf);
  const planning = parsePlanning();
  scanner.expect(SBL.eof);

  return new PlaObject({ entete, semaine, planning }, scanner.getErrors());
}

/**
 * Serialize a PlaObject to PLA text (inverse of `parse`).
 *
 * @param {PlaObject} pla
 * @returns {string}
 */
export function write({ entete, semaine, planning }) {
  const detail = entete.type === "beneficiaire" ? entete.adresse : entete.profession;
  return [
    `### ${entete.nom} -- ${detail}`,
    semaine.join(";"),
    ...planning.map((ligne) => ligne.map((c) => celluleToString(c) + ";").join("")),
  ].join("\n");
}

export default {
  parse,
  write,
};
