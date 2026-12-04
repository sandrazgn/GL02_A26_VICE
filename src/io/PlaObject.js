export const NOM_REGEX = /^[\p{L}\d]+(?:\.? [\p{L}\d ]+)?$/u;
export const PROFESSION_REGEX = /^[\p{L} ]+$/u;
export const ADRESSE_REGEX = /^\d+(?: bis)?,\s*[\p{L} ]+,\s*\d{5}\s+[\p{L} ]+$/u;
export const JOUR_REGEX = /^[\p{L}]+$/u;
export const CRENEAU_REGEX = /^([^()]+?)\s*\(([^()]+)\)$/;

export const NB_JOURS = 7;
export const NB_SLOTS = 48;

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

const ok = (re, v) => typeof v === "string" && re.test(v);

/**
 * In-memory representation of a PLA file: an entete, the 7 days of the week
 * and 48 lines of 7 creneaux.
 */
export class PlaObject {
  /**
   * @param {{ entete: Entete, semaine: (string | null | undefined)[], planning: Creneau[][] }} data
   * @param {object[]} [errors] errors found while parsing, if any
   */
  constructor({ entete, semaine, planning }, errors = []) {
    this.entete = entete;
    this.semaine = semaine;
    this.planning = planning;
    this.errors = errors;
  }

  /**
   * Check that the object has a valid shape and that every field respects the PLA grammar.
   * @returns {{ valid: boolean, errors: string[] }}
   */
  validate() {
    const errors = [];
    const { entete, semaine, planning } = this;

    if (!entete || typeof entete !== "object") {
      errors.push("entete is missing");
    } else {
      if (!ok(NOM_REGEX, entete.nom)) errors.push(`entete: invalid nom ${JSON.stringify(entete.nom)}`);
      if (entete.type === "beneficiaire") {
        if (!ok(ADRESSE_REGEX, entete.adresse)) errors.push(`entete: invalid adresse ${JSON.stringify(entete.adresse)}`);
      } else if (entete.type === "intervenant") {
        if (!ok(PROFESSION_REGEX, entete.profession)) errors.push(`entete: invalid profession ${JSON.stringify(entete.profession)}`);
      } else {
        errors.push(`entete: invalid type ${JSON.stringify(entete.type)}`);
      }
    }

    if (!Array.isArray(semaine) || semaine.length !== NB_JOURS) {
      errors.push(`semaine must contain ${NB_JOURS} jours`);
    } else {
      semaine.forEach((j, i) => ok(JOUR_REGEX, j) || errors.push(`semaine[${i}]: invalid jour ${JSON.stringify(j)}`));
    }

    if (!Array.isArray(planning) || planning.length !== NB_SLOTS) {
      errors.push(`planning must contain ${NB_SLOTS} lignes`);
    } else {
      planning.forEach((ligne, s) => {
        if (!Array.isArray(ligne) || ligne.length !== NB_JOURS) {
          errors.push(`planning[${s}] must contain ${NB_JOURS} creneaux`);
          return;
        }
        ligne.forEach((c, d) => {
          const at = `planning[${s}][${d}]`;
          if (!c || typeof c !== "object") return errors.push(`${at}: missing creneau`);
          if (c.type === "vide") return;
          if (c.type === "intervenant") {
            if (!ok(NOM_REGEX, c.nom) || !ok(ADRESSE_REGEX, c.adresse)) errors.push(`${at}: invalid intervenant creneau`);
          } else if (c.type === "beneficiaire") {
            if (!ok(PROFESSION_REGEX, c.profession) || !ok(NOM_REGEX, c.nom)) errors.push(`${at}: invalid beneficiaire creneau`);
          } else {
            errors.push(`${at}: invalid type ${JSON.stringify(c.type)}`);
          }
        });
      });
    }

    return { valid: errors.length === 0, errors };
  }
}

export default PlaObject;
