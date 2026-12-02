import { normaliserNom } from '../parser/dataLoader.js';

/**
 * Moteur de vérification et de requêtes sur les plannings ADOM.
 *
 * Reçoit les Maps chargées par dataLoader et expose toutes les
 * fonctions de vérification (UC4–UC10).
 */

// UC4 — Vérification de cohérence (Dom ↔ Interv)


/**
 * Vérifie que chaque créneau du planning d'un domicilié est confirmé
 * dans le planning de l'intervenant correspondant, et vice-versa.
 *
 * @param {Map<string, any[]>} domicilies
 * @param {Map<string, any[]>} intervenants
 * @returns {Array<{type: string, domicilie: string, intervenant: string, jour: string, heure: string, message: string}>}
 */
export function verifierCoherence(domicilies, intervenants) {
  const erreurs = [];

  for (const [, periodesDom] of domicilies) {
    for (const dom of periodesDom) {
      for (const creneau of dom.creneaux) {
        // Le créneau du domicilié dit : "TypeService (NomIntervenant)"
        // → chercher NomIntervenant dans les intervenants
        if (!creneau.personne) continue;

        const cleInterv = normaliserNom(creneau.personne);
        let intervTrouve = false;

        for (const [cleI, periodesInt] of intervenants) {
          if (!cleI.includes(cleInterv) && !cleInterv.includes(cleI)) continue;

          // Trouver la période qui couvre les semaines du domicilié
          const interv = periodesInt.find(
              p => p.semaineDebut <= dom.semaineFin && p.semaineFin >= dom.semaineDebut
          ) || periodesInt[0];

          // Vérifier que l'intervenant a bien ce domicilié sur ce créneau-là
          const confirme = interv.creneaux.some(ci =>
              ci.jour === creneau.jour &&
              ci.slot === creneau.slot &&
              normaliserNom(ci.service).includes(normaliserNom(dom.nom).split(' ').pop())
          );

          if (confirme) {
            intervTrouve = true;
          } else {
            erreurs.push({
              type:         'INCOHÉRENCE_DOM→INT',
              domicilie:    dom.nom,
              intervenant:  creneau.personne,
              jour:         creneau.jour,
              heure:        creneau.heure,
              message:      `${dom.nom} déclare "${creneau.valeur}" ${creneau.jour} ${creneau.heure}, mais non confirmé dans le planning de ${creneau.personne}`,
            });
          }
          intervTrouve = true;
          break;
        }

        if (!intervTrouve) {
          erreurs.push({
            type:        'INTERVENANT_INTROUVABLE',
            domicilie:   dom.nom,
            intervenant: creneau.personne,
            jour:        creneau.jour,
            heure:       creneau.heure,
            message:     `Intervenant "${creneau.personne}" cité chez ${dom.nom} mais aucun fichier .pla ne lui correspond`,
          });
        }
      }
    }
  }

  return erreurs;
}


// UC5 — Conflits d'un intervenant (double affectation simultanée)


/**
 * Détecte les créneaux où un intervenant est affecté à deux domiciliés en même temps.
 *
 * @param {Map<string, any[]>} intervenants
 * @returns {Array<{intervenant: string, jour: string, heure: string, domicilies: string[]}>}
 */
export function detecterConflitsIntervenants(intervenants) {
  const conflits = [];

  for (const [, periodes] of intervenants) {
    for (const interv of periodes) {
      // Grouper créneaux par (jour, slot)
      const index = {};
      for (const c of interv.creneaux) {
        const cle = `${c.jour}|${c.slot}`;
        if (!index[cle]) index[cle] = [];
        index[cle].push(c);
      }
      for (const [cle, liste] of Object.entries(index)) {
        if (liste.length > 1) {
          const [jour, slot] = cle.split('|');
          conflits.push({
            intervenant: interv.nom,
            metier:      interv.metier,
            jour,
            heure:       liste[0].heure,
            domicilies:  liste.map(c => c.service),
          });
        }
      }
    }
  }

  return conflits;
}


// UC6 — Conflits d'un domicilié (deux intervenants simultanés)


/**
 * Détecte les créneaux où un domicilié a deux intervenants au même moment.
 *
 * @param {Map<string, any[]>} domicilies
 * @returns {Array<{domicilie: string, jour: string, heure: string, intervenants: string[]}>}
 */
export function detecterConflitsDomicilies(domicilies) {
  const conflits = [];

  for (const [, periodes] of domicilies) {
    for (const dom of periodes) {
      const index = {};
      for (const c of dom.creneaux) {
        const cle = `${c.jour}|${c.slot}`;
        if (!index[cle]) index[cle] = [];
        index[cle].push(c);
      }
      for (const [cle, liste] of Object.entries(index)) {
        if (liste.length > 1) {
          const [jour] = cle.split('|');
          conflits.push({
            domicilie:   dom.nom,
            jour,
            heure:       liste[0].heure,
            intervenants: liste.map(c => c.valeur),
          });
        }
      }
    }
  }

  return conflits;
}


// UC7 / UC8 — Statistiques

/**
 * Calcule les statistiques d'un intervenant :
 * volume horaire par période et par domicilié.
 *
 * @param {any[]} periodes - tableau de Intervenant pour ce nom
 * @returns {{ volumeTotal: number, parPeriode: Array, parDomicilie: Object }}
 */
export function statsIntervenant(periodes) {
  let volumeTotal = 0;
  const parPeriode = [];
  const parDomicilie = {};

  for (const interv of periodes) {
    const vol = interv.volumeHoraire();
    volumeTotal += vol;
    parPeriode.push({
      semaines: `S${interv.semaineDebut}–S${interv.semaineFin}`,
      creneaux: interv.creneaux.length,
      heures:   vol,
    });
    for (const c of interv.creneaux) {
      const nom = c.service;
      if (!parDomicilie[nom]) parDomicilie[nom] = 0;
      parDomicilie[nom] += 0.5;
    }
  }

  return { volumeTotal, parPeriode, parDomicilie };
}

/**
 * Calcule les statistiques d'un domicilié :
 * nombre d'interventions par type de service.
 *
 * @param {any[]} periodes - tableau de Domicilie pour ce nom
 * @returns {{ totalCreneaux: number, parService: Object, parIntervenant: Object }}
 */
export function statsDomicilie(periodes) {
  const parService    = {};
  const parIntervenant = {};
  let totalCreneaux   = 0;

  for (const dom of periodes) {
    totalCreneaux += dom.creneaux.length;
    for (const c of dom.creneaux) {
      parService[c.service] = (parService[c.service] || 0) + 1;
      if (c.personne) {
        parIntervenant[c.personne] = (parIntervenant[c.personne] || 0) + 1;
      }
    }
  }

  return { totalCreneaux, parService, parIntervenant };
}