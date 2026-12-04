import { Creneau } from './Creneau.js';

/**
 * Représente une personne domiciliée (bénéficiaire de services à domicile).
 *
 * Ses données proviennent des fichiers planningDom/SXX_Dom_NOM.pla
 * L'en-tête du fichier est : ### Prénom Nom -- adresse, code_postal ville
 */
export class Domicilie {
  /**
   * @param {string}   nom       - ex: "M. Alberti"
   * @param {string}   adresse   - ex: "55 bis, rue Pinel, 99117 Tiloint"
   * @param {Creneau[]} creneaux - liste des créneaux d'intervention sur la période
   * @param {number}   semaineDebut - première semaine couverte par ce fichier
   * @param {number}   semaineFin   - dernière semaine couverte par ce fichier
   */
  constructor(nom, adresse, creneaux = [], semaineDebut = 1, semaineFin = 52) {
    this.nom          = nom;
    this.adresse      = adresse;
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
   * @param {string} jour - ex: 'lundi'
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
   * Regroupe les créneaux consécutifs d'un même service/intervenant en interventions.
   * @returns {ReturnType<typeof Creneau.regrouperEnInterventions>}
   */
  interventions() {
    return Creneau.regrouperEnInterventions(this.creneaux);
  }

  /**
   * Retourne tous les intervenants distincts présents dans les créneaux
   * @returns {string[]}
   */
  intervenantsDistincts() {
    const set = new Set(this.creneauxOccupes().map(c => c.personne).filter(Boolean));
    return [...set];
  }

  /**
   * Retourne les créneaux occupés groupés par type de service
   * @returns {Object.<string, Creneau[]>}
   */
  parTypeDeService() {
    return this.creneauxOccupes().reduce((acc, c) => {
      if (!acc[c.service]) acc[c.service] = [];
      acc[c.service].push(c);
      return acc;
    }, {});
  }

  /**
   * Calcule le volume total d'aide reçu en heures (nb_créneaux × 0.5h)
   * @returns {number}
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
    return `${this.nom} — ${this.adresse} (S${this.semaineDebut}–S${this.semaineFin}, ${this.creneauxOccupes().length} créneaux)`;
  }
}