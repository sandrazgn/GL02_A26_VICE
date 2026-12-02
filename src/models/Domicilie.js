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
   * Retourne les créneaux filtrés par jour
   * @param {string} jour - ex: 'lundi'
   * @returns {Creneau[]}
   */
  creaneauxParJour(jour) {
    return this.creneaux.filter(c => c.jour === jour);
  }

  /**
   * Retourne tous les intervenants distincts présents dans les créneaux
   * @returns {string[]}
   */
  intervenantsDistincts() {
    const set = new Set(this.creneaux.map(c => c.personne).filter(Boolean));
    return [...set];
  }

  /**
   * Retourne les créneaux groupés par type de service
   * @returns {Object.<string, Creneau[]>}
   */
  parTypeDeService() {
    return this.creneaux.reduce((acc, c) => {
      if (!acc[c.service]) acc[c.service] = [];
      acc[c.service].push(c);
      return acc;
    }, {});
  }

  toString() {
    return `${this.nom} — ${this.adresse} (S${this.semaineDebut}–S${this.semaineFin}, ${this.creneaux.length} créneaux)`;
  }
}