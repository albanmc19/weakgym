/* WeakGym — Bibliothèque d'icônes d'exercices.
   Un petit personnage (vue de face ou de dos) avec les muscles ciblés colorés :
   couleur pleine = muscle principal, couleur claire = muscles secondaires.

   Utilisation :
     ExIcons.html('Développé couché')                    → <span class="exi">…</span> (prêt à mettre dans un template)
     ExIcons.html(nom, {cat: 'pec', size: 'lg', lib: LIB}) → cat = catégorie du catalogue si on la connaît, lib = catalogue de base
     ExIcons.resolve(nom, opts)                          → {p: ['pec'], s: ['del','tri'], view: 'front'}

   Pour ajouter / corriger un exercice : ajouter une ligne dans RULES (mot-clé → muscles).
   Pour ajouter un muscle : ajouter son nom dans NAMES, sa forme dans FRONT et/ou BACK. */
(() => {
'use strict';

/* ---------- noms des muscles (accessibilité) + groupe de couleur (0 haut, 1 tronc, 2 bas) ---------- */
const NAMES = {pec: 'Pectoraux', dos: 'Dos', del: 'Épaules', tra: 'Trapèzes', omo: 'Omoplates', cou: 'Cou', bra: 'Biceps', tri: 'Triceps',
  pfl: 'Avant-bras (flexion)', pex: 'Avant-bras (extension)', abd: 'Abdominaux', lom: 'Lombaires', qua: 'Quadriceps', ish: 'Ischio-jambiers',
  add: 'Adducteurs', mol: 'Mollets', fes: 'Fessiers'};
const GROUP = {pec: 0, dos: 0, del: 0, tra: 0, omo: 0, cou: 0, bra: 0, tri: 0, pfl: 0, pex: 0, abd: 1, lom: 1, qua: 2, ish: 2, add: 2, mol: 2, fes: 2};

/* ---------- dessin (repère 60 × 100). Les formes « gauche » sont recopiées en miroir à droite ---------- */
const mir = x => 60 - x;
const ln = (x1, y1, x2, y2, w) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const lnLR = (x1, y1, x2, y2, w) => ln(x1, y1, x2, y2, w) + ln(mir(x1), y1, mir(x2), y2, w);
const el = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="currentColor"/>`;
const elLR = (cx, cy, rx, ry) => el(cx, cy, rx, ry) + el(mir(cx), cy, rx, ry);
const rc = (x, y, w, h, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="currentColor"/>`;
const pt = d => `<path d="${d}" fill="currentColor"/>`;
const ptLR = pts => {   // pts = liste de [x,y] ; recopie en miroir
  const f = a => 'M' + a.map(p => p.join(' ')).join('L') + 'Z';
  return pt(f(pts)) + pt(f(pts.map(([x, y]) => [mir(x), y])));
};

const BODY = el(30, 9.5, 6.5, 7) + ln(30, 15, 30, 21, 5) +
  pt('M16 24Q30 19 44 24L41 55Q30 60 19 55Z') +
  lnLR(12, 26, 8, 46, 8) + lnLR(8, 46, 6.5, 66, 6.5) +
  lnLR(24, 58, 23, 79, 12) + lnLR(23, 79, 23, 96, 8.5);

const FRONT = {
  pec: elLR(23.5, 32, 6.5, 5),
  del: elLR(13, 27, 5, 5),
  bra: lnLR(10.5, 33, 9, 43, 5.5),
  pfl: lnLR(8, 50, 7, 63, 4.8),
  abd: rc(24.5, 41, 11, 15, 4),
  cou: rc(26, 14, 8, 7, 3),
  qua: lnLR(24, 62, 23.5, 77, 10),
  add: lnLR(28.5, 62, 27.5, 76, 3.6)
};
const BACK = {
  dos: ptLR([[17, 28], [29, 34], [28, 52], [23, 53], [20, 48]]),
  tra: pt('M30 17L41 24L30 39L19 24Z'),
  omo: elLR(24.5, 34, 3.6, 5),
  lom: rc(25, 44, 10, 12, 4),
  del: elLR(13, 27, 5, 5),
  cou: rc(26, 14, 8, 7, 3),
  tri: lnLR(10.5, 33, 9, 43, 5.5),
  pex: lnLR(8, 50, 7, 63, 4.8),
  fes: elLR(25.5, 61, 6.5, 5.5),
  ish: lnLR(24, 68, 23.5, 78, 10),
  mol: lnLR(23, 82, 23, 93, 7)
};
const BACK_ONLY = new Set(['dos', 'tra', 'omo', 'lom', 'tri', 'pex', 'fes', 'ish', 'mol']);

/* ---------- reconnaissance : mot-clé du nom → muscles. Les plus précis d'abord ; la première règle qui colle gagne ----------
   [regex sur le nom sans accents ni majuscules, muscles principaux, muscles secondaires, vue forcée (facultatif)] */
const RULES = [
  [/hip thrust|pont fessier|glute bridge|poussee de hanches|pont de hanches/, ['fes'], ['ish'], 'back'],
  [/souleve de terre roumain|romanian|jambes tendues/, ['ish'], ['fes', 'lom'], 'back'],
  [/souleve de terre|deadlift/, ['ish', 'lom'], ['fes', 'tra'], 'back'],
  [/good morning|extension lombaire|hyperextension|lombaire/, ['lom'], ['ish', 'fes'], 'back'],
  [/leg curl|curl jambe|curl ischio|ischio/, ['ish'], [], 'back'],
  [/mollet|calf|soleaire/, ['mol'], [], 'back'],
  [/adducteur/, ['add'], [], 'front'],
  [/sumo/, ['add'], ['qua', 'fes'], 'front'],
  [/extension de genou|leg extension|extension jambe|extension quadriceps/, ['qua'], [], 'front'],
  [/squat|presse|fente|bulgare|hack|montee sur banc|montees sur banc|step up|leg press/, ['qua'], ['fes', 'ish'], 'front'],
  [/releve de jambes|releve de genoux|crunch|russian|roue abdo|gainage|planche|plank|abdo|gisant|sit up|mountain/, ['abd'], [], 'front'],
  [/face pull|tirage visage/, ['omo'], ['del', 'tra'], 'back'],
  [/oiseau|reverse fly|arriere d epaule|rear delt|ecarte inverse/, ['del'], ['omo', 'tra'], 'back'],
  [/haussement|shrug/, ['tra'], [], 'back'],
  [/curl de poignet|poignet.*flexion|flexion.*poignet|wrist curl/, ['pfl'], [], 'front'],
  [/extension de poignet|poignet.*extension|reverse wrist/, ['pex'], [], 'back'],
  [/pompes diamant|diamond/, ['tri'], ['pec', 'del']],
  [/dips banc|dips|kickback|extension triceps|barre au front|skull|triceps|poulie corde|extension nuque/, ['tri'], ['pec', 'del']],
  [/traction|pull up|chin up|tirage vertical|tirage poitrine|lat pulldown|pullover|pull over/, ['dos'], ['bra', 'tra'], 'back'],
  [/rowing|tirage horizontal|tirage assis|row\b|t bar/, ['dos'], ['bra', 'tra'], 'back'],
  [/developpe militaire|arnold|developpe epaules|overhead|shoulder press|elevation|epaule|lateral/, ['del'], ['tri']],
  [/ecarte|pec fly|pec deck|butterfly|vis a vis|vis-a-vis|crossover/, ['pec'], ['del']],
  [/pompe|developpe|chest press|decline|incline|bench|dc\b|pec/, ['pec'], ['del', 'tri']],
  [/curl|biceps|marteau|pupitre|hammer/, ['bra'], ['pfl']],
  [/cou\b|nuque|neck/, ['cou'], []]
];

/* mots du texte « Muscles : … » du catalogue → muscle (pour les secondaires des exercices de la bibliothèque) */
const WORDS = [[/pectora|pecs\b/, 'pec'], [/deltoid|epaule/, 'del'], [/triceps/, 'tri'], [/biceps|brachial/, 'bra'], [/dorsa|dorsal|rhomboid/, 'dos'],
  [/trapez/, 'tra'], [/abdo|gainage|obliques/, 'abd'], [/lombaire|bas du dos|erecteur/, 'lom'], [/quadriceps|quadri/, 'qua'], [/ischio/, 'ish'],
  [/fessier/, 'fes'], [/adducteur/, 'add'], [/mollet|soleaire|gastrocnem/, 'mol'], [/avant bras|avant-bras/, 'pfl']];

const nz = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/* retrouve l'exercice dans le catalogue de base (nom exact ou alias) */
function libFind(name, lib) {
  if (!lib || !lib.length) return null;
  const n = nz(name);
  return lib.find(l => nz(l.n) === n) || lib.find(l => (l.a || []).some(a => nz(a) === n)) || null;
}

function resolve(name, opts) {
  opts = opts || {};
  const n = nz(name), kb = libFind(name, opts.lib), cat = (opts.cat || (kb && kb.c) || '');
  const rule = RULES.find(r => r[0].test(n));
  let p = rule ? rule[1].slice() : (NAMES[cat] ? [cat] : []);
  let s = rule ? rule[2].slice() : [];
  if (kb && kb.m) { const t = nz(kb.m); WORDS.forEach(([re, k]) => { if (re.test(t) && !s.includes(k)) s.push(k); }); }
  if (NAMES[cat] && !p.includes(cat)) s.unshift(cat);          // la catégorie du catalogue compte toujours, au moins en secondaire
  s = s.filter((k, i) => NAMES[k] && !p.includes(k) && s.indexOf(k) === i).slice(0, 3);
  p = p.filter(k => NAMES[k]);
  let view = rule && rule[3];
  if (!view) view = p.some(k => BACK_ONLY.has(k)) ? 'back' : 'front';
  return {p, s, view, known: p.length > 0};
}

/* ---------- rendu ---------- */
function svg(info) {
  const Z = info.view === 'back' ? BACK : FRONT, draw = ks => ks.map(k => Z[k] || '').join('');
  return `<svg viewBox="0 0 60 100" aria-hidden="true" focusable="false"><g class="exb">${BODY}</g><g class="exs">${draw(info.s)}</g><g class="exp">${draw(info.p)}</g></svg>`;
}

function html(name, opts) {
  opts = opts || {};
  const info = resolve(name, opts);
  if (!info.known) return '';                                   // exercice non reconnu : pas d'icône plutôt qu'une icône fausse
  const g = GROUP[info.p[0]], label = 'Muscles ciblés : ' + info.p.map(k => NAMES[k]).join(', ') + (info.s.length ? ' (aussi : ' + info.s.map(k => NAMES[k]).join(', ') + ')' : '');
  return `<span class="exi g${g}${opts.size === 'lg' ? ' lg' : ''}" role="img" aria-label="${label}">${svg(info)}</span>`;
}

/* ---------- style ---------- */
const css = document.createElement('style');
css.textContent = `
.exi{display:inline-flex;flex:none;align-items:center;justify-content:center;width:24px;height:40px;line-height:0;vertical-align:middle}
.exi.lg{width:34px;height:56px}
.exi svg{width:100%;height:100%;display:block;overflow:visible}
.exi .exb{color:color-mix(in srgb,var(--mute,#667) 38%,var(--card,#fff))}
.exi .exs{color:color-mix(in srgb,var(--gc,var(--acc,#e4540a)) 42%,var(--card,#fff))}
.exi .exp{color:var(--gc,var(--acc,#e4540a))}
.xth .exb-w{position:absolute;right:8px;bottom:8px;display:flex;padding:5px 7px;border-radius:12px;background:color-mix(in srgb,var(--card,#fff) 86%,transparent);box-shadow:0 1px 4px rgba(0,0,0,.18);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
.xhd{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}
.xhd>.exi{margin-top:2px}
`;
document.head.appendChild(css);

window.ExIcons = {html, svg, resolve, NAMES, RULES};
})();
