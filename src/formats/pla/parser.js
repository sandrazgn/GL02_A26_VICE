import { NOM_REGEX, PROFESSION_REGEX, ADRESSE_REGEX, JOUR_REGEX, NB_JOURS, NB_SLOTS, JOURS, parseCellule } from "./grammar.js";

const SBL = {
  dieses: "###",
  tirets: "--",
  vide: "vide",
  crlf: "CRLF", // crlf or lf to support windows and unix
  eof: undefined, // end of file
};

const SEPARATOR = /(\r\n|\n|;|### | -- )/;

/** French label of a symbol expected by the grammar, for error messages. */
const SBL_ATTENDU = {
  [SBL.dieses]: "« ### » en début d’en-tête",
  [SBL.tirets]: "« -- » entre le nom et l’adresse ou la profession",
  [SBL.crlf]: "fin de ligne",
  [SBL.eof]: "fin de fichier",
};

/**
 * French description of a token found in the file, for error messages.
 * @param {string | undefined} tok
 */
function decrire(tok) {
  if (tok === SBL.crlf) return "fin de ligne";
  if (tok === SBL.eof) return "fin de fichier";
  return `« ${tok.trim()} »`;
}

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

    errors.push(error);
  }

  function check(s) {
    return peek() === s;
  }

  function expect(s) {
    if (s === next()) {
      return true;
    }
    errMsg(`${SBL_ATTENDU[s]} attendu, ${decrire(tokens[index - 1])} trouvé`);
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
 * Parse a PLA string into its raw parts, even when there are errors. Internal: use `PlaObject.parse`.
 *
 * @param {string} data
 * @param {{ showTokenize?: boolean, showParsedSymbols?: boolean }} [options]
 * @returns {{ entete: import("./grammar.js").Entete, semaine: (string | null | undefined)[], planning: import("./grammar.js").Creneau[][], errors: object[] }}
 */
export function parseGrid(data, { showTokenize = false, showParsedSymbols = false } = {}) {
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
    scanner.errMsg(`Nom invalide : ${decrire(curS)}`);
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
    scanner.errMsg(`En-tête : ${decrire(curS)} n’est ni une adresse (ex. « 55 bis, rue Pinel, 99117 Tiloint ») ni une profession`);
    return { nom, type: null };
  };

  const parseJour = () => {
    const curS = scanner.next();
    const matched = curS ? curS.match(JOUR_REGEX) : null;
    if (matched) {
      return matched[0];
    }
    scanner.errMsg(`Jour invalide : ${decrire(curS)}`);
    return curS;
  };

  const parseSemaine = () => Array.from({ length: NB_JOURS }, () => parseJour());

  const parseCreneau = (col) => {
    if (scanner.check(SBL.vide)) {
      scanner.next();
      return { type: "vide" };
    }

    if (scanner.check(SBL.crlf) || scanner.check(SBL.eof)) {
      scanner.errMsg(`Colonne ${col + 1} (${JOURS[col]}) : créneau manquant`);
      return { type: "missing" };
    }

    const curS = scanner.next();
    const creneau = parseCellule(curS);
    if (creneau.type === "invalid") {
      scanner.errMsg(`Colonne ${col + 1} (${JOURS[col]}) : créneau invalide ${decrire(curS)} (attendu « vide », « Profession (Nom) » ou « Nom (adresse) »)`);
    }
    return creneau;
  };

  const parseLigneCreneau = () => {
    const creneaux = [];
    for (let i = 0; i < NB_JOURS; i++) {
      if (scanner.check(SBL.crlf) || scanner.check(SBL.eof)) {
        scanner.errMsg(`${i} colonne${i > 1 ? "s" : ""} au lieu de ${NB_JOURS}`);
        break;
      }
      creneaux.push(parseCreneau(i));
    }
    const extras = [];
    while (!scanner.check(SBL.eof) && !scanner.check(SBL.crlf)) {
      extras.push(decrire(scanner.next()));
    }
    if (extras.length) {
      const valeurs = extras.length > 1 ? "valeurs en trop" : "valeur en trop";
      scanner.errMsg(`${NB_JOURS + extras.length} colonnes au lieu de ${NB_JOURS} (${valeurs} : ${extras.join(", ")})`);
    }
    return creneaux;
  };

  const parsePlanning = () => {
    const lignes = [];
    for (let i = 0; i < NB_SLOTS; i++) {
      if (scanner.check(SBL.eof)) {
        scanner.errMsg(`Planning incomplet : ${i} ligne${i > 1 ? "s" : ""} de créneaux au lieu de ${NB_SLOTS}`);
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

  return { entete, semaine, planning, errors: scanner.getErrors() };
}
