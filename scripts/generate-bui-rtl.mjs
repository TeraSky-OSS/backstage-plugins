#!/usr/bin/env node
/**
 * Generates packages/app/src/modules/i18n/bui-rtl.css: right-to-left
 * overrides for Backstage UI (@backstage/ui), whose component CSS uses
 * physical properties (margin-right, left, text-align: left, ...) and has
 * no RTL support.
 *
 * Every BUI rule with direction-dependent declarations gets a mirrored copy
 * under `[dir='rtl']` (flipped with rtl-css-js). Declarations that only exist
 * on one side are reset on the other, using the rule's own shorthand when it
 * has one. The overrides are unlayered, so they win over BUI's `@layer`ed
 * styles.
 *
 * Run after upgrading @backstage/ui: `yarn bui:rtl`.
 */
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'packages/app/package.json'));
const postcss = require('postcss');
const rtlModule = require('rtl-css-js');
const rtl = rtlModule.default ?? rtlModule;

const buiPackage = require.resolve('@backstage/ui/package.json');
const buiVersion = JSON.parse(readFileSync(buiPackage, 'utf8')).version;
const componentsDir = join(dirname(buiPackage), 'dist/components');
const outFile = join(root, 'packages/app/src/modules/i18n/bui-rtl.css');

const camel = prop => prop.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = prop => prop.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);

/** Box sides of a 1-4 value shorthand, as [top, right, bottom, left]. */
function sides(value) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of value.trim()) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (current) parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  if (parts.length === 0 || parts.length > 4) return undefined;
  const [t, r = t, b = t, l = r] = parts;
  return [t, r, b, l];
}

const opposite = prop =>
  prop.replace(
    /Left|Right|left|right/,
    m => ({ Left: 'Right', Right: 'Left', left: 'right', right: 'left' }[m]),
  );

/** Value a rule's declarations give one physical side (or undefined). */
function sideValue(decls, prop) {
  if (prop in decls) return decls[prop];
  const side = prop.match(/^(margin|padding)(Left|Right)$/);
  if (side && decls[side[1]]) {
    const box = sides(decls[side[1]]);
    if (box) return side[2] === 'Left' ? box[3] : box[1];
  }
  return undefined;
}

/** Simple selectors of a compound selector, e.g. `.a[data-x='1']`. */
const simples = compound =>
  compound.match(/\.[\w-]+|\[[^\]]+\]|:[\w-]+(\([^)]*\))?|^[\w-]+/g) ?? [];

/** True when every element `base` matches is also matched by `target`. */
function covers(base, target) {
  const b = base.split(/\s+/).filter(c => c !== '>');
  const t = target.split(/\s+/).filter(c => c !== '>');
  const within = (outer, inner) =>
    simples(inner).every(s => simples(outer).includes(s));
  if (!within(t[t.length - 1], b[b.length - 1])) return false;
  let i = t.length - 2;
  for (let j = b.length - 2; j >= 0; j--) {
    while (i >= 0 && !within(t[i], b[j])) i--;
    if (i < 0) return false;
    i--;
  }
  return true;
}

/** Specificity as one comparable number (classes/attributes, then types). */
const specificity = selector =>
  selector
    .split(/\s+/)
    .flatMap(simples)
    .reduce((n, simple) => n + (/^[.[:]/.test(simple) ? 1000 : 1), 0);

/**
 * Value for a physical side property that the mirrored rule no longer sets.
 * In RTL that side shows what the opposite side shows in LTR: take it from
 * the rule's own shorthand, else from the BUI rule that wins for the same
 * element in LTR (e.g. the base input padding), else the CSS default.
 */
function resetValue(prop, original, selector, chain, rules, self) {
  const own = sideValue(original, opposite(prop));
  if (own !== undefined && /^(margin|padding)/.test(prop)) {
    return sideValue(rtl(original), prop) ?? own;
  }
  let best;
  for (const [index, rule] of rules.entries()) {
    if (rule === self) continue;
    if (rule.chain.length && rule.chain.join() !== chain.join()) continue;
    const value = sideValue(rule.decls, opposite(prop));
    if (value === undefined) continue;
    for (const base of rule.selectors) {
      if (!covers(base, selector)) continue;
      const rank = specificity(base) * 10000 + index;
      if (!best || rank > best.rank) best = { rank, value };
    }
  }
  if (best) return best.value;
  if (prop === 'left' || prop === 'right') return 'auto';
  return 'initial';
}

/** The chain of @media / @supports / @container wrappers above a rule. */
function wrappers(node) {
  const chain = [];
  for (let p = node.parent; p && p.type !== 'root'; p = p.parent) {
    if (p.type === 'atrule') {
      if (/^(-\w+-)?keyframes$/.test(p.name)) return undefined;
      if (['media', 'supports', 'container'].includes(p.name)) {
        chain.unshift(`@${p.name} ${p.params}`);
      }
    }
  }
  return chain;
}

/** Splits a selector list on top-level commas. */
function splitSelectors(list) {
  const out = [];
  let depth = 0;
  let current = '';
  for (const ch of list) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/** Full selectors of a (possibly nested) rule, with `&` resolved. */
function resolveSelectors(rule) {
  const own = splitSelectors(rule.selector);
  let parent = rule.parent;
  while (parent && parent.type !== 'rule' && parent.type !== 'root') {
    parent = parent.parent;
  }
  if (!parent || parent.type !== 'rule') return own;
  const parents = resolveSelectors(parent);
  const base = parents.length === 1 ? parents[0] : `:is(${parents.join(', ')})`;
  return own.map(sel =>
    sel.includes('&') ? sel.replace(/&/g, base) : `${base} ${sel}`,
  );
}

/** Properties whose meaning depends on the text direction. */
const DIRECTIONAL_PROPS = new Set([
  'padding',
  'margin',
  'inset',
  'borderWidth',
  'borderColor',
  'borderStyle',
  'borderRadius',
  'transform',
  'translate',
  'boxShadow',
  'textShadow',
  'float',
  'clear',
  'textAlign',
  'justifyContent',
  'justifySelf',
  'justifyItems',
  'backgroundPosition',
  'backgroundPositionX',
  'cursor',
]);

const isDirectional = (prop, value) =>
  /left|right/i.test(prop) ||
  DIRECTIONAL_PROPS.has(prop) ||
  (prop !== 'transition' && /\b(left|right)\b/.test(value));

/** Every plain rule of a stylesheet, with resolved selectors and wrappers. */
function collectRules(root) {
  const rules = [];
  root.walkRules(rule => {
    const chain = wrappers(rule);
    if (!chain) return;
    const decls = {};
    for (const n of rule.nodes) {
      if (n.type === 'decl' && !n.prop.startsWith('--')) {
        decls[camel(n.prop)] = n.value;
      }
    }
    rules.push({ node: rule, selectors: resolveSelectors(rule), chain, decls });
  });
  return rules;
}

/** Physical side a logical inline property lands on in right-to-left. */
const RTL_PHYSICAL = {
  paddingInlineStart: 'paddingRight',
  paddingInlineEnd: 'paddingLeft',
  marginInlineStart: 'marginRight',
  marginInlineEnd: 'marginLeft',
  insetInlineStart: 'right',
  insetInlineEnd: 'left',
};

/** Wraps a block in its @media / @supports / @container chain. */
function wrap(block, chain) {
  let result = block;
  for (const wrapper of [...chain].reverse()) {
    result = `${wrapper} {\n${result.replace(/^/gm, '  ')}\n}`;
  }
  return result;
}

function mirrorCss(css) {
  const out = [];
  const root = postcss.parse(css);
  const rules = collectRules(root);
  const byNode = new Map(rules.map(r => [r.node, r]));
  // Physical properties the mirrored rules set, per selector.
  const emitted = [];
  root.walkRules(rule => {
    const chain = wrappers(rule);
    if (!chain) return;
    const selectors = resolveSelectors(rule);
    // Placements (popover/tooltip arrows) are physical, and so are offsets
    // measured in JS (e.g. tab indicators' --active-tab-left): leave them.
    if (selectors.some(sel => sel.includes('data-placement'))) return;
    const decls = rule.nodes.filter(
      n => n.type === 'decl' && !n.prop.startsWith('--'),
    );
    if (decls.some(d => /var\(--[\w-]*(left|right)/i.test(d.value))) return;
    if (decls.length === 0) return;
    const original = {};
    const important = new Set();
    for (const d of decls) {
      original[camel(d.prop)] = d.value;
      if (d.important) important.add(camel(d.prop));
    }
    const flipped = rtl(original);
    const targets = selectors.filter(sel => !/^(:root|html)\b/.test(sel));
    // Reset values depend on the element, so selectors of one rule can
    // need different blocks; identical blocks are merged again below.
    const blocks = new Map();
    for (const target of targets) {
      const lines = [];
      const emit = (prop, value) =>
        lines.push(
          `${kebab(prop)}: ${value}${
            important.has(prop) ? ' !important' : ''
          };`,
        );
      for (const [prop, value] of Object.entries(flipped)) {
        if (
          original[prop] !== value &&
          isDirectional(prop, original[prop] ?? value)
        ) {
          emit(prop, value);
        }
      }
      for (const prop of Object.keys(original)) {
        if (!(prop in flipped) && isDirectional(prop, original[prop])) {
          emit(
            prop,
            resetValue(prop, original, target, chain, rules, byNode.get(rule)),
          );
        }
      }
      if (lines.length === 0) continue;
      emitted.push({
        target,
        chain,
        props: new Set(
          lines.flatMap(l => {
            const prop = camel(l.slice(0, l.indexOf(':')));
            // A box shorthand sets both physical sides.
            if (prop === 'padding' || prop === 'margin') {
              return [`${prop}Left`, `${prop}Right`];
            }
            return prop === 'inset' ? ['left', 'right'] : [prop];
          }),
        ),
      });
      const body = lines.map(l => `  ${l}`).join('\n');
      blocks.set(body, [...(blocks.get(body) ?? []), target]);
    }
    for (const [body, sels] of blocks) {
      const selector = sels.map(sel => `[dir='rtl'] ${sel}`).join(',\n');
      out.push(wrap(`${selector} {\n${body}\n}`, chain));
    }
  });
  // A mirrored rule can set a physical side that a more specific BUI rule
  // controls with a logical property (e.g. a size variant's
  // `padding-inline-start`). The unlayered mirror would win over that
  // layered declaration, so restate the logical value for RTL.
  for (const rule of rules) {
    for (const selector of rule.selectors) {
      const lines = [];
      for (const [logical, physical] of Object.entries(RTL_PHYSICAL)) {
        if (!(logical in rule.decls)) continue;
        const overridden = emitted.some(
          e =>
            e.props.has(physical) &&
            e.chain.join() === rule.chain.join() &&
            e.target !== selector &&
            covers(e.target, selector),
        );
        if (overridden) {
          lines.push(`  ${kebab(physical)}: ${rule.decls[logical]};`);
        }
      }
      if (lines.length) {
        out.push(
          wrap(`[dir='rtl'] ${selector} {\n${lines.join('\n')}\n}`, rule.chain),
        );
      }
    }
  }
  return out;
}

const blocks = [];
for (const component of readdirSync(componentsDir).sort()) {
  const dir = join(componentsDir, component);
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.module.css.esm.js')) continue;
    const source = readFileSync(join(dir, file), 'utf8');
    const literal = source.match(/var css_\w+ = ("(?:[^"\\]|\\.)*");/)?.[1];
    if (!literal) continue;
    const mirrored = mirrorCss(JSON.parse(literal));
    if (mirrored.length) {
      blocks.push(`/* ${component} */\n${mirrored.join('\n\n')}`);
    }
  }
}

writeFileSync(
  outFile,
  `/*
 * GENERATED by scripts/generate-bui-rtl.mjs from @backstage/ui ${buiVersion}.
 * Do not edit: run \`yarn bui:rtl\` after upgrading @backstage/ui.
 *
 * Right-to-left overrides for Backstage UI, which uses physical CSS
 * properties. Unlayered, so they win over BUI's layered component styles.
 */

${blocks.join('\n\n')}
`,
);
console.log(
  `Wrote ${outFile} (${blocks.length} components, @backstage/ui ${buiVersion})`,
);
