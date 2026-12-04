export const NOM_REGEX = /^[\p{L}\d]+(?:\.? [\p{L}\d ]+)?$/u;
export const PROFESSION_REGEX = /^[\p{L} ]+$/u;
export const ADRESSE_REGEX = /^\d+(?: bis)?,\s*[\p{L} ]+,\s*\d{5}\s+[\p{L} ]+$/u;
export const JOUR_REGEX = /^[\p{L}]+$/u;
export const CRENEAU_REGEX = /^([^()]+?)\s*\(([^()]+)\)$/;

export const NB_JOURS = 7;
export const NB_SLOTS = 48;
export const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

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
 * Parse the text of one cell ("vide", "Profession (Nom)" or "Nom (adresse)").
 * @param {string | null | undefined} s
 * @returns {Creneau}
 */
export function parseCellule(s) {
  if (s === "vide") return { type: "vide" };
  const matched = s ? s.match(CRENEAU_REGEX) : null;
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
  return { type: "invalid", raw: s };
}

/**
 * Text of one cell, inverse of `parseCellule`.
 * @param {Creneau} c
 * @returns {string}
 */
export function celluleToString(c) {
  switch (c.type) {
    case "vide": return "vide";
    case "beneficiaire": return `${c.profession} (${c.nom})`;
    case "intervenant": return `${c.nom} (${c.adresse})`;
    default: return c.raw ?? "";
  }
}
