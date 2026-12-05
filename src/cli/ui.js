/**
 * Couche visuelle de la CLI : thème Aurora Boréale, compatibilité NO_COLOR / ADOM_ASCII,
 * composants purs d'affichage, sélecteur filtrable temps réel et grille 7×48 interactive.
 */
import readline from 'node:readline';
import * as p from '@clack/prompts';
import Table from 'cli-table3';
import gradient from 'gradient-string';
import pc from 'picocolors';

export const CANCEL = Symbol('cancel');

export const PALETTE = {
  mint: '#2ee59d',
  cyan: '#00c2ff',
  indigo: '#7c6cff',
  lavender: '#9d8cff',
  gold: '#f5c542',
  coral: '#ff4d6d',
  slate: '#7f8ea3',
  grid: [
    '#2ee59d',
    '#00c2ff',
    '#9d8cff',
    '#f5c542',
    '#ff5d8f',
    '#4cc9f0',
    '#a3e635',
  ],
};

// eslint-disable-next-line no-control-regex
const ANSI_REGEX = /\x1b\[[0-9;]*m/g;

export function isNoColor() {
  return process.env.NO_COLOR !== undefined && process.env.NO_COLOR !== '';
}

export function isAsciiMode() {
  return process.env.ADOM_ASCII === '1';
}

export function getSymbols() {
  if (isAsciiMode()) {
    return {
      ok: '+',
      warn: '!',
      err: 'x',
      dot: '*',
      pointer: '>',
      block: '#',
      crumb: '>',
      search: '?',
      tl: '+',
      tr: '+',
      bl: '+',
      br: '+',
      h: '-',
      v: '|',
      sep: '|',
    };
  }
  return {
    ok: '✔',
    warn: '⚠',
    err: '✖',
    dot: '●',
    pointer: '❯',
    block: '█',
    crumb: '›',
    search: '⌕',
    tl: '╭',
    tr: '╮',
    bl: '╰',
    br: '╯',
    h: '─',
    v: '│',
    sep: '·',
  };
}

export function stripAnsi(text) {
  return String(text ?? '').replace(ANSI_REGEX, '');
}

export function hexColor(hex, text) {
  if (isNoColor()) return String(text);
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `\x1b[38;2;${r};${g};${b}m${text}\x1b[39m`;
}

export function bold(text) {
  return isNoColor() ? String(text) : pc.bold(String(text));
}

export function dim(text) {
  return isNoColor() ? String(text) : hexColor(PALETTE.slate, String(text));
}

export const paint = {
  mint: (t) => hexColor(PALETTE.mint, t),
  cyan: (t) => hexColor(PALETTE.cyan, t),
  indigo: (t) => hexColor(PALETTE.indigo, t),
  lavender: (t) => hexColor(PALETTE.lavender, t),
  gold: (t) => hexColor(PALETTE.gold, t),
  coral: (t) => hexColor(PALETTE.coral, t),
  muted: (t) => dim(t),
};

export function clearScreen() {
  if (process.stdout.isTTY) {
    process.stdout.write('\x1b[2J\x1b[0f');
  }
}

const LOGO_UNICODE = [
  '   ╱██╲    ██████╲    ╭████╮    ██    ██',
  '  ╱████╲   ██    ██╲  ██    ██   ███  ███',
  ' ╱██  ██╲  ██     ██  ██    ██   ██ ██ ██',
  '╱████████╲ ██     ██  ██    ██   ██    ██',
  '██      ██ ██    ██╱  ██    ██   ██    ██',
  '██      ██ ██████╱    ╰████╯    ██    ██'
];

const LOGO_ASCII = [
  '    /\\      ______\\     .----.     |\\    /|',
  '   /  \\    |      |\\   /      \\    ||\\  /||',
  '  /    \\   |       |  |        |   | |\\/| |',
  ' /------\\  |       |  |        |   | |  | |',
  '/        \\ |      /   |        |   |      |',
  '|        | |_____/     `------`    |      |'
];

export function renderBanner({ dir } = {}) {
  const logoLines = isAsciiMode() ? LOGO_ASCII : LOGO_UNICODE;
  const aurora = gradient([PALETTE.mint, PALETTE.cyan, PALETTE.indigo]);
  const renderedLogo = logoLines.map((line) =>
    isNoColor() ? line : aurora(line)
  );

  const meta = [
    bold(paint.cyan('Association Adom — Tiloint')),
    paint.muted('Gestion des plannings de maintien à domicile'),
    ...(dir ? [paint.muted(`Dossier : ${dir}`)] : []),
  ];

  const width = Math.max(...logoLines.map((l) => l.length));
  const merged = renderedLogo.map((line, i) => {
    const pad = ' '.repeat(Math.max(0, width - logoLines[i].length) + 4);
    return `${line}${meta[i] ? pad + meta[i] : ''}`;
  });

  return merged.join('\n');
}

export function renderBreadcrumb(segments, { showCancelHint = false } = {}) {
  const sym = getSymbols();
  const styled = segments.map((seg, i) =>
    i === segments.length - 1 ? bold(paint.cyan(seg)) : paint.lavender(seg)
  );
  const sep = ` ${paint.muted(sym.crumb)} `;
  const line = styled.join(sep);
  if (!showCancelHint) return line;
  return `${line}\n${paint.muted('Ctrl+C : annuler et revenir')}`;
}

export function renderCard(title, lines, { accent = PALETTE.cyan, minWidth = 58 } = {}) {
  const sym = getSymbols();
  const contentLines = Array.isArray(lines) ? lines : [String(lines)];
  const titleText = title ? ` ${title} ` : '';
  const maxContent = Math.max(
    minWidth,
    stripAnsi(titleText).length + 4,
    ...contentLines.map((l) => stripAnsi(l).length + 4)
  );

  const border = (ch) => hexColor(accent, ch);
  const topFill = Math.max(1, maxContent - stripAnsi(titleText).length - 1);
  const top =
    border(sym.tl + sym.h) +
    bold(hexColor(accent, titleText)) +
    border(sym.h.repeat(topFill) + sym.tr);

  const body = contentLines.map((line) => {
    const vis = stripAnsi(line).length;
    const rightPad = ' '.repeat(Math.max(0, maxContent - vis - 2));
    return `${border(sym.v)}  ${line}${rightPad}${border(sym.v)}`;
  });

  const bottom = border(sym.bl + sym.h.repeat(maxContent) + sym.br);
  return [top, ...body, bottom].join('\n');
}

export function renderStatusBadge(statut, errCount = 0) {
  const sym = getSymbols();
  if (statut === 'ok') return paint.mint(`${sym.ok} Valide`);
  if (statut === 'avertissement') {
    const label = errCount > 1 ? `${errCount} alertes` : '1 alerte';
    return paint.gold(`${sym.warn} ${label}`);
  }
  const label = errCount > 1 ? `${errCount} erreurs` : '1 erreur';
  return paint.coral(`${sym.err} ${errCount > 0 ? label : 'Invalide'}`);
}

export function renderWorkspaceStrip(summary) {
  const sym = getSymbols();
  if (!summary || summary.total === 0) {
    return paint.gold(`${sym.warn} Aucun fichier .pla chargé`);
  }
  const parts = [
    paint.mint(`${summary.valides} valide${summary.valides > 1 ? 's' : ''} ${sym.ok}`),
    summary.erreurs > 0
      ? paint.coral(`${summary.erreurs} erreur${summary.erreurs > 1 ? 's' : ''} ${sym.err}`)
      : paint.muted('0 erreur'),
    typeof summary.conflits === 'number'
      ? summary.conflits > 0
        ? paint.gold(`${sym.dot} ${summary.conflits} alerte${summary.conflits > 1 ? 's' : ''}/conflit${summary.conflits > 1 ? 's' : ''}`)
        : paint.mint(`${sym.dot} Aucun conflit`)
      : paint.cyan(`${summary.total} fichier${summary.total > 1 ? 's' : ''}`),
  ];
  return parts.join(`  ${paint.muted(sym.sep)}  `);
}

/**
 * Affiche l'histogramme en blocs par jour avec le détail des intervenants distincts (SPEC 4).
 */
export function renderHistogram(parJour, { maxWidth = 18 } = {}) {
  const sym = getSymbols();
  const rows = parJour ?? [];
  const maxVal = Math.max(1, ...rows.map((j) => j.nbInterventions ?? 0));

  return rows
    .map((j, idx) => {
      const nb = j.nbInterventions ?? 0;
      const barLen = nb === 0 ? 0 : Math.max(1, Math.round((nb / maxVal) * maxWidth));
      const color = idx % 2 === 0 ? PALETTE.cyan : PALETTE.mint;
      const dayName = `${j.jour.charAt(0).toUpperCase()}${j.jour.slice(1)}`.padEnd(9);
      const bar = barLen > 0
        ? hexColor(color, sym.block.repeat(barLen)) + ' '.repeat(maxWidth - barLen)
        : paint.muted(sym.h.repeat(1) + ' '.repeat(maxWidth - 1));
      const count = bold(String(nb).padStart(2));
      const names = (j.intervenants ?? []).join(', ');
      const intCount = j.nbIntervenants ?? 0;
      const detail = intCount > 0
        ? `${paint.lavender(`${intCount} interv.`)} ${paint.muted(`(${names})`)}`
        : paint.muted('aucun intervenant');
      return `${bold(paint.lavender(dayName))} ${bar}  ${count}  ${paint.muted(sym.sep)} ${detail}`;
    })
    .join('\n');
}

export function renderConflictBadge(regle) {
  const sym = getSymbols();
  switch (regle) {
    case 'DOUBLE_AFFECTATION_INTERVENANT':
      return paint.coral(`${sym.dot} Double affect. interv.`);
    case 'DOUBLE_AFFECTATION_DOMICILE':
      return paint.coral(`${sym.dot} Double affect. domicile`);
    case 'CONFLIT_INTERNE':
      return paint.coral(`${sym.dot} Conflit interne`);
    case 'INCOHERENCE_DOM_INT':
      return paint.gold(`${sym.dot} Incohérence dom → int`);
    case 'INCOHERENCE_INT_DOM':
      return paint.gold(`${sym.dot} Incohérence int → dom`);
    case 'PERSONNE_INTROUVABLE':
      return paint.lavender(`${sym.dot} Planning manquant`);
    default:
      return paint.gold(`${sym.dot} ${regle || 'Conflit'}`);
  }
}

export function renderTable(headers, rows, { colWidths, wordWrap = false } = {}) {
  const ascii = isAsciiMode();
  const chars = ascii
    ? {
      top: '-', 'top-mid': '+', 'top-left': '+', 'top-right': '+',
      bottom: '-', 'bottom-mid': '+', 'bottom-left': '+', 'bottom-right': '+',
      left: '|', 'left-mid': '+', mid: '-', 'mid-mid': '+',
      right: '|', 'right-mid': '+', middle: '|',
    }
    : {
      top: '─', 'top-mid': '┬', 'top-left': '╭', 'top-right': '╮',
      bottom: '─', 'bottom-mid': '┴', 'bottom-left': '╰', 'bottom-right': '╯',
      left: '│', 'left-mid': '├', mid: '─', 'mid-mid': '┼',
      right: '│', 'right-mid': '┤', middle: '│',
    };

  const table = new Table({
    head: headers.map((h) => bold(paint.cyan(h))),
    chars,
    ...(colWidths ? { colWidths } : {}),
    wordWrap,
    style: {
      head: [],
      border: isNoColor() ? [] : ['grey'],
    },
  });

  for (const row of rows) {
    table.push(row);
  }
  return table.toString();
}

export function renderShortcutBar(shortcuts) {
  const sym = getSymbols();
  const formatted = shortcuts.map(
    ([key, label]) => `${bold(paint.cyan(key))} ${paint.muted(label)}`
  );
  return formatted.join(`  ${paint.muted(sym.sep)}  `);
}

export function normalizeSearch(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function filterItems(items, query) {
  const q = normalizeSearch(query).trim();
  if (!q) return items;
  return items.filter((item) => {
    const hay = normalizeSearch(`${item.label} ${item.hint ?? ''}`);
    return hay.includes(q);
  });
}

/**
 * Sélecteur filtrable en temps réel (raw mode stdin).
 * Retourne item.value ou CANCEL si l'utilisateur appuie sur Échap / Ctrl+C.
 */
export async function selectFilterable({
  message,
  items,
  placeholder = 'Tapez pour filtrer...',
  maxVisible = 8,
  breadcrumb = null,
}) {
  if (!items || items.length === 0) return CANCEL;

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    const choice = await p.select({
      message,
      options: items.map((it) => ({ value: it.value, label: it.label, hint: it.hint })),
    });
    return p.isCancel(choice) ? CANCEL : choice;
  }

  return new Promise((resolve) => {
    const sym = getSymbols();
    let query = '';
    let cursor = 0;

    const render = () => {
      const filtered = filterItems(items, query);
      if (cursor >= filtered.length) cursor = Math.max(0, filtered.length - 1);

      clearScreen();
      if (breadcrumb) {
        console.log(renderBreadcrumb(breadcrumb));
        console.log('');
      }
      console.log(bold(paint.cyan(message)));
      console.log('');

      const queryDisplay = query
        ? bold(paint.mint(query)) + paint.cyan('_')
        : paint.muted(placeholder);
      const countText = paint.muted(`(${filtered.length}/${items.length})`);
      console.log(
        renderCard('Recherche', [`${paint.lavender(sym.search)}  ${queryDisplay}  ${countText}`], {
          accent: PALETTE.lavender,
        })
      );
      console.log('');

      if (filtered.length === 0) {
        console.log(`  ${paint.gold(`${sym.warn} Aucun résultat pour « ${query} ».`)}`);
      } else {
        const start = Math.max(0, Math.min(cursor - Math.floor(maxVisible / 2), filtered.length - maxVisible));
        const slice = filtered.slice(start, start + maxVisible);

        if (start > 0) {
          console.log(paint.muted(`  ... ${start} au-dessus`));
        }
        slice.forEach((item, idx) => {
          const realIdx = start + idx;
          const active = realIdx === cursor;
          const prefix = active ? bold(paint.cyan(`${sym.pointer} `)) : '  ';
          const label = active ? bold(paint.mint(item.label)) : item.label;
          const hint = item.hint ? `  ${paint.muted(item.hint)}` : '';
          console.log(`  ${prefix}${label}${hint}`);
        });
        const remaining = filtered.length - (start + slice.length);
        if (remaining > 0) {
          console.log(paint.muted(`  ... ${remaining} en dessous`));
        }
      }

      console.log('');
      console.log(
        renderShortcutBar([
          ['↑↓', 'Choisir'],
          ['a-z', 'Filtrer'],
          ['⌫', 'Effacer'],
          ['⏎', 'Valider'],
          ['Échap', 'Annuler'],
        ])
      );
    };

    const cleanup = () => {
      process.stdin.removeListener('keypress', onKeypress);
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(false);
      }
      process.stdin.pause();
    };

    const onKeypress = (str, key) => {
      if (!key) return;

      if (key.name === 'escape' || (key.ctrl && key.name === 'c')) {
        cleanup();
        resolve(CANCEL);
        return;
      }

      const filtered = filterItems(items, query);

      if (key.name === 'return' || key.name === 'enter') {
        if (filtered.length === 0) return;
        const selected = filtered[cursor];
        cleanup();
        resolve(selected.value);
        return;
      }

      if (key.name === 'up') {
        if (filtered.length > 0) {
          cursor = (cursor - 1 + filtered.length) % filtered.length;
        }
        render();
        return;
      }

      if (key.name === 'down') {
        if (filtered.length > 0) {
          cursor = (cursor + 1) % filtered.length;
        }
        render();
        return;
      }

      if (key.name === 'backspace') {
        query = query.slice(0, -1);
        cursor = 0;
        render();
        return;
      }

      if (str && !key.ctrl && !key.meta && str.length === 1 && str >= ' ') {
        query += str;
        cursor = 0;
        render();
      }
    };

    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKeypress);
    render();
  });
}

export function formatError(err) {
  if (!err) return 'Une erreur est survenue. Revenez au menu principal et réessayez.';
  if (err.code === 'ENOENT') {
    return `${err.message || 'Le fichier ou dossier demandé est introuvable.'} Vérifiez le chemin saisi.`;
  }
  if (err.code === 'EACCES' || err.code === 'EPERM') {
    return 'Accès refusé sur cet emplacement. Choisissez un autre chemin.';
  }
  if (typeof err.message === 'string' && err.message.trim()) {
    return err.message.trim();
  }
  return 'Une erreur est survenue. Revenez au menu principal et réessayez.';
}

const ASCII_PATTERNS = ['#', '=', '+', '*', '@', '%', '&'];
const UNICODE_PATTERNS = ['█', '▓', '▒', '█', '▓', '▒', '█'];
const SHORT_DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function cellDescriptor(cell) {
  if (!cell || cell.type === 'vide' || cell.type === 'missing' || cell.type === 'invalid') {
    return null;
  }
  if (cell.type === 'intervenant') {
    return {
      key: cell.adresse || cell.nom,
      label: `${cell.nom} (${cell.adresse})`,
    };
  }
  return {
    key: `${cell.profession} (${cell.nom})`,
    label: `${cell.profession} (${cell.nom})`,
  };
}

function collectLegend(grille) {
  const map = new Map();
  let idx = 0;
  for (const row of grille ?? []) {
    for (const cell of row ?? []) {
      const desc = cellDescriptor(cell);
      if (!desc || map.has(desc.key)) continue;
      map.set(desc.key, {
        label: desc.label,
        color: PALETTE.grid[idx % PALETTE.grid.length],
        pattern: isAsciiMode()
          ? ASCII_PATTERNS[idx % ASCII_PATTERNS.length]
          : UNICODE_PATTERNS[idx % UNICODE_PATTERNS.length],
      });
      idx += 1;
    }
  }
  return map;
}

/**
 * Construit une vue texte de la grille hebdomadaire (fenêtre glissante sur les 48 créneaux).
 */
export function renderGridFrame(planning, {
  startSlot = 14,
  windowSize = 20,
  slotToTime,
  statusMessage = null,
} = {}) {
  const sym = getSymbols();
  const legend = collectLegend(planning.grille);
  const totalSlots = 48;
  const safeStart = Math.max(0, Math.min(totalSlots - windowSize, startSlot));
  const endSlot = Math.min(totalSlots - 1, safeStart + windowSize - 1);

  const lines = [];
  const subtitle = planning.profession || planning.adresse || '';
  const crumb = ['Accueil', 'Consulter', `${planning.nom}${subtitle ? ` (${subtitle})` : ''}`, planning.periodeLabel];
  lines.push(renderBreadcrumb(crumb));

  const siblings = planning.siblingPeriods ?? [];
  if (siblings.length > 1) {
    const strip = siblings
      .map((per) =>
        per.id === planning.id
          ? bold(paint.mint(`[${per.periodeLabel}]`))
          : paint.muted(per.periodeLabel)
      )
      .join(` ${paint.muted(sym.sep)} `);
    lines.push(`${paint.muted('Périodes :')} ${strip}`);
  }
  lines.push('');

  const sepV = paint.muted(sym.v);
  const hLine = paint.muted(
    `${sym.h.repeat(6)}${isAsciiMode() ? '+' : '┼'}${Array(7).fill(sym.h.repeat(7)).join(isAsciiMode() ? '+' : '┼')}${isAsciiMode() ? '+' : '┤'}`
  );
  const headerCells = SHORT_DAYS.map((d) => bold(paint.cyan(`  ${d}  `))).join(sepV);
  lines.push(`${bold(paint.lavender('Heure '))}${sepV}${headerCells}${sepV}`);
  lines.push(hLine);

  for (let slot = safeStart; slot <= endSlot; slot += 1) {
    const timeStr = slotToTime(slot);
    const isHour = slot % 2 === 0;
    const timeLabel = isHour ? bold(paint.cyan(`${timeStr} `)) : paint.muted(`${timeStr} `);
    const row = planning.grille?.[slot] ?? [];

    const renderedCols = Array.from({ length: 7 }, (_, d) => {
      const desc = cellDescriptor(row[d]);
      if (!desc) return '       ';
      const entry = legend.get(desc.key);
      const bar = entry.pattern.repeat(5);
      return ` ${hexColor(entry.color, bar)} `;
    });

    lines.push(`${timeLabel}${sepV}${renderedCols.join(sepV)}${sepV}`);
  }

  lines.push(hLine);
  lines.push(
    paint.muted(
      `Plage affichée : ${slotToTime(safeStart)} – ${slotToTime(endSlot)}  (${safeStart + 1}–${endSlot + 1} / ${totalSlots} créneaux)`
    )
  );
  lines.push('');

  if (legend.size === 0) {
    lines.push(paint.muted('Aucune intervention programmée sur cette période.'));
  } else {
    const legendLines = [...legend.values()].map((item) => {
      const swatch = hexColor(item.color, item.pattern.repeat(2));
      return `${swatch}  ${item.label}`;
    });
    lines.push(renderCard('Légende', legendLines, { accent: PALETTE.lavender, minWidth: 58 }));
  }

  if (statusMessage) {
    lines.push('');
    lines.push(
      statusMessage.kind === 'ok'
        ? paint.mint(statusMessage.text)
        : paint.coral(statusMessage.text)
    );
  }

  lines.push('');
  const shortcuts = [
    ['↑↓', 'Défiler'],
    ['PgUp/Dn', '±4h'],
    ...(siblings.length > 1 ? [['←→', 'Période']] : []),
    ['g', 'Ouvrir graphique SVG'],
    ['q / Échap', 'Retour'],
  ];
  lines.push(renderShortcutBar(shortcuts));

  return lines.join('\n');
}

/**
 * Visionneuse plein écran interactive pour la grille hebdomadaire 7×48.
 */
export async function runGridViewer({ loadById, initialId, slotToTime, onOpenChart }) {
  let currentId = initialId;
  let planning = loadById(currentId);
  let startSlot = 14; // 07h00 par défaut
  let statusMessage = null;
  let busy = false;

  const computeWindowSize = () => {
    const rows = process.stdout.rows || 38;
    const legendSize = Math.min(8, collectLegend(planning.grille).size);
    return Math.max(10, Math.min(20, rows - 14 - legendSize));
  };

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.log(renderGridFrame(planning, { startSlot, windowSize: 20, slotToTime }));
    return;
  }

  return new Promise((resolve) => {
    const render = () => {
      const windowSize = computeWindowSize();
      startSlot = Math.max(0, Math.min(48 - windowSize, startSlot));
      clearScreen();
      console.log(
        renderGridFrame(planning, {
          startSlot,
          windowSize,
          slotToTime,
          statusMessage,
        })
      );
    };

    const cleanup = () => {
      process.stdin.removeListener('keypress', onKeypress);
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(false);
      }
      process.stdin.pause();
    };

    const onKeypress = async (str, key) => {
      if (!key || busy) return;

      if (key.name === 'escape' || key.name === 'q' || (key.ctrl && key.name === 'c')) {
        cleanup();
        resolve();
        return;
      }

      const windowSize = computeWindowSize();

      if (key.name === 'up') {
        startSlot = Math.max(0, startSlot - 1);
        statusMessage = null;
        render();
        return;
      }
      if (key.name === 'down') {
        startSlot = Math.min(48 - windowSize, startSlot + 1);
        statusMessage = null;
        render();
        return;
      }
      if (key.name === 'pageup') {
        startSlot = Math.max(0, startSlot - 8);
        statusMessage = null;
        render();
        return;
      }
      if (key.name === 'pagedown') {
        startSlot = Math.min(48 - windowSize, startSlot + 8);
        statusMessage = null;
        render();
        return;
      }
      if (key.name === 'home') {
        startSlot = 0;
        statusMessage = null;
        render();
        return;
      }
      if (key.name === 'end') {
        startSlot = 48 - windowSize;
        statusMessage = null;
        render();
        return;
      }

      if (key.name === 'left' || key.name === 'right') {
        const siblings = planning.siblingPeriods ?? [];
        if (siblings.length > 1) {
          const idx = siblings.findIndex((s) => s.id === currentId);
          const nextIdx = key.name === 'right'
            ? (idx + 1) % siblings.length
            : (idx - 1 + siblings.length) % siblings.length;
          currentId = siblings[nextIdx].id;
          planning = loadById(currentId);
          statusMessage = null;
          render();
        }
        return;
      }

      if (str && str.toLowerCase() === 'g' && onOpenChart) {
        busy = true;
        statusMessage = { kind: 'ok', text: 'Génération du graphique SVG en cours...' };
        render();
        try {
          const res = await onOpenChart(currentId);
          statusMessage = {
            kind: 'ok',
            text: `Graphique généré et ouvert : ${res.outPath}`,
          };
        } catch (err) {
          statusMessage = {
            kind: 'err',
            text: formatError(err),
          };
        } finally {
          busy = false;
          render();
        }
      }
    };

    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKeypress);
    render();
  });
}
