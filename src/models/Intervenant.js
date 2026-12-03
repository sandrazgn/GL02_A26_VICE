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
   * Retourne les créneaux filtrés par jour
   * @param {string} jour
   * @returns {Creneau[]}
   */
  creaneauxParJour(jour) {
    return this.creneaux.filter(c => c.jour === jour);
  }

  /**
   * Retourne la liste des domiciliés distincts visités
   * @returns {string[]}
   */
  domiciliesDistincts() {
    const set = new Set(this.creneaux.map(c => c.service).filter(Boolean));
    return [...set];
  }

  /**
   * Calcule le volume total en heures (nb_créneaux × 0.5h)
   * @returns {number} ex: 4.5
   */
  volumeHoraire() {
    return this.creneaux.length * 0.5;
  }

  /**
   * Détecte les conflits : un même slot occupé plusieurs fois le même jour
   * (ne devrait pas arriver, mais utile pour vérification)
   * @returns {Array<{jour, slot, creneaux}>}
   */
  detecterConflits() {
    const conflits = [];
    const jours = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

    for (const jour of jours) {
      const parSlot = {};
      for (const c of this.creaneauxParJour(jour)) {
        if (!parSlot[c.slot]) parSlot[c.slot] = [];
        parSlot[c.slot].push(c);
      }
      for (const [slot, crenList] of Object.entries(parSlot)) {
        if (crenList.length > 1) {
          conflits.push({ jour, slot: Number(slot), creneaux: crenList });
        }
      }
    }
    return conflits;
  }

  toString() {
    return `${this.nom} (${this.metier}) — S${this.semaineDebut}–S${this.semaineFin}, ${this.creneaux.length} créneaux, ${this.volumeHoraire()}h`;
  }
}