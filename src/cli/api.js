/**
 * Couche d'adaptation unique entre les écrans CLI, le système de fichiers
 * et les modules métier (#formats/pla, #formats/ical, moteur/, rapport.js).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IcsObject } from '#formats/ical';
import { PlaObject } from '#formats/pla';
import { Creneau, JOURS_SEMAINE } from '../models/Creneau.js';
import { Domicilie } from '../models/Domicilie.js';
import { integrerPlanning } from '../moteur/coordination.js';
import { detecterConflits, statsDomicilie } from '../moteur/verification.js';
import {
  exportChart,
  exportSummary,
  gridSpec,
  statsBarSpec,
  statsDonutSpec,
} from '../rapport.js';

let currentDir = './data';
let entries = [];

function createCliError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/**
 * Extrait la plage de semaines et les indices (type, nom) depuis le nom du fichier .pla
 * (ex: S1_19_Dom_Alberti.pla ou S20_Int_Gross.pla).
 */
function parseFilenameMeta(filePath) {
  const base = path.basename(filePath, path.extname(filePath));
  const rangeMatch = base.match(/^S(\d{1,2})_(\d{1,2})_(Dom|Int)_(.+)$/i);
  if (rangeMatch) {
    const debut = Number(rangeMatch[1]);
    const fin = Number(rangeMatch[2]);
    return {
      semaineDebut: debut,
      semaineFin: fin,
      periodeLabel: debut === fin ? `S${debut}` : `S${debut}–S${fin}`,
      typeHint: rangeMatch[3].toLowerCase() === 'dom' ? 'beneficiaire' : 'intervenant',
      nomHint: rangeMatch[4].replace(/_/g, ' ').trim(),
    };
  }

  const singleMatch = base.match(/^S(\d{1,2})_(Dom|Int)_(.+)$/i);
  if (singleMatch) {
    const sem = Number(singleMatch[1]);
    return {
      semaineDebut: sem,
      semaineFin: sem,
      periodeLabel: `S${sem}`,
      typeHint: singleMatch[2].toLowerCase() === 'dom' ? 'beneficiaire' : 'intervenant',
      nomHint: singleMatch[3].replace(/_/g, ' ').trim(),
    };
  }

  return {
    semaineDebut: null,
    semaineFin: null,
    periodeLabel: 'Non précisée',
    typeHint: null,
    nomHint: base,
  };
}

function formatParseError(errors) {
  if (!errors || errors.length === 0) return null;
  const first = errors[0];
  const line = typeof first.line === 'number' ? `Ligne ${first.line + 1} : ` : '';
  const suffix = errors.length > 1 ? ` (+${errors.length - 1} autre${errors.length > 2 ? 's' : ''})` : '';
  return `${line}${first.msg}${suffix}`;
}

async function findPlaFiles(dir) {
  const results = [];
  const dirents = await fs.readdir(dir, { withFileTypes: true });
  for (const dirent of dirents) {
    const full = path.join(dir, dirent.name);
    if (dirent.isDirectory()) {
      results.push(...(await findPlaFiles(full)));
    } else if (dirent.isFile() && dirent.name.toLowerCase().endsWith('.pla')) {
      results.push(full);
    }
  }
  return results.sort((a, b) => a.localeCompare(b, 'fr'));
}

/**
 * Lit, parse via PlaObject et convertit un fichier .pla en entrée d'espace de travail.
 */
async function loadSingleFile(fullPath, baseDir) {
  const content = await fs.readFile(fullPath, 'utf-8');
  const { result: pla, errors } = PlaObject.parse(content);
  const meta = parseFilenameMeta(fullPath);
  const entete = pla?.entete ?? {};
  const statut = pla ? 'ok' : 'erreur';
  const model = pla
    ? pla.toModel({
        semaineDebut: meta.semaineDebut ?? 1,
        semaineFin: meta.semaineFin ?? 52,
      })
    : null;

  return {
    id: path.resolve(fullPath),
    fichier: path.basename(fullPath),
    chemin: path.resolve(fullPath),
    cheminRelatif: path.relative(baseDir, fullPath) || path.basename(fullPath),
    statut,
    type: entete.type ?? meta.typeHint,
    nom: entete.nom || meta.nomHint,
    adresse: entete.adresse ?? null,
    profession: entete.profession ?? null,
    semaineDebut: meta.semaineDebut,
    semaineFin: meta.semaineFin,
    periodeLabel: meta.periodeLabel,
    jours: pla?.semaine ?? [],
    grille: pla?.planning ?? [],
    pla,
    model,
    erreurs: errors,
    messageErreur: formatParseError(errors),
  };
}

function toSummary(entry) {
  return {
    id: entry.id,
    fichier: entry.fichier,
    chemin: entry.chemin,
    cheminRelatif: entry.cheminRelatif,
    statut: entry.statut,
    type: entry.type,
    nom: entry.nom,
    adresse: entry.adresse,
    profession: entry.profession,
    semaineDebut: entry.semaineDebut,
    semaineFin: entry.semaineFin,
    periodeLabel: entry.periodeLabel,
    nbErreurs: entry.erreurs.length,
    messageErreur: entry.messageErreur,
  };
}

export const api = {
  slotToTime(slot) {
    return Creneau.slotVersHeure(slot);
  },

  getCurrentDir() {
    return currentDir;
  },

  async initWorkspace(dir = './data') {
    try {
      await this.scanFolder(dir);
    } catch {
      currentDir = dir;
      entries = [];
    }
    return this.listWorkspace();
  },

  async scanFolder(dir) {
    const cleaned = (dir ?? '').trim();
    if (!cleaned) {
      throw createCliError('INVALID_PATH', 'Le chemin du dossier est vide.');
    }
    const resolved = path.resolve(cleaned);
    let stat;
    try {
      stat = await fs.stat(resolved);
    } catch {
      throw createCliError('ENOENT', `Le dossier « ${cleaned} » est introuvable.`);
    }
    if (!stat.isDirectory()) {
      throw createCliError('INVALID_PATH', `« ${cleaned} » n’est pas un dossier.`);
    }

    const files = await findPlaFiles(resolved);
    const loaded = [];
    for (const file of files) {
      loaded.push(await loadSingleFile(file, resolved));
    }
    currentDir = cleaned;
    entries = loaded;
    return this.listWorkspace();
  },

  async reloadWorkspace() {
    return this.scanFolder(currentDir);
  },

  async addFile(filePath) {
    const cleaned = (filePath ?? '').trim();
    if (!cleaned) {
      throw createCliError('INVALID_PATH', 'Le chemin du fichier est vide.');
    }
    const resolved = path.resolve(cleaned);
    if (!resolved.toLowerCase().endsWith('.pla')) {
      throw createCliError('INVALID_PATH', 'Le fichier doit porter l’extension .pla.');
    }
    let stat;
    try {
      stat = await fs.stat(resolved);
    } catch {
      throw createCliError('ENOENT', `Le fichier « ${cleaned} » est introuvable.`);
    }
    if (!stat.isFile()) {
      throw createCliError('INVALID_PATH', `« ${cleaned} » n’est pas un fichier.`);
    }
    if (entries.some((e) => e.id === resolved)) {
      throw createCliError('DUPLICATE_FILE', 'Ce fichier est déjà présent dans l’espace de travail.');
    }

    const entry = await loadSingleFile(resolved, path.resolve(currentDir));
    entries.push(entry);
    entries.sort((a, b) => a.fichier.localeCompare(b.fichier, 'fr'));
    return toSummary(entry);
  },

  removeFile(id) {
    const idx = entries.findIndex((e) => e.id === id);
    if (idx === -1) {
      throw createCliError('NOT_FOUND', 'Ce fichier ne figure plus dans l’espace de travail.');
    }
    const [removed] = entries.splice(idx, 1);
    return toSummary(removed);
  },

  getWorkspaceSummary() {
    let valides = 0;
    let erreurs = 0;
    for (const e of entries) {
      if (e.statut === 'ok') valides += 1;
      else erreurs += 1;
    }
    const conflits = this.detectConflicts().length;
    return {
      total: entries.length,
      valides,
      erreurs,
      conflits,
    };
  },

  listWorkspace() {
    return entries.map(toSummary);
  },

  listOwners(type = null) {
    const byKey = new Map();
    for (const entry of entries) {
      if (entry.statut !== 'ok') continue;
      if (type && entry.type !== type) continue;
      const key = `${entry.type}::${entry.nom.toLowerCase()}`;
      if (!byKey.has(key)) {
        byKey.set(key, {
          nom: entry.nom,
          type: entry.type,
          detail: entry.adresse || entry.profession || '',
          periodes: [],
        });
      }
      byKey.get(key).periodes.push({
        id: entry.id,
        periodeLabel: entry.periodeLabel,
        semaineDebut: entry.semaineDebut ?? 999,
        semaineFin: entry.semaineFin ?? 999,
        fichier: entry.fichier,
      });
    }

    return [...byKey.values()]
      .map((owner) => ({
        ...owner,
        periodes: owner.periodes.sort((a, b) => a.semaineDebut - b.semaineDebut),
      }))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  },

  loadPlanning(id) {
    const entry = entries.find((e) => e.id === id);
    if (!entry) {
      throw createCliError('NOT_FOUND', 'Ce planning est introuvable dans l’espace de travail.');
    }
    if (entry.statut !== 'ok') {
      throw createCliError('INVALID_PLANNING', `Ce planning contient des erreurs : ${entry.messageErreur}`);
    }

    const siblingPeriods = entries
      .filter(
        (e) =>
          e.statut === 'ok' &&
          e.type === entry.type &&
          e.nom.toLowerCase() === entry.nom.toLowerCase()
      )
      .map((e) => ({
        id: e.id,
        periodeLabel: e.periodeLabel,
        semaineDebut: e.semaineDebut ?? 999,
      }))
      .sort((a, b) => a.semaineDebut - b.semaineDebut);

    return {
      ...entry,
      siblingPeriods,
    };
  },

  /**
   * Génère le SVG de la grille hebdomadaire (Annexe 3) et l'ouvre dans le navigateur.
   */
  async exportAndOpenGridChart(id) {
    const planning = this.loadPlanning(id);
    const jours = planning.jours.length === 7
      ? planning.jours
      : ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

    const cells = [];
    for (let slot = 0; slot < planning.grille.length; slot += 1) {
      const row = planning.grille[slot] ?? [];
      const creneau = Creneau.slotVersHeure(slot);
      for (let d = 0; d < 7; d += 1) {
        const cell = row[d];
        if (!cell || cell.type === 'vide' || cell.type === 'missing' || cell.type === 'invalid') {
          continue;
        }
        const label = cell.type === 'intervenant'
          ? `${cell.nom} (${cell.adresse})`
          : `${cell.profession} (${cell.nom})`;
        const detail = cell.type === 'intervenant' ? cell.adresse : cell.nom;
        cells.push({
          jour: jours[d],
          creneau,
          label,
          detail,
        });
      }
    }

    const titre = `Planning hebdomadaire — ${planning.nom} (${planning.periodeLabel})`;
    const legendTitle = planning.type === 'intervenant' ? 'Bénéficiaire / Adresse' : 'Service / Intervenant';
    const spec = gridSpec(cells, { titre, legendTitle });

    const safeName = toSafeSlug(`${planning.nom}_${planning.periodeLabel}`);
    const outPath = await exportChart(spec, path.join('./sortie', `planning_${safeName}.svg`));

    openInDefaultBrowser(outPath);
    return { outPath, titre };
  },

  /**
   * SPEC 3 — Analyse les conflits sur tous les plannings valides ou une sélection d'IDs.
   */
  detectConflicts(ids = null) {
    const filterSet = ids && ids.length > 0 ? new Set(ids) : null;
    const models = entries
      .filter((e) => e.statut === 'ok' && e.model && (!filterSet || filterSet.has(e.id)))
      .map((e) => e.model);

    if (models.length === 0) return [];
    return detecterConflits(models);
  },

  /**
   * SPEC 4 — Calcule les statistiques hebdomadaires d'un planning de domicile.
   */
  weeklyStats(id) {
    const planning = this.loadPlanning(id);
    if (planning.type !== 'beneficiaire' || !planning.model) {
      throw createCliError(
        'INVALID_TYPE',
        'Les statistiques hebdomadaires s’appliquent uniquement aux plannings de domicile.'
      );
    }
    const stats = statsDomicilie(planning.model);
    return {
      ...stats,
      id: planning.id,
      nom: planning.nom,
      adresse: planning.adresse,
      periodeLabel: planning.periodeLabel,
      slug: toSafeSlug(`${planning.nom}_${planning.periodeLabel}`),
    };
  },

  async exportStatsSummary(id, outPath) {
    const stats = this.weeklyStats(id);
    const saved = await exportSummary(stats, outPath);
    return { outPath: saved, stats };
  },

  async exportStatsChart(id, kind, outPath, { open = false } = {}) {
    const stats = this.weeklyStats(id);
    const titre = `${stats.nom} (${stats.periodeLabel})`;
    const spec = kind === 'donut'
      ? statsDonutSpec(stats, { titre })
      : statsBarSpec(stats, { titre });
    const targetPath = outPath || path.join('./sortie', `stats_${kind}_${stats.slug}.svg`);
    const saved = await exportChart(spec, targetPath);
    if (open) {
      openInDefaultBrowser(saved);
    }
    return { outPath: saved, titre };
  },

  /**
   * SPEC 1 — Exporte un planning chargé vers un fichier iCalendar (.ics).
   */
  async exportIcs(id, outPath, { annee = new Date().getFullYear() } = {}) {
    const planning = this.loadPlanning(id);
    const cleaned = (outPath ?? '').trim();
    if (!cleaned) {
      throw createCliError('INVALID_PATH', 'Le chemin du fichier .ics de sortie est vide.');
    }
    const target = cleaned.toLowerCase().endsWith('.ics') ? cleaned : `${cleaned}.ics`;
    const { result: icsObj, errors } = IcsObject.fromModel(planning.model, { annee });
    if (!icsObj) {
      throw createCliError('ICS_EXPORT_ERROR', errors[0]?.msg || 'Impossible de générer le fichier iCalendar.');
    }

    const resolved = path.resolve(target);
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    await fs.writeFile(resolved, icsObj.serialize(), 'utf-8');

    return {
      outPath: resolved,
      annee: Number(annee),
      nbEvenements: icsObj.events.length,
      nom: planning.nom,
      periodeLabel: planning.periodeLabel,
    };
  },

  /**
   * SPEC 2, 3 & 7 — Importe un .ics, génère le .pla correspondant, détecte les conflits
   * et régénère les .ics des plannings impactés dans outputDir.
   */
  async importIcs(filePath, {
    type,
    nom,
    detail = '',
    semaineDebut = 1,
    semaineFin = 52,
    annee = new Date().getFullYear(),
    outputDir = './sortie',
  }) {
    const cleaned = (filePath ?? '').trim();
    if (!cleaned) {
      throw createCliError('INVALID_PATH', 'Le chemin du fichier .ics est vide.');
    }
    const resolved = path.resolve(cleaned);
    let content;
    try {
      content = await fs.readFile(resolved, 'utf-8');
    } catch (err) {
      if (err.code === 'ENOENT') {
        throw createCliError('ENOENT', `Le fichier « ${cleaned} » est introuvable.`);
      }
      throw err;
    }

    const { result: icsObj, errors } = IcsObject.parse(content);
    if (!icsObj) {
      throw createCliError('IcsFormatError', errors[0]?.msg || 'Le fichier iCalendar est invalide.');
    }

    const sDebut = Number(semaineDebut) || 1;
    const sFin = Math.max(sDebut, Number(semaineFin) || sDebut);
    const { model, warnings } = icsObj.toModel({
      type,
      nom,
      adresse: type === 'beneficiaire' ? detail : '',
      profession: type === 'intervenant' ? detail : '',
      semaineDebut: sDebut,
      semaineFin: sFin,
    });

    const existingModels = entries
      .filter((e) => e.statut === 'ok' && e.model)
      .map((e) => e.model);

    const integration = integrerPlanning(existingModels, model);

    const periodeLabel = sDebut === sFin ? `S${sDebut}` : `S${sDebut}–S${sFin}`;
    const { result: pla, errors: plaErrors } = PlaObject.fromModel(model);
    const grille = pla ? pla.planning : buildGridFromModel(model);

    const outBase = path.resolve(outputDir);
    await fs.mkdir(outBase, { recursive: true });

    let plaOutPath = null;
    if (pla) {
      const pTag = sDebut === sFin ? `S${sDebut}` : `S${sDebut}_${sFin}`;
      const typeTag = type === 'beneficiaire' ? 'Dom' : 'Int';
      const plaFileName = `${pTag}_${typeTag}_${toSafeSlug(model.nom)}.pla`;
      plaOutPath = path.join(outBase, plaFileName);
      await fs.writeFile(plaOutPath, pla.serialize(), 'utf-8');
    } else if (plaErrors.length > 0) {
      warnings.push({
        message: `Fichier .pla non généré (${plaErrors[0].msg}), mais le planning reste chargé en mémoire.`,
      });
    }

    const newEntry = {
      id: `import::${type}::${nom.trim().toLowerCase()}::${sDebut}-${sFin}`,
      fichier: plaOutPath ? path.basename(plaOutPath) : path.basename(resolved),
      chemin: plaOutPath ?? resolved,
      cheminRelatif: plaOutPath ? path.basename(plaOutPath) : path.basename(resolved),
      statut: 'ok',
      type,
      nom: model.nom,
      adresse: model instanceof Domicilie ? model.adresse : null,
      profession: model instanceof Domicilie ? null : model.metier,
      semaineDebut: sDebut,
      semaineFin: sFin,
      periodeLabel,
      jours: [...JOURS_SEMAINE],
      grille,
      pla: pla ?? null,
      model,
      erreurs: [],
      messageErreur: null,
    };

    if (integration.remplace) {
      const idx = entries.findIndex((e) => e.model === integration.remplace);
      if (idx >= 0) {
        entries[idx] = { ...newEntry, id: entries[idx].id };
      } else {
        entries.push(newEntry);
      }
    } else {
      entries.push(newEntry);
    }

    // SPEC 7 : régénérer automatiquement les .ics des plannings impactés dans outputDir
    const transmittedFiles = [];

    for (const impacted of integration.planningsImpactes) {
      const { result: impactedIcs } = IcsObject.fromModel(impacted, { annee });
      if (!impactedIcs) continue;
      const pLabel = impacted.semaineDebut === impacted.semaineFin
        ? `S${impacted.semaineDebut}`
        : `S${impacted.semaineDebut}-S${impacted.semaineFin}`;
      const fileName = `maj_${toSafeSlug(impacted.nom)}_${pLabel}.ics`;
      const outFile = path.join(outBase, fileName);
      await fs.writeFile(outFile, impactedIcs.serialize(), 'utf-8');
      transmittedFiles.push({
        nom: impacted.nom,
        periode: pLabel,
        fichier: fileName,
        chemin: outFile,
      });
    }

    return {
      entry: toSummary(newEntry),
      remplace: Boolean(integration.remplace),
      nbCreneaux: model.creneauxOccupes().length,
      plaOutPath,
      warnings,
      conflits: integration.conflits,
      personnesConcernees: integration.personnesConcernees,
      personnesSansPlanning: integration.personnesSansPlanning,
      transmittedFiles,
      outputDir,
    };
  },
};

function buildGridFromModel(model) {
  const isDom = model instanceof Domicilie;
  const grid = Array.from({ length: 48 }, () =>
    Array.from({ length: 7 }, () => ({ type: 'vide' }))
  );
  for (const c of model.creneauxOccupes()) {
    const jIdx = JOURS_SEMAINE.indexOf(c.jour);
    if (jIdx < 0 || c.slot < 0 || c.slot >= 48) continue;
    grid[c.slot][jIdx] = isDom
      ? { type: 'beneficiaire', profession: c.service || c.valeur, nom: c.personne || '' }
      : { type: 'intervenant', nom: c.service || c.valeur, adresse: c.personne || '' };
  }
  return grid;
}

function toSafeSlug(text) {
  return String(text ?? 'export')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_');
}

function openInDefaultBrowser(filePath) {
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', filePath], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [filePath], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [filePath], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    // Le fichier reste disponible sur disque même si l'ouverture auto échoue.
  }
}
