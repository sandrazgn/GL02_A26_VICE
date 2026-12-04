import { Creneau as CreneauModel } from "../../models/Creneau.js";
import { Domicilie } from "../../models/Domicilie.js";
import { Intervenant } from "../../models/Intervenant.js";
import {
  NOM_REGEX, PROFESSION_REGEX, ADRESSE_REGEX,
  NB_JOURS, NB_SLOTS, JOURS,
  parseCellule, celluleToString,
} from "./grammar.js";
import { parseGrid } from "./parser.js";

// only this module holds the token, so the constructor can't be called from outside
const INTERNAL = Symbol("PlaObject.internal");

/**
 * In-memory representation of a PLA file: an entete, the 7 days of the week
 * and 48 lines of 7 creneaux.
 * Instances are only built by `PlaObject.parse` and `PlaObject.fromModel`,
 * which return no instance when there are errors: a PlaObject is always valid.
 */
export class PlaObject {
  /** @private use `PlaObject.parse` or `PlaObject.fromModel` */
  constructor(token, parts) {
    if (token !== INTERNAL) {
      throw new Error("PlaObject can't be constructed directly: use PlaObject.parse or PlaObject.fromModel");
    }
    const { entete, semaine, planning } = parts;
    this.entete = entete;
    this.semaine = semaine;
    this.planning = planning;
  }

  /**
   * Parse a PLA string.
   *
   * @param {string} data
   * @param {{ showTokenize?: boolean, showParsedSymbols?: boolean }} [options]
   * @returns {{ result: PlaObject | null, errors: object[] }} `result` is null if there are errors
   */
  static parse(data, options) {
    const { errors, ...parts } = parseGrid(data, options);
    return { result: errors.length ? null : new PlaObject(INTERNAL, parts), errors };
  }

  /**
   * Build a PlaObject from a business model.
   * The weeks of the model are not kept: a PLA file doesn't contain them.
   *
   * @param {Domicilie | Intervenant} model
   * @returns {{ result: PlaObject | null, errors: { msg: string, value: unknown }[] }} `result` is null if there are errors
   */
  static fromModel(model) {
    const errors = [];
    const ok = (re, v) => typeof v === "string" && re.test(v);
    const err = (msg, value) => errors.push({ msg, value });

    let entete;
    if (model instanceof Domicilie) {
      entete = { nom: model.nom, type: "beneficiaire", adresse: model.adresse };
      if (!ok(ADRESSE_REGEX, entete.adresse)) err("Invalid adresse", entete.adresse);
    } else if (model instanceof Intervenant) {
      entete = { nom: model.nom, type: "intervenant", profession: model.metier };
      if (!ok(PROFESSION_REGEX, entete.profession)) err("Invalid profession", entete.profession);
    } else {
      err("Expected a Domicilie or an Intervenant", model);
      return { result: null, errors };
    }
    if (!ok(NOM_REGEX, entete.nom)) err("Invalid nom", entete.nom);

    const planning = Array.from({ length: NB_SLOTS }, () =>
      Array.from({ length: NB_JOURS }, () => ({ type: "vide" })));

    for (const c of model.creneaux) {
      const jour = JOURS.indexOf(c.jour);
      if (jour < 0 || !Number.isInteger(c.slot) || c.slot < 0 || c.slot >= NB_SLOTS) {
        err("Creneau outside the week grid", c);
        continue;
      }
      const cellule = parseCellule(c.valeur);
      if (cellule.type === "invalid") err("Invalid creneau", c.valeur);
      planning[c.slot][jour] = cellule;
    }

    return {
      result: errors.length ? null : new PlaObject(INTERNAL, { entete, semaine: [...JOURS], planning }),
      errors,
    };
  }

  /**
   * Serialize to PLA text (inverse of `PlaObject.parse`).
   * @returns {string}
   */
  serialize() {
    const { entete, semaine, planning } = this;
    const detail = entete.type === "beneficiaire" ? entete.adresse : entete.profession;
    return [
      `### ${entete.nom} -- ${detail}`,
      semaine.join(";"),
      ...planning.map((ligne) => ligne.map((c) => celluleToString(c) + ";").join("")),
    ].join("\n");
  }

  /**
   * Convert to a business model: `Domicilie` for a beneficiaire planning,
   * `Intervenant` for an intervenant planning. Empty creneaux are not kept.
   * The PLA file doesn't contain the weeks it applies to, so they are given here.
   *
   * @param {{ semaineDebut?: number, semaineFin?: number }} [options]
   * @returns {Domicilie | Intervenant}
   */
  toModel({ semaineDebut = 1, semaineFin = 52 } = {}) {
    const creneaux = [];
    this.planning.forEach((ligne, slot) => {
      ligne.forEach((c, jour) => {
        if (c.type !== "vide") {
          creneaux.push(new CreneauModel(this.semaine[jour], slot, celluleToString(c)));
        }
      });
    });

    const { entete } = this;
    return entete.type === "beneficiaire"
      ? new Domicilie(entete.nom, entete.adresse, creneaux, semaineDebut, semaineFin)
      : new Intervenant(entete.nom, entete.profession, creneaux, semaineDebut, semaineFin);
  }
}

export default PlaObject;
