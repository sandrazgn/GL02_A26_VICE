import { Creneau, JOURS_SEMAINE } from '../models/Creneau.js';
import { Domicilie } from '../models/Domicilie.js';
import { Intervenant } from '../models/Intervenant.js';
import { detecterConflits, memeNom, normaliserNom } from './verification.js';

function estMemeType(a, b) {
  return (a instanceof Domicilie && b instanceof Domicilie)
    || (a instanceof Intervenant && b instanceof Intervenant);
}

function semainesCommunes(a, b) {
  return a.semaineDebut <= b.semaineFin && b.semaineDebut <= a.semaineFin;
}

function normaliserTypeFiltre(type) {
  if (!type) return null;
  const t = String(type).toLowerCase();
  if (t === 'domicile' || t === 'beneficiaire' || t === 'bénéficiaire') return 'beneficiaire';
  if (t === 'intervenant') return 'intervenant';
  return t;
}

/**
 * Retourne la liste des personnes citées dans un planning
 * (intervenants pour un Domicilie, domiciliés pour un Intervenant).
 *
 * @param {Domicilie | Intervenant} modele
 * @returns {string[]}
 */
export function personnesLiees(modele) {
  if (modele instanceof Domicilie) return modele.intervenantsDistincts();
  if (modele instanceof Intervenant) return modele.domiciliesDistincts();
  return [];
}

/**
 * SPEC 5 — Recherche des plannings selon type, nom (exact ou partiel) et semaine.
 *
 * @param {Array<Domicilie | Intervenant>} modeles
 * @param {{ type?: 'beneficiaire' | 'domicile' | 'intervenant' | null, nom?: string, semaine?: number }} [criteres]
 * @returns {Array<Domicilie | Intervenant>}
 */
export function rechercherPlannings(modeles, { type = null, nom = '', semaine } = {}) {
  const typeNorm = normaliserTypeFiltre(type);
  const nomNorm = normaliserNom(nom);

  return (modeles ?? [])
    .filter((m) => {
      if (!(m instanceof Domicilie) && !(m instanceof Intervenant)) return false;
      if (typeNorm === 'beneficiaire' && !(m instanceof Domicilie)) return false;
      if (typeNorm === 'intervenant' && !(m instanceof Intervenant)) return false;
      if (nomNorm && !normaliserNom(m.nom).includes(nomNorm) && !memeNom(m.nom, nom)) {
        return false;
      }
      if (semaine !== undefined && semaine !== null) {
        const s = Number(semaine);
        if (!Number.isInteger(s) || m.semaineDebut > s || s > m.semaineFin) return false;
      }
      return true;
    })
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.semaineDebut - b.semaineDebut);
}

/**
 * SPEC 7 — Identifie tous les plannings impactés par la modification ou l'import
 * d'un planning (le planning lui-même + les plannings miroirs des personnes citées
 * ou précédemment citées dont les semaines se chevauchent).
 *
 * @param {Domicilie | Intervenant} modele
 * @param {Array<Domicilie | Intervenant>} modelesExistants
 * @param {Domicilie | Intervenant | null} [ancienModele]
 * @returns {{ personnesConcernees: string[], planningsImpactes: Array<Domicilie | Intervenant>, personnesSansPlanning: string[] }}
 */
export function listerPlanningsImpactes(modele, modelesExistants, ancienModele = null) {
  if (!(modele instanceof Domicilie) && !(modele instanceof Intervenant)) {
    throw new Error('Un modèle Domicilie ou Intervenant est requis.');
  }

  const nomsUniques = [];
  const ajouterNom = (n) => {
    if (!n) return;
    if (!nomsUniques.some(ex => memeNom(ex, n))) {
      nomsUniques.push(n);
    }
  };

  ajouterNom(modele.nom);
  for (const n of personnesLiees(modele)) ajouterNom(n);
  if (ancienModele) {
    for (const n of personnesLiees(ancienModele)) ajouterNom(n);
  }

  const planningsImpactes = [modele];
  const nomsCouverts = [modele.nom];

  for (const m of modelesExistants ?? []) {
    if (m === modele) continue;
    if (!semainesCommunes(m, modele)) continue;

    // Éviter de sélectionner le planning du même propriétaire sur la même plage
    if (estMemeType(m, modele) && memeNom(m.nom, modele.nom)
      && m.semaineDebut === modele.semaineDebut && m.semaineFin === modele.semaineFin) {
      continue;
    }

    const concerne = nomsUniques.some(n => memeNom(m.nom, n));
    if (concerne) {
      planningsImpactes.push(m);
      if (!nomsCouverts.some(c => memeNom(c, m.nom))) {
        nomsCouverts.push(m.nom);
      }
    }
  }

  const personnesSansPlanning = nomsUniques.filter(
    n => !nomsCouverts.some(c => memeNom(c, n))
  );

  return {
    personnesConcernees: nomsUniques,
    planningsImpactes,
    personnesSansPlanning,
  };
}

/**
 * SPEC 2 + SPEC 3 + SPEC 7 — Intègre un planning importé ou modifié dans l'espace
 * de travail en mémoire, détecte les conflits résultants et retourne la liste des
 * plannings à régénérer/transmettre.
 *
 * @param {Array<Domicilie | Intervenant>} modelesExistants
 * @param {Domicilie | Intervenant} nouveauModele
 * @returns {{ modeles: Array<Domicilie | Intervenant>, remplace: Domicilie | Intervenant | null, conflits: Array, personnesConcernees: string[], planningsImpactes: Array<Domicilie | Intervenant>, personnesSansPlanning: string[] }}
 */
export function integrerPlanning(modelesExistants, nouveauModele) {
  if (!(nouveauModele instanceof Domicilie) && !(nouveauModele instanceof Intervenant)) {
    throw new Error('Un modèle Domicilie ou Intervenant est requis pour l’intégration.');
  }

  const liste = [...(modelesExistants ?? [])];
  const idx = liste.findIndex(
    m => estMemeType(m, nouveauModele)
      && memeNom(m.nom, nouveauModele.nom)
      && m.semaineDebut === nouveauModele.semaineDebut
      && m.semaineFin === nouveauModele.semaineFin
  );

  let ancienModele = null;
  if (idx >= 0) {
    ancienModele = liste[idx];
    liste[idx] = nouveauModele;
  } else {
    liste.push(nouveauModele);
  }

  const {
    personnesConcernees,
    planningsImpactes,
    personnesSansPlanning,
  } = listerPlanningsImpactes(nouveauModele, liste, ancienModele);

  const conflits = detecterConflits(liste);

  return {
    modeles: liste,
    remplace: ancienModele,
    conflits,
    personnesConcernees,
    planningsImpactes,
    personnesSansPlanning,
  };
}

/**
 * SPEC 7 — Retourne une nouvelle copie du planning avec le créneau (jour, slot)
 * modifié ou vidé (`nouvelleValeur` vide ou `"vide"`).
 *
 * @template {Domicilie | Intervenant} T
 * @param {T} modele
 * @param {string} jour
 * @param {number} slot
 * @param {string | null} nouvelleValeur
 * @returns {T}
 */
export function modifierCreneau(modele, jour, slot, nouvelleValeur) {
  if (!(modele instanceof Domicilie) && !(modele instanceof Intervenant)) {
    throw new Error('Un modèle Domicilie ou Intervenant est requis.');
  }
  if (!JOURS_SEMAINE.includes(jour)) {
    throw new Error(`Jour invalide : "${jour}".`);
  }
  if (!Number.isInteger(slot) || slot < 0 || slot >= 48) {
    throw new Error(`Créneau invalide : ${slot} (attendu entre 0 et 47).`);
  }

  const creneaux = modele.creneauxOccupes()
    .filter(c => !(c.jour === jour && c.slot === slot));

  const val = (nouvelleValeur ?? '').trim();
  if (val && val.toLowerCase() !== 'vide') {
    creneaux.push(new Creneau(jour, slot, val));
  }

  creneaux.sort(
    (a, b) => JOURS_SEMAINE.indexOf(a.jour) - JOURS_SEMAINE.indexOf(b.jour) || a.slot - b.slot
  );

  if (modele instanceof Domicilie) {
    return new Domicilie(modele.nom, modele.adresse, creneaux, modele.semaineDebut, modele.semaineFin);
  }
  return new Intervenant(modele.nom, modele.metier, creneaux, modele.semaineDebut, modele.semaineFin);
}
