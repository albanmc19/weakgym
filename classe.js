/* WeakGym — Classé : rang, rating et classement des membres.
   Fichier à part, chargé par index.html (après social.js). Il s'appuie sur les variables globales du site
   (user, db, app, $, esc, av, icon, allUsers, logsOf, parseLoad, isTime, CARDIO, isAdmin, myProf…).

   Données : collection « ranks », un document par membre (id = uid) :
     { uid, rating, tier, sessions, show, at }
   - rating  : calculé sur l'appareil du membre à partir de ses charges (voir computeRating)
   - tier    : 0 = non classé … 7 = Unreal Power
   - show    : le membre a choisi d'afficher son badge sur son profil */
(() => {
'use strict';

const RANKS = () => db.collection('ranks');

/* ---------- ukrainien ----------
   Les phrases de cette page contiennent des nombres et des noms : leur traduction est écrite ici, à côté du français.
   L(français, ukrainien) ; pl(n, 1, 2-4, 5+) = accord du nom après un nombre en ukrainien.
   ATTENTION : dans evSvg(), « L » est aussi la marge gauche du graphique (un nombre) : là, utiliser TR(…) à la place de L(…). */
const UK = () => !!window.WG && WG.lang === 'uk';
const L = (fr, uk) => (UK() ? uk : fr);
const TR = L;   // même fonction que L, sous un autre nom (pour les endroits où « L » est une variable locale)
const pl = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
const PTS = () => L('pts', 'очк.');

/* ---------- rangs ---------- */
const TIERS = [
  {k: 'none',     n: 'Non classé',   min: 0},
  {k: 'bronze',   n: 'Bronze',       min: 150,  a: '#e8ad74', b: '#8a4b16', e: '#fff'},
  {k: 'argent',   n: 'Argent',       min: 400,  a: '#f0f3f8', b: '#8693a7', e: '#3a4558'},
  {k: 'or',       n: 'Or',           min: 800,  a: '#ffe985', b: '#c58a00', e: '#5a3800'},
  {k: 'platine',  n: 'Platine',      min: 1300, a: '#9ff6e8', b: '#1f9a97', e: '#05403f'},
  {k: 'diamant',  n: 'Diamant',      min: 2000, a: '#a9d6ff', b: '#2a63d6', e: '#fff'},
  {k: 'immortel', n: 'Immortel',     min: 3000, a: '#ff6f91', b: '#7d1450', e: '#fff'},
  {k: 'unreal',   n: 'Unreal Power', min: 4500, a: '#ff2d95', b: '#ffb300', c: '#25d9ff', e: '#fff'}
];
/* noms des rangs : traduits à l'affichage */
['Без рангу', 'Бронза', 'Срібло', 'Золото', 'Платина', 'Діамант', 'Безсмертний', 'Unreal Power'].forEach((uk, i) => {
  const fr = TIERS[i].n;
  Object.defineProperty(TIERS[i], 'n', {enumerable: true, get: () => L(fr, uk)});
});
const PLACEMENT = 3;      // séances avec charges nécessaires avant d'être classé
const MAXKG = 1000;        // une charge au-dessus est ignorée (faute de frappe)
const VOL_CAP = 1000;     // points maximum apportés par le volume total
const RATING_VER = 6;     // à augmenter quand le barème change : tout le monde est alors recalculé aussitôt
const REP_CAP = 30;       // reps comptées par série : force et endurance sont ramenées à la même échelle (charge × (1 + reps/30))
const TOP_N = 18;         // nombre d'exercices (familles) comptés pour la force
const SET_CAP = 5;        // séries comptées par exercice et par séance (au-delà, pas de points en plus)
const SET_W = [0, 0, .6, .9, 1, 1.4];   // part du bonus selon le nombre de séries : 3 séries au poids max donnent déjà 90 % du bonus
const SET_BONUS = .35;    // bonus maximal de régularité sur les séries : +35 % de la charge moyenne avec SET_CAP séries
const VAR_PT = 6;         // points par exercice différent travaillé avec des charges (variété)
const VAR_CAP = 120;      // points maximum apportés par la variété
const WALK_PT = 1 / 3;     // marche sur tapis : 1 point toutes les 3 minutes (soit 20 pts par heure)
const WALK_CAP = 6000;      // points maximum apportés par la marche sur tapis
const WALK_MAXMIN = 1800;   // minutes maximum comptées par séance et par exercice (faute de frappe)

const tierOf = (rating, sessions) => {
  if (sessions < PLACEMENT) return 0;
  let t = 0; TIERS.forEach((T, i) => { if (rating >= T.min) t = i; });
  return t;
};

/* ---------- badges (SVG natifs) ---------- */
const SHIELD = 'M12 1.8l8.2 3v6.6c0 5-3.4 8.6-8.2 10.8-4.8-2.2-8.2-5.8-8.2-10.8V4.8z';
const SHINE = 'M12 1.8l8.2 3v6.6c0 .7 0 1.2-.1 1.8-4.1-1.7-12-1.7-16.2 0-.1-.6-.1-1.1-.1-1.8V4.8z';
const EMB = [
  '',
  '<path d="M8 13.8l4-3.2 4 3.2" fill="none" stroke-width="2"/>',
  '<path d="M8 11.8l4-3 4 3M8 15.8l4-3 4 3" fill="none" stroke-width="2"/>',
  '<path d="M8.2 10l3.8-2.8 3.8 2.8M8.2 13.5l3.8-2.8 3.8 2.8M8.2 17l3.8-2.8 3.8 2.8" fill="none" stroke-width="1.8"/>',
  '<path d="M12 6.6l1.7 3.5 3.8.5-2.8 2.7.7 3.8-3.4-1.8-3.4 1.8.7-3.8-2.8-2.7 3.8-.5z" stroke="none"/>',
  '<path d="M8.2 10.2L10 7.8h4l1.8 2.4L12 16.4z" stroke="none"/>',
  '<path d="M7.6 16.2V9.6l2.9 2.6 1.5-3.6 1.5 3.6 2.9-2.6v6.6z" stroke="none"/>',
  '<path d="M13 5.6L8.4 12.6h3.1L10.6 18.4l5-7.2h-3.2z" stroke="none"/>'
];
let gid = 0;
function badgeSvg(t, cls = '') {
  const T = TIERS[t]; if (!T) return '';
  if (t === 0) return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${SHIELD}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.6 2.6" opacity=".5"/></svg>`;
  const id = 'rkg' + (++gid);
  const stops = T.c ? `<stop offset="0" stop-color="${T.a}"/><stop offset=".55" stop-color="${T.b}"/><stop offset="1" stop-color="${T.c}"/>` : `<stop offset="0" stop-color="${T.a}"/><stop offset="1" stop-color="${T.b}"/>`;
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient></defs>
    <path d="${SHIELD}" fill="url(#${id})"/><path d="${SHINE}" fill="#fff" opacity=".22"/><path d="${SHIELD}" fill="none" stroke="rgba(0,0,0,.3)" stroke-width=".9"/>
    <g fill="${T.e}" stroke="${T.e}" stroke-linecap="round" stroke-linejoin="round">${EMB[t]}</g></svg>`;
}
const badgeHtml = (t, extra = '') => t > 0 ? `<span class="vb rkb ${t === 7 ? 'rk-unreal' : ''} ${extra}" role="img" aria-label="${L('Rang', 'Ранг')} ${TIERS[t].n}" title="${L('Rang', 'Ранг')} ${TIERS[t].n}">${badgeSvg(t)}</span>` : '';

/* ---------- coefficients par exercice ----------
   Plus un exercice permet de charger lourd facilement (presse…), moins chaque kilo rapporte.
   Plus il est « dur » (développé militaire, élévations…), plus chaque kilo est valorisé.
   Un exercice est compté une seule fois par famille (on garde le meilleur), pour éviter de gonfler son score avec des variantes. */
const FAMS = [
  /* — machines guidées « poussée » (avant les développés génériques) — */
  ['chestmach', /chest press|presse (a )?(pec|pectoraux|poitrine)|developpe (machine|convergent)|machine (a )?(pec|pectoraux|developpe)/, .85],
  ['shouldmach', /presse (a )?epaules?|machine (a )?(epaules?|shoulder)|shoulder press machine/, 1.2],
  /* — haltérophilie / explosif — */
  ['olympic', /arrache|snatch|epaule jete|clean|jerk|power clean|hang clean/, 1.0],
  ['thruster', /thruster/, 1.2],
  ['swing', /swing/, 1.4],
  ['sled', /traineau|sled|prowler/, .5],
  ['farmer', /farmer|marche du fermier|marche fermier/, .7],
  /* — jambes — */
  ['calfseat', /mollets? assis|calf raise assis|seated calf|soleaire/, .5],
  ['calf', /mollet|calf|donkey/, .45],
  ['hack', /hack|pendulum|belt squat/, .35],
  ['legpress', /presse|leg press/, .28],
  ['tibial', /tibial/, 1.5],
  ['rackpull', /rack pull|trap bar|hex bar|souleve.*(jambes tendues|sumo)|stiff leg/, .75],
  ['dl', /souleve|deadlift|\brdl\b|roumain|romanian/, .75],
  ['gm', /good morning/, 1.0],
  ['back', /hyperextension|extension lombaire|lombaires?|banc lombaire|back extension|reverse hyper/, 1.2],
  ['hip', /hip thrust|poussee de hanches|pont fessier|pont de hanches|glute bridge|pont\b/, .6],
  ['glutemach', /kickback (fessier|poulie|machine)|glute (kickback|drive|machine)|fessier|extension de hanche|hip extension/, .6],
  ['abductor', /abducteur|hip abduction|abduction/, .5],
  ['adductor', /adducteur|hip adduction|adduction/, .5],
  ['legcurl', /leg curl|curl (jambes?|ischio|allonge|assis|couche)|ischio|nordic/, .55],
  ['legext', /leg extension|extension (de |des )?(genoux?|jambes?|quadriceps|cuisses)|quadriceps/, .55],
  ['lunge', /fente|lunge|bulgare|split squat|step up|montees? sur banc/, 1.1],
  ['goblet', /gobelet|goblet/, 1.5],
  ['sumo', /sumo/, .8],
  ['fsquat', /front squat|squat avant|zercher/, .85],
  ['squat', /squat|smith|pistol/, .8],
  /* — épaules — */
  ['ohp', /militaire|overhead press|shoulder press|developpe (epaules?|assis|nuque|debout)|\bohp\b|push press/, 1.7],
  ['arnold', /arnold/, 2.6],
  ['landmine', /landmine/, 1.3],
  ['facepull', /face pull|tirage (au )?visage/, 2.0],
  ['reardelt', /oiseau|reverse fly|reverse pec|rear delt|deltoides? posterieur|elevations? (posterieures?|arriere)/, 3.0],
  ['upright', /tirage menton|upright row/, 1.6],
  ['front', /elevations? frontales?|front raise|frontale/, 2.4],
  /* — pectoraux — */
  ['incline', /^(?!.*curl)(developpe.*incline|incline.*(press|developpe|bench|halter|dumbbell)|\bincline\b)/, 1.1],
  ['decline', /decline/, 1.0],
  ['cgbp', /developpe couche (prise )?serre|close grip bench|prise serree.*developpe/, 1.0],
  ['pecfly', /pec fly|pec deck|butterfly|papillon|ecarte|crossover|cable fly|vis a vis|fly\b/, .55],
  ['dips', /\bdips?\b(?! banc)/, 1.0],
  ['benchdips', /dips? (sur )?banc|bench dips?/, .8],
  ['pushup', /pompe|push up/, 1.0],
  ['pullover', /pull ?over/, 1.1],
  ['bench', /developpe|bench|floor press/, 1.0],
  /* — dos — */
  ['assist', /assist/, .25],
  ['pullup', /traction|pull up|chin up|muscle up/, 1.2],
  ['straight', /bras tendus|straight arm/, 1.5],
  ['pulldown', /tirage (vertical|poitrine|nuque|poulie haute)|pulldown|lat pull|tirage .*prise (large|serree|neutre|supination)/, .95],
  ['tbar', /t bar|barre en t/, .9],
  ['row', /rowing|tirage|\brow\b|pendlay|seal row|meadows|yates/, 1.0],
  ['shrug', /shrug|haussement/, .6],
  /* — bras — */
  ['wristext', /extension (de )?poignets?|reverse wrist|poignets? (en )?(pronation|inverse)/, 1.6],
  ['wrist', /poignet|wrist|avant bras|forearm/, 1.6],
  ['hammer', /marteau|hammer/, 3.0],
  ['concentration', /concentre|concentration|zottman/, 3.2],
  ['inclcurl', /curl.*incline|incline.*curl/, 3.0],
  ['preacher', /pupitre|larry scott|preacher|spider/, 2.4],
  ['revcurl', /curl inverse|reverse curl/, 2.6],
  ['cablecurl', /curl (a la )?poulie|cable curl|curl (poulie|basse)/, 2.0],
  ['curl', /curl|biceps/, 2.2],
  ['kickback', /kickback/, 3.5],
  ['tricmach', /(triceps|dips?) machine|machine (a )?(triceps|dips?)/, 1.3],
  ['tricover', /extension (au dessus|overhead|derriere)|triceps overhead|overhead triceps|nuque.*triceps|triceps.*nuque/, 2.2],
  ['skull', /barre au front|skull|french|extension (couchee|allongee)|jm press/, 1.7],
  ['triceps', /triceps|pushdown|extension|barre en v/, 1.9],
  /* — tronc — */
  ['legraise', /releves? de (jambes|genoux)|leg raise|knee raise|elevations? (de )?(jambes|genoux)|toes to bar|\bt2b\b/, 1.2],
  ['wheel', /roue abdominale|ab wheel|roulette/, 1.2],
  ['cablecrunch', /crunch (a la )?(poulie|cable|machine)|cable crunch|abdo(minaux)? (machine|poulie)/, 1.2],
  ['crunch', /crunch|abdo|sit up|releve de buste/, .9],
  ['twist', /russian|twist|rotation|oblique|woodchop|bucheron|pallof|inclinaison laterale|side bend|flexion laterale/, 1.3],
  ['plank', /gainage|planche|plank|hollow|dead bug/, 1.5],
  /* — élévations latérales (après tout ce qui commence par « élévation ») — */
  ['lateral', /elevation|lateral|side raise/, 3.0],
  ['neck', /\bcou\b|neck/, 2.5]
];
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/* Exercice absent de la liste : on regarde s'il se fait à la machine / à la poulie (charge facile → coef réduit), sinon coef neutre. */
const MACH = /machine|poulie|cable|guidee|convergent|selectorise/;
/* marche sur tapis : nom contenant « tapis » ou « marche » (mot entier). « Marche du fermier », « marche en fente »… restent de la force */
const WALK = /\b(tapis|marche|walking|treadmill)\b/;
const NOTWALK = /fermier|farmer|fente|lunge|traineau|sled/;
const isWalk = name => { const n = norm(name); return WALK.test(n) && !NOTWALK.test(n); };
const minOf = x => {   // « 30 », « 30 min », « 45 mn », « 1h15 », « 90 s » → minutes ; une saisie en kg est ignorée
  const s = String(x == null ? '' : x).toLowerCase().replace(',', '.');
  if (/kg/.test(s)) return 0;
  let m = /(\d+(?:\.\d+)?)\s*h(?:eures?)?\s*(\d+)?/.exec(s); if (m) return +m[1] * 60 + (+m[2] || 0);
  m = /(\d+(?:\.\d+)?)\s*(?:sec|secondes?|s)\b/.exec(s); if (m) return +m[1] / 60;
  m = /\d+(?:\.\d+)?/.exec(s); return m ? +m[0] : 0;
};
const famMemo = new Map();
function famOf(name) {
  const key = String(name); let hit = famMemo.get(key); if (hit) return hit;
  hit = famOf0(name); famMemo.set(key, hit); return hit;
}
/* Variantes d'un même exercice (« développé couché » à la barre, aux haltères, à la machine…) :
   - HALTÈRES (« alter », haltères, dumbbell, kettlebell) : la charge est PAR MAIN, on ne peut pas mettre autant qu'à la barre.
     Sur les exercices de base (développés, rowing, squat, curl…), 40 kg aux haltères valent 80 kg à la barre : coefficient × DB_BASE (2).
     Sur les autres exercices, coefficient × DB_OTHER (1,6).
   - MACHINE / POULIE / GUIDÉE / SMITH : la charge est assistée et plus facile à monter : coefficient × MACH_COEF (0,75),
     sauf pour les exercices dont le coefficient de base est déjà calculé pour la machine (presse, leg extension, pec fly…).
   - UN BRAS / UNILATÉRAL sans machine : charge par bras, coefficient × DB_OTHER.
   Chaque variante est comptée comme un exercice à part (la meilleure charge de chacune compte). */
const DB_BASE = 2, DB_OTHER = 1.6, MACH_COEF = .75;
const DB_RE = /halter|dumbbell|\bdb\b|\balters?\b|alterne|kettlebell|\bkb\b/, UNI_RE = /un bras|1 bras|unilateral/, MACHV_RE = /machine|poulie|cable|guidee|convergent|selectorise|smith/;
const DB_BASEFAM = new Set(['bench', 'incline', 'decline', 'cgbp', 'ohp', 'row', 'tbar', 'squat', 'fsquat', 'lunge', 'dl', 'rackpull', 'sumo', 'gm', 'hip', 'shrug', 'pullover', 'curl', 'skull', 'pushup']);
const NO_MACHV = new Set(['chestmach', 'shouldmach', 'hack', 'legpress', 'glutemach', 'abductor', 'adductor', 'legcurl', 'legext', 'pecfly', 'pulldown', 'cablecurl', 'facepull', 'cablecrunch', 'tricmach', 'triceps', 'kickback', 'calfseat', 'calf', 'tibial', 'squat', 'sled', 'assist']);
function famOf0(name) {
  const n = norm(name), dumb = DB_RE.test(n), mach = !dumb && MACHV_RE.test(n), uni = !dumb && !mach && UNI_RE.test(n);
  const mn = /squat|accroupi/.test(n) ? n : n.replace(/\bsmith\b/g, ' ');   // « développé couché Smith » n'est pas un squat
  for (const [id, re, c] of FAMS) if (re.test(mn)) {
    if (dumb) return {id: id + '-db', coef: c * (DB_BASEFAM.has(id) ? DB_BASE : DB_OTHER)};
    if (uni) return {id: id + '-db', coef: c * DB_OTHER};
    if (mach && !NO_MACHV.has(id)) return {id: id + '-m', coef: c * MACH_COEF};
    return {id, coef: c};
  }
  return {id: 'x:' + n, coef: (mach || MACH.test(n) ? .7 : 1) * (dumb || uni ? DB_OTHER : 1)};
}

/* ---------- calcul du rating ----------
   Force   = somme, sur les 18 meilleures familles d'exercices, de  coef × (meilleure charge × (1 + reps/30) + bonus séries)
   Variété = 6 points par exercice différent travaillé avec des charges (plafonné à 120)
   Les reps comptent jusqu'à 30 : une série d'endurance (charge légère, longue) vaut autant qu'une série de force équivalente.
   Volume  = somme de coef × charge × reps de toutes les séries, divisée par 1000 (plafonnée à 1000 points)
   Marche  = temps passé sur tapis (séances de base ET séances perso) : 1 point toutes les 3 minutes (plafonné à 600 points)
   Rating  = Force + Volume + Marche */
async function computeRating(uid) {
  const [logs, ss, ps] = await Promise.all([
    logsOf(uid),
    db.collection('sessions').get().catch(() => ({docs: []})),
    db.collection('mysessions').where('uid', '==', uid).get().catch(() => ({docs: []}))
  ]);
  const byId = {}; ss.docs.forEach(d => { byId[d.id] = d.data(); }); ps.docs.forEach(d => { byId[d.id] = d.data(); });
  return rate(logs, byId);
}
function rate(logs, byId) {
  const fam = {}; let vol = 0, sess = 0, since = '', walk = 0;
  logs.forEach(l => {
    const s = byId[l.sessionId]; if (!s || !Array.isArray(s.exercises)) return;
    let had = false;
    s.exercises.forEach((e, i) => {
      if (!e || !e.name) return;
      const walking = isWalk(e.name);
      if (!walking && (isTime(e) || CARDIO.test(e.name))) return;
      let raw = l.sets && Array.isArray(l.sets[i]) ? l.sets[i] : [];
      if (!raw.some(x => String(x).trim())) raw = l.w && String(l.w[i] || '').trim() ? [l.w[i]] : [];
      if (walking) {   // marche sur tapis : on additionne les minutes saisies (séries), plafonnées par séance
        const m = Math.min(WALK_MAXMIN, raw.reduce((a, x) => a + minOf(x), 0));
        if (m > 0) { had = true; walk += m; }
        return;
      }
      const loads = raw.map(x => parseLoad(String(x))).filter(x => x != null && x > 0 && x <= MAXKG);
      if (!loads.length) return;
      had = true;
      const nr = String(e.reps || '').match(/\d+/g), reps = nr ? Math.min(REP_CAP, Math.max(1, +nr[nr.length - 1])) : 10;
      const {id, coef} = famOf(e.name), k = 1 + reps / 30, top = Math.max(...loads), best = top * k;
      vol += loads.reduce((a, w) => a + w * reps, 0) * coef;
      /* plusieurs séries : en plus de la meilleure, on compte la charge MOYENNE de toutes les séries (jusqu'à SET_CAP).
         1 série = 0 bonus ; 2 séries = 60 % ; 3 séries = 90 % ; 4 séries = 100 % du bonus (+SET_BONUS × la charge moyenne). Une série lourde suivie de séries légères rapporte moins qu'un travail régulier. */
      const n = Math.min(SET_CAP, loads.length), avg = loads.slice().sort((a, b) => b - a).slice(0, n).reduce((a, w) => a + w, 0) / n * k;
      const score = best + SET_BONUS * avg * SET_W[n];
      const f = fam[id] || (fam[id] = {id, coef, best: 0, name: e.name, kg: 0, reps: 0, sets: 0});
      if (score > f.best) { f.best = score; f.name = e.name; f.kg = top; f.reps = reps; f.sets = loads.length; }
    });
    if (had) { sess++; if (s.date && (!since || s.date < since)) since = s.date; }
  });
  const top = Object.values(fam).map(f => ({name: f.name, kg: f.kg, reps: f.reps, sets: f.sets, coef: f.coef, pts: f.coef * f.best})).sort((a, b) => b.pts - a.pts);
  const variety = Math.min(VAR_CAP, top.length * VAR_PT);
  const strength = top.slice(0, TOP_N).reduce((a, f) => a + f.pts, 0), volume = Math.min(VOL_CAP, vol / 1000);
  const walkPts = Math.min(WALK_CAP, walk * WALK_PT);
  const rating = Math.round(strength + variety + volume + walkPts);
  return {since, rating, strength: Math.round(strength), variety: Math.round(variety), exos: top.length, volume: Math.round(volume), walk: Math.round(walkPts), walkMin: Math.round(walk), sessions: sess, top: top.slice(0, TOP_N), tier: tierOf(rating, sess)};
}

/* ---------- recalcul pour TOUS les membres (administrateur) ----------
   Seul l'admin peut lire les séances de tout le monde (règles Firestore). Quand il ouvre l'appli (au plus toutes les 6 h)
   ou clique sur « Recalculer », les rangs des membres absents sont remis à jour à partir de TOUTES leurs séances. */
async function recomputeAll() {
  if (!isAdmin) return 0;
  let step = L('lecture des séances (collections logs, sessions, mysessions)', 'читання тренувань (колекції logs, sessions, mysessions)');
  try {
  const [ls, ss, ps, users, old] = await Promise.all([db.collection('logs').get(), db.collection('sessions').get(), db.collection('mysessions').get(), allUsers(true), RANKS().get()]);
  const byId = {}; ss.docs.forEach(d => { byId[d.id] = d.data(); }); ps.docs.forEach(d => { byId[d.id] = d.data(); });
  const by = {}; ls.docs.forEach(d => { const l = d.data(); if (l && l.uid) (by[l.uid] || (by[l.uid] = [])).push(l); });
  const prev = {}; old.docs.forEach(d => { prev[d.id] = d.data(); });
  let n = 0, bt = db.batch(), k = 0; step = L('écriture des rangs (collection ranks)', 'запису рангів (колекція ranks)');
  for (const uid of Object.keys(users)) {
    if (users[uid].blocked) continue;
    const r = rate(by[uid] || [], byId), p = prev[uid];
    if (!p && r.rating === 0) continue;
    if (p && Math.round(p.rating) === r.rating && p.tier === r.tier && p.sessions === r.sessions) continue;
    bt.set(RANKS().doc(uid), {uid, rating: r.rating, tier: r.tier, sessions: r.sessions, at: Date.now()}, {merge: true}); n++;
    if (++k >= 400) { await bt.commit(); bt = db.batch(); k = 0; }
  }
  if (k) await bt.commit();
  try { localStorage.setItem('wg_rk_all', String(Date.now())); localStorage.setItem('wg_rk_allver', String(RATING_VER)); } catch (e) {}
  return n;
  } catch (e) { e.step = step; throw e; }
}

/* ---------- cache des rangs (pour les badges partout sur le site) ----------
   Écoute PERMANENTE de la collection « ranks » tant que l'utilisateur est connecté : chaque changement de rang
   (de n'importe quel membre) arrive en direct, sans délai ni relecture. Les pages s'abonnent via RKB. */
const RK = {map: {}, t: 0, p: null, mute: false};
const RKB = {subs: new Set(), on(f) { this.subs.add(f); return () => this.subs.delete(f); }, emit(t, d) { this.subs.forEach(f => { try { f(t, d); } catch (e) {} }); }};
let rkOff = null, rkRetry = null;
function rkStart() {
  if (rkOff) return;
  rkOff = RANKS().onSnapshot(sn => {
    const m = {}; sn.docs.forEach(d => { m[d.id] = d.data(); });
    RK.map = m; RK.t = Date.now(); RK.p = Promise.resolve(m);
    RKB.emit('map', m);
    try { window.dispatchEvent(new CustomEvent('rk:update')); } catch (e) {}
  }, () => { rkOff = null; clearTimeout(rkRetry); rkRetry = setTimeout(() => { if (user) rkStart(); }, 3000); });   // écoute coupée : on la relance tout de suite
}
function rkHalt() { if (rkOff) { try { rkOff(); } catch (e) {} rkOff = null; } clearTimeout(rkRetry); RK.map = {}; RK.p = null; }
function rkLoad(force) {
  if (rkOff && RK.p && !force) return RK.p;   // écoute en direct déjà active : la carte est à jour
  if (!force && RK.p && Date.now() - RK.t < 60000) return RK.p;
  RK.t = Date.now();
  RK.p = RANKS().get().then(s => { const m = {}; s.docs.forEach(d => { m[d.id] = d.data(); }); RK.map = m; return m; }).catch(() => RK.map);
  return RK.p;
}
const rkBadgeHtml = u => { const r = u && RK.map[u.uid]; return !RK.mute && r && r.show === true && r.tier > 0 && r.tier < TIERS.length ? badgeHtml(r.tier) : ''; };
const worldList = () => Object.values(RK.map).filter(r => r && r.tier > 0 && r.tier < TIERS.length).sort((a, b) => b.rating - a.rating || (a.at || 0) - (b.at || 0));
function rkProfileChip(uid) {
  const r = RK.map[uid], self = user && uid === user.uid;
  if (!r || !(r.tier > 0) || r.tier >= TIERS.length || (r.show !== true && !self)) return '';
  const T = TIERS[r.tier], nx = TIERS[r.tier + 1], wl = worldList(), pos = wl.findIndex(x => x.uid === uid) + 1;
  const pct = nx ? Math.max(0, Math.min(100, (r.rating - T.min) / (nx.min - T.min) * 100)) : 100;
  return `<a class="rk-pc t${r.tier}" href="#/classe" aria-label="${L(`Rang ${T.n}, voir le classement`, `Ранг ${T.n}, переглянути рейтинг`)}">
    <span class="rk-pcb ${r.tier === 7 ? 'rk-unreal' : ''}">${badgeSvg(r.tier)}</span>
    <span class="rk-pci"><small>${L('Rang', 'Ранг')}</small><b>${T.n}</b>
      <span class="rk-pcs"><b>${Math.round(r.rating)}</b> ${PTS()}${pos ? ` · <b>#${pos}</b> ${L('mondial', 'у світі')}` : ''}</span>
      <span class="rk-bar"><i style="width:${pct}%"></i></span>
      <small class="rk-pcn">${nx ? L(`${nx.min - Math.round(r.rating)} pts avant ${nx.n}`, `Ще ${nx.min - Math.round(r.rating)} очк. до рангу «${nx.n}»`) : L('Rang maximum', 'Найвищий ранг')}</small></span>
    <span class="rk-pcg" aria-hidden="true">›</span>
    ${self && r.show !== true ? L('<em>Masqué pour les autres</em>', '<em>Приховано від інших</em>') : ''}</a>`;
}


/* ---------- évolution du rang (graphique) ----------
   Deux courbes par membre :
   - « Points » : le rating à chaque jour d'entraînement, RECALCULÉ à partir de tes séances passées (donc disponible tout de suite,
     même pour tes anciennes séances) et complété par les relevés quotidiens enregistrés ensuite ;
   - « Classement » : ta position mondiale, relevée une fois par jour quand tu ouvres l'appli (elle monte et descend selon les autres membres).
   Les relevés sont rangés dans le champ « hist » de ton document ranks/<uid> (copie de secours dans l'appareil si Firestore refuse le champ). */
const HIST_MAX = 400;
const dayStr = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dayMs = s => new Date(s + 'T12:00').getTime();
async function computeSeries(uid) {
  const [logs, ss, ps] = await Promise.all([
    logsOf(uid),
    db.collection('sessions').get().catch(() => ({docs: []})),
    db.collection('mysessions').where('uid', '==', uid).get().catch(() => ({docs: []}))
  ]);
  const byId = {}; ss.docs.forEach(d => { byId[d.id] = d.data(); }); ps.docs.forEach(d => { byId[d.id] = d.data(); });
  const today = dayStr(), dated = [];
  logs.forEach(l => {
    const s = byId[l.sessionId]; if (!s || !Array.isArray(s.exercises)) return;
    let d = /^\d{4}-\d{2}-\d{2}$/.test(s.date || '') ? s.date : (l.updatedAt ? dayStr(+l.updatedAt) : '');
    if (!d) return; if (d > today) d = today;
    dated.push({l, d});
  });
  const days = [...new Set(dated.map(x => x.d))].sort(), step = Math.max(1, Math.ceil(days.length / 120));
  return days.filter((_, i) => i % step === 0 || i === days.length - 1).map(day => {
    const r = rate(dated.filter(x => x.d <= day).map(x => x.l), byId);
    return {d: day, r: r.rating, t: r.tier};
  }).filter(x => x.r > 0);
}
function histOf(uid) {
  const m = {};
  const add = h => (Array.isArray(h) ? h : []).forEach(x => { if (x && /^\d{4}-\d{2}-\d{2}$/.test(x.d || '')) m[x.d] = {...m[x.d], ...x}; });
  try { add(JSON.parse(localStorage.getItem('wg_rk_hist_' + uid) || '[]')); } catch (e) {}
  add((RK.map[uid] || {}).hist);
  return Object.values(m).sort((a, b) => a.d < b.d ? -1 : 1);
}
function snapEntry(rating, tier) {
  const others = Object.values(RK.map).filter(r => r && r.uid !== user.uid && r.tier > 0 && r.tier < TIERS.length);
  const e = {d: dayStr(), r: Math.round(rating), t: tier};
  if (tier > 0) { e.p = 1 + others.filter(r => r.rating > rating).length; e.n = others.length + 1; }
  return e;
}
async function recordSnap(rating, tier) {
  if (!user) return;
  const uid = user.uid, e = snapEntry(rating, tier), h = histOf(uid), last = h[h.length - 1];
  if (last && last.d === e.d && last.r === e.r && last.p === e.p && last.n === e.n && last.t === e.t) return;
  if (!last || last.d !== e.d) h.push(e); else h[h.length - 1] = e;
  const out = h.slice(-HIST_MAX);
  try { localStorage.setItem('wg_rk_hist_' + uid, JSON.stringify(out)); } catch (x) {}
  RK.map[uid] = {...(RK.map[uid] || {}), hist: out};
  try { await RANKS().doc(uid).set({hist: out}, {merge: true}); } catch (x) {}   // refusé par les règles ? la copie locale suffit
}

/* enregistre mon rating (jamais plus d'une fois toutes les 30 min en tâche de fond) */
async function saveMine(res, extra) {
  const cur = RK.map[user.uid] || {};
  const doc = {uid: user.uid, rating: res.rating, tier: res.tier, sessions: res.sessions, show: cur.show === true, at: Date.now(), ...(extra || {})};
  await RANKS().doc(user.uid).set(doc, {merge: true});
  RK.map[user.uid] = {...cur, ...doc};
  recordSnap(res.rating, res.tier).catch(() => {});
  return doc;
}
async function syncMine() {
  if (!user) return;
  const res = await computeRating(user.uid);
  await saveMine(res);
  try { localStorage.setItem('wg_rk_at_' + user.uid, String(Date.now())); localStorage.setItem('wg_rk_ver_' + user.uid, String(RATING_VER)); } catch (e) {}
  RKB.emit('mine', res);
  return res;
}
let stopLogs = null, stopSess = null, syncT = null;
const stopMine = () => { if (stopLogs) { stopLogs(); stopLogs = null; } if (stopSess) { stopSess(); stopSess = null; } clearTimeout(syncT); };
auth.onAuthStateChanged(u => {
  stopMine(); rkHalt();
  if (!u) return;
  rkStart();   // classement en direct dès la connexion
  // dès que je modifie mes charges ou mes séances : recalcul presque immédiat (0,4 s, juste pour regrouper les modifications simultanées).
  // La première lecture de chaque écoute est ignorée (c'est l'état déjà enregistré).
  const watch = () => { let first = true; return () => {
    if (first) { first = false; return; }
    clearTimeout(syncT); syncT = setTimeout(() => { if (user && user.uid === u.uid) syncMine().catch(() => {}); }, 400);
  }; };
  stopLogs = db.collection('logs').where('uid', '==', u.uid).onSnapshot(watch(), () => {});
  stopSess = db.collection('mysessions').where('uid', '==', u.uid).onSnapshot(watch(), () => {});
  setTimeout(async () => {
    if (!user || user.uid !== u.uid) return;
    // 1. mon rang : au démarrage (au plus toutes les 10 min) …
    let last = 0, ver = 0; try { last = +localStorage.getItem('wg_rk_at_' + u.uid) || 0; ver = +localStorage.getItem('wg_rk_ver_' + u.uid) || 0; } catch (e) {}
    if (ver === RATING_VER && Date.now() - last < 10 * 60000) rkLoad().then(() => { const m = RK.map[u.uid]; if (m && m.tier > 0 && user && user.uid === u.uid) recordSnap(m.rating, m.tier).catch(() => {}); }); else { try { await syncMine(); } catch (e) {} }
    // 2. administrateur : remet à jour les rangs de tous les membres (au plus toutes les 6 h)
    if (isAdmin) {
      let all = 0, av2 = 0; try { all = +localStorage.getItem('wg_rk_all') || 0; av2 = +localStorage.getItem('wg_rk_allver') || 0; } catch (e) {}
      if (Date.now() - all > 6 * 3600000 || av2 !== RATING_VER) { try { await recomputeAll(); } catch (e) { console.warn('Recalcul des rangs', e); } }
    }
  }, 8000);
});


/* ---------- affichage du graphique « Mon évolution » ---------- */
(() => {
  if (document.getElementById('rk-ev-css')) return;
  const st = document.createElement('style'); st.id = 'rk-ev-css';
  st.textContent = `.rk-ev h2{margin:0 0 2px}
.rk-evh{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-top:6px}
.rk-evn{font:800 34px/1 var(--hf);letter-spacing:-.02em}.rk-evn small{font:600 14px 'Instrument Sans',system-ui,sans-serif;color:var(--mute);margin-left:4px;letter-spacing:0}
.rk-evd{font-weight:700;font-size:15px;text-align:right}.rk-evd.up{color:var(--ok)}.rk-evd.down{color:var(--bad)}.rk-evd small{display:block;color:var(--mute);font-weight:500;font-size:13px}
.rk-evs{display:flex;gap:10px;flex-wrap:wrap}.rk-evs .seg{margin:10px 0 0;flex:1 1 170px}
.rk-evc{position:relative;margin-top:10px}.rk-evc svg{display:block;width:100%;height:auto;touch-action:pan-y;user-select:none;-webkit-user-select:none;overflow:visible}
.rk-gl{stroke:var(--line);stroke-width:1}.rk-tl{stroke:var(--mute);stroke-width:1;stroke-dasharray:3 4;opacity:.5}
.rk-tx{fill:var(--mute);font:11px 'Instrument Sans',system-ui,sans-serif}
.rk-ln{fill:none;stroke:var(--acc);stroke-width:2.6;stroke-linejoin:round;stroke-linecap:round}
.rk-dt{fill:var(--card);stroke:var(--acc);stroke-width:2}.rk-dl{fill:var(--acc);stroke:var(--card);stroke-width:3}
.rk-gd{stroke:var(--mute);stroke-width:1;opacity:0}
.rk-tip{position:absolute;pointer-events:none;transform:translate(-50%,-135%);background:var(--ink);color:var(--bg);border-radius:10px;padding:6px 10px;font-size:13px;font-weight:700;white-space:nowrap;box-shadow:var(--sh);opacity:0;transition:opacity .1s;z-index:2}
.rk-tip small{display:block;font-weight:500;opacity:.8}
.rk-eve{padding:26px 8px;text-align:center;margin:0}`;
  document.head.appendChild(st);
})();
const niceStep = (span, n) => { const raw = Math.max(1e-9, span) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const fmtD = (d, o) => new Date(d + 'T12:00').toLocaleDateString(WG.loc, o || {day: 'numeric', month: 'short'});

function evPoints(st) {
  const uid = user.uid, hist = histOf(uid), res = st.res, today = dayStr();
  let pts = [];
  if (st.mode === 'pts') {
    const m = {};
    (st.series || []).forEach(x => { m[x.d] = {d: x.d, v: x.r, tier: x.t}; });
    hist.forEach(x => { if (x.r != null) m[x.d] = {d: x.d, v: x.r, tier: x.t || 0}; });
    if (res && res.rating > 0) m[today] = {d: today, v: res.rating, tier: res.tier};
    pts = Object.values(m);
  } else {
    const m = {};
    hist.forEach(x => { if (x.p) m[x.d] = {d: x.d, v: x.p, n: x.n, tier: x.t || 0}; });
    if (res && res.tier > 0) { const e = snapEntry(res.rating, res.tier); if (e.p) m[e.d] = {d: e.d, v: e.p, n: e.n, tier: e.t}; }
    pts = Object.values(m);
  }
  pts.sort((a, b) => a.d < b.d ? -1 : 1);
  if (st.range > 0 && pts.length > 2) {
    const cut = dayMs(today) - st.range * 864e5, i = pts.findIndex(p => dayMs(p.d) >= cut);
    pts = i < 0 ? pts.slice(-2) : pts.slice(Math.max(0, i - 1));   // on garde le point juste avant, pour que la courbe démarre au bord
  }
  return pts;
}

/* ATTENTION : ici « L » = marge gauche du graphique (un nombre). Pour traduire un texte dans cette fonction, utiliser TR(…), jamais L(…). */
function evSvg(pts, mode) {
  const W = 640, H = 260, L = 46, R = 16, T = 18, B = 30, iw = W - L - R, ih = H - T - B, pos = mode === 'pos';
  const t0 = dayMs(pts[0].d), span = Math.max(1, dayMs(pts[pts.length - 1].d) - t0);
  const X = d => pts.length === 1 ? L + iw / 2 : L + (dayMs(d) - t0) / span * iw;
  const vals = pts.map(p => p.v); let lo = Math.min(...vals), hi = Math.max(...vals);
  if (pos) { lo = Math.max(1, lo - 1); hi += 1; if (hi - lo < 3) hi = lo + 3; }
  else { const pad = Math.max(10, (hi - lo) * .12); lo = Math.max(0, lo - pad); hi += pad; }
  const step = pos ? Math.max(1, Math.round(niceStep(hi - lo, 4))) : niceStep(hi - lo, 4);
  const y0 = pos ? Math.max(1, Math.floor(lo / step) * step) : Math.floor(lo / step) * step, y1 = Math.max(y0 + step, Math.ceil(hi / step) * step);
  const Y = v => pos ? T + (v - y0) / (y1 - y0) * ih : T + (1 - (v - y0) / (y1 - y0)) * ih;   // classement : la 1re place est en haut
  let grid = '';
  for (let v = y0; v <= y1 + 1e-9; v += step) grid += `<line class="rk-gl" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="rk-tx" x="${L - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${pos ? '#' : ''}${Math.round(v)}</text>`;
  let tiers = '';
  if (!pos) TIERS.slice(1).forEach(T2 => { if (T2.min > y0 && T2.min < y1) tiers += `<line class="rk-tl" x1="${L}" x2="${W - R}" y1="${Y(T2.min).toFixed(1)}" y2="${Y(T2.min).toFixed(1)}"/><text class="rk-tx" x="${W - R - 2}" y="${(Y(T2.min) - 4).toFixed(1)}" text-anchor="end" style="opacity:.8">${esc(T2.n)}</text>`; });
  const nx = pts.length === 1 ? 1 : 4;
  let xl = '';
  for (let k = 0; k < nx; k++) {
    const t = pts.length === 1 ? t0 : t0 + span * k / (nx - 1), d = dayStr(t), x = pts.length === 1 ? X(pts[0].d) : L + iw * k / (nx - 1);
    xl += `<text class="rk-tx" x="${x.toFixed(1)}" y="${H - 8}" text-anchor="${pts.length === 1 ? 'middle' : k === 0 ? 'start' : k === nx - 1 ? 'end' : 'middle'}">${esc(fmtD(d))}</text>`;
  }
  const xs = pts.map(p => X(p.d)), ys = pts.map(p => Y(p.v));
  const line = pts.length > 1 ? 'M' + xs.map((x, i) => x.toFixed(1) + ' ' + ys[i].toFixed(1)).join('L') : '';
  const area = pts.length > 1 && !pos ? `<path d="${line}L${xs[xs.length - 1].toFixed(1)} ${T + ih}L${xs[0].toFixed(1)} ${T + ih}Z" fill="url(#rkgr)"/>` : '';
  const dots = pts.map((p, i) => i === pts.length - 1 ? `<circle class="rk-dl" cx="${xs[i].toFixed(1)}" cy="${ys[i].toFixed(1)}" r="6"/>` : pts.length <= 45 ? `<circle class="rk-dt" cx="${xs[i].toFixed(1)}" cy="${ys[i].toFixed(1)}" r="3"/>` : '').join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${TR('Graphique de ton évolution', 'Графік твоєї динаміки')}" focusable="false"><defs><linearGradient id="rkgr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--acc);stop-opacity:.28"/><stop offset="1" style="stop-color:var(--acc);stop-opacity:0"/></linearGradient></defs>
    ${grid}${tiers}${xl}${area}${line ? `<path class="rk-ln" d="${line}"/>` : ''}<line class="rk-gd" id="rkgd" x1="0" x2="0" y1="${T}" y2="${T + ih}"/>${dots}
    <circle class="rk-dl" id="rkgc" r="6" style="opacity:0"/></svg>`;
  return {svg, xs, ys, W, H};
}

function renderEvolution(box, st) {
  if (!box || !user) return;
  const pos = st.mode === 'pos', pts = evPoints(st), res = st.res;
  const rl = {30: L('30 jours', '30 днів'), 90: L('90 jours', '90 днів'), 0: L('tout l’historique', 'всю історію')}[st.range];
  const head = `<h2>${L('Mon évolution', 'Моя динаміка')}</h2>
    <div class="rk-evs"><div class="seg" id="rkevm"><a href="#" data-m="pts" class="${pos ? '' : 'on'}">${L('Points', 'Очки')}</a><a href="#" data-m="pos" class="${pos ? 'on' : ''}">${L('Classement', 'Місце')}</a></div>
      <div class="seg" id="rkevr">${[[30, L('30 j', '30 дн.')], [90, L('90 j', '90 дн.')], [0, L('Tout', 'Усе')]].map(([r, t]) => `<a href="#" data-r="${r}" class="${st.range === r ? 'on' : ''}">${t}</a>`).join('')}</div></div>`;
  let body;
  if (!res || (res.tier === 0 && !pts.length)) {
    body = `<p class="mute rk-eve">${L(`Ton graphique apparaîtra dès que tu seras classé. Note tes charges dans tes séances !`, `Графік з’явиться, щойно ти отримаєш ранг. Записуй ваги в тренуваннях!`)}</p>`;
  } else if (pts.length < 2) {
    body = pos ? `<p class="mute rk-eve">${L(`Ta position mondiale est relevée une fois par jour, à l’ouverture de l’appli. Reviens dans quelques jours pour voir ta courbe monter ou descendre.`, `Твоє місце у світі фіксується раз на день, коли відкриваєш застосунок. Повернись за кілька днів, щоб побачити, як змінюється графік.`)}</p>`
      : `<p class="mute rk-eve">${L(`Il faut au moins deux jours d’entraînement avec des charges pour tracer ta courbe.`, `Щоб побудувати графік, потрібно щонайменше два дні тренувань з вагами.`)}</p>`;
  } else {
    const first = pts[0], last = pts[pts.length - 1], delta = pos ? first.v - last.v : last.v - first.v;
    const best = pos ? Math.min(...pts.map(p => p.v)) : 0, cls = delta > 0 ? 'up' : delta < 0 ? 'down' : '';
    const dtxt = pos ? (delta > 0 ? `▲ ${delta} ${L(`place${delta > 1 ? 's' : ''}`, pl(delta, 'місце', 'місця', 'місць'))}` : delta < 0 ? `▼ ${-delta} ${L(`place${-delta > 1 ? 's' : ''}`, pl(-delta, 'місце', 'місця', 'місць'))}` : L('Stable', 'Без змін'))
      : (delta > 0 ? `+${delta} ${PTS()}` : delta < 0 ? `${delta} ${PTS()}` : L('Stable', 'Без змін'));
    const sub = pos ? L(`sur ${rl} · meilleure place : #${best}`, `за ${rl} · найкраще місце: #${best}`) : L(`sur ${rl}`, `за ${rl}`);
    const e = evSvg(pts, st.mode);
    st.geo = e;
    body = `<div class="rk-evh"><div class="rk-evn">${pos ? '#' + last.v + `<small>${L('sur', 'з')} ${last.n || '…'}</small>` : last.v + `<small>${PTS()}</small>`}</div><div class="rk-evd ${cls}">${dtxt}<small>${sub}</small></div></div>
      <div class="rk-evc" id="rkevc">${e.svg}<div class="rk-tip" id="rkevt"></div></div>`;
  }
  box.innerHTML = `<div class="card rk-ev">${head}${body}</div>`;
  box.querySelectorAll('#rkevm a').forEach(a => a.onclick = ev => { ev.preventDefault(); st.mode = a.dataset.m; renderEvolution(box, st); });
  box.querySelectorAll('#rkevr a').forEach(a => a.onclick = ev => { ev.preventDefault(); st.range = +a.dataset.r; renderEvolution(box, st); });
  const wrap = box.querySelector('#rkevc'); if (!wrap || !st.geo) return;
  const svg = wrap.querySelector('svg'), tip = wrap.querySelector('#rkevt'), gd = svg.querySelector('#rkgd'), gc = svg.querySelector('#rkgc'), {xs, ys, W, H} = st.geo;
  const show = i => {
    const p = pts[i], x = xs[i], y = ys[i];
    gd.setAttribute('x1', x); gd.setAttribute('x2', x); gd.style.opacity = .5; gc.setAttribute('cx', x); gc.setAttribute('cy', y); gc.style.opacity = 1;
    tip.innerHTML = (pos ? `#${p.v}${p.n ? L(' sur ', ' з ') + p.n : ''}` : `${p.v} ${PTS()}`) + `<small>${esc(fmtD(p.d, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'}))}${p.tier ? ' · ' + esc(TIERS[p.tier].n) : ''}</small>`;
    tip.style.left = Math.min(86, Math.max(14, x / W * 100)) + '%'; tip.style.top = y / H * 100 + '%'; tip.style.opacity = 1;
  };
  const hide = () => { gd.style.opacity = 0; gc.style.opacity = 0; tip.style.opacity = 0; };
  const pick = ev => { const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W; let bi = 0; xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(xs[bi] - x)) bi = i; }); show(bi); };
  svg.addEventListener('pointermove', pick); svg.addEventListener('pointerdown', pick); svg.addEventListener('pointerleave', hide);
}

/* ---------- page Classé ---------- */
let rkStopFn = null;
function rkStop() { if (rkStopFn) { try { rkStopFn(); } catch (e) {} rkStopFn = null; } }

async function classePage() {
  rkStop();
  app.innerHTML = `<div class="soc-top"><h1>${icon('trophy')}${L('Classé', 'Рейтинг')}</h1></div><div id="rkme"><div class="card rk-hero"><p class="mute" style="margin:0">${L('Calcul de ton rang…', 'Рахуємо твій ранг…')}</p></div></div>
    <div id="rkev"></div>
    <div class="seg" id="rkt"><a href="#" data-t="all">${L('Mondial', 'Світ')}</a><a href="#" data-t="abo">${L('Amis', 'Друзі')}</a></div><input id="rkq" type="search" placeholder="${L('Rechercher un membre…', 'Пошук учасника…')}" aria-label="${L('Rechercher un membre', 'Пошук учасника')}" autocomplete="off"><div id="rkl"><p class="mute">${L('Chargement…', 'Завантаження…')}</p></div>
    ${isAdmin ? '<div class="card rk-adm"><b>' + L('Administration', 'Адміністрування') + '</b><p class="mute" style="margin:4px 0 10px">' + L('Remet à jour le rang de tous les membres à partir de toutes leurs séances, même ceux qui ne sont pas connectés.', 'Оновлює ранги всіх учасників за всіма їхніми тренуваннями, навіть тих, хто зараз не в мережі.') + '</p><button id="rkall" class="alt" style="width:100%">' + L('Recalculer tous les membres', 'Перерахувати всіх учасників') + '</button><p id="rkallr" class="mute" style="margin:8px 0 0" hidden></p></div>' : ''}
    <details class="card rk-how"><summary>${L('Comment fonctionne le classement ?', 'Як працює рейтинг?')}</summary>
      <p>${L(`Ton <b>rating</b> se calcule avec <b>toutes</b> les charges que tu as notées dans tes séances, anciennes comprises (exercices en kg) et le temps passé à marcher sur tapis. Il se met à jour tout seul à chaque ouverture du classement.`, `Твій <b>рейтинг</b> рахується за <b>всіма</b> вагами, записаними у твоїх тренуваннях, включно зі старими (вправи в кг), і за часом ходьби на доріжці. Він оновлюється сам щоразу, коли відкриваєш рейтинг.`)}</p>
      <p>${L(`<b>Force</b> : pour chacun de tes 18 meilleurs exercices, on prend ta meilleure charge (augmentée selon le nombre de reps, jusqu’à ${REP_CAP} : une série longue en endurance vaut autant qu’une série lourde en force), à laquelle s’ajoute un <b>bonus de séries</b> : plus tu enchaînes de séries sérieuses sur le même exercice dans une séance (jusqu’à ${SET_CAP}), plus le bonus grimpe (jusqu’à +${Math.round(SET_BONUS * 100)} %). Avec 3 séries à ta charge max, tu obtiens déjà 90 % du bonus. Le tout est multiplié par un coefficient. Un exercice où l’on charge facilement (presse, par exemple) rapporte moins de points par kilo qu’un exercice difficile (développé militaire, curl, élévations…). Les exercices aux haltères sont un peu plus valorisés, car la charge est par main.`, `<b>Сила</b>: для кожної з твоїх 18 найкращих вправ береться найкраща вага (з надбавкою за кількість повторів, до ${REP_CAP}: довгий підхід на витривалість цінується так само, як важкий силовий), а до неї додається <b>бонус за підходи</b>: що більше серйозних підходів тієї самої вправи за тренування (до ${SET_CAP}), то більший бонус (до +${Math.round(SET_BONUS * 100)} %). З 3 підходами з максимальною вагою ти вже отримуєш 90 % бонусу. Усе це множиться на коефіцієнт. Вправа, де легко брати велику вагу (наприклад, жим ногами), дає менше очок за кілограм, ніж складна (жим над головою, згинання на біцепс, підйоми…). Вправи з гантелями цінуються трохи вище, бо вага вказується на одну руку.`)}</p>
      <p>${L(`<b>Variété</b> : chaque exercice différent travaillé avec des charges rapporte ${VAR_PT} points (plafonné à ${VAR_CAP}).`, `<b>Різноманітність</b>: кожна окрема вправа з вагами дає очок: ${VAR_PT} (максимум ${VAR_CAP}).`)}</p>
      <p>${L(`<b>Variantes</b> : chaque version d’un exercice compte à part. Aux <b>haltères</b> (« alter »), la charge est par main : sur les exercices de base (développés, rowing, squat, curl…), <b>40 kg aux haltères rapportent autant que 80 kg à la barre</b>. À la <b>machine</b>, à la <b>poulie</b> ou à la <b>Smith</b>, la charge est plus facile à monter : elle rapporte un peu moins qu’à la barre (×0,75).`, `<b>Варіанти</b>: кожна версія вправи рахується окремо. З <b>гантелями</b> вага вказується на одну руку: у базових вправах (жими, тяги, присідання, згинання…) <b>40 кг гантелями дають стільки ж, як 80 кг зі штангою</b>. У <b>тренажері</b>, на <b>блоці</b> чи в <b>Сміті</b> вагу підняти легше, тому вона дає трохи менше, ніж зі штангою (×0,75).`)}</p>
      <p>${L(`<b>Volume</b> : tout ce que tu soulèves au fil des séances ajoute des points (plafonné), pour récompenser la régularité.`, `<b>Обсяг</b>: усе, що ти піднімаєш за всі тренування, додає очки (є максимум), щоб винагородити регулярність.`)}</p>
      <p>${L(`<b>Marche sur tapis</b> : les minutes notées sur un exercice « tapis » ou « marche » rapportent <b>1 point toutes les 3 minutes</b> (séances de base comme séances perso, plafonné à ${WALK_CAP} points).`, `<b>Ходьба на доріжці</b>: хвилини, записані у вправі з доріжкою або ходьбою, дають <b>1 очко за кожні 3 хвилини</b> (у звичайних і власних тренуваннях, максимум очок: ${WALK_CAP}).`)}</p>
      <p>${L(`Il faut au moins ${PLACEMENT} séances avec des charges ou de la marche sur tapis pour être classé. Les autres exercices en minutes et le cardio ne comptent pas. Seules tes charges comptent, pas ton poids de corps.`, `Щоб отримати ранг, потрібно тренувань з вагами або ходьбою на доріжці щонайменше: ${PLACEMENT}. Інші вправи на хвилини та кардіо не враховуються. Рахуються лише твої ваги, а не вага тіла.`)}</p>
      <div class="rk-lad rk-lad-t">${TIERS.map((T, i) => `<div class="${i ? '' : 'none'}"><span class="rk-bg">${badgeSvg(i)}</span><b>${T.n}</b><small>${i ? T.min + ' ' + PTS() : '< ' + TIERS[1].min + ' ' + PTS()}</small></div>`).join('')}</div>
    </details>
    <div class="wg-ad" data-slot="classe"></div>`;
  let res = null, rulesErr = false;
  try { res = await computeRating(user.uid); } catch (e) { $('#rkme').innerHTML = `<div class="card">${L('Erreur :', 'Помилка:')} ${esc(e.message)}</div>`; return; }
  try { await rkLoad(true); await saveMine(res); try { localStorage.setItem('wg_rk_at_' + user.uid, String(Date.now())); } catch (e) {} }
  catch (e) { rulesErr = e && e.code === 'permission-denied'; RK.map[user.uid] = {...(RK.map[user.uid] || {}), uid: user.uid, rating: res.rating, tier: res.tier, sessions: res.sessions}; }
  let [users, fol] = await Promise.all([allUsers(true), db.collection('follows').where('from', '==', user.uid).get().catch(() => ({docs: []}))]);
  const fset = new Set(fol.docs.map(d => d.data().to)); fset.add(user.uid);
  const build = () => Object.values(RK.map).filter(r => r && r.tier > 0 && r.tier < TIERS.length && users[r.uid] && !users[r.uid].blocked)
    .map(r => ({...r, u: users[r.uid]})).sort((a, b) => b.rating - a.rating || (a.at || 0) - (b.at || 0));
  let all = build();
  let tab = 'all', shown = 50;
  const list = () => all.filter(r => tab === 'all' || fset.has(r.uid));

  const drawMe = () => {
    const t = res.tier, T = TIERS[t], nx = TIERS[t + 1], pos = all.findIndex(r => r.uid === user.uid) + 1;
    const lo = t ? T.min : 0, hi = nx ? nx.min : lo, pct = nx ? Math.max(0, Math.min(100, (res.rating - lo) / (hi - lo) * 100)) : 100;
    const need = Math.max(0, PLACEMENT - res.sessions);
    const sub = t === 0 ? (need ? L(`Encore <b>${need}</b> séance${need > 1 ? 's' : ''} avec des charges ou de la marche sur tapis pour être classé.`, `Щоб отримати ранг, залишилося <b>${need}</b> ${pl(need, 'тренування', 'тренування', 'тренувань')} з вагами або ходьбою на доріжці.`) : L(`Encore <b>${Math.max(0, TIERS[1].min - res.rating)}</b> pts pour atteindre ${TIERS[1].n}.`, `Ще <b>${Math.max(0, TIERS[1].min - res.rating)}</b> очк. до рангу «${TIERS[1].n}».`))
      : nx ? L(`Encore <b>${hi - res.rating}</b> pts pour atteindre <b>${nx.n}</b>.`, `Ще <b>${hi - res.rating}</b> очк. до рангу «<b>${nx.n}</b>».`) : L('Rang maximum atteint. Respect.', 'Найвищий ранг досягнуто. Повага!');
    const show = (RK.map[user.uid] || {}).show === true;
    $('#rkme').innerHTML = `${rulesErr ? '<div class="card rk-warn">' + L('Le classement n’est pas encore activé côté serveur : ajoute les règles Firestore de la collection <b>ranks</b> (voir le fichier fourni), puis rouvre cette page.', 'Рейтинг ще не ввімкнено на сервері: додай правила Firestore для колекції <b>ranks</b> (див. наданий файл), а потім відкрий сторінку знову.') + '</div>' : ''}
      <div class="card rk-hero ${t ? 't' + t : 'none'}"><div class="rk-big ${t === 7 ? 'rk-unreal' : ''}">${badgeSvg(t)}</div>
        <div class="rk-info"><span class="kicker">${L('Mon rang', 'Мій ранг')}</span><h2>${T.n}</h2>
          <p class="rk-pts"><b>${res.rating}</b> ${PTS()}${t && pos ? ` · <span>#${pos} ${L('sur', 'з')} ${all.length}</span>` : ''}</p>
          <div class="rk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><i style="width:${pct}%"></i></div>
          <p class="mute rk-sub">${sub}</p>${res.since ? `<p class="mute rk-sub" style="margin-top:4px">${L(`Calculé sur ${res.sessions} séance${res.sessions > 1 ? 's' : ''} depuis le`, `Враховано ${res.sessions} ${pl(res.sessions, 'тренування', 'тренування', 'тренувань')}, починаючи з`)} ${esc(new Date(res.since + 'T12:00').toLocaleDateString(WG.loc, {day: 'numeric', month: 'long', year: 'numeric'}))}${UK() ? '' : '.'}</p>` : ''}</div>
        <label class="chk rk-show" ${t ? '' : 'style="opacity:.55"'}><input id="rksh" type="checkbox" ${show ? 'checked' : ''} ${t ? '' : 'disabled'}> ${t ? L('Afficher mon badge sur mon profil', 'Показувати мій значок у профілі') : L('Badge disponible à partir de Bronze', 'Значок доступний з рангу «Бронза»')}</label>
      </div>
      <div class="rk-lad">${TIERS.slice(1).map((x, i) => `<div class="${i + 1 === t ? 'cur' : i + 1 < t ? 'got' : ''}"><span class="rk-bg">${badgeSvg(i + 1)}</span><b>${x.n}</b><small>${x.min} ${PTS()}</small></div>`).join('')}</div>
      <details class="card rk-det"><summary>${L('Détail de mon score', 'З чого складається мій рахунок')}</summary>
        <div class="stats s3"><div class="stat"><b>${res.strength}</b><span>${L('Force', 'Сила')}</span></div><div class="stat"><b>${res.volume}</b><span>${L('Volume', 'Обсяг')}</span></div><div class="stat"><b>${res.sessions}</b><span>${L('Séances avec charges', 'Тренування з вагами')}</span></div></div>
        ${res.top.length || res.walk ? `<div class="rk-top">${res.variety ? `<div><span><b>${L('Variété', 'Різноманітність')}</b><small>${L(`${res.exos} exercice${res.exos > 1 ? 's' : ''} différent${res.exos > 1 ? 's' : ''} · ${VAR_PT} pts chacun (max ${VAR_CAP})`, `${res.exos} ${pl(res.exos, 'різна вправа', 'різні вправи', 'різних вправ')} · по ${VAR_PT} очк. (макс. ${VAR_CAP})`)}</small></span><b>${res.variety}</b></div>` : ''}${res.walk ? `<div><span><b>${L('Marche sur tapis', 'Ходьба на доріжці')}</b><small>${L(`${res.walkMin} min · 1 pt toutes les 3 min (max ${WALK_CAP})`, `${res.walkMin} хв · 1 очко за 3 хв (макс. ${WALK_CAP})`)}</small></span><b>${res.walk}</b></div>` : ''}${res.top.map(f => `<div><span><b>${esc(f.name)}</b><small>${fmtNum(f.kg)} ${L('kg', 'кг')} × ${f.reps}${f.sets > 1 ? ' · ' + f.sets + ' ' + L('séries', pl(f.sets, 'підхід', 'підходи', 'підходів')) : ''} · ${L('coef', 'коеф.')} ×${fmtNum(f.coef)}</small></span><b>${Math.round(f.pts)}</b></div>`).join('')}</div>` : `<p class="mute">${L('Note des charges dans tes séances : tes meilleurs exercices apparaîtront ici.', 'Записуй ваги в тренуваннях: тут з’являться твої найкращі вправи.')}</p>`}
      </details>`;
    const c = $('#rksh');
    if (c) c.onchange = async () => {
      c.disabled = true;
      try { await saveMine(res, {show: c.checked}); } catch (e) { c.checked = !c.checked; alert(L('Erreur : ', 'Помилка: ') + e.message); }
      c.disabled = false;
    };
  };

  const link = r => '#/profil' + (r.uid === user.uid ? '' : '/' + esc(r.uid));
  const row = (r, i) => {
    RK.mute = true; const b = window.wgBadges ? wgBadges(r.u) : ''; RK.mute = false;
    const me = r.uid === user.uid;
    return `<a class="card item rk-row t${r.tier} ${me ? 'me' : ''}" href="${link(r)}"><span class="rk-n">${i + 1}</span><span class="mem"><span class="rk-ring">${av(r.u)}</span><span><b>${esc(r.u.name || L('Sans nom', 'Без імені'))}${b}${me ? L(' (moi)', ' (я)') : ''}</b><span class="rk-tn">${TIERS[r.tier].n}</span></span></span><span class="rk-sc"><span class="rk-bg ${r.tier === 7 ? 'rk-unreal' : ''}">${badgeSvg(r.tier)}</span><b>${Math.round(r.rating)}<small>${PTS()}</small></b></span></a>`;
  };
  const pod = (r, i) => `<a class="rk-p p${i + 1} t${r.tier}" href="${link(r)}">
    ${i === 0 ? '<svg class="rk-crown" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 18l-1.2-9.5 4.7 4L12 6l4 6.5 4.7-4L19.5 18z" fill="#f5c518" stroke="#b8860b" stroke-width="1" stroke-linejoin="round"/></svg>' : ''}
    <span class="rk-pm"><span class="rk-ring">${av(r.u, 'xl')}</span><i>${i + 1}</i></span><b>${esc(r.u.name ? r.u.name.split(' ')[0] : L('Sans', 'Без імені'))}</b>
    <span class="rk-bg ${r.tier === 7 ? 'rk-unreal' : ''}">${badgeSvg(r.tier)}</span><span class="rk-pp">${Math.round(r.rating)}<small>${PTS()}</small></span><span class="rk-col"></span></a>`;
  let q = '';
  const drawList = () => {
    $('#rkt').querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.t === tab));
    const l = list(), box = $('#rkl'), world = tab === 'all';
    if (!l.length) { box.innerHTML = `<div class="card pg-e mute">${world ? L('Personne n’est encore classé. Note tes charges dans tes séances pour ouvrir le bal !', 'Поки що ніхто не має рангу. Записуй ваги в тренуваннях і стань першим!') : L('Aucun de tes amis n’est encore classé. Abonne-toi à des membres avec la loupe de l’onglet Social.', 'Ніхто з твоїх друзів ще не має рангу. Підпишись на учасників через лупу на вкладці «Спільнота».')}</div>`; return; }
    const head = `<p class="rk-cnt mute"><span class="rk-live" title="${L('Mis à jour en temps réel', 'Оновлюється в реальному часі')}">${L('En direct', 'Наживо')}</span> ${world ? L(`${l.length} classé${l.length > 1 ? 's' : ''} dans le monde`, `Учасників з рангом у світі: ${l.length}`) : L(`${l.length} classé${l.length > 1 ? 's' : ''} parmi tes amis`, `Друзів з рангом: ${l.length}`)}</p>`;
    if (q) {
      const f = l.map((r, i) => ({r, i})).filter(x => (x.r.u.name || '').toLowerCase().includes(q));
      box.innerHTML = f.length ? f.map(x => row(x.r, x.i)).join('') : `<p class="mute">${L('Aucun membre classé avec ce nom.', 'Немає учасників з рангом із таким іменем.')}</p>`; return;
    }
    const top3 = l.length >= 3 ? l.slice(0, 3) : [], from = top3.length ? 3 : 0;
    box.innerHTML = `${head}${top3.length ? `<div class="rk-pod">${[1, 0, 2].map(i => pod(top3[i], i)).join('')}</div>` : ''}
      ${l.slice(from, shown).map((r, i) => row(r, i + from)).join('')}
      ${l.length > shown ? '<p><button class="alt" id="rkmore" style="width:100%">' + L('Voir plus', 'Показати більше') + '</button></p>' : ''}
      ${l.some(r => r.uid === user.uid) && !l.slice(0, shown).some(r => r.uid === user.uid) ? '<p><button class="alt" id="rkme2" style="width:100%">' + L('Voir ma position', 'Показати моє місце') + '</button></p>' : ''}`;
    if ($('#rkmore')) $('#rkmore').onclick = () => { shown += 50; drawList(); };
    if ($('#rkme2')) $('#rkme2').onclick = () => { shown = l.length; drawList(); const m = box.querySelector('.rk-row.me'); if (m) m.scrollIntoView({behavior: 'smooth', block: 'center'}); };
  };
  $('#rkt').querySelectorAll('a').forEach(a => a.onclick = e => { e.preventDefault(); tab = a.dataset.t; shown = 50; drawList(); });
  $('#rkq').oninput = e => { q = e.target.value.trim().toLowerCase(); drawList(); };
  const evSt = {mode: 'pts', range: 90, series: null, res};
  const drawEv = () => { evSt.res = res; renderEvolution($('#rkev'), evSt); };
  drawMe(); drawList(); drawEv();
  computeSeries(user.uid).then(sr => { evSt.series = sr; if ($('#rkev')) drawEv(); }).catch(() => { evSt.series = []; if ($('#rkev')) drawEv(); });
  if (!$('#rkl')) return;
  /* temps réel : la page s'abonne au flux permanent (rkStart) — aucun délai, aucune relecture.
     - un membre change de rang → la liste se redessine aussitôt ;
     - je modifie mes charges / séances → mon score est recalculé (voir syncMine) et la page suit. */
  let tr = null;
  const live = () => { const c = document.querySelector('.rk-cnt'); if (c && !c.querySelector('.rk-live')) c.insertAdjacentHTML('afterbegin', `<span class="rk-live" title="${L('Mis à jour en temps réel', 'Оновлюється в реальному часі')}">${L('En direct', 'Наживо')}</span> `); };
  const redraw = () => { clearTimeout(tr); tr = setTimeout(() => { if (!$('#rkl')) return; all = build(); drawMe(); drawList(); live(); if (res && res.tier > 0) { recordSnap(res.rating, res.tier).catch(() => {}); } drawEv(); }, 60); };
  const offB = RKB.on(async (t, d) => {
    if (!$('#rkl')) return;
    if (t === 'mine') res = d;
    else {
      if (Object.keys(RK.map).some(id => !users[id])) { try { users = await allUsers(true); } catch (e) {} }
      const mine = RK.map[user.uid];
      if (mine && Math.round(mine.rating) !== res.rating) { try { res = await computeRating(user.uid); } catch (e) {} }
    }
    redraw();
  });
  live();
  rkStopFn = () => { offB(); clearTimeout(tr); };
  try { pageUnsub = rkStopFn; } catch (e) {}
  if ($('#rkall')) $('#rkall').onclick = async () => {
    const b = $('#rkall'), r = $('#rkallr'); b.disabled = true; b.textContent = L('Calcul en cours…', 'Триває обчислення…');
    try { const n = await recomputeAll(); r.textContent = L(n + ' membre' + (n > 1 ? 's' : '') + ' mis à jour.', 'Оновлено учасників: ' + n + '.'); r.hidden = false; await rkLoad(true); setTimeout(classePage, 1200); }
    catch (e) { r.textContent = L('Erreur pendant la ', 'Помилка під час ') + (e.step || L('opération', 'операції')) + L(' : ', ': ') + e.message + (e.code === 'permission-denied' ? L(' — publie la dernière version de firestore.rules.', ' — опублікуй останню версію firestore.rules.') : ''); r.hidden = false; b.disabled = false; b.textContent = L('Recalculer tous les membres', 'Перерахувати всіх учасників'); }
  };
}

window.rkLoad = rkLoad;
window.rkBadgeHtml = rkBadgeHtml;
window.rkProfileChip = rkProfileChip;
window.classePage = classePage;
window.__rk = {computeRating, rate, famOf, tierOf, minOf, isWalk, TIERS};
})();
