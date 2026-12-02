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
      this.service  = valeur.trim();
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
   * Représentation lisible d'un créneau
   */
  toString() {
    return `[${this.jour} ${this.heure}] ${this.valeur}`;
  }
}