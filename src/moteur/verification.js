import { JOURS_SEMAINE } from '../models/Creneau.js';
import { Domicilie } from '../models/Domicilie.js';
import { Intervenant } from '../models/Intervenant.js';


// Normalisation et indexation


/**
 * Normalise un nom pour les comparaisons (minuscules, sans accents ni points).
 * @param {string} nom
 * @returns {string}
 */
export function normaliserNom(nom) {
  return (nom ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compare deux noms de personne en tolérant les variations d'accents, de casse,
 * de ponctuation ("Mme. Val" vs "Mme Val") ou l'omission d'initiale/civilité
 * lorsqu'un seul mot est fourni ("Alberti" vs "M. Alberti").
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function memeNom(a, b) {
  const na = normaliserNom(a);
  const nb = normaliserNom(b);
  if (!na || !nb) return false;
  if (na === nb) return true;

  const tokA = na.split(' ');
  const tokB = nb.split(' ');
  if (tokA.length === 1 || tokB.length === 1) {
    return tokA[tokA.length - 1] === tokB[tokB.length - 1];
  }
  return false;
}

/**
 * Indexe une liste de plannings (Domicilie[] ou Intervenant[]) dans une Map
 * groupée par nom normalisé et triée par semaine de début.
 * Permet de relier directement les modèles issus de `PlaObject.toModel()`.
 *
 * @template {Domicilie | Intervenant} T
 * @param {T[]} modeles
 * @returns {Map<string, T[]>}
 */
export function indexerParNom(modeles) {
  const index = new Map();
  for (const m of modeles ?? []) {
    if (!m?.nom) continue;
    const cle = normaliserNom(m.nom);
    if (!index.has(cle)) index.set(cle, []);
    index.get(cle).push(m);
  }
  for (const periodes of index.values()) {
    periodes.sort((a, b) => a.semaineDebut - b.semaineDebut);
  }
  return index;
}

function semainesCommunes(a, b) {
  return a.semaineDebut <= b.semaineFin && b.semaineDebut <= a.semaineFin;
}

function plageCommune(a, b) {
  return `S${Math.max(a.semaineDebut, b.semaineDebut)}–S${Math.min(a.semaineFin, b.semaineFin)}`;
}

function toutesLesPeriodes(source) {
  if (!source) return [];
  if (source instanceof Map) return [...source.values()].flat();
  if (Array.isArray(source)) return source.flat();
  return [];
}

function creneauA(periode, jour, slot) {
  return periode.creneauxOccupes().find(c => c.jour === jour && c.slot === slot);
}

/**
 * Retourne la période valable pour une semaine, ou null si aucune ne la couvre.
 * @template {Domicilie | Intervenant} T
 * @param {T[]} periodes
 * @param {number} semaine
 * @returns {T | null}
 */
export function periodePourSemaine(periodes, semaine) {
  if (!Array.isArray(periodes)) return null;
  return periodes.find(p => p.semaineDebut <= semaine && semaine <= p.semaineFin) ?? null;
}


// SPEC3 — Détection des conflits


/**
 * Détecte les conflits et incohérences entre plannings domiciliés et intervenants.
 *
 * Accepte soit deux collections (`Map<string, Array>` ou `Array` de modèles),
 * soit une liste unique mixte contenant des instances de `Domicilie` et `Intervenant`
 * (par ex. issues de `plaObject.toModel(...)`).
 *
 * Règles :
 *   R1  INCOHERENCE_DOM_INT : le domicilié cite un intervenant, l'intervenant ne cite pas ce domicilié
 *   R2  INCOHERENCE_INT_DOM : l'intervenant cite un domicilié, le domicilié ne cite pas cet intervenant
 *   R3  DOUBLE_AFFECTATION_INTERVENANT : un intervenant chez deux domiciliés au même moment
 *   R4  DOUBLE_AFFECTATION_DOMICILE : un domicilié attendu par deux intervenants au même moment
 *   R5  PERSONNE_INTROUVABLE : une personne citée n'a pas de planning (ou pas pour ces semaines)
 *   R6  CONFLIT_INTERNE : plusieurs créneaux occupés au même moment dans un même planning
 *
 * @param {Map<string, Domicilie[]> | Array<Domicilie | Intervenant>} domicilies
 * @param {Map<string, Intervenant[]> | Intervenant[]} [intervenants]
 */
export function detecterConflits(domicilies, intervenants) {
  let listeDom;
  let listeInt;

  if (intervenants === undefined) {
    const tous = toutesLesPeriodes(domicilies);
    listeDom = tous.filter(m => m instanceof Domicilie);
    listeInt = tous.filter(m => m instanceof Intervenant);
  } else {
    listeDom = toutesLesPeriodes(domicilies);
    listeInt = toutesLesPeriodes(intervenants);
  }

  return [
    ...conflitsInternes([...listeDom, ...listeInt]),
    ...verifierCoherence(listeDom, listeInt, 'INCOHERENCE_DOM_INT', c => c.personne, c => c.service),
    ...verifierCoherence(listeInt, listeDom, 'INCOHERENCE_INT_DOM', c => c.service,  c => c.personne),
    ...doublesAffectations(listeDom, 'DOUBLE_AFFECTATION_INTERVENANT', c => c.personne),
    ...doublesAffectations(listeInt, 'DOUBLE_AFFECTATION_DOMICILE',    c => c.service),
  ];
}

function conflitsInternes(periodes) {
  const conflits = [];
  for (const p of periodes) {
    if (typeof p.detecterConflits !== 'function') continue;
    for (const c of p.detecterConflits()) {
      conflits.push({
        regle:     'CONFLIT_INTERNE',
        jour:      c.jour,
        heure:     c.creneaux[0]?.heure ?? null,
        semaines:  `S${p.semaineDebut}–S${p.semaineFin}`,
        personnes: [p.nom],
        message:   `${p.nom} (S${p.semaineDebut}–S${p.semaineFin}) a ${c.creneaux.length} affectations simultanées le ${c.jour} à ${c.creneaux[0]?.heure}`,
      });
    }
  }
  return conflits;
}

function verifierCoherence(sources, cibles, regle, nomCite, nomEnRetour) {
  const conflits = [];
  const dejaSignales = new Set();

  for (const source of sources) {
    for (const c of source.creneauxOccupes()) {
      const cite = nomCite(c);
      if (!cite) continue;

      const periodesCite = cibles.filter(p => memeNom(p.nom, cite));
      const periodesCommunes = periodesCite.filter(p => semainesCommunes(source, p));

      if (periodesCommunes.length === 0) {
        const cle = `${source.nom}|${source.semaineDebut}-${source.semaineFin}|${normaliserNom(cite)}`;
        if (dejaSignales.has(cle)) continue;
        dejaSignales.add(cle);

        const plageSource = `S${source.semaineDebut}–S${source.semaineFin}`;
        const detail = periodesCite.length === 0
          ? "n'a aucun planning"
          : `n'a aucun planning couvrant ${plageSource}`;

        conflits.push({
          regle:     'PERSONNE_INTROUVABLE',
          jour:      c.jour,
          heure:     c.heure,
          semaines:  plageSource,
          personnes: [source.nom, cite],
          message:   `"${cite}" est cité dans le planning de ${source.nom} (ex: ${c.jour} ${c.heure}, ${plageSource}) mais ${detail}`,
        });
        continue;
      }

      for (const cible of periodesCommunes) {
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
 * @param {Intervenant | Intervenant[]} periodes - un Intervenant ou tableau d'Intervenant pour ce nom
 * @returns {{ nom: string | null, volumeTotal: number, totalInterventions: number, parPeriode: Array, parDomicilie: Object }}
 */
export function statsIntervenant(periodes) {
  const liste = Array.isArray(periodes) ? periodes : (periodes ? [periodes] : []);
  let volumeTotal = 0;
  let totalInterventions = 0;
  const parPeriode = [];
  const parDomicilie = {};

  for (const interv of liste) {
    const vol = interv.volumeHoraire();
    const occupes = interv.creneauxOccupes();
    const intervs = interv.interventions();
    volumeTotal += vol;
    totalInterventions += intervs.length;

    parPeriode.push({
      semaines:      `S${interv.semaineDebut}–S${interv.semaineFin}`,
      creneaux:      occupes.length,
      interventions: intervs.length,
      heures:        vol,
    });
    for (const c of occupes) {
      const nom = c.service;
      if (!nom) continue;
      if (!parDomicilie[nom]) parDomicilie[nom] = 0;
      parDomicilie[nom] += 0.5;
    }
  }

  return {
    nom: liste[0]?.nom ?? null,
    volumeTotal,
    totalInterventions,
    parPeriode,
    parDomicilie,
  };
}

/**
 * SPEC4 — Statistiques d'un domicile pour une période/semaine.
 * Compatible avec le module de rapport Vega-Lite (`src/rapport.js`).
 *
 * @param {Domicilie} dom - la période valable pour la semaine (voir periodePourSemaine)
 */
export function statsDomicilie(dom) {
  if (!dom) {
    throw new Error('Aucun planning de domicile fourni pour le calcul des statistiques.');
  }

  const interventions = dom.interventions();
  const joursExtra = [...new Set(interventions.map(i => i.jour))].filter(j => !JOURS_SEMAINE.includes(j));
  const jours = [...JOURS_SEMAINE, ...joursExtra];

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
    semaineDebut:       dom.semaineDebut,
    semaineFin:         dom.semaineFin,
    totalInterventions: interventions.length,
    totalHeures:        dom.volumeHoraire(),
    parJour,
  };
}