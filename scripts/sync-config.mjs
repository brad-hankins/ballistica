#!/usr/bin/env node
/**
 * Zero-dependency hierarchical config & token sync script for monkeyminds projects.
 *
 * Reads:
 *   config/app.json, config/tokens.json, config/legal.json,
 *   config/copy.json, config/pricing.json (optional), config/features.json (optional),
 *   legal/privacy.md (optional), legal/terms.md (optional)
 *
 * Certainty metadata (_meta):
 *   Each config/*.json may include a sidecar `_meta` map whose values are either a
 *   status string or `{ status, note?, by?, date?, why? }`. Allowed statuses:
 *     locked | confident | tentative | brainstorm | modular
 *   Provenance: `by` is `brad` | `agent`, `date` is YYYY-MM-DD. Only Brad may set
 *   `locked`; `--status` flags any lock not set `by: "brad"` as UNCONFIRMED.
 *   Provenance fields stay internal (stripped from client CONFIG_META).
 *   `_meta` is stripped from runtime configs, exported separately as CONFIG_META,
 *   and inspectable anytime via `node scripts/sync-config.mjs --status`.
 *
 * Writes:
 *   app/src/generated/config.ts         (when app/ exists or --all)
 *   landing/generated/tokens.css        (when landing/ exists or --all)
 *   landing/generated/site-config.js    (when landing/ exists or --all)
 *   landing/privacy.html & terms.html   (when landing/ + legal/*.md exist or --all)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const FORCE_ALL = process.argv.includes('--all');
const SHOW_STATUS = process.argv.includes('--status');

const VALID_STATUSES = ['brainstorm', 'tentative', 'confident', 'locked', 'modular'];
const VALID_DECIDERS = ['brad', 'agent'];

/**
 * Dynamic ergonomic defaults derived from (surface × audience).
 * Any explicit key in `config/tokens.json -> surfaces.<surface>` overrides these defaults.
 */
const ERGONOMIC_PRESETS = {
  mobile: {
    kids:    { 'hitTarget.min': '56px', 'button.height': '56px', 'button.heightCompact': '48px', 'fontSize.base': '18px', gutter: '20px' },
    family:  { 'hitTarget.min': '52px', 'button.height': '52px', 'button.heightCompact': '44px', 'fontSize.base': '17px', gutter: '18px' },
    seniors: { 'hitTarget.min': '56px', 'button.height': '56px', 'button.heightCompact': '48px', 'fontSize.base': '18px', gutter: '20px' },
    general: { 'hitTarget.min': '44px', 'button.height': '48px', 'button.heightCompact': '40px', 'fontSize.base': '16px', gutter: '16px' },
    pro:     { 'hitTarget.min': '44px', 'button.height': '44px', 'button.heightCompact': '36px', 'fontSize.base': '15px', gutter: '14px' },
  },
  tablet: {
    kids:    { 'hitTarget.min': '60px', 'button.height': '60px', 'button.heightCompact': '52px', 'fontSize.base': '19px', gutter: '28px' },
    family:  { 'hitTarget.min': '52px', 'button.height': '52px', 'button.heightCompact': '44px', 'fontSize.base': '17px', gutter: '24px' },
    seniors: { 'hitTarget.min': '56px', 'button.height': '56px', 'button.heightCompact': '48px', 'fontSize.base': '19px', gutter: '28px' },
    general: { 'hitTarget.min': '44px', 'button.height': '48px', 'button.heightCompact': '40px', 'fontSize.base': '16px', gutter: '24px' },
    pro:     { 'hitTarget.min': '40px', 'button.height': '42px', 'button.heightCompact': '36px', 'fontSize.base': '15px', gutter: '20px' },
  },
  web: {
    kids:    { 'hitTarget.min': '52px', 'button.height': '52px', 'button.heightCompact': '44px', 'fontSize.base': '18px', gutter: '24px' },
    family:  { 'hitTarget.min': '44px', 'button.height': '46px', 'button.heightCompact': '38px', 'fontSize.base': '16px', gutter: '24px' },
    seniors: { 'hitTarget.min': '48px', 'button.height': '50px', 'button.heightCompact': '44px', 'fontSize.base': '18px', gutter: '24px' },
    general: { 'hitTarget.min': '36px', 'button.height': '42px', 'button.heightCompact': '34px', 'fontSize.base': '16px', gutter: '24px' },
    pro:     { 'hitTarget.min': '32px', 'button.height': '36px', 'button.heightCompact': '30px', 'fontSize.base': '14px', gutter: '16px' },
  },
  desktop: {
    kids:    { 'hitTarget.min': '52px', 'button.height': '52px', 'button.heightCompact': '44px', 'fontSize.base': '18px', gutter: '24px' },
    family:  { 'hitTarget.min': '44px', 'button.height': '44px', 'button.heightCompact': '36px', 'fontSize.base': '16px', gutter: '24px' },
    seniors: { 'hitTarget.min': '48px', 'button.height': '48px', 'button.heightCompact': '42px', 'fontSize.base': '18px', gutter: '24px' },
    general: { 'hitTarget.min': '36px', 'button.height': '40px', 'button.heightCompact': '32px', 'fontSize.base': '15px', gutter: '20px' },
    pro:     { 'hitTarget.min': '28px', 'button.height': '32px', 'button.heightCompact': '26px', 'fontSize.base': '13px', gutter: '14px' },
  },
  watch: {
    kids:    { 'hitTarget.min': '44px', 'button.height': '44px', 'button.heightCompact': '38px', 'fontSize.base': '15px', gutter: '8px' },
    family:  { 'hitTarget.min': '42px', 'button.height': '42px', 'button.heightCompact': '36px', 'fontSize.base': '14px', gutter: '8px' },
    seniors: { 'hitTarget.min': '44px', 'button.height': '44px', 'button.heightCompact': '38px', 'fontSize.base': '15px', gutter: '8px' },
    general: { 'hitTarget.min': '38px', 'button.height': '40px', 'button.heightCompact': '34px', 'fontSize.base': '14px', gutter: '8px' },
    pro:     { 'hitTarget.min': '36px', 'button.height': '38px', 'button.heightCompact': '32px', 'fontSize.base': '13px', gutter: '6px' },
  },
  tv: {
    kids:    { 'hitTarget.min': '64px', 'button.height': '64px', 'button.heightCompact': '56px', 'fontSize.base': '24px', gutter: '48px' },
    family:  { 'hitTarget.min': '56px', 'button.height': '56px', 'button.heightCompact': '48px', 'fontSize.base': '22px', gutter: '48px' },
    seniors: { 'hitTarget.min': '64px', 'button.height': '64px', 'button.heightCompact': '56px', 'fontSize.base': '24px', gutter: '48px' },
    general: { 'hitTarget.min': '52px', 'button.height': '52px', 'button.heightCompact': '44px', 'fontSize.base': '20px', gutter: '40px' },
    pro:     { 'hitTarget.min': '48px', 'button.height': '48px', 'button.heightCompact': '40px', 'fontSize.base': '18px', gutter: '36px' },
  },
  ar: {
    kids:    { 'hitTarget.min': '64px', 'button.height': '64px', 'button.heightCompact': '54px', 'fontSize.base': '20px', gutter: '28px' },
    family:  { 'hitTarget.min': '60px', 'button.height': '60px', 'button.heightCompact': '50px', 'fontSize.base': '18px', gutter: '24px' },
    seniors: { 'hitTarget.min': '64px', 'button.height': '64px', 'button.heightCompact': '54px', 'fontSize.base': '20px', gutter: '28px' },
    general: { 'hitTarget.min': '60px', 'button.height': '56px', 'button.heightCompact': '48px', 'fontSize.base': '18px', gutter: '24px' },
    pro:     { 'hitTarget.min': '52px', 'button.height': '48px', 'button.heightCompact': '44px', 'fontSize.base': '16px', gutter: '20px' },
  },
};

function readConfigWithMeta(relPath, namespace, required = true) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    if (required) throw new Error(`Missing required config file: ${relPath}`);
    return { data: {}, meta: {} };
  }
  const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
  const rawMeta = raw._meta || {};
  const data = { ...raw };
  delete data._meta;

  const meta = {};
  for (const [key, entry] of Object.entries(rawMeta)) {
    const normalized =
      typeof entry === 'string'
        ? { status: entry }
        : {
            status: entry.status,
            ...(entry.note ? { note: entry.note } : {}),
            ...(entry.by ? { by: entry.by } : {}),
            ...(entry.date ? { date: entry.date } : {}),
            ...(entry.why ? { why: entry.why } : {}),
          };
    if (!VALID_STATUSES.includes(normalized.status)) {
      throw new Error(
        `Invalid certainty status "${normalized.status}" for ${namespace}.${key} in ${relPath}. Allowed: ${VALID_STATUSES.join(', ')}`,
      );
    }
    if (normalized.by && !VALID_DECIDERS.includes(normalized.by)) {
      throw new Error(
        `Invalid decider "${normalized.by}" for ${namespace}.${key} in ${relPath}. Allowed: ${VALID_DECIDERS.join(', ')}`,
      );
    }
    meta[`${namespace}.${key}`] = normalized;
  }

  return { data, meta };
}

function readText(relPath) {
  const full = path.join(ROOT, relPath);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
}

function getByPath(obj, dotPath) {
  return dotPath.split('.').reduce((acc, key) => (acc != null ? acc[key] : undefined), obj);
}

function interpolate(str, ctx) {
  if (typeof str !== 'string') return str;
  return str.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key) => {
    const val = getByPath(ctx, key);
    return val !== undefined && val !== null ? String(val) : match;
  });
}

function deepInterpolate(value, ctx) {
  if (typeof value === 'string') return interpolate(value, ctx);
  if (Array.isArray(value)) return value.map((v) => deepInterpolate(v, ctx));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepInterpolate(v, ctx);
    }
    return out;
  }
  return value;
}

function resolveSemanticValue(val, primitives) {
  if (typeof val !== 'string') return val;
  return val.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (match, ref) => {
    const resolved = getByPath(primitives, ref);
    return resolved !== undefined ? String(resolved) : match;
  });
}

function resolveTokens(tokens, app) {
  const resolvedSemantics = {};
  for (const [mode, map] of Object.entries(tokens.semantics || {})) {
    resolvedSemantics[mode] = {};
    for (const [key, rawVal] of Object.entries(map)) {
      resolvedSemantics[mode][key] = resolveSemanticValue(rawVal, tokens.primitives || {});
    }
  }

  const audience = app?.audience || 'general';
  const declaredSurfaces = app?.surfaces?.targets || [];
  const allSurfaces = new Set([
    ...declaredSurfaces,
    ...Object.keys(tokens.surfaces || {}),
  ]);

  const resolvedSurfaces = {};
  for (const surface of allSurfaces) {
    const dynamicDefaults = ERGONOMIC_PRESETS[surface]?.[audience] || ERGONOMIC_PRESETS[surface]?.general || {};
    const explicitOverrides = tokens.surfaces?.[surface] || {};
    const merged = { ...dynamicDefaults, ...explicitOverrides };
    resolvedSurfaces[surface] = {};
    for (const [key, rawVal] of Object.entries(merged)) {
      resolvedSurfaces[surface][key] = resolveSemanticValue(rawVal, tokens.primitives || {});
    }
  }

  return {
    primitives: tokens.primitives || {},
    semantics: resolvedSemantics,
    surfaces: resolvedSurfaces,
  };
}

function toCssVarName(prefix, key) {
  return `--${prefix}-${key.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}`;
}

function generateTokensCss(resolvedTokens) {
  const lines = [
    '/* AUTO-GENERATED by scripts/sync-config.mjs — DO NOT EDIT DIRECTLY */',
    ':root {',
  ];

  for (const [group, entries] of Object.entries(resolvedTokens.primitives)) {
    for (const [k, v] of Object.entries(entries)) {
      lines.push(`  ${toCssVarName(group, k)}: ${v};`);
    }
  }

  const light = resolvedTokens.semantics.light || {};
  for (const [k, v] of Object.entries(light)) {
    lines.push(`  ${toCssVarName('semantic', k)}: ${v};`);
  }
  lines.push('}');

  for (const [mode, map] of Object.entries(resolvedTokens.semantics)) {
    if (mode === 'light') continue;
    lines.push('');
    lines.push(`[data-theme="${mode}"] {`);
    for (const [k, v] of Object.entries(map)) {
      lines.push(`  ${toCssVarName('semantic', k)}: ${v};`);
    }
    lines.push('}');
  }

  for (const [surface, map] of Object.entries(resolvedTokens.surfaces || {})) {
    lines.push('');
    lines.push(`[data-surface="${surface}"] {`);
    for (const [k, v] of Object.entries(map)) {
      lines.push(`  ${toCssVarName('surface', k)}: ${v};`);
    }
    lines.push('}');
  }

  lines.push('');
  return lines.join('\n');
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function markdownToSimpleHtml(md) {
  const lines = md.split(/\r?\n/);
  const out = [];
  let inList = false;

  const formatInline = (s) =>
    escapeHtml(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      continue;
    }
    if (line.startsWith('# ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h1>${formatInline(line.slice(2))}</h1>`);
    } else if (line.startsWith('## ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h2>${formatInline(line.slice(3))}</h2>`);
    } else if (line.startsWith('- ')) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${formatInline(line.slice(2))}</li>`);
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<p>${formatInline(line)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  return out.join('\n      ');
}

function wrapLegalHtml({ title, bodyHtml, app }) {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)} — ${escapeHtml(app.name)}</title>
    <link rel="stylesheet" href="generated/tokens.css" />
    <style>
      body {
        margin: 0;
        padding: 48px 20px;
        background: var(--semantic-surface-primary);
        color: var(--semantic-text-primary);
        font-family: var(--font-body);
        line-height: 1.65;
      }
      main { max-width: 720px; margin: 0 auto; }
      h1, h2 { font-family: var(--font-heading); line-height: 1.25; }
      h1 { margin-bottom: 12px; }
      h2 { margin-top: 28px; }
      p, li { color: var(--semantic-text-primary); }
      footer {
        margin-top: 48px;
        padding-top: 20px;
        border-top: 1px solid var(--semantic-border-subtle);
        font-size: 14px;
        color: var(--semantic-text-muted);
      }
      a { color: var(--semantic-action-primary); }
    </style>
  </head>
  <body>
    <main>
      ${bodyHtml}
      <footer>
        <a href="${escapeHtml(app.studio.url)}">${escapeHtml(app.studio.badgeText)}</a>
      </footer>
    </main>
  </body>
</html>
`;
}

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function printCertaintyReport(allMeta) {
  const grouped = Object.fromEntries(VALID_STATUSES.map((s) => [s, []]));
  for (const [key, entry] of Object.entries(allMeta)) {
    grouped[entry.status].push({ key, note: entry.note, by: entry.by, date: entry.date });
  }
  const fmt = (item) =>
    `  - ${item.key}${item.note ? ` — ${item.note}` : ''}${item.by ? ` (by ${item.by}${item.date ? ` ${item.date}` : ''})` : ''}`;

  console.log('\nVariable Certainty Status');
  console.log('=========================');
  for (const status of VALID_STATUSES) {
    const items = grouped[status];
    console.log(`\n[${status.toUpperCase()}] (${items.length})`);
    if (!items.length) {
      console.log('  (none)');
      continue;
    }
    for (const item of items) {
      console.log(fmt(item));
    }
  }

  const unconfirmed = grouped.locked.filter((i) => i.by !== 'brad');
  const missing = Object.entries(allMeta).filter(([, e]) => !e.by).length;
  console.log(`\n[UNCONFIRMED LOCKS] (${unconfirmed.length}) — locked without by: "brad"; only Brad may lock`);
  for (const item of unconfirmed) console.log(fmt(item));
  console.log(`\n[MISSING PROVENANCE] (${missing}) — entries without a \`by\` field`);
  console.log('');
}

function main() {
  const appRes = readConfigWithMeta('config/app.json', 'app', true);
  const tokensRes = readConfigWithMeta('config/tokens.json', 'tokens', true);
  const legalRes = readConfigWithMeta('config/legal.json', 'legal', true);
  const copyRes = readConfigWithMeta('config/copy.json', 'copy', false);
  const pricingRes = readConfigWithMeta('config/pricing.json', 'pricing', false);
  const featuresRes = readConfigWithMeta('config/features.json', 'features', false);
  const opsRes = readConfigWithMeta('config/ops-agents.json', 'ops', false);

  const app = appRes.data;
  const legal = legalRes.data;
  const pricing = pricingRes.data;
  const features = featuresRes.data;
  const internalClientMeta = {
    ...appRes.meta,
    ...tokensRes.meta,
    ...legalRes.meta,
    ...copyRes.meta,
    ...pricingRes.meta,
    ...featuresRes.meta,
  };
  const allMeta = {
    ...internalClientMeta,
    ...opsRes.meta,
  };
  // Client bundles get status + note only (provenance stays internal).
  const clientMeta = Object.fromEntries(
    Object.entries(internalClientMeta).map(([k, e]) => [k, { status: e.status, ...(e.note ? { note: e.note } : {}) }]),
  );

  if (SHOW_STATUS) {
    printCertaintyReport(allMeta);
    return;
  }

  const ctx = { app, legal, pricing, features };
  const copy = deepInterpolate(copyRes.data, ctx);
  const tokens = resolveTokens(tokensRes.data, app);

  const privacyRaw = readText('legal/privacy.md');
  const termsRaw = readText('legal/terms.md');
  const privacyMarkdown = privacyRaw ? interpolate(privacyRaw, ctx) : '';
  const termsMarkdown = termsRaw ? interpolate(termsRaw, ctx) : '';

  const written = [];

  // Detect TS app target: app/src/ (nested app layout) vs root src/ (Expo Router / single-package layout)
  const appSrcBase =
    fs.existsSync(path.join(ROOT, 'app/src')) || (FORCE_ALL && !fs.existsSync(path.join(ROOT, 'src')))
      ? 'app/src'
      : fs.existsSync(path.join(ROOT, 'src'))
        ? 'src'
        : null;

  if (appSrcBase) {
    const tsOut = path.join(ROOT, `${appSrcBase}/generated/config.ts`);
    ensureDir(tsOut);
    const tsContent = [
      '// AUTO-GENERATED by scripts/sync-config.mjs — DO NOT EDIT DIRECTLY',
      `export type CertaintyStatus = 'brainstorm' | 'tentative' | 'confident' | 'locked' | 'modular';`,
      `export interface VariableMeta { status: CertaintyStatus; note?: string; }`,
      `export const APP_CONFIG = ${JSON.stringify(app, null, 2)} as const;`,
      `export const DESIGN_TOKENS = ${JSON.stringify(tokens, null, 2)} as const;`,
      `export const LEGAL_CONFIG = ${JSON.stringify(legal, null, 2)} as const;`,
      `export const COPY_CONFIG = ${JSON.stringify(copy, null, 2)} as const;`,
      `export const PRICING_CONFIG = ${JSON.stringify(pricing, null, 2)} as const;`,
      `export const FEATURE_FLAGS = ${JSON.stringify(features, null, 2)} as const;`,
      `export const CONFIG_META: Record<string, VariableMeta> = ${JSON.stringify(clientMeta, null, 2)};`,
      `export const PRIVACY_POLICY_MD = ${JSON.stringify(privacyMarkdown)};`,
      `export const TERMS_AND_CONDITIONS_MD = ${JSON.stringify(termsMarkdown)};`,
      '',
    ].join('\n\n');
    fs.writeFileSync(tsOut, tsContent, 'utf8');
    written.push(`${appSrcBase}/generated/config.ts`);

    // Only sync React Native / Expo components when the app actually uses react-native or expo.
    const pkgCandidates = [
      path.join(ROOT, 'app/package.json'),
      path.join(ROOT, 'package.json'),
    ];
    const usesReactNative = pkgCandidates.some((pkgPath) => {
      if (!fs.existsSync(pkgPath)) return false;
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        return Boolean(deps['react-native'] || deps.expo);
      } catch {
        return false;
      }
    });

    if (usesReactNative) {
      // Auto-sync global DevDevicePreview from studio shared/ if present
      const sharedPreviewSrc = path.resolve(ROOT, '..', 'shared/dev-device-preview/DevDevicePreview.tsx');
      if (fs.existsSync(sharedPreviewSrc)) {
        const previewOut = path.join(ROOT, `${appSrcBase}/generated/DevDevicePreview.tsx`);
        ensureDir(previewOut);
        const banner = '// AUTO-SYNCED from monkeyminds/shared/dev-device-preview/DevDevicePreview.tsx — DO NOT EDIT DIRECTLY\n';
        fs.writeFileSync(previewOut, banner + fs.readFileSync(sharedPreviewSrc, 'utf8'), 'utf8');
        written.push(`${appSrcBase}/generated/DevDevicePreview.tsx`);
      }

      // Auto-sync global Brad UX UI primitives from studio shared/ui-primitives/ if present
      const sharedUiDir = path.resolve(ROOT, '..', 'shared/ui-primitives');
      if (fs.existsSync(sharedUiDir)) {
        const uiFiles = ['SlideUpTray.tsx', 'StudioButton.tsx', 'ConfirmModal.tsx'];
        for (const file of uiFiles) {
          const srcFile = path.join(sharedUiDir, file);
          if (!fs.existsSync(srcFile)) continue;
          const outFile = path.join(ROOT, `${appSrcBase}/generated/${file}`);
          ensureDir(outFile);
          const banner = `// AUTO-SYNCED from monkeyminds/shared/ui-primitives/${file} — DO NOT EDIT DIRECTLY\n`;
          fs.writeFileSync(outFile, banner + fs.readFileSync(srcFile, 'utf8'), 'utf8');
          written.push(`${appSrcBase}/generated/${file}`);
        }
      }
    }
  }

  // Detect static web/marketing target: landing/ (standard) or legacy site/ / website/
  const webDir = fs.existsSync(path.join(ROOT, 'landing'))
    ? 'landing'
    : fs.existsSync(path.join(ROOT, 'site'))
      ? 'site'
      : fs.existsSync(path.join(ROOT, 'website'))
        ? 'website'
        : FORCE_ALL
          ? 'landing'
          : null;

  if (webDir) {
    const cssOut = path.join(ROOT, `${webDir}/generated/tokens.css`);
    ensureDir(cssOut);
    fs.writeFileSync(cssOut, generateTokensCss(tokens), 'utf8');
    written.push(`${webDir}/generated/tokens.css`);

    const jsOut = path.join(ROOT, `${webDir}/generated/site-config.js`);
    ensureDir(jsOut);
    fs.writeFileSync(
      jsOut,
      `// AUTO-GENERATED by scripts/sync-config.mjs — DO NOT EDIT DIRECTLY\nwindow.APP_CONFIG = ${JSON.stringify({ app, legal, copy, pricing, features }, null, 2)};\n`,
      'utf8',
    );
    written.push(`${webDir}/generated/site-config.js`);

    if (privacyMarkdown) {
      const privOut = path.join(ROOT, `${webDir}/privacy.html`);
      fs.writeFileSync(
        privOut,
        wrapLegalHtml({ title: 'Privacy Policy', bodyHtml: markdownToSimpleHtml(privacyMarkdown), app }),
        'utf8',
      );
      written.push(`${webDir}/privacy.html`);
    }

    if (termsMarkdown) {
      const termsOut = path.join(ROOT, `${webDir}/terms.html`);
      fs.writeFileSync(
        termsOut,
        wrapLegalHtml({ title: 'Terms & Conditions', bodyHtml: markdownToSimpleHtml(termsMarkdown), app }),
        'utf8',
      );
      written.push(`${webDir}/terms.html`);
    }
  }

  // 3. Emit internal ops playbook from ops/INTERNAL_OPS_AGENTS.template.md (never bundled into client app/ or landing/)
  const opsTemplate = readText('ops/INTERNAL_OPS_AGENTS.template.md');
  if (opsTemplate && Object.keys(opsRes.data).length) {
    const opsInterpolated = deepInterpolate(opsRes.data, ctx);
    const fmtList = (arr, fallback = '(none)') =>
      Array.isArray(arr) && arr.length ? arr.join(', ') : fallback;
    const opsCtx = {
      ...ctx,
      ops: {
        ...opsInterpolated,
        enabledAgentsList: fmtList(opsInterpolated.enabledAgents),
        jarvis: {
          ...(opsInterpolated.jarvis || {}),
          verifyCommandsList: fmtList(opsInterpolated.jarvis?.verifyCommands),
          releaseChannelsList: fmtList(opsInterpolated.jarvis?.releaseChannels),
        },
        don: {
          ...(opsInterpolated.don || {}),
          targetPersonasList: fmtList(opsInterpolated.don?.targetPersonas),
          primaryChannelsList: fmtList(opsInterpolated.don?.primaryChannels),
          secondaryChannelsList: fmtList(opsInterpolated.don?.secondaryChannels),
        },
        gordon: {
          ...(opsInterpolated.gordon || {}),
          sheetUrlDisplay: opsInterpolated.gordon?.sheetUrl || '(not yet created)',
          milestoneCapAlertsList: fmtList(opsInterpolated.gordon?.milestoneCapAlerts),
        },
        alfred: {
          ...(opsInterpolated.alfred || {}),
          lifecycleTriggersList: fmtList(opsInterpolated.alfred?.lifecycleTriggers),
        },
        saul: {
          ...(opsInterpolated.saul || {}),
          complianceScopesList: fmtList(opsInterpolated.saul?.complianceScopes),
          trademarkWatchTermsList: fmtList(opsInterpolated.saul?.trademarkWatchTerms),
          legalDocsList: fmtList(opsInterpolated.saul?.legalDocs),
        },
      },
    };
    const opsOut = path.join(ROOT, 'ops/INTERNAL_OPS_AGENTS.md');
    ensureDir(opsOut);
    fs.writeFileSync(opsOut, interpolate(opsTemplate, opsCtx), 'utf8');
    written.push('ops/INTERNAL_OPS_AGENTS.md');
  }

  console.log(
    written.length
      ? `Synced config -> ${written.join(', ')}`
      : 'No app/ or landing/ folder found (run with --all to generate both).',
  );
}

main();
