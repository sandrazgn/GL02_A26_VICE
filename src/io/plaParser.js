const SBL = {
  dieses: "###",
  tirets: "--",
  vide: "vide",
  crlf: "CRLF", // crlf or lf to support windows and unix
  eof: undefined, // end of file
};

export const NOM_REGEX = /^[\p{L}\d]+(?:\.? [\p{L}\d ]+)?$/u;
export const PROFESSION_REGEX = /^[\p{L} ]+$/u;
export const ADRESSE_REGEX = /^\d+(?: bis)?,\s*[\p{L} ]+,\s*\d{5}\s+[\p{L} ]+$/u;
export const JOUR_REGEX = /^[\p{L}]+$/u;
const CRENEAU_REGEX = /^([^()]+?)\s*\(([^()]+)\)$/;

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
 * @typedef
 * { { nom: string | null | undefined, type: "beneficiaire", adresse: string }
 * | { nom: string | null | undefined, type: "intervenant", profession: string }
 * | { nom: string | null | undefined, type: null }
 * } Entete
 */

/**
 * @typedef
 * { { type: "vide" }
 * | { type: "missing" }
 * | { type: "intervenant", nom: string, adresse: string }
 * | { type: "beneficiaire", profession: string, nom: string }
 * | { type: "invalid", raw: string | null | undefined }
 * } Creneau
 */

/**
 * Parse a PLA string
 *
 * @param {string} data
 * @param {{ showTokenize?: boolean, showParsedSymbols?: boolean }} [options]
 * @returns {{
 *  parsedData: {
 *    entete: Entete,
 *    semaine: (string | null | undefined)[],
 *    planning: Creneau[][] },
 *  errors: string[]
 * }}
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

  const parseSemaine = () => Array.from({ length: 7 }, () => parseJour());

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
    const matched = curS ? curS.match(CRENEAU_REGEX) : null;
    if (matched) {
      const left = matched[1].trim();
      const inside = matched[2].trim();

      if (inside.match(ADRESSE_REGEX) && left.match(NOM_REGEX)) {
        return { type: "intervenant", nom: left, adresse: inside };
      }
      if (left.match(PROFESSION_REGEX) && inside.match(NOM_REGEX)) {
        return { type: "beneficiaire", profession: left, nom: inside };
      }
    }

    scanner.errMsg(`Invalid creneau: ${curS}`);
    return { type: "invalid", raw: curS };
  };

  const parseLigneCreneau = () => {
    const creneaux = [];
    for (let i = 0; i < 7; i++) {
      if (scanner.check(SBL.crlf) || scanner.check(SBL.eof)) {
        scanner.errMsg(`Incomplete ligne_creneau: expected 7 creneaux, got ${i}`);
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
    for (let i = 0; i < 48; i++) {
      if (scanner.check(SBL.eof)) {
        scanner.errMsg(`Incomplete planning: expected 48 lines, got ${i}`);
        break;
      }
      lignes.push(parseLigneCreneau());
      if (i < 47) {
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

  return {
    parsedData: {
      entete,
      semaine,
      planning,
    },
    errors: scanner.getErrors(),
  };
}

export default {
  parse,
};
