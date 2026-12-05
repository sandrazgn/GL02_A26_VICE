import ical from 'ical-generator';
import nodeIcal from 'node-ical';
import { Creneau, JOURS_SEMAINE } from '../../models/Creneau.js';
import { Domicilie } from '../../models/Domicilie.js';
import { Intervenant } from '../../models/Intervenant.js';

const INTERNAL = Symbol('IcsObject.internal');

function formatMinutes(totalMin) {
  const clamped = Math.max(0, Math.min(24 * 60, totalMin));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}h${m}`;
}

/**
 * Calcule le lundi de la semaine ISO donnée pour une année donnée (en heure locale).
 */
function isoWeekMonday(annee, semaine) {
  const jan4 = new Date(annee, 0, 4, 0, 0, 0, 0);
  const dayOfWeek = jan4.getDay() || 7; // 1 = lundi .. 7 = dimanche
  const mondayWeek1 = new Date(jan4);
  mondayWeek1.setDate(jan4.getDate() - (dayOfWeek - 1));
  const target = new Date(mondayWeek1);
  target.setDate(mondayWeek1.getDate() + (semaine - 1) * 7);
  return target;
}

function buildDateFromSlot(monday, jourIdx, slot) {
  const d = new Date(monday);
  d.setDate(monday.getDate() + jourIdx);
  const totalMinutes = slot * 30;
  d.setHours(Math.floor(totalMinutes / 60), totalMinutes % 60, 0, 0);
  return d;
}

/**
 * Représentation en mémoire d'un fichier iCalendar (.ics, RFC 5545).
 * Miroir de PlaObject : aucun accès disque, instances construites via
 * `IcsObject.parse` ou `IcsObject.fromModel`.
 */
export class IcsObject {
  constructor(token, data) {
    if (token !== INTERNAL) {
      throw new Error("IcsObject can't be constructed directly: use IcsObject.parse or IcsObject.fromModel");
    }
    this.name = data.name;
    this.events = data.events;
  }

  /**
   * Construit un IcsObject à partir d'un modèle métier (Domicilie ou Intervenant).
   *
   * @param {Domicilie | Intervenant} model
   * @param {{ annee?: number, semaine?: number }} [options]
   * @returns {{ result: IcsObject | null, errors: { msg: string, value?: unknown }[] }}
   */
  static fromModel(model, { annee = new Date().getFullYear(), semaine } = {}) {
    const errors = [];
    const isDom = model instanceof Domicilie;
    const isInt = model instanceof Intervenant;

    if (!isDom && !isInt) {
      return {
        result: null,
        errors: [{ msg: 'Expected a Domicilie or an Intervenant', value: model }],
      };
    }

    const yearNum = Number(annee);
    if (!Number.isInteger(yearNum) || yearNum < 1970 || yearNum > 2100) {
      errors.push({ msg: 'Invalid annee', value: annee });
    }

    const semaineRef = semaine !== undefined ? Number(semaine) : (model.semaineDebut ?? 1);
    if (!Number.isInteger(semaineRef) || semaineRef < 1 || semaineRef > 53) {
      errors.push({ msg: 'Invalid semaine', value: semaineRef });
    }

    if (errors.length > 0) {
      return { result: null, errors };
    }

    const semaineFin = semaine !== undefined
      ? semaineRef
      : Math.max(semaineRef, model.semaineFin ?? semaineRef);
    const nbSemaines = semaineFin - semaineRef + 1;
    const monday = isoWeekMonday(yearNum, semaineRef);
    const interventions = model.interventions();

    const events = [];
    for (const inter of interventions) {
      const jourIdx = JOURS_SEMAINE.indexOf(inter.jour);
      if (jourIdx < 0) continue;

      const start = buildDateFromSlot(monday, jourIdx, inter.slotDebut);
      const end = new Date(start.getTime() + inter.dureeMinutes * 60 * 1000);
      const location = isDom ? (model.adresse || '') : (inter.adresse || '');
      const description = isDom
        ? `Domicile : ${model.nom} — Service : ${inter.service ?? ''} (${inter.personne ?? ''})`
        : `Intervenant : ${model.nom} (${model.metier}) — Bénéficiaire : ${inter.domicilie ?? ''}`;

      const event = {
        start,
        end,
        summary: inter.valeur,
        location,
        description,
      };
      if (nbSemaines > 1) {
        event.repeating = { freq: 'WEEKLY', count: nbSemaines };
      }
      events.push(event);
    }

    const periode = semaineRef === semaineFin ? `S${semaineRef}` : `S${semaineRef}-S${semaineFin}`;
    const name = `Adom — ${model.nom} (${periode} ${yearNum})`;
    return {
      result: new IcsObject(INTERNAL, { name, events }),
      errors: [],
    };
  }

  /**
   * Sérialise l'IcsObject en chaîne iCalendar conforme RFC 5545.
   * @returns {string}
   */
  serialize() {
    const cal = ical({
      name: this.name,
      prodId: { company: 'Adom', product: 'GL02-VICE', language: 'FR' },
    });

    for (const ev of this.events) {
      const created = cal.createEvent({
        start: ev.start,
        end: ev.end,
        floating: true,
        summary: ev.summary,
        location: ev.location || undefined,
        description: ev.description || undefined,
      });
      if (ev.repeating) {
        created.repeating(ev.repeating);
      }
    }

    return cal.toString();
  }

  /**
   * Parse une chaîne iCalendar (.ics) en IcsObject.
   *
   * @param {string} icsText
   * @returns {{ result: IcsObject | null, errors: { msg: string }[] }}
   */
  static parse(icsText) {
    if (typeof icsText !== 'string' || !icsText.includes('BEGIN:VCALENDAR') || !icsText.includes('END:VCALENDAR')) {
      return {
        result: null,
        errors: [{ msg: 'Contenu iCalendar invalide (BEGIN:VCALENDAR / END:VCALENDAR manquant).' }],
      };
    }

    let parsed;
    try {
      parsed = nodeIcal.sync.parseICS(icsText);
    } catch (err) {
      return {
        result: null,
        errors: [{ msg: `Erreur de lecture iCalendar : ${err.message}` }],
      };
    }

    let calName = 'Planning importé';
    const events = [];

    for (const item of Object.values(parsed)) {
      if (!item) continue;
      if (item.type === 'VCALENDAR' && item['WR-CALNAME']) {
        calName = String(item['WR-CALNAME']);
        continue;
      }
      if (item.type !== 'VEVENT') continue;
      if (!(item.start instanceof Date) || Number.isNaN(item.start.getTime())) continue;

      const end = item.end instanceof Date && !Number.isNaN(item.end.getTime())
        ? item.end
        : new Date(item.start.getTime() + 30 * 60 * 1000);

      events.push({
        start: item.start,
        end,
        summary: String(item.summary ?? '').trim(),
        location: String(item.location ?? '').trim(),
        description: String(item.description ?? '').trim(),
      });
    }

    return {
      result: new IcsObject(INTERNAL, { name: calName, events }),
      errors: [],
    };
  }

  /**
   * Convertit les événements iCalendar en modèle métier (Domicilie ou Intervenant).
   * Les horaires non multiples de 30 min sont arrondis avec un avertissement (SPEC6).
   *
   * @param {{ type: 'beneficiaire' | 'intervenant', nom: string, adresse?: string, profession?: string, semaineDebut?: number, semaineFin?: number }} options
   * @returns {{ model: Domicilie | Intervenant, warnings: { message: string }[] }}
   */
  toModel({
    type,
    nom,
    adresse = '',
    profession = '',
    semaineDebut = 1,
    semaineFin = 52,
  }) {
    if (type !== 'beneficiaire' && type !== 'intervenant') {
      throw new Error('Type invalide : attendu "beneficiaire" ou "intervenant".');
    }
    if (!nom || !String(nom).trim()) {
      throw new Error('Le nom du propriétaire du planning est requis.');
    }

    const warnings = [];
    const creneaux = [];
    const seen = new Set();

    for (const ev of this.events) {
      const jourIdx = (ev.start.getDay() + 6) % 7; // 0 = lundi .. 6 = dimanche
      const jour = JOURS_SEMAINE[jourIdx];

      const rawStartMin = ev.start.getHours() * 60 + ev.start.getMinutes();
      let rawEndMin = ev.end.getHours() * 60 + ev.end.getMinutes();
      if (rawEndMin <= rawStartMin) {
        rawEndMin = Math.min(48 * 30, rawStartMin + 30);
      }

      let startSlot = Math.floor(rawStartMin / 30);
      if (rawStartMin % 30 !== 0) {
        startSlot = Math.min(47, Math.round(rawStartMin / 30));
        warnings.push({
          message: `Début à ${formatMinutes(rawStartMin)} arrondi à ${Creneau.slotVersHeure(startSlot)} (${ev.summary || 'sans titre'})`,
        });
      }

      let endSlot = Math.ceil(rawEndMin / 30);
      if (rawEndMin % 30 !== 0) {
        endSlot = Math.max(startSlot + 1, Math.min(48, Math.round(rawEndMin / 30)));
        warnings.push({
          message: `Fin à ${formatMinutes(rawEndMin)} arrondie à ${formatMinutes(endSlot * 30)} (${ev.summary || 'sans titre'})`,
        });
      }
      if (endSlot <= startSlot) {
        endSlot = Math.min(48, startSlot + 1);
      }

      let valeur = ev.summary;
      if (!valeur) {
        warnings.push({ message: `Événement sans titre ignoré (${jour} ${Creneau.slotVersHeure(startSlot)}).` });
        continue;
      }
      if (!valeur.includes('(') && ev.location && type === 'intervenant') {
        valeur = `${valeur} (${ev.location})`;
      }

      for (let slot = startSlot; slot < Math.min(48, endSlot); slot += 1) {
        const key = `${jour}|${slot}|${valeur}`;
        if (seen.has(key)) continue;
        seen.add(key);
        creneaux.push(new Creneau(jour, slot, valeur));
      }
    }

    const cleanNom = String(nom).trim();
    const model = type === 'beneficiaire'
      ? new Domicilie(cleanNom, adresse, creneaux, semaineDebut, semaineFin)
      : new Intervenant(cleanNom, profession, creneaux, semaineDebut, semaineFin);

    return { model, warnings };
  }
}

export default IcsObject;
