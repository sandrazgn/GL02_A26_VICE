export const JOURS_SEMAINE = [
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
  'dimanche',
];

/**
 * Représente un créneau horaire dans un planning .pla
 *
 * Les fichiers .pla ont 48 créneaux (lignes 3 à 50),
 * chaque créneau correspond à 30 minutes à partir de 00h00.
 *
 * Formule : heure = slot × 30 min  (slot 0 = 00h00, slot 23 = 11h30, slot 47 = 23h30)
 */
export class Creneau {
  /**
   * @param {string} jour
   * @param {number} slot    - index 0..47 (ligne_fichier - 3)
   * @param {string} valeur  - contenu brut de la cellule (ex: "Infirmière (C. Gross)")
   */
  constructor(jour, slot, valeur) {
    this.jour   = jour;
    this.slot   = slot;
    this.heure  = Creneau.slotVersHeure(slot);
    this.valeur = (valeur ?? '').trim();
    // Une case est vide si elle contient "vide" (format PlanInfo) ou rien du tout
    this.vide = this.valeur === '' || this.valeur.toLowerCase() === 'vide';
    if (this.vide) {
      this.service  = null;
      this.personne = null;
      return;
    }
    // Décomposer "TypeService (Personne)" ou "Nom (Adresse)"
    const match = this.valeur.match(/^(.+?)\s*\((.+)\)$/);
    if (match) {
      this.service  = match[1].trim();
      this.personne = match[2].trim();
    } else {
      this.service  = this.valeur;
      this.personne = null;
    }
  }

  /**
   * Convertit un slot (0–47) en chaîne horaire lisible "HHhMM"
   * @param {number} slot
   * @returns {string} ex: "07h00", "11h30"
   */
  static slotVersHeure(slot) {
    const totalMinutes = slot * 30;
    const heures  = Math.floor(totalMinutes / 60).toString().padStart(2, '0');
    const minutes = (totalMinutes % 60).toString().padStart(2, '0');
    return `${heures}h${minutes}`;
  }

  /**
   * Regroupe les créneaux occupés consécutifs (même jour, même service, même personne)
   * en interventions avec heure de début, heure de fin et durée.
   *
   * @param {Creneau[]} creneaux
   * @returns {Array<{jour: string, slotDebut: number, slotFin: number, heureDebut: string, heureFin: string, nbCreneaux: number, dureeMinutes: number, dureeHeures: number, service: string | null, personne: string | null, valeur: string, creneaux: Creneau[]}>}
   */
  static regrouperEnInterventions(creneaux) {
    const occupes = creneaux.filter(c => !c.vide);
    const parJour = new Map();

    for (const c of occupes) {
      if (!parJour.has(c.jour)) parJour.set(c.jour, []);
      parJour.get(c.jour).push(c);
    }

    const joursOrdonnes = [
      ...JOURS_SEMAINE.filter(j => parJour.has(j)),
      ...[...parJour.keys()].filter(j => !JOURS_SEMAINE.includes(j)),
    ];

    const interventions = [];
    for (const jour of joursOrdonnes) {
      const tries = [...parJour.get(jour)].sort((a, b) => a.slot - b.slot);
      let courante = null;

      for (const c of tries) {
        const memeSuite =
          courante &&
          c.slot === courante.slotFin + 1 &&
          c.service === courante.service &&
          c.personne === courante.personne;

        if (memeSuite) {
          courante.slotFin       = c.slot;
          courante.heureFin      = Creneau.slotVersHeure(c.slot + 1);
          courante.nbCreneaux   += 1;
          courante.dureeMinutes += 30;
          courante.dureeHeures  += 0.5;
          courante.creneaux.push(c);
        } else {
          courante = {
            jour:         c.jour,
            slotDebut:    c.slot,
            slotFin:      c.slot,
            heureDebut:   c.heure,
            heureFin:     Creneau.slotVersHeure(c.slot + 1),
            nbCreneaux:   1,
            dureeMinutes: 30,
            dureeHeures:  0.5,
            service:      c.service,
            personne:     c.personne,
            valeur:       c.valeur,
            creneaux:     [c],
          };
          interventions.push(courante);
        }
      }
    }

    return interventions;
  }

  /**
   * Détecte les créneaux où plusieurs interventions occupent le même (jour, slot).
   *
   * @param {Creneau[]} creneaux
   * @returns {Array<{jour: string, slot: number, creneaux: Creneau[]}>}
   */
  static detecterConflitsGrille(creneaux) {
    const conflits = [];
    const parCle = new Map();

    for (const c of creneaux) {
      if (c.vide) continue;
      const cle = `${c.jour}|${c.slot}`;
      if (!parCle.has(cle)) parCle.set(cle, []);
      parCle.get(cle).push(c);
    }

    for (const liste of parCle.values()) {
      if (liste.length > 1) {
        conflits.push({ jour: liste[0].jour, slot: liste[0].slot, creneaux: liste });
      }
    }

    return conflits;
  }

  /**
   * Représentation lisible d'un créneau
   */
  toString() {
    return `[${this.jour} ${this.heure}] ${this.valeur}`;
  }
}