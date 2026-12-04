import { Creneau } from './Creneau.js';

/**
 * Représente un intervenant (professionnel de santé ou de service à domicile).
 *
 * Ses données proviennent des fichiers planningInterv/SXX_Int_NOM.pla
 * L'en-tête du fichier est : ### Prénom Nom -- Métier
 */
export class Intervenant {
  /**
   * @param {string}   nom       - ex: "C. Gross"
   * @param {string}   metier    - ex: "Infirmière"
   * @param {Creneau[]} creneaux - liste des créneaux de visite sur la période
   * @param {number}   semaineDebut
   * @param {number}   semaineFin
   */
  constructor(nom, metier, creneaux = [], semaineDebut = 1, semaineFin = 52) {
    this.nom          = nom;
    this.metier       = metier;
    this.creneaux     = creneaux;
    this.semaineDebut = semaineDebut;
    this.semaineFin   = semaineFin;
  }

  /**
   * Retourne uniquement les créneaux non vides.
   * @returns {Creneau[]}
   */
  creneauxOccupes() {
    return this.creneaux.filter(c => !c.vide);
  }

  /**
   * Retourne les créneaux occupés filtrés par jour
   * @param {string} jour
   * @returns {Creneau[]}
   */
  creneauxParJour(jour) {
    return this.creneauxOccupes().filter(c => c.jour === jour);
  }

  /**
   * Alias conservé pour compatibilité avec l'orthographe précédente.
   * @deprecated Utiliser creneauxParJour()
   */
  creaneauxParJour(jour) {
    return this.creneauxParJour(jour);
  }

  /**
   * Regroupe les créneaux consécutifs chez un même domicilié en interventions.
   * @returns {Array<{jour: string, slotDebut: number, slotFin: number, heureDebut: string, heureFin: string, nbCreneaux: number, dureeMinutes: number, dureeHeures: number, domicilie: string | null, adresse: string | null, service: string | null, personne: string | null, valeur: string, creneaux: Creneau[]}>}
   */
  interventions() {
    return Creneau.regrouperEnInterventions(this.creneaux).map(i => ({
      ...i,
      domicilie: i.service,
      adresse:   i.personne,
    }));
  }

  /**
   * Retourne la liste des domiciliés distincts visités
   * @returns {string[]}
   */
  domiciliesDistincts() {
    const set = new Set(this.creneauxOccupes().map(c => c.service).filter(Boolean));
    return [...set];
  }

  /**
   * Calcule le volume total en heures (nb_créneaux occupés × 0.5h)
   * @returns {number} ex: 4.5
   */
  volumeHoraire() {
    return this.creneauxOccupes().length * 0.5;
  }

  /**
   * Détecte les conflits internes : un même slot occupé plusieurs fois le même jour.
   * @returns {Array<{jour: string, slot: number, creneaux: Creneau[]}>}
   */
  detecterConflits() {
    return Creneau.detecterConflitsGrille(this.creneaux);
  }

  toString() {
    return `${this.nom} (${this.metier}) — S${this.semaineDebut}–S${this.semaineFin}, ${this.creneauxOccupes().length} créneaux, ${this.volumeHoraire()}h`;
  }
}