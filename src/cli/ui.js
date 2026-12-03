import gradient from 'gradient-string';
import pc from 'picocolors';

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
  '  █████╗ ██████╗  ██████╗ ███╗   ███╗',
  ' ██╔══██╗██╔══██╗██╔═══██╗████╗ ████║',
  ' ███████║██║  ██║██║   ██║██╔████╔██║',
  ' ██╔══██║██║  ██║██║   ██║██║╚██╔╝██║',
  ' ╚═╝  ╚═╝╚═════╝  ╚═════╝ ╚═╝     ╚═╝',
];

const LOGO_ASCII = [
  '   ___   ____   ___  __  __',
  '  / _ | / __ \\ / _ \\/  |/  /',
  ' / __ |/ /_/ // // / /|_/ / ',
  '/_/ |_/_____/ \\___/_/  /_/  ',
];

export function renderBanner() {
  const logoLines = isAsciiMode() ? LOGO_ASCII : LOGO_UNICODE;
  const aurora = gradient([PALETTE.mint, PALETTE.cyan, PALETTE.indigo]);
  const renderedLogo = logoLines.map((line) =>
    isNoColor() ? line : aurora(line)
  );

  const meta = [
    bold(paint.cyan('Association Adom — Tiloint')),
    paint.muted('Gestion des plannings de maintien à domicile'),
  ];

  const width = Math.max(...logoLines.map((l) => l.length));
  const merged = renderedLogo.map((line, i) => {
    const pad = ' '.repeat(Math.max(0, width - logoLines[i].length) + 4);
    return `${line}${meta[i] ? pad + meta[i] : ''}`;
  });

  return merged.join('\n');
}

export function renderBreadcrumb(segments) {
  const sym = getSymbols();
  const styled = segments.map((seg, i) =>
    i === segments.length - 1 ? bold(paint.cyan(seg)) : paint.lavender(seg)
  );
  const sep = ` ${paint.muted(sym.crumb)} `;
  return styled.join(sep);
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

export function renderShortcutBar(shortcuts) {
  const sym = getSymbols();
  const formatted = shortcuts.map(
    ([key, label]) => `${bold(paint.cyan(key))} ${paint.muted(label)}`
  );
  return formatted.join(`  ${paint.muted(sym.sep)}  `);
}

export function formatError(err) {
  if (err && typeof err.message === 'string' && err.message.trim()) {
    return err.message.trim();
  }
  return 'Une erreur est survenue. Revenez au menu principal et réessayez.';
}
