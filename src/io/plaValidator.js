import { NOM_REGEX, PROFESSION_REGEX, ADRESSE_REGEX, JOUR_REGEX } from "./plaParser.js";

const nbJours = 7;
const nbSlots = 48;

const ok = (re, v) => typeof v === "string" && re.test(v);

/**
 * Check that an object has the shape of `plaParser.parse().parsedData`
 * and that every field respects the PLA grammar.
 *
 * @param {any} pla
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validatePla(pla) {
  const errors = [];
  if (!pla || typeof pla !== "object") return { valid: false, errors: ["pla must be an object"] };
  const { entete, semaine, planning } = pla;

  // entete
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

  // semaine
  if (!Array.isArray(semaine) || semaine.length !== nbJours) {
    errors.push(`semaine must contain ${nbJours} jours`);
  } else {
    semaine.forEach((j, i) => ok(JOUR_REGEX, j) || errors.push(`semaine[${i}]: invalid jour ${JSON.stringify(j)}`));
  }

  // planning
  if (!Array.isArray(planning) || planning.length !== nbSlots) {
    errors.push(`planning must contain ${nbSlots} lignes`);
  } else {
    planning.forEach((ligne, s) => {
      if (!Array.isArray(ligne) || ligne.length !== nbJours) {
        errors.push(`planning[${s}] must contain ${nbJours} creneaux`);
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

export default { validatePla };
