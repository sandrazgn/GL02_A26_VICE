import { normaliserNom } from '../parser/dataLoader.js';


// Fonctions internes


function memeNom(a, b) {
  const na = normaliserNom(a);
  const nb = normaliserNom(b);
  if (!na || !nb) return false;
  return na === nb || na.split(' ').pop() === nb.split(' ').pop();
}

function semainesCommunes(a, b) {
  return a.semaineDebut <= b.semaineFin && b.semaineDebut <= a.semaineFin;
}

function plageCommune(a, b) {
  return `S${Math.max(a.semaineDebut, b.semaineDebut)}–S${Math.min(a.semaineFin, b.semaineFin)}`;
}

function toutesLesPeriodes(map) {
  return [...map.values()].flat();
}

function creneauA(periode, jour, slot) {
  return periode.creneauxOccupes().find(c => c.jour === jour && c.slot === slot);
}

/**
 * Retourne la période valable pour une semaine, ou null si aucune ne la couvre.
 */
export function periodePourSemaine(periodes, semaine) {
  return periodes.find(p => p.semaineDebut <= semaine && semaine <= p.semaineFin) ?? null;
}


// SPEC3 — Détection des conflits


/**
 * Règles :
 *   R1  INCOHERENCE_DOM_INT : le domicilié cite un intervenant, l'intervenant ne cite pas ce domicilié
 *   R2  INCOHERENCE_INT_DOM : l'intervenant cite un domicilié, le domicilié ne cite pas cet intervenant
 *   R3  DOUBLE_AFFECTATION_INTERVENANT : un intervenant chez deux domiciliés au même moment
 *   R4  DOUBLE_AFFECTATION_DOMICILE : un domicilié attendu par deux intervenants au même moment
 *   R5  PERSONNE_INTROUVABLE : une personne citée n'a pas de planning
 */
export function detecterConflits(domicilies, intervenants) {
  const listeDom = toutesLesPeriodes(domicilies);
  const listeInt = toutesLesPeriodes(intervenants);

  return [
    ...verifierCoherence(listeDom, listeInt, 'INCOHERENCE_DOM_INT', c => c.personne, c => c.service),
    ...verifierCoherence(listeInt, listeDom, 'INCOHERENCE_INT_DOM', c => c.service,  c => c.personne),
    ...doublesAffectations(listeDom, 'DOUBLE_AFFECTATION_INTERVENANT', c => c.personne),
    ...doublesAffectations(listeInt, 'DOUBLE_AFFECTATION_DOMICILE',    c => c.service),
  ];
}

function verifierCoherence(sources, cibles, regle, nomCite, nomEnRetour) {
  const conflits = [];
  const dejaSignales = new Set();

  for (const source of sources) {
    for (const c of source.creneauxOccupes()) {
      const cite = nomCite(c);
      if (!cite) continue;

      const periodesCite = cibles.filter(p => memeNom(p.nom, cite));

      if (periodesCite.length === 0) {
        const cle = `${source.nom}|${normaliserNom(cite)}`;
        if (dejaSignales.has(cle)) continue;
        dejaSignales.add(cle);
        conflits.push({
          regle:     'PERSONNE_INTROUVABLE',
          jour:      c.jour,
          heure:     c.heure,
          semaines:  null,
          personnes: [source.nom, cite],
          message:   `"${cite}" est cité dans le planning de ${source.nom} (ex: ${c.jour} ${c.heure}) mais n'a aucun planning`,
        });
        continue;
      }

      for (const cible of periodesCite) {
        if (!semainesCommunes(source, cible)) continue;

        const enFace = creneauA(cible, c.jour, c.slot);
        if (enFace && memeNom(nomEnRetour(enFace), source.nom)) continue;

        conflits.push({
          regle,
          jour:      c.jour,
          heure:     c.heure,
          semaines:  plageCommune(source, cible),
          personnes: [source.nom, cible.nom],
          message:   `${source.nom} indique "${c.valeur}" le ${c.jour} à ${c.heure}, `
              + `mais le planning de ${cible.nom} indique "${enFace ? enFace.valeur : 'vide'}"`,
        });
      }
    }
  }

  return conflits;
}

function doublesAffectations(periodes, regle, nomCite) {
  const conflits = [];

  for (let i = 0; i < periodes.length; i++) {
    for (let j = i + 1; j < periodes.length; j++) {
      const a = periodes[i];
      const b = periodes[j];
      if (memeNom(a.nom, b.nom) || !semainesCommunes(a, b)) continue;

      for (const ca of a.creneauxOccupes()) {
        const cb = creneauA(b, ca.jour, ca.slot);
        if (!cb || !nomCite(ca) || !memeNom(nomCite(ca), nomCite(cb))) continue;

        conflits.push({
          regle,
          jour:      ca.jour,
          heure:     ca.heure,
          semaines:  plageCommune(a, b),
          personnes: [nomCite(ca), a.nom, b.nom],
          message:   `${nomCite(ca)} est prévu au même moment (${ca.jour} ${ca.heure}) chez ${a.nom} et chez ${b.nom}`,
        });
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
      creneaux: interv.creneauxOccupes().length,
      heures:   vol,
    });
    for (const c of interv.creneauxOccupes()) {
      const nom = c.service;
      if (!parDomicilie[nom]) parDomicilie[nom] = 0;
      parDomicilie[nom] += 0.5;
    }
  }

  return { volumeTotal, parPeriode, parDomicilie };
}

/**
 * SPEC4 — Statistiques d'un domicile pour une semaine.
 * @param {Domicilie} dom - la période valable pour la semaine (voir periodePourSemaine)
 */
export function statsDomicilie(dom) {
  const interventions = dom.interventions();
  const jours = [...new Set(dom.creneaux.map(c => c.jour))];

  const parJour = jours.map(jour => {
    const duJour = interventions.filter(i => i.jour === jour);

    const parIntervenant = {};
    for (const i of duJour) {
      const nom = i.personne ?? i.service;
      parIntervenant[nom] = (parIntervenant[nom] || 0) + 1;
    }

    const intervenants = Object.keys(parIntervenant);
    return {
      jour,
      nbInterventions: duJour.length,
      nbIntervenants:  intervenants.length,
      intervenants,
      parIntervenant,
    };
  });

  return {
    domicilie:          dom.nom,
    totalInterventions: interventions.length,
    parJour,
  };
}