/* WeakGym — Boutique & WeakCoin.
   Fichier à part, chargé par index.html (après social.js). Il s'appuie sur les variables globales du site
   (user, db, app, $, esc, myProf, isAdmin, today…) et sur les règles Firestore « WeakCoin » :
   - wallet/<uid>            : { uid, earned, spent, last, lastKind }  (solde = earned − spent)
   - wcClaims/<uid>_<type>_<réf> : preuve d'un gain (séance terminée = 20, pesée du jour = 5)
   - wcBuys/<uid>_<article>  : preuve d'un achat (au prix exact de shop/<article>)
   - users/<uid>.items       : articles possédés (jamais retirés)
   - shop/<article>          : prix officiels, synchronisés quand l'admin ouvre la boutique.

   POUR AJOUTER UN ARTICLE : ajoute une ligne dans CATALOG (et, si c'est un badge, dans WC_BADGES). */
(() => {
'use strict';

/* ---------- catalogue ---------- */
const REWARD = {seance: 20, poids: 5, quete: 25};   // doit rester identique aux règles Firestore
window.WC_REWARD = REWARD;
const CATALOG = [
  {id: 'badge-boutique', type: 'badge', name: 'Badge Boutique', price: 250,
   desc: 'Un badge exclusif affiché à côté de ton nom, sur ton profil et tes publications. À toi pour toujours.'},
  {id: 'badge-flamme', type: 'badge', name: 'Badge Flamme', price: 100,
   desc: 'Pour ceux qui ne lâchent rien : une flamme à côté de ton nom, sur ton profil et tes publications.'},
  {id: 'badge-haltere', type: 'badge', name: 'Badge Haltère', price: 500,
   desc: 'L’emblème des acharnés de la fonte, affiché à côté de ton nom. À toi pour toujours.'},
  {id: 'badge-couronne', type: 'badge', name: 'Badge Couronne', price: 1000,
   desc: 'Le badge le plus rare de WeakGym. Réservé à ceux qui vont au bout.'}
];

/* ---------- badges de boutique (en plus des badges admin de social.js) ---------- */
const SEAL = '<rect x="4" y="4" width="16" height="16" rx="4" fill="currentColor"/><rect x="4" y="4" width="16" height="16" rx="4" fill="currentColor" transform="rotate(45 12 12)"/>';
const WC_BADGES = {
  'badge-boutique': {
    label: 'Badge Boutique', color: '#8b5cf6',
    mark: '<circle cx="12" cy="12" r="4.6" fill="none" stroke="#fff" stroke-width="1.7"/><rect x="10.9" y="9.3" width="2.4" height="5.4" rx=".8" fill="#fff" transform="translate(12 12) skewX(-12) translate(-12 -12)"/>'
  }
};
WC_BADGES['badge-flamme'] = {label: 'Badge Flamme', color: '#f97316',
  mark: '<path fill="#fff" d="M12 6.4c.7 2.1 2.9 3.1 2.9 5.7a2.9 2.9 0 0 1-5.8 0c0-1.2.5-2 1.1-2.7.2 1 .8 1.4 1.3 1.4-.2-1.600-.2-3 .5-4.400z"/>'};
WC_BADGES['badge-haltere'] = {label: 'Badge Haltère', color: '#0ea5e9',
  mark: '<path fill="#fff" d="M7.4 9.6h1.4v4.8H7.400zM15.200 9.600h1.400v4.800h-1.400zM9.300 8.400h1.400v7.200H9.300zM13.300 8.400h1.400v7.200h-1.400zM10.700 11.300h2.600v1.400h-2.600z"/>'};
WC_BADGES['badge-couronne'] = {label: 'Badge Couronne', color: '#eab308',
  mark: '<path fill="#fff" d="M7 15.600V9.400l2.600 2.300L12 8l2.400 3.700L17 9.400v6.200z"/>'};
/* badge obtenu par la connexion quotidienne (pas dans CATALOG : il ne s'achète pas ; id identique aux règles Firestore et à connexion.js) */
WC_BADGES['badge-assidu'] = {label: 'Badge Assidu', color: '#10b981',
  mark: '<rect x="7" y="8.200" width="10" height="8.800" rx="1.800" fill="none" stroke="#fff" stroke-width="1.300"/><path fill="#fff" d="M7 10a1.800 1.800 0 0 1 1.800-1.800h6.400A1.800 1.800 0 0 1 17 10v1.300H7z"/><path d="M9.600 6.900v2.300M14.400 6.900v2.300" stroke="#fff" stroke-width="1.300" stroke-linecap="round"/><path fill="none" stroke="#fff" stroke-width="1.350" stroke-linecap="round" stroke-linejoin="round" d="M9.700 14.200l1.700 1.700 3-3.200"/>'};
/* badge obtenu avec le calendrier de l'Avent (pas dans CATALOG : il ne s'achète pas ; id identique aux règles Firestore et à noel.js) */
WC_BADGES['badge-noel'] = {label: 'Badge Noël WeakGym', color: '#dc2626',
  mark: '<polygon fill="#fff" points="12,6 14.4,9.2 13.2,9.2 15.4,12.2 13.9,12.2 16.4,15.4 7.6,15.4 10.1,12.2 8.6,12.2 10.8,9.2 9.6,9.2"/><rect fill="#fff" x="11.1" y="15.4" width="1.8" height="1.6"/>'};
/* badges de palier : se récupèrent quand la quête correspondante est validée (mêmes identifiants dans les règles Firestore) */
const EARN = {'badge-machine': 'seance10', 'badge-acier': 'poids10', 'badge-tirelire': 'cumul1000', 'badge-veteran': 'age90'};
[['badge-machine', 'Badge Machine', '#ef4444', '<path fill="#fff" d="M13 5l-6 8h4l-1 6 7-9h-4z"/>'],
 ['badge-acier', 'Badge Mental d’acier', '#64748b', '<path fill="#fff" d="M12 6l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V8z"/>'],
 ['badge-tirelire', 'Badge Tirelire', '#ec4899', '<path fill="#fff" d="M12 6l5 5-5 7-5-7z"/>'],
 ['badge-veteran', 'Badge Vétéran', '#14b8a6', '<path fill="#fff" d="M12 6l1.8 3.8 4.2.5-3.1 2.9.8 4.1-3.7-2-3.7 2 .8-4.1L6 10.300l4.200-.5z"/>']
].forEach(([k, label, color, mark]) => { WC_BADGES[k] = {label, color, mark}; });
const badgeSvg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${SEAL}${WC_BADGES[k].mark}</svg>`;
/* appelé par wgBadges() de social.js : renvoie les badges de boutique possédés par un membre */
window.wcBadgesHtml = u => !u || !Array.isArray(u.items) ? '' : Object.keys(WC_BADGES).filter(k => u.items.includes(k) && !(u.badgesOff || []).includes(k)).map(k =>
  `<span class="vb" style="color:${WC_BADGES[k].color}" role="img" aria-label="${WC_BADGES[k].label}" title="${WC_BADGES[k].label} · ${k === 'badge-assidu' ? 'obtenu par la connexion quotidienne' : k === 'badge-noel' ? 'obtenu avec le calendrier de l’Avent' : EARN[k] ? 'débloqué en terminant une quête' : 'acheté avec des WeakCoins'}">${badgeSvg(k)}</span>`).join('');

/* ---------- logo WeakCoin : pièce aux couleurs de l'appli, avec la barre penchée du logo WeakGym ---------- */
const coin = (px = 20) => `<svg class="wc-coin" width="${px}" height="${px}" viewBox="0 0 48 48" role="img" aria-label="WeakCoin"><circle cx="24" cy="24" r="22" style="fill:var(--acc)"/><circle cx="24" cy="24" r="17.5" fill="none" stroke="var(--acc-ink)" stroke-opacity=".45" stroke-width="1.8"/><rect x="19" y="13" width="10" height="22" rx="3.4" style="fill:var(--acc-ink)" transform="translate(24 24) skewX(-12) translate(-24 -24)"/></svg>`;
const fmtN = n => Number(n || 0).toLocaleString('fr-FR');

/* ---------- styles ---------- */
const st = document.createElement('style');
st.textContent = `
.wc-coin{flex:none;vertical-align:middle;display:inline-block}
.wc-bal{display:flex;align-items:center;gap:16px;padding:20px;border-color:color-mix(in srgb,var(--acc) 45%,var(--line));box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 10%,transparent)}
.wc-bal .wc-coin{width:64px;height:64px}
.wc-bal small{display:block;color:var(--mute);font-weight:600}
.wc-bal b{display:block;font:800 clamp(34px,9vw,48px)/1 var(--hf);letter-spacing:-.03em}
.wc-bal b span{font-size:.42em;letter-spacing:0;color:var(--mute);font-weight:700;margin-left:6px}
.wc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;margin:12px 0}
.wc-it{position:relative;display:flex;flex-direction:column;gap:10px;margin:0;overflow:hidden}
.wc-it.own{border-color:color-mix(in srgb,var(--ok) 55%,var(--line))}
.wc-ph{display:grid;place-items:center;height:110px;border-radius:12px;background:radial-gradient(circle at 50% 40%,color-mix(in srgb,var(--acc) 14%,var(--soft)),var(--soft))}
.wc-ph svg{width:72px;height:72px;filter:drop-shadow(0 6px 10px rgba(0,0,0,.22))}
.wc-it h3{font:700 19px var(--hf);letter-spacing:-.01em;margin:0}
.wc-it p{margin:0;color:var(--mute);font-size:14px}
.wc-pr{display:inline-flex;align-items:center;gap:6px;font:800 20px var(--hf)}
.wc-ft{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:auto}
.wc-own{position:absolute;top:12px;right:-34px;transform:rotate(38deg);background:var(--ok);color:#fff;font-weight:700;font-size:12px;padding:3px 38px;letter-spacing:.02em}
.wc-how{list-style:none;padding:0;margin:0}
.wc-how li{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.wc-how li:first-child{border-top:0}
.wc-how li span{flex:1}
.wc-how em.neg{color:var(--bad)}
.wc-how em{font-style:normal;font:800 18px var(--hf);color:var(--acc);display:inline-flex;align-items:center;gap:5px}
.wc-empty{text-align:center;color:var(--mute);padding:26px 18px}
.wc-win{text-align:center}
.wc-win .wc-big{position:relative;display:grid;place-items:center;width:120px;height:120px;margin:6px auto 10px}
.wc-win .wc-big svg{width:100px;height:100px;filter:drop-shadow(0 10px 16px rgba(0,0,0,.3));animation:wcpop .6s cubic-bezier(.2,1.4,.4,1) both}
.wc-win .wc-big i{position:absolute;width:8px;height:8px;border-radius:50%;background:var(--acc);opacity:0;animation:wcspark .9s ease-out .25s both}
.wc-win h2{margin:6px 0 4px}
@keyframes wcpop{from{transform:scale(.2) rotate(-30deg);opacity:0}to{transform:none;opacity:1}}
@keyframes wcspark{0%{opacity:1;transform:translate(0,0) scale(1)}100%{opacity:0;transform:translate(var(--x),var(--y)) scale(.3)}}
.wc-net{display:inline-grid;place-items:center;border-radius:28%;flex:none;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12)}
.wc-nets{display:flex;flex-wrap:wrap;gap:12px}.wc-nets a{display:inline-block;transition:transform .15s}.wc-nets a:hover{transform:translateY(-2px)}.wc-nets .off{opacity:.35;filter:grayscale(1)}
.wc-q{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:10px 0}
.wc-q .wc-qt{flex:1 1 170px;min-width:0}.wc-q .wc-qt b{font-weight:600}
.wc-q em{font-style:normal;font:800 18px var(--hf);color:var(--acc);display:inline-flex;align-items:center;gap:5px}
.wc-q.dn{opacity:.75}
.wc-net .ic{width:56%;height:56%}
.wc-gh{font:700 16px var(--hf);color:var(--mute);margin:20px 0 4px;letter-spacing:-.01em}
.wc-dh{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:20px}
.wc-dh .wc-gh{margin:0 0 4px}
.wc-cd{font-weight:600;font-size:14px;color:var(--mute)}.wc-cd b{font:800 16px var(--hf);color:var(--acc);font-variant-numeric:tabular-nums;margin-left:4px}
.wc-cam{position:relative;margin:10px auto;border-radius:14px;overflow:hidden;background:#000;aspect-ratio:3/4;max-height:58vh;width:auto}
.wc-cam video,.wc-cam canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.wc-cam.mir video,.wc-cam.mir canvas{transform:scaleX(-1)}
.wc-cnt{position:absolute;left:10px;top:10px;display:flex;align-items:baseline;gap:6px;background:rgba(0,0,0,.55);color:#fff;border-radius:12px;padding:4px 12px}
.wc-cnt b{font:800 38px/1 var(--hf)}.wc-cnt span{font-weight:600;opacity:.8}
.wc-cs{min-height:3em;margin:6px 0 0;text-align:center;font-weight:600}
#wc-toast{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translate(-50%,30px);opacity:0;z-index:80;display:flex;align-items:center;gap:10px;background:var(--card);color:var(--ink);border:1px solid color-mix(in srgb,var(--acc) 55%,var(--line));border-radius:99px;padding:10px 18px 10px 12px;font-weight:600;box-shadow:var(--sh);transition:transform .3s cubic-bezier(.2,.8,.3,1),opacity .3s;pointer-events:none;max-width:calc(100vw - 24px)}
#wc-toast.on{transform:translate(-50%,0);opacity:1}
@media(max-width:600px){#wc-toast{bottom:calc(92px + env(safe-area-inset-bottom))}}
.wc-more>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:10px;margin:10px 0 0;padding:12px 16px;border:1px solid var(--line);border-radius:14px;background:var(--soft);font-weight:600;user-select:none}
.wc-more>summary::-webkit-details-marker{display:none}
.wc-more>summary::after{content:'';flex:none;width:8px;height:8px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);margin:-4px 4px 0 0;transition:transform .2s}
.wc-more[open]>summary::after{transform:rotate(225deg);margin-top:4px}
.wc-more>summary:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.wc-more:not([open]) .wc-mc,.wc-more[open] .wc-mo{display:none}
.wc-more>.wc-how li:first-child{border-top:1px solid var(--line)}
`;
document.head.appendChild(st);

/* ---------- bandeau déroulant : au-delà de `keep` éléments, le reste est replié dans un <details> ---------- */
const openMore = new Set();   // bandeaux ouverts (gardés ouverts quand la page se redessine)
function foldHtml(key, items, keep = 3, noun = 'éléments', wrap = s => s) {
  if (items.length <= keep) return wrap(items.join(''));
  const rest = items.slice(keep);
  return wrap(items.slice(0, keep).join('')) +
    `<details class="wc-more" data-k="${esc(key)}" ${openMore.has(key) ? 'open' : ''}><summary><span class="wc-mo">Voir les ${rest.length} autres ${noun}</span><span class="wc-mc">Masquer</span></summary>${wrap(rest.join(''))}</details>`;
}
function wireFolds() {
  app.querySelectorAll('details.wc-more').forEach(d => { d.ontoggle = () => { d.open ? openMore.add(d.dataset.k) : openMore.delete(d.dataset.k); }; });
}

/* ---------- petite fenêtre (même rendu que les autres feuilles de l'appli) ---------- */
function wcSheet(html) {
  const el = document.createElement('div'); el.className = 'modal';
  el.innerHTML = `<div class="sheet" role="dialog">${html}</div>`;
  document.body.appendChild(el);
  const onKey = e => { if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('keydown', onKey); el.remove(); };
  el.onclick = e => { if (e.target === el) close(); };
  document.addEventListener('keydown', onKey);
  return {el, q: s => el.querySelector(s), close};
}

/* ---------- message flash « +20 WeakCoins » ---------- */
let lastBal = null;   // solde juste après le dernier gain (calculé dans la transaction, sans lecture en plus)
/* « +20 WeakCoins · Séance terminée » -> carte animée : pièce qui tourne, compteur, solde et objectif suivant */
function wcToast(text) {
  const m = /^\+(\d+) WeakCoins · (.+)$/.exec(text);
  if (!window.wgToast) return wcToastOld(text);
  if (!m) return wgToast({kind: 'info', title: text});
  const n = +m[1], bal = lastBal; lastBal = null;
  const extra = document.createElement('div'); extra.className = 'wgt-g';
  let fill = null;
  if (bal != null) {
    const s = document.createElement('span'); s.className = 'wgt-s'; s.textContent = 'Solde : ' + fmtN(bal) + ' WeakCoins'; extra.appendChild(s);
    const owned = (myProf && myProf.items) || [], goal = CATALOG.filter(i => !owned.includes(i.id)).sort((a, b) => a.price - b.price)[0];
    if (goal) {
      const bar = document.createElement('i'); fill = document.createElement('b'); bar.appendChild(fill); extra.appendChild(bar);
      const l = document.createElement('span'); l.className = 'wgt-s';
      l.textContent = bal >= goal.price ? 'Tu peux t’offrir : ' + goal.name + ' !' : 'Plus que ' + fmtN(goal.price - bal) + ' pour ' + goal.name;
      extra.appendChild(l);
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = Math.min(100, Math.round(bal / goal.price * 100)) + '%'; }));
    }
  }
  const el = wgToast({kind: 'coin', icon: coin(48), title: '+' + n + ' WeakCoins', text: m[2], extra, href: '#/boutique', ms: 6000});
  const t = el.querySelector('.wgt-t'); if (t) wgCount(t, 0, n, 600, v => '+' + v + ' WeakCoins');
}
let toastT = 0;
function wcToastOld(text) {
  let t = document.getElementById('wc-toast');
  if (!t) { t = document.createElement('div'); t.id = 'wc-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.innerHTML = coin(26) + '<span></span>'; t.lastChild.textContent = text;
  void t.offsetWidth; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200);
}

/* ---------- portefeuille ---------- */
async function getWallet() {
  try { const d = await db.collection('wallet').doc(user.uid).get(); const w = d.exists ? d.data() : {}; return {earned: w.earned || 0, spent: w.spent || 0}; }
  catch (e) { return {earned: 0, spent: 0, err: true}; }
}
const balanceOf = w => Math.max(0, w.earned - w.spent);

/* Gain : crée la preuve (wcClaims) ET augmente le solde dans la même transaction. Une seule fois par séance / par jour. */
async function claim(kind, ref, amount = REWARD[kind], extra = {}) {
  const uid = user.uid, id = `${uid}_${kind}_${ref}`;
  const cref = db.collection('wcClaims').doc(id), wref = db.collection('wallet').doc(uid);
  let gained = false;
  await db.runTransaction(async tx => {
    gained = false;
    if ((await tx.get(cref)).exists) return;
    const w = await tx.get(wref), d = w.exists ? w.data() : null;
    lastBal = d ? (d.earned || 0) + amount - (d.spent || 0) : amount;
    tx.set(cref, {uid, kind, ref, amount, at: Date.now(), ...extra});
    if (d) tx.update(wref, {earned: (d.earned || 0) + amount, last: id, lastKind: 'claim'});
    else tx.set(wref, {uid, earned: amount, spent: 0, last: id, lastKind: 'claim'});
    gained = true;
  });
  return gained ? amount : 0;
}
const tried = new Set();
async function tryClaim(kind, ref, label, amount) {
  const k = kind + ':' + ref; if (!user || tried.has(k)) return;
  tried.add(k);
  try { const n = await claim(kind, ref, amount); if (n) wcToast(`+${n} WeakCoins · ${label}`); }
  catch (e) { tried.delete(k); console.info('WeakCoin : gain non crédité', e && e.code); }
}
/* appelé par index.html quand une séance est enregistrée : récompense si tous les exercices sont cochés */
window.wcSession = async (sid, total, done, req) => {
  const d = done || {}, n = Object.values(d).filter(v => v === true).length;
  // avec des exercices optionnels, seuls les obligatoires (req) doivent être cochés
  const full = req ? n > 0 && Object.keys(req).every(k => d[k] === true) : n >= total;
  if (total > 0 && full) await tryClaim('seance', sid, 'Séance terminée');
  if (req) for (let k = 0; k < total; k++) if (!req[k] && d[k] === true) await tryClaim('bonus', `${sid}_${k}`, 'Exercice optionnel', 5);
};
/* appelé par index.html quand la pesée du jour est enregistrée */
window.wcWeight = date => { if (date === today()) tryClaim('poids', date, 'Pesée du jour'); };

/* ---------- achat : preuve d'achat + débit + article ajouté, dans la même transaction ---------- */
async function buy(item, price) {
  const uid = user.uid, bid = `${uid}_${item.id}`;
  const bref = db.collection('wcBuys').doc(bid), wref = db.collection('wallet').doc(uid), uref = db.collection('users').doc(uid);
  await db.runTransaction(async tx => {
    if ((await tx.get(bref)).exists) throw new Error('Tu possèdes déjà cet article.');
    const w = await tx.get(wref), d = w.exists ? w.data() : {earned: 0, spent: 0};
    if ((d.earned || 0) - (d.spent || 0) < price) throw new Error('Solde insuffisant.');
    tx.set(bref, {uid, item: item.id, price, at: Date.now()});
    tx.update(wref, {spent: (d.spent || 0) + price, last: bid, lastKind: 'buy'});
    tx.update(uref, {items: firebase.firestore.FieldValue.arrayUnion(item.id)});
  });
  myProf.items = [...new Set([...(myProf.items || []), item.id])];
}


/* ---------- réseaux de WeakGym (liens saisis par l'admin dans shop : collection socials/<réseau>) ---------- */
/* tracés officiels des logos (jeu Simple Icons, domaine public CC0) ; Facebook = pastille bleue complète, les autres = glyphe blanc sur la couleur de la marque */
const NETS = [
  {id: 'instagram', name: 'Instagram', bg: 'linear-gradient(45deg,#f9ce34,#ee2a7b 55%,#6228d7)', ph: 'https://www.instagram.com/…', d: 'M7.03.084c-1.277.06-2.149.264-2.91.563a5.9 5.9 0 0 0-2.124 1.388 5.9 5.9 0 0 0-1.38 2.127C.321 4.926.12 5.8.064 7.076s-.069 1.688-.063 4.947.021 3.667.083 4.947c.061 1.277.264 2.149.563 2.911.308.789.72 1.457 1.388 2.123a5.9 5.9 0 0 0 2.129 1.38c.763.295 1.636.496 2.913.552 1.278.056 1.689.069 4.947.063s3.668-.021 4.947-.082c1.28-.06 2.147-.265 2.91-.563a5.9 5.9 0 0 0 2.123-1.388 5.9 5.9 0 0 0 1.38-2.129c.295-.763.496-1.636.551-2.912.056-1.28.07-1.69.063-4.948-.006-3.258-.02-3.667-.081-4.947-.06-1.28-.264-2.148-.564-2.911a5.9 5.9 0 0 0-1.387-2.123 5.86 5.86 0 0 0-2.128-1.38C19.074.322 18.202.12 16.924.066 15.647.009 15.236-.006 11.977 0S8.31.021 7.03.084m.14 21.693c-1.17-.05-1.805-.245-2.228-.408a3.7 3.7 0 0 1-1.382-.895 3.7 3.7 0 0 1-.9-1.378c-.165-.423-.363-1.058-.417-2.228-.06-1.264-.072-1.644-.08-4.848-.006-3.204.006-3.583.061-4.848.05-1.169.246-1.805.408-2.228.216-.561.477-.96.895-1.382a3.7 3.7 0 0 1 1.379-.9c.423-.165 1.057-.361 2.227-.417 1.265-.06 1.644-.072 4.848-.08 3.203-.006 3.583.006 4.85.062 1.168.05 1.804.244 2.227.408.56.216.96.475 1.382.895s.681.817.9 1.378c.165.422.362 1.056.417 2.227.06 1.265.074 1.645.08 4.848.005 3.203-.006 3.583-.061 4.848-.051 1.17-.245 1.805-.408 2.23-.216.56-.477.96-.896 1.38a3.7 3.7 0 0 1-1.378.9c-.422.165-1.058.362-2.226.418-1.266.06-1.645.072-4.85.079s-3.582-.006-4.848-.06m9.783-16.192a1.44 1.44 0 1 0 1.437-1.442 1.44 1.44 0 0 0-1.437 1.442M5.839 12.012a6.161 6.161 0 1 0 12.323-.024 6.162 6.162 0 0 0-12.323.024M8 12.008A4 4 0 1 1 12.008 16 4 4 0 0 1 8 12.008'},
  {id: 'tiktok', name: 'TikTok', bg: '#000', ph: 'https://www.tiktok.com/@…', d: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07'},
  {id: 'youtube', name: 'YouTube', bg: '#f00', ph: 'https://www.youtube.com/@…', d: 'M23.498 6.186a3.02 3.02 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.02 3.02 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.02 3.02 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.02 3.02 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814M9.545 15.568V8.432L15.818 12z'},
  {id: 'snapchat', name: 'Snapchat', bg: '#fffc00', ph: 'https://www.snapchat.com/add/…', stroke: '#111', d: 'M12.206.793c.99 0 4.347.276 5.93 3.821.529 1.193.403 3.219.299 4.847l-.003.06c-.012.18-.022.345-.03.51.075.045.203.09.401.09.3-.016.659-.12 1.033-.301a1 1 0 0 1 .464-.104c.182 0 .359.029.509.09.45.149.734.479.734.838q.022.674-1.213 1.168c-.089.029-.209.075-.344.119-.45.135-1.139.36-1.333.81-.09.224-.061.524.12.868l.015.015c.06.136 1.526 3.475 4.791 4.014.255.044.435.27.42.509a.6.6 0 0 1-.045.225c-.24.569-1.273.988-3.146 1.271-.059.091-.12.375-.164.57-.029.179-.074.36-.134.553-.076.271-.27.405-.555.405h-.03a3 3 0 0 1-.538-.074 6 6 0 0 0-1.273-.135c-.3 0-.599.015-.913.074-.6.104-1.123.464-1.723.884-.853.599-1.826 1.288-3.294 1.288-.06 0-.119-.015-.18-.015h-.149c-1.468 0-2.427-.675-3.279-1.288-.599-.42-1.107-.779-1.707-.884a7 7 0 0 0-.928-.074c-.54 0-.958.089-1.272.149a3 3 0 0 1-.54.074c-.374 0-.523-.224-.583-.42-.061-.192-.09-.389-.135-.567-.046-.181-.105-.494-.166-.57-1.918-.222-2.95-.642-3.189-1.226a.6.6 0 0 1-.055-.225.496.496 0 0 1 .42-.509c3.264-.54 4.73-3.879 4.791-4.02l.016-.029c.18-.345.224-.645.119-.869-.195-.434-.884-.658-1.332-.809a2 2 0 0 1-.346-.119c-1.107-.435-1.257-.93-1.197-1.273.09-.479.674-.793 1.168-.793.146 0 .27.029.383.074.42.194.789.3 1.104.3.234 0 .384-.06.465-.105l-.046-.569c-.098-1.626-.225-3.651.307-4.837C7.392 1.077 10.739.807 11.727.807l.419-.015h.06z'},
  {id: 'facebook', name: 'Facebook', bg: '#1877f2', ph: 'https://www.facebook.com/…', full: true, d: 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a9 9 0 0 1 1.141.195v3.325a9 9 0 0 0-.653-.036 27 27 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.7 1.7 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647'},
  {id: 'x', name: 'X', bg: '#000', ph: 'https://x.com/…', d: 'M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z'},
  {id: 'discord', name: 'Discord', bg: '#5865f2', ph: 'https://discord.gg/…', d: 'M20.317 4.37a19.8 19.8 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.3 18.3 0 0 0-5.487 0 13 13 0 0 0-.617-1.25.08.08 0 0 0-.079-.037A19.7 19.7 0 0 0 3.677 4.37a.1.1 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.08.08 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.08.08 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13 13 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10 10 0 0 0 .372-.292.07.07 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.07.07 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.08.08 0 0 0 .084.028 19.8 19.8 0 0 0 6.002-3.03.08.08 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.03M8.02 15.33c-1.182 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418m7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418'}
];
const netLogo = (n, px = 40) => n.full
  ? `<span class="wc-net" style="width:${px}px;height:${px}px;background:#fff;border-radius:50%"><svg viewBox="0 0 24 24" width="${px}" height="${px}" aria-hidden="true"><path fill="${n.bg}" d="${n.d}"/></svg></span>`
  : `<span class="wc-net" style="width:${px}px;height:${px}px;background:${n.bg}"><svg viewBox="0 0 24 24" width="${Math.round(px * .6)}" height="${Math.round(px * .6)}" aria-hidden="true"><path fill="#fff" ${n.stroke ? `stroke="${n.stroke}" stroke-width=".7" stroke-linejoin="round"` : ''} d="${n.d}"/></svg></span>`;
const okLink = u => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password; } catch (e) { return false; } };
async function loadSocials() {
  const out = {};
  try { (await db.collection('socials').get()).docs.forEach(d => { const u = d.data().url; if (NETS.some(n => n.id === d.id) && okLink(u)) out[d.id] = u; }); } catch (e) {}
  return out;
}
/* modale admin : saisir / modifier / effacer les liens */
function editSocials(links, done) {
  const m = wcSheet(`<h2 style="margin-top:0">Liens des réseaux WeakGym</h2>
    <p class="mute" style="margin:0 0 6px">Laisse vide pour retirer un réseau. Chaque réseau renseigné devient une quête (+${REWARD.quete} WeakCoins) dans la boutique.</p>
    ${NETS.map(n => `<label for="wcl-${n.id}" style="display:flex;align-items:center;gap:10px">${netLogo(n, 28)}${n.name}</label><input id="wcl-${n.id}" type="url" inputmode="url" placeholder="${esc(n.ph)}" value="${esc(links[n.id] || '')}">`).join('')}
    <p id="wcle" class="err" hidden></p>
    <p class="row" style="margin:16px 0 0"><button id="wcls">Enregistrer</button><button class="alt" id="wclx" type="button">Annuler</button></p>`);
  m.q('#wclx').onclick = m.close;
  m.q('#wcls').onclick = async () => {
    const er = m.q('#wcle'); er.hidden = true;
    const bt = db.batch(); let bad = '';
    NETS.forEach(n => {
      const v = m.q('#wcl-' + n.id).value.trim(), ref = db.collection('socials').doc(n.id);
      if (!v) { if (links[n.id]) bt.delete(ref); }
      else if (!okLink(v) || v.length > 300) bad = bad || n.name;
      else bt.set(ref, {url: v});
    });
    if (bad) { er.textContent = bad + ' : le lien doit commencer par https://'; er.hidden = false; return; }
    const b = m.q('#wcls'); b.disabled = true;
    try { await bt.commit(); m.close(); done && done(); }
    catch (e) { er.textContent = 'Erreur : ' + e.message; er.hidden = false; b.disabled = false; }
  };
}
/* bas de la page « Plus » : logos cliquables des réseaux (l'admin voit tous les réseaux et peut modifier les liens) */
async function socialsMount(el) {
  if (!el) return;
  const links = await loadSocials(), list = isAdmin ? NETS : NETS.filter(n => links[n.id]);
  if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<h2>Suis WeakGym</h2><div class="card"><div class="wc-nets">${list.map(n => links[n.id]
    ? `<a href="${esc(links[n.id])}" target="_blank" rel="noopener noreferrer" aria-label="${n.name}" title="${n.name}">${netLogo(n, 52)}</a>`
    : `<span class="off" title="${n.name} : lien non défini">${netLogo(n, 52)}</span>`).join('')}</div>
    ${isAdmin ? '<p style="margin:14px 0 0"><button class="alt" id="wcsed">Modifier les liens</button></p>' : ''}</div>`;
  if (isAdmin) el.querySelector('#wcsed').onclick = () => editSocials(links, () => socialsMount(el));
}
window.wcSocialsMount = socialsMount;


/* ---------- quêtes : suivre WeakGym sur un réseau ---------- */
const VISIT = n => `wg_q_${user.uid}_${n}`, WAIT = 8;   // le bouton « Valider » se débloque 8 s après le clic sur « Y aller »
const visitedAt = n => { try { return +localStorage.getItem(VISIT(n)) || 0; } catch (e) { return 0; } };
/* défis : montants et conditions identiques aux règles Firestore (fonction defiOk) */
ICO.bell = '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>';
ICO.flame = '<path d="M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-2 1-3 3-3 5-1-1-2-2-2-4-3 2-5 5-5 9a7 7 0 0 0 7 7z"/>';
ICO.bag = ICO.shop;
const cnt = (c, k) => (k === 'seance' ? c.seance : c.poids).length;
const DEFIS = [
  /* profil */
  {g: 'Mon profil', id: 'photo', title: 'Ajoute ta photo de profil', sub: 'Montre-toi à la communauté', amount: 15, ic: 'user', href: '#/profil', cur: c => +(typeof c.prof.photo === 'string' && c.prof.photo.length > 0), goal: 1},
  {g: 'Mon profil', id: 'bio', title: 'Écris ta bio', sub: 'Objectif, salle, programme…', amount: 10, ic: 'pen', href: '#/profil', cur: c => +(typeof c.prof.bio === 'string' && c.prof.bio.trim().length > 0), goal: 1},
  {g: 'Mon profil', id: 'notif', title: 'Active les rappels de séance', sub: 'Un rappel pour ne pas rater ta séance', amount: 10, ic: 'bell', href: '#/plus', cur: c => +(c.prof.notif === true), goal: 1},
  {g: 'Mon profil', id: 'wtarget', title: 'Fixe ton objectif de poids', sub: 'Dans « Mon poids »', amount: 10, ic: 'scale', href: '#/poids', cur: c => +(c.prof.wtarget != null), goal: 1},
  {g: 'Mon profil', id: 'wgoal', title: 'Choisis ton objectif de séances', sub: 'Combien de séances par semaine ?', amount: 10, ic: 'cal', href: '#/progres', cur: c => +(c.prof.wgoal != null), goal: 1},
  /* séances terminées (preuves = tes récompenses de séance) */
  {g: 'Séances', id: 'seance1', title: 'Termine ta première séance', sub: 'Coche tous les exercices', amount: 15, ic: 'dumb', href: '#/calendrier', pk: 'seance', cur: c => cnt(c, 'seance'), goal: 1},
  {g: 'Séances', id: 'seance5', title: 'Termine 5 séances', sub: 'Séances WeakGym terminées', amount: 30, ic: 'dumb', href: '#/calendrier', pk: 'seance', cur: c => cnt(c, 'seance'), goal: 5},
  {g: 'Séances', id: 'seance10', title: 'Termine 10 séances', sub: 'Séances WeakGym terminées', amount: 60, ic: 'dumb', href: '#/calendrier', pk: 'seance', cur: c => cnt(c, 'seance'), goal: 10},
  /* pesées (une par jour) */
  {g: 'Pesées', id: 'poids1', title: 'Fais ta première pesée', sub: 'Enregistre ton poids du jour', amount: 10, ic: 'scale', href: '#/poids', pk: 'poids', cur: c => cnt(c, 'poids'), goal: 1},
  {g: 'Pesées', id: 'poids5', title: 'Enregistre 5 pesées', sub: 'Un jour différent à chaque fois', amount: 20, ic: 'scale', href: '#/poids', pk: 'poids', cur: c => cnt(c, 'poids'), goal: 5},
  {g: 'Pesées', id: 'poids10', title: 'Enregistre 10 pesées', sub: 'Un jour différent à chaque fois', amount: 40, ic: 'scale', href: '#/poids', pk: 'poids', cur: c => cnt(c, 'poids'), goal: 10},
  /* fidélité : ancienneté du compte */
  {g: 'Fidélité', id: 'age7', title: 'Une semaine avec WeakGym', sub: 'jours', amount: 10, ic: 'flame', unit: 'jours', cur: c => c.days, goal: 7},
  {g: 'Fidélité', id: 'age30', title: 'Un mois avec WeakGym', sub: 'jours', amount: 25, ic: 'flame', unit: 'jours', cur: c => c.days, goal: 30},
  {g: 'Fidélité', id: 'age90', title: 'Trois mois avec WeakGym', sub: 'jours', amount: 50, ic: 'flame', unit: 'jours', cur: c => c.days, goal: 90},
  /* boutique */
  {g: 'Boutique', id: 'achat1', title: 'Fais ton premier achat', sub: 'Dépense des WeakCoins dans la boutique', amount: 10, ic: 'bag', scroll: true, cur: c => +(c.w.spent > 0), goal: 1},
  {g: 'Boutique', id: 'cumul500', title: 'Cumule 500 WeakCoins', sub: 'WeakCoins gagnés au total', amount: 25, ic: 'bag', href: '#/calendrier', cur: c => c.w.earned, goal: 500},
  {g: 'Boutique', id: 'cumul1000', title: 'Cumule 1 000 WeakCoins', sub: 'WeakCoins gagnés au total', amount: 50, ic: 'bag', href: '#/calendrier', cur: c => c.w.earned, goal: 1000}
];
const wcCtx = (prof, cl, w) => ({prof: prof || {}, w, seance: cl.seance, poids: cl.poids, days: prof && prof.joined ? Math.floor((Date.now() - prof.joined) / 864e5) : 0});
function questsHtml(socials, cl, prof, w) {
  if (!ICO.scale) ICO.scale = '<path d="M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>';
  const c = wcCtx(prof, cl, w);
  const row = (tile, title, sub, amount, act, done) => `<div class="card wc-q ${done ? 'dn' : ''}">${tile}<span class="wc-qt"><b>${esc(title)}</b><br><span class="mute">${esc(sub)}</span></span><em>+${amount}${coin(18)}</em>${act}</div>`;
  const dfs = DEFIS.map(d => {
    const done = cl.ids.has(`${user.uid}_defi_${d.id}`), cur = d.cur(c), ready = !done && cur >= d.goal;
    const sub = done ? 'Quête accomplie' : d.goal > 1 ? `${fmtN(Math.min(cur, d.goal))} / ${fmtN(d.goal)}${d.unit ? ' ' + d.unit : ''}${d.unit ? '' : ' · ' + d.sub}` : d.sub;
    const act = done ? '<span class="tag">✓ Terminée</span>' : ready ? `<button data-df="${d.id}">Récupérer</button>`
      : d.href ? `<a class="btn" href="${d.href}">Y aller</a>` : d.scroll ? '<button class="alt" data-scroll="1">Voir les articles</button>'
      : `<span class="mute" style="font-weight:600">Dans ${fmtN(d.goal - cur)} j</span>`;
    return {g: d.g, done, html: row(`<span class="wc-net" style="width:44px;height:44px;background:var(--acc);color:var(--acc-ink)">${icon(d.ic)}</span>`, d.title, sub, d.amount, act, done)};
  });
  const nets = NETS.filter(n => socials[n.id]).map(n => {
    const done = cl.ids.has(`${user.uid}_quete_${n.id}`), v = visitedAt(n.id);
    const act = done ? '<span class="tag">✓ Terminée</span>'
      : v ? `<button data-ok="${n.id}" disabled>Valider</button>`
      : `<a class="btn" data-go="${n.id}" href="${esc(socials[n.id])}" target="_blank" rel="noopener noreferrer">Y aller</a>`;
    return {g: 'Réseaux WeakGym', done, html: row(netLogo(n, 44), `Suis WeakGym sur ${n.name}`, done ? 'Quête accomplie' : 'Abonne-toi, puis reviens valider', REWARD.quete, act, done)};
  });
  const all = [...dfs, ...nets], nb = all.filter(x => x.done).length;
  const groups = ['Mon profil', 'Séances', 'Pesées', 'Fidélité', 'Boutique', 'Réseaux WeakGym'];
  return dailyHtml(cl) + `<h3 class="wc-gh" style="margin-top:26px">Quêtes uniques</h3><p class="mute" style="margin:0">${nb} / ${all.length} quêtes terminées</p>` + groups.map(g => {
    const l = all.filter(x => x.g === g).sort((a, b) => a.done - b.done);   // à faire d'abord, terminées ensuite (donc repliées)
    return l.length ? `<h3 class="wc-gh">${g}</h3>${foldHtml('q-' + g, l.map(x => x.html), 3, 'quêtes')}`
      : g === 'Réseaux WeakGym' ? `<h3 class="wc-gh">${g}</h3><div class="card wc-empty">Aucune quête réseau pour le moment.${isAdmin ? '<br>Ajoute les liens : Plus › Suis WeakGym › Modifier les liens.' : ''}</div>` : '';
  }).join('');
}
let qTimer = 0;
function wireQuests(cl) {
  clearInterval(qTimer);
  app.querySelectorAll('[data-scroll]').forEach(b => b.onclick = () => { const g = app.querySelector('.wc-grid'); if (g) g.scrollIntoView({behavior: 'smooth', block: 'center'}); });
  app.querySelectorAll('[data-df]').forEach(b => b.onclick = async () => {
    const d = DEFIS.find(x => x.id === b.dataset.df); b.disabled = true;
    try {
      let extra = {};
      if (d.pk) {
        let list = d.pk === 'seance' ? cl.seance : cl.poids, n = d.goal;
        if (d.goal === 10) {   // Firebase limite les vérifications : on s'appuie sur la quête « 5 » et on prouve les 5 suivantes
          const five = await db.collection('wcClaims').doc(`${user.uid}_defi_${d.pk}5`).get();
          if (!five.exists) { wcToast('Récupère d’abord la quête des 5.'); b.disabled = false; return; }
          list = list.filter(x => !five.data().proofs.includes(x)); n = 5;
        }
        extra = {proofs: list.slice(0, n)};
      }
      const g = await claim('defi', d.id, d.amount, extra); if (g) wcToast(`+${g} WeakCoins · ${d.title}`); boutiquePage();
    } catch (e) { console.info('WeakCoin : défi non validé', e && e.code); wcToast('Validation impossible, réessaie.'); b.disabled = false; }
  });
  const tick = () => {
    const bs = app.querySelectorAll('[data-ok]');
    if (!bs.length) { clearInterval(qTimer); return; }
    bs.forEach(b => { const left = WAIT - Math.floor((Date.now() - visitedAt(b.dataset.ok)) / 1000); b.disabled = left > 0; b.textContent = left > 0 ? `Valider (${left})` : 'Valider'; });
  };
  const arm = b => { b.onclick = async () => {
    const n = b.dataset.ok, net = NETS.find(x => x.id === n); b.disabled = true;
    try { const g = await claim('quete', n); if (g) wcToast(`+${g} WeakCoins · Quête ${net.name}`); boutiquePage(); }
    catch (e) { console.info('WeakCoin : quête non validée', e && e.code); wcToast('Validation impossible, réessaie.'); b.disabled = false; }
  }; };
  app.querySelectorAll('[data-ok]').forEach(arm);
  app.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', () => {
    const n = a.dataset.go; try { localStorage.setItem(VISIT(n), String(Date.now())); } catch (e) {}
    const b = document.createElement('button'); b.dataset.ok = n; b.disabled = true; b.textContent = `Valider (${WAIT})`;
    setTimeout(() => { a.replaceWith(b); arm(b); tick(); clearInterval(qTimer); qTimer = setInterval(tick, 1000); }, 400);
  }));
  if (app.querySelector('[data-ok]')) { tick(); qTimer = setInterval(tick, 1000); }
}

/* ---------- quêtes du jour : 3 quêtes tirées au sort chaque jour, remises à zéro à minuit (heure locale) ---------- */
const dayKey = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const msToMidnight = () => { const n = new Date(), m = new Date(n); m.setHours(24, 0, 0, 0); return m - n; };
const fmtLeft = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(v => String(v).padStart(2, '0')).join(':'); };
/* POUR AJOUTER UN EXERCICE : une ligne ici + un détecteur dans COUNTERS (clé = type). 3 exercices sont tirés chaque jour. */
const DAILY_AMOUNT = 15;   // doit rester identique aux règles Firestore
const POOL = [
  {id: 'pompes', type: 'pushup', title: 'Fais 10 pompes', goal: 10, unit: '', ic: 'dumb', sub: 'Pompes classiques, de face ou de profil',
   how: 'Pose le téléphone au sol, à 1–2 m. Mets-toi de profil (corps entier visible) ou de face (tête, épaules et mains visibles). Commence bras tendus.'},
  {id: 'squats', type: 'squat', title: 'Fais 10 squats', goal: 10, unit: '', ic: 'dumb', sub: 'Descends comme pour t’asseoir sur une chaise',
   how: 'Pose le téléphone à 2–3 m, debout, de la tête aux pieds dans l’image (de face ou de profil). Descends les fesses vers le sol puis remonte.'},
  {id: 'jacks', type: 'jack', title: 'Fais 10 jumping jacks', goal: 10, unit: '', ic: 'flame', sub: 'Bras en l’air, jambes écartées',
   how: 'Debout, de face, à 2–3 m, tout le corps visible. Écarte les jambes en levant les bras au-dessus de la tête, puis referme.'},
  {id: 'genoux', type: 'knees', title: 'Monte 20 fois les genoux', goal: 20, unit: '', ic: 'flame', sub: 'Genoux hauts, en alternant',
   how: 'Debout, de face, à 2–3 m, tout le corps visible. Monte chaque genou à hauteur de hanche, en alternant, sur place.'},
  {id: 'crunchs', type: 'crunch', title: 'Fais 10 crunchs', goal: 10, unit: '', ic: 'dumb', sub: 'Allongé sur le dos, genoux pliés',
   how: 'Allonge-toi sur le dos, genoux pliés, de profil par rapport au téléphone posé au sol à 1,5–2 m. Décolle les épaules du sol à chaque fois.'},
  {id: 'gainage', type: 'plank', title: 'Tiens 20 secondes de gainage', goal: 20, unit: ' s', ic: 'flame', sub: 'Planche, dos bien droit',
   how: 'Mets-toi en planche (sur les coudes ou les mains), de profil, corps entier visible, à 1,5–2 m. Le chrono avance tant que ton dos est droit.'},
  {id: 'fentes', type: 'lunge', title: 'Fais 10 fentes', goal: 10, unit: '', ic: 'dumb', sub: 'Un grand pas, genou arrière vers le sol',
   how: 'Debout à 2–3 m du téléphone, de la tête aux pieds dans l’image (de face ou de profil). Fais un grand pas, descends jusqu’à plier les genoux à 90°, puis redresse-toi. Alterne les jambes.'},
  {id: 'talons', type: 'heels', title: 'Fais 20 talons-fesses', goal: 20, unit: '', ic: 'flame', sub: 'Sur place, talons vers les fesses',
   how: 'Debout, de face, à 2–3 m, tout le corps visible. Cours sur place en ramenant chaque talon vers tes fesses, en alternant.'},
  {id: 'bras', type: 'arms', title: 'Lève les bras 15 fois', goal: 15, unit: '', ic: 'flame', sub: 'Des hanches jusqu’au-dessus de la tête',
   how: 'Debout, de face, à 1,5–2 m, buste et bras visibles. Pars bras le long du corps, lève-les tendus au-dessus de la tête, puis redescends.'},
  {id: 'pont', type: 'bridge', title: 'Fais 10 ponts fessiers', goal: 10, unit: '', ic: 'dumb', sub: 'Allongé, monte le bassin',
   how: 'Allonge-toi sur le dos, genoux pliés, pieds au sol, de profil par rapport au téléphone posé au sol à 1,5–2 m. Monte le bassin jusqu’à aligner épaules, hanches et genoux, puis redescends.'},
  {id: 'jambes', type: 'legs', title: 'Fais 10 relevés de jambes', goal: 10, unit: '', ic: 'dumb', sub: 'Allongé, jambes tendues à la verticale',
   how: 'Allonge-toi sur le dos, de profil, corps entier visible, téléphone au sol à 2 m. Jambes tendues, monte-les à la verticale puis redescends sans toucher le sol.'},
  {id: 'chaise', type: 'wallsit', title: 'Tiens la chaise 20 secondes', goal: 20, unit: ' s', ic: 'flame', sub: 'Dos au mur, cuisses à l’horizontale',
   how: 'Mets-toi de profil, à 2 m du téléphone, corps entier visible. Dos contre un mur, descends jusqu’à avoir les genoux à 90° comme assis sur une chaise invisible. Le chrono avance tant que tu tiens.'},
  {id: 'equilibre', type: 'balance', title: 'Tiens 20 secondes sur une jambe', goal: 20, unit: ' s', ic: 'flame', sub: 'Un pied levé, sans bouger',
   how: 'Debout, de face, à 2–3 m, tout le corps visible. Lève un pied du sol : le chrono avance tant que ton pied reste levé. Tu peux changer de jambe.'}
];
/* tirage identique pour tout le monde, différent chaque jour */
function pickDay(day, skip = []) {
  let h = 2166136261; for (const c of day) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const rnd = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
  const a = POOL.filter(p => !skip.includes(p.id)); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, 3);
}
function dayQuests(day) {
  const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1);
  const yesterday = pickDay(d.toISOString().slice(0, 10)).map(p => p.id);   // les 3 exos d'hier sont exclus d'aujourd'hui
  return pickDay(day, yesterday);
}
function dailyHtml(cl) {
  const day = dayKey(), qs = dayQuests(day);
  const nb = qs.filter(d => cl.ids.has(`${user.uid}_daily_${day}_${d.id}`)).length;
  const rows = qs.map(d => {
    const done = cl.ids.has(`${user.uid}_daily_${day}_${d.id}`);
    const act = done ? '<span class="tag">✓ Terminée</span>' : `<button data-daily="${d.id}">Commencer</button>`;
    return `<div class="card wc-q ${done ? 'dn' : ''}"><span class="wc-net" style="width:44px;height:44px;background:var(--acc);color:var(--acc-ink)">${icon(d.ic)}</span><span class="wc-qt"><b>${esc(d.title)}</b><br><span class="mute">${esc(done ? 'Quête accomplie · reviens demain' : d.sub)}</span></span><em>+${DAILY_AMOUNT}${coin(18)}</em>${act}</div>`;
  }).join('');
  return `<div class="wc-dh"><h3 class="wc-gh">Quêtes du jour · ${nb}/${qs.length}</h3><span class="wc-cd">Nouvelles quêtes dans <b id="wcdq">${fmtLeft(msToMidnight())}</b></span></div>${rows}`;
}
let dTimer = 0;
function wireDaily() {
  clearInterval(dTimer);
  if (!app.querySelector('#wcdq')) return;
  const day = dayKey(), qs = dayQuests(day);
  dTimer = setInterval(() => {
    const e = document.getElementById('wcdq');
    if (!e) { clearInterval(dTimer); return; }
    if (dayKey() !== day) { clearInterval(dTimer); boutiquePage(); return; }   // minuit passé : nouvelles quêtes
    e.textContent = fmtLeft(msToMidnight());
  }, 1000);
  app.querySelectorAll('[data-daily]').forEach(b => b.onclick = () => openCounter(qs.find(x => x.id === b.dataset.daily)));
}

/* ---------- détecteurs (MediaPipe Pose, tourne 100 % sur le téléphone : aucune image n'est envoyée) ---------- */
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
let poseP = null;
function loadPose() {
  if (poseP) return poseP;
  poseP = (async () => {
    const {FilesetResolver, PoseLandmarker} = await import(MP + '/vision_bundle.mjs');
    const fs = await FilesetResolver.forVisionTasks(MP + '/wasm');
    const mk = delegate => PoseLandmarker.createFromOptions(fs, {baseOptions: {modelAssetPath: MP_MODEL, delegate}, runningMode: 'VIDEO', numPoses: 1});
    try { return await mk('GPU'); } catch (e) { return await mk('CPU'); }
  })().catch(e => { poseP = null; throw e; });
  return poseP;
}
const SIDES = [{s: 11, e: 13, w: 15, h: 23, k: 25, a: 27}, {s: 12, e: 14, w: 16, h: 24, k: 26, a: 28}];
const mkPt = (lm, asp) => i => ({x: lm[i].x * asp, y: lm[i].y, v: lm[i].visibility ?? 0});
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleDeg = (a, b, c) => {
  const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y], n = Math.hypot(...v1) * Math.hypot(...v2);
  return n ? Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / n))) * 180 / Math.PI : 180;
};
/* mémoire glissante : sert de référence « position haute / debout » qui s'adapte toute seule à la distance du téléphone */
const win = ms => { const a = []; return {
  push(t, v) { a.push({t, v}); while (a.length && t - a[0].t > ms) a.shift(); },
  max() { return Math.max(...a.map(x => x.v)); }, min() { return Math.min(...a.map(x => x.v)); }, clear() { a.length = 0; } }; };
const bestSide = P => SIDES.map(k => ({k, S: P(k.s), E: P(k.e), W: P(k.w), H: P(k.h), K: P(k.k), A: P(k.a)}))
  .map(o => ({...o, v: (o.S.v + o.E.v + o.W.v + o.H.v) / 4})).sort((x, y) => y.v - x.v)[0];
/* corps vu de profil, à l'horizontale (pompe, planche) ? */
const flatSide = o => { const far = o.A.v > .4 ? o.A : o.H.v > .5 ? o.H : null; if (!far || o.S.v < .5) return false;
  const dx = Math.abs(o.S.x - far.x), dy = Math.abs(o.S.y - far.y); return dx >= .2 && dy / dx <= .6; };

const COUNTERS = {
  /* POMPES — de profil : angle du coude (<100° puis >150°, dos droit). De face : descente des épaules (≥ 0,35 largeur d'épaules) puis remontée. */
  pushup() {
    let count = 0, mode = '', st = 'init', ang = null, tD = 0, bad = false; const w = win(4000);
    const setMode = m => { if (m !== mode) { mode = m; st = 'init'; ang = null; w.clear(); } };
    return {
      get count() { return count; },
      feed(lm, asp, now) {
        const P = mkPt(lm, asp), o = bestSide(P), out = {count: false, ok: false, msg: '', draw: []};
        const L = P(11), R = P(12), N = P(0), LW = P(15), RW = P(16), sw = dist(L, R), shY = (L.y + R.y) / 2;
        const sideOk = o.E.v >= .5 && o.W.v >= .5 && flatSide(o);
        const frontOk = [L, R, N, LW, RW].every(p => p.v >= .5) && sw >= .12 && Math.abs(N.y - shY) < .45 * sw;
        if (sideOk) {   // ---- vue de profil
          setMode('side'); out.ok = true; out.draw = [[o.k.w, o.k.e, o.k.s, o.k.h, o.k.a]];
          const raw = angleDeg(o.S, o.E, o.W); ang = ang == null ? raw : ang * .5 + raw * .5;
          const straight = o.A.v > .4 && o.H.v > .5 ? angleDeg(o.S, o.H, o.A) : 180;
          if (st === 'init') { out.msg = 'Tends les bras (position haute) pour commencer.'; if (ang >= 150) st = 'up'; }
          else if (st === 'up') { out.msg = 'Descends !'; if (ang <= 100) { st = 'down'; tD = now; bad = false; } }
          else { out.msg = 'Remonte !'; if (straight < 140) bad = true;
            if (ang >= 150) { st = 'up'; if (!bad && now - tD >= 250) { count++; out.count = true; } else if (bad) out.msg = 'Pompe non comptée : garde le dos droit.'; } }
        } else if (frontOk) {   // ---- vue de face
          setMode('front'); out.ok = true; out.draw = [[15, 13, 11, 12, 14, 16], [0]];
          w.push(now, shY); const drop = (shY - w.min()) / sw;
          if (st === 'init') { st = 'up'; }
          if (st === 'up') { out.msg = 'Descends !'; if (drop >= .35) { st = 'down'; tD = now; } }
          else { out.msg = 'Remonte !'; if (drop <= .15) { st = 'up'; if (now - tD >= 250) { count++; out.count = true; } } }
        } else { out.msg = 'Je ne te vois pas bien : mets-toi en position de pompe, de profil ou de face, bien visible.'; if (st === 'down') st = 'init'; }
        return out;
      }
    };
  },
  /* SQUATS — la hanche descend (hauteur hanche→chevilles / sa valeur debout ≤ 0,78), puis remonte (≥ 0,92). Marche de face comme de profil. */
  squat() {
    let count = 0, st = 'init', tD = 0; const w = win(5000);
    return {
      get count() { return count; },
      feed(lm, asp, now) {
        const P = mkPt(lm, asp), out = {count: false, ok: false, msg: '', draw: [[11, 12], [23, 24], [11, 23, 25, 27], [12, 24, 26, 28]]};
        const HL = P(23), HR = P(24), AL = P(27), AR = P(28);
        if (HL.v < .5 || HR.v < .5 || AL.v < .4 || AR.v < .4) { out.msg = 'Recule : on doit te voir de la tête aux pieds.'; return out; }
        out.ok = true; const hgt = (AL.y + AR.y) / 2 - (HL.y + HR.y) / 2; w.push(now, hgt); const r = hgt / w.max();
        if (st === 'init') { out.msg = 'Tiens-toi bien droit pour commencer.'; if (r >= .93) st = 'up'; }
        else if (st === 'up') { out.msg = 'Descends !'; if (r <= .78) { st = 'down'; tD = now; } }
        else { out.msg = 'Remonte !'; if (r >= .92) { st = 'up'; if (now - tD >= 300) { count++; out.count = true; } } }
        return out;
      }
    };
  },
  /* JUMPING JACKS — ouvert : poignets au-dessus du nez et chevilles écartées ; fermé : poignets sous les épaules, chevilles serrées. */
  jack() {
    let count = 0, st = 'init';
    return {
      get count() { return count; },
      feed(lm, asp) {
        const P = mkPt(lm, asp), out = {count: false, ok: false, msg: '', draw: [[15, 13, 11, 12, 14, 16], [11, 23, 25, 27], [12, 24, 26, 28]]};
        const L = P(11), R = P(12), N = P(0), LW = P(15), RW = P(16), AL = P(27), AR = P(28);
        if ([L, R, N].some(p => p.v < .5) || LW.v < .4 || RW.v < .4 || AL.v < .4 || AR.v < .4) { out.msg = 'Mets-toi de face, à 2–3 m : tout le corps doit être visible.'; return out; }
        out.ok = true; const sw = dist(L, R), shY = (L.y + R.y) / 2, sep = Math.abs(AL.x - AR.x);
        const open = LW.y < N.y && RW.y < N.y && sep >= 1.3 * sw, closed = LW.y > shY && RW.y > shY && sep <= 1.0 * sw;
        if (st === 'init') { out.msg = 'Pieds joints, bras le long du corps pour commencer.'; if (closed) st = 'closed'; }
        else if (st === 'closed') { out.msg = 'Bras en l’air et jambes écartées !'; if (open) st = 'open'; }
        else { out.msg = 'Referme !'; if (closed) { st = 'closed'; count++; out.count = true; } }
        return out;
      }
    };
  },
  /* GENOUX HAUTS — un genou compte quand il monte à hauteur de hanche (écart genou-hanche ≤ 0,3 longueur du buste), puis redescend. */
  knees() {
    let count = 0; const armed = [true, true];
    return {
      get count() { return count; },
      feed(lm, asp) {
        const P = mkPt(lm, asp), out = {count: false, ok: false, msg: '', draw: [[11, 12], [23, 24], [11, 23, 25, 27], [12, 24, 26, 28]]};
        const L = P(11), R = P(12), HL = P(23), HR = P(24), K = [P(25), P(26)];
        if ([L, R, HL, HR].some(p => p.v < .5) || K.some(k => k.v < .4)) { out.msg = 'Mets-toi de face, à 2–3 m : tout le corps visible.'; return out; }
        out.ok = true; const sc = dist({x: (L.x + R.x) / 2, y: (L.y + R.y) / 2}, {x: (HL.x + HR.x) / 2, y: (HL.y + HR.y) / 2}); out.msg = 'Monte les genoux, en alternant !';
        [HL, HR].forEach((h, i) => { const rel = (K[i].y - h.y) / sc;
          if (armed[i] && rel <= .3) { armed[i] = false; count++; out.count = true; } else if (!armed[i] && rel >= .6) armed[i] = true; });
        return out;
      }
    };
  },
  /* CRUNCHS — de profil, allongé : le buste (épaule→hanche) passe de ≤ 15° à ≥ 25° au-dessus du sol, puis redescend. */
  crunch() {
    let count = 0, st = 'init';
    return {
      get count() { return count; },
      feed(lm, asp) {
        const P = mkPt(lm, asp), o = bestSide(P), out = {count: false, ok: false, msg: '', draw: [[o.k.s, o.k.h, o.k.k]]};
        if (o.S.v < .5 || o.H.v < .5) { out.msg = 'Allonge-toi de profil, corps entier visible.'; return out; }
        const dx = Math.abs(o.S.x - o.H.x), dy = Math.abs(o.S.y - o.H.y), a = Math.atan2(dy, dx) * 180 / Math.PI;
        if (dx < .08) { out.msg = 'Mets-toi bien de profil par rapport à la caméra.'; return out; }
        out.ok = true;
        if (st === 'init') { out.msg = 'Allonge-toi sur le dos, genoux pliés.'; if (a <= 15) st = 'down'; }
        else if (st === 'down') { out.msg = 'Décolle les épaules !'; if (a >= 25) st = 'up'; }
        else { out.msg = 'Redescends.'; if (a <= 15) { st = 'down'; count++; out.count = true; } }
        return out;
      }
    };
  },
  /* GAINAGE — le chrono avance seulement quand le corps est horizontal et le dos droit (épaule-hanche-cheville ≥ 150°). count = secondes tenues. */
  plank() {
    let secs = 0, last = 0;
    return {
      get count() { return Math.floor(secs); },
      feed(lm, asp, now) {
        const P = mkPt(lm, asp), o = bestSide(P), out = {count: false, ok: false, msg: '', draw: [[o.k.w, o.k.e, o.k.s, o.k.h, o.k.a]]};
        const dt = last ? Math.min(now - last, 200) / 1000 : 0; last = now;
        if (!flatSide(o)) { out.msg = 'Mets-toi en planche, de profil, corps entier visible.'; return out; }
        const straight = o.A.v > .4 && o.H.v > .5 ? angleDeg(o.S, o.H, o.A) : 180;
        if (straight < 150) { out.msg = 'Garde le dos droit (ni fesses en l’air, ni ventre qui tombe).'; return out; }
        out.ok = true; secs += dt; out.msg = 'Tiens bon !'; return out;
      }
    };
  },
  /* FENTES — un genou plie à ≤ 115° (descente), puis les deux jambes se redressent (≥ 155°) : 1 fente. De face ou de profil. */
  lunge() {
    let count = 0, st = 'init', tD = 0;
    return {
      get count() { return count; },
      feed(lm, asp, now) {
        const P = mkPt(lm, asp), out = {count: false, ok: false, msg: '', draw: [[11, 12], [23, 24], [11, 23, 25, 27], [12, 24, 26, 28]]};
        const HL = P(23), HR = P(24), KL = P(25), KR = P(26), AL = P(27), AR = P(28);
        if ([HL, HR, KL, KR].some(p => p.v < .5) || AL.v < .4 || AR.v < .4) { out.msg = 'Recule : on doit te voir de la tête aux pieds.'; return out; }
        out.ok = true; const a = Math.min(angleDeg(HL, KL, AL), angleDeg(HR, KR, AR));
        if (st === 'init') { out.msg = 'Tiens-toi bien droit pour commencer.'; if (a >= 155) st = 'up'; }
        else if (st === 'up') { out.msg = 'Fais un pas et descends !'; if (a <= 115) { st = 'down'; tD = now; } }
        else { out.msg = 'Redresse-toi !'; if (a >= 155) { st = 'up'; if (now - tD >= 300) { count++; out.count = true; } } }
        return out;
      }
    };
  },
  /* TALONS-FESSES — un talon compte quand la cheville remonte près de la hanche (écart cheville-hanche ≤ 1,0 longueur du buste), puis redescend (≥ 1,4). */
  heels() {
    let count = 0; const armed = [true, true];
    return {
      get count() { return count; },
      feed(lm, asp) {
        const P = mkPt(lm, asp), out = {count: false, ok: false, msg: '', draw: [[11, 12], [23, 24], [11, 23, 25, 27], [12, 24, 26, 28]]};
        const L = P(11), R = P(12), HL = P(23), HR = P(24), A = [P(27), P(28)];
        if ([L, R, HL, HR].some(p => p.v < .5) || A.some(a => a.v < .4)) { out.msg = 'Mets-toi de face, à 2–3 m : tout le corps visible.'; return out; }
        out.ok = true; const sc = dist({x: (L.x + R.x) / 2, y: (L.y + R.y) / 2}, {x: (HL.x + HR.x) / 2, y: (HL.y + HR.y) / 2}); out.msg = 'Talons vers les fesses, en alternant !';
        [HL, HR].forEach((h, i) => { const rel = (A[i].y - h.y) / sc;
          if (armed[i] && rel <= 1.0) { armed[i] = false; count++; out.count = true; } else if (!armed[i] && rel >= 1.4) armed[i] = true; });
        return out;
      }
    };
  },
  /* LEVÉES DE BRAS — bras le long du corps (poignets sous les épaules), puis poignets au-dessus du nez, puis retour : 1 répétition. */
  arms() {
    let count = 0, st = 'init';
    return {
      get count() { return count; },
      feed(lm, asp) {
        const P = mkPt(lm, asp), out = {count: false, ok: false, msg: '', draw: [[15, 13, 11, 12, 14, 16], [0]]};
        const L = P(11), R = P(12), N = P(0), LW = P(15), RW = P(16);
        if ([L, R, N].some(p => p.v < .5) || LW.v < .4 || RW.v < .4) { out.msg = 'Mets-toi de face, à 1,5–2 m : buste et bras visibles.'; return out; }
        out.ok = true; const shY = (L.y + R.y) / 2, up = LW.y < N.y && RW.y < N.y, down = LW.y > shY && RW.y > shY;
        if (st === 'init') { out.msg = 'Bras le long du corps pour commencer.'; if (down) st = 'down'; }
        else if (st === 'down') { out.msg = 'Lève les bras au-dessus de la tête !'; if (up) st = 'up'; }
        else { out.msg = 'Redescends !'; if (down) { st = 'down'; count++; out.count = true; } }
        return out;
      }
    };
  },
  /* PONT FESSIER — de profil, allongé : l'angle épaule-hanche-genou passe de ≤ 140° (bassin au sol) à ≥ 160° (bassin monté), puis redescend. */
  bridge() {
    let count = 0, st = 'init';
    return {
      get count() { return count; },
      feed(lm, asp) {
        const P = mkPt(lm, asp), o = bestSide(P), out = {count: false, ok: false, msg: '', draw: [[o.k.s, o.k.h, o.k.k, o.k.a]]};
        const dx = Math.abs(o.S.x - o.H.x), dy = Math.abs(o.S.y - o.H.y);
        if (o.S.v < .5 || o.H.v < .5 || o.K.v < .4 || dx < .1 || dy > dx) { out.msg = 'Allonge-toi sur le dos, de profil, corps entier visible.'; return out; }
        out.ok = true; const a = angleDeg(o.S, o.H, o.K);
        if (st === 'init') { out.msg = 'Genoux pliés, bassin au sol pour commencer.'; if (a <= 140) st = 'down'; }
        else if (st === 'down') { out.msg = 'Monte le bassin !'; if (a >= 160) st = 'up'; }
        else { out.msg = 'Redescends.'; if (a <= 140) { st = 'down'; count++; out.count = true; } }
        return out;
      }
    };
  },
  /* RELEVÉS DE JAMBES — de profil, allongé : l'angle épaule-hanche-cheville passe de ≥ 155° (jambes à plat) à ≤ 115° (jambes à la verticale), puis redescend. */
  legs() {
    let count = 0, st = 'init';
    return {
      get count() { return count; },
      feed(lm, asp) {
        const P = mkPt(lm, asp), o = bestSide(P), out = {count: false, ok: false, msg: '', draw: [[o.k.s, o.k.h, o.k.a]]};
        const dx = Math.abs(o.S.x - o.H.x), dy = Math.abs(o.S.y - o.H.y);
        if (o.S.v < .5 || o.H.v < .5 || o.A.v < .4 || dx < .1 || dy > .6 * dx) { out.msg = 'Allonge-toi sur le dos, de profil, corps entier visible.'; return out; }
        out.ok = true; const a = angleDeg(o.S, o.H, o.A);
        if (st === 'init') { out.msg = 'Jambes tendues, à plat pour commencer.'; if (a >= 155) st = 'down'; }
        else if (st === 'down') { out.msg = 'Monte les jambes à la verticale !'; if (a <= 115) st = 'up'; }
        else { out.msg = 'Redescends doucement.'; if (a >= 150) { st = 'down'; count++; out.count = true; } }
        return out;
      }
    };
  },
  /* CHAISE — le chrono avance seulement quand le genou est plié entre 70° et 120° (hanche-genou-cheville). count = secondes tenues. */
  wallsit() {
    let secs = 0, last = 0;
    return {
      get count() { return Math.floor(secs); },
      feed(lm, asp, now) {
        const P = mkPt(lm, asp), o = bestSide(P), out = {count: false, ok: false, msg: '', draw: [[o.k.s, o.k.h, o.k.k, o.k.a]]};
        const dt = last ? Math.min(now - last, 200) / 1000 : 0; last = now;
        if (o.H.v < .5 || o.K.v < .5 || o.A.v < .4) { out.msg = 'Mets-toi de profil, corps entier visible.'; return out; }
        const a = angleDeg(o.H, o.K, o.A);
        if (a > 120) { out.msg = 'Descends : genoux à 90°, comme assis sur une chaise.'; return out; }
        if (a < 70) { out.msg = 'Remonte un peu : genoux à 90°.'; return out; }
        out.ok = true; secs += dt; out.msg = 'Tiens bon !'; return out;
      }
    };
  },
  /* ÉQUILIBRE — le chrono avance tant qu'un pied est levé (écart de hauteur des chevilles ≥ 0,2 longueur de jambe). count = secondes tenues. */
  balance() {
    let secs = 0, last = 0;
    return {
      get count() { return Math.floor(secs); },
      feed(lm, asp, now) {
        const P = mkPt(lm, asp), out = {count: false, ok: false, msg: '', draw: [[11, 12], [23, 24], [11, 23, 25, 27], [12, 24, 26, 28]]};
        const HL = P(23), HR = P(24), AL = P(27), AR = P(28);
        const dt = last ? Math.min(now - last, 200) / 1000 : 0; last = now;
        if (HL.v < .5 || HR.v < .5 || AL.v < .4 || AR.v < .4) { out.msg = 'Mets-toi de face, à 2–3 m : tout le corps visible.'; return out; }
        const leg = (AL.y + AR.y) / 2 - (HL.y + HR.y) / 2;
        if (leg <= 0 || Math.abs(AL.y - AR.y) / leg < .2) { out.msg = 'Lève un pied du sol et garde l’équilibre.'; return out; }
        out.ok = true; secs += dt; out.msg = 'Tiens bon !'; return out;
      }
    };
  }
};

async function openCounter(d) {
  const el = document.createElement('div'); el.className = 'modal';
  el.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(d.title)}">
    <h2 style="margin-top:0">${esc(d.title)}</h2>
    <p class="mute" style="margin:0 0 4px;font-size:14px">${esc(d.how)} La vidéo reste sur ton téléphone.</p>
    <div class="wc-cam" id="wcam"><video id="wcv" playsinline muted></video><canvas id="wcc"></canvas><div class="wc-cnt"><b id="wcpc">0</b><span>/ ${d.goal}${esc(d.unit || '')}</span></div></div>
    <p class="wc-cs" id="wcs">Démarrage de la caméra…</p>
    <p class="row" style="margin:12px 0 0"><button class="alt" id="wcflip" type="button">Changer de caméra</button><button class="alt" id="wcq" type="button">Fermer</button></p></div>`;
  document.body.appendChild(el);
  const $q = s => el.querySelector(s), vid = $q('#wcv'), cv = $q('#wcc'), ctx = cv.getContext('2d'), say = t => { $q('#wcs').textContent = t; };
  let alive = true, raf = 0, stream = null, wake = null, facing = 'user', lastT = -1, pose = null, ctr = COUNTERS[d.type]();
  const stop = () => { alive = false; cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); try { wake && wake.release(); } catch (e) {} };
  const close = () => { stop(); document.removeEventListener('keydown', onKey); el.remove(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $q('#wcq').onclick = close;
  el.onclick = e => { if (e.target === el) close(); };

  async function startCam() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
    stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: facing, width: {ideal: 640}, height: {ideal: 480}}, audio: false});
    vid.srcObject = stream; await vid.play();
    $q('#wcam').classList.toggle('mir', facing === 'user');
    $q('#wcam').style.aspectRatio = (vid.videoWidth || 3) + ' / ' + (vid.videoHeight || 4);
    cv.width = vid.videoWidth; cv.height = vid.videoHeight;
  }
  $q('#wcflip').onclick = async () => { facing = facing === 'user' ? 'environment' : 'user'; try { await startCam(); } catch (e) { say('Impossible de changer de caméra.'); } };

  const draw = r => {
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (!r.lm || !r.draw) return;
    ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = r.ok ? '#43d3a0' : '#ff8a3d'; ctx.fillStyle = '#fff';
    const P = i => [r.lm[i].x * cv.width, r.lm[i].y * cv.height];
    r.draw.forEach(line => {
      ctx.beginPath(); line.forEach((i, n) => { const [x, y] = P(i); n ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke();
      line.forEach(i => { const [x, y] = P(i); ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); });
    });
  };
  const loop = () => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    if (vid.readyState < 2 || vid.currentTime === lastT) return;
    lastT = vid.currentTime;
    let res; try { res = pose.detectForVideo(vid, performance.now()); } catch (e) { return; }
    const lm = res.landmarks && res.landmarks[0];
    if (!lm) { draw({}); say('Je ne te vois pas : place-toi devant la caméra.'); return; }
    const r = ctr.feed(lm, vid.videoWidth / vid.videoHeight, performance.now()); r.lm = lm; draw(r);
    $q('#wcpc').textContent = ctr.count;
    if (r.count) { try { navigator.vibrate && navigator.vibrate(40); } catch (e) {} }
    say(r.msg);
    if (ctr.count >= d.goal) finish();
  };
  async function finish() {
    stop(); say('Bravo ! Validation en cours…');
    try {
      const g = await claim('daily', `${dayKey()}_${d.id}`, DAILY_AMOUNT);
      close(); if (g) wcToast(`+${g} WeakCoins · ${d.title}`); boutiquePage();
    } catch (e) {
      console.info('WeakCoin : quête du jour non validée', e && e.code);
      say('Validation impossible, vérifie ta connexion puis réessaie.');
      const b = document.createElement('button'); b.textContent = 'Réessayer'; b.onclick = () => { b.remove(); finish(); }; $q('#wcs').after(b);
    }
  }
  try {
    try { wake = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch (e) {}
    await startCam();
    say('Chargement du détecteur (quelques secondes la première fois)…');
    pose = await loadPose();
    if (!alive) return;
    say('C’est parti !');
    loop();
  } catch (e) {
    console.info('WeakCoin : caméra/détecteur', e && (e.name || e.message));
    say(e && e.name === 'NotAllowedError' ? 'Accès à la caméra refusé : autorise-la dans les réglages du navigateur, puis réessaie.'
      : e && e.message === 'nocam' ? 'La caméra n’est pas disponible ici (il faut une connexion sécurisée https).'
      : 'Le détecteur n’a pas pu se charger. Vérifie ta connexion puis réessaie.');
  }
}

/* ---------- page Boutique ---------- */
async function boutiquePage() {
  app.innerHTML = '<h1>Boutique</h1><p class="mute">Chargement…</p>';
  const prices = {};
  const [w, ud, socials, claimed] = await Promise.all([
    getWallet(),
    db.collection('users').doc(user.uid).get().catch(() => null),
    loadSocials(),
    db.collection('wcClaims').where('uid', '==', user.uid).get().then(q => ({ids: new Set(q.docs.map(d => d.id)), seance: q.docs.filter(d => d.data().kind === 'seance').map(d => d.data().ref), poids: q.docs.filter(d => d.data().kind === 'poids').map(d => d.data().ref)})).catch(() => ({ids: new Set(), seance: [], poids: []})),
    db.collection('shop').get().then(q => q.docs.forEach(d => { prices[d.id] = d.data().price; })).catch(() => {})
  ]);
  if (ud && ud.exists && Array.isArray(ud.data().items)) myProf.items = ud.data().items;
  /* l'admin publie les prix officiels du catalogue (les règles refusent tout achat à un autre prix) */
  if (isAdmin) await Promise.all(CATALOG.filter(it => prices[it.id] !== it.price).map(it =>
    db.collection('shop').doc(it.id).set({name: it.name, price: it.price}).then(() => { prices[it.id] = it.price; }).catch(e => console.warn('Boutique : prix non publié', e))));

  const prof = ud && ud.exists ? ud.data() : myProf;
  if (!ICO.scale) ICO.scale = '<path d="M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>';
  const owned = new Set(myProf.items || []);
  let bal = balanceOf(w);

  const card = it => {
    const price = prices[it.id], has = owned.has(it.id), left = price - bal;
    const bar = !has && price != null && !w.err && left > 0 ? `<div class="bar" aria-hidden="true"><i style="width:${Math.min(100, Math.round(bal / price * 100))}%"></i></div>` : '';
    const preview = it.type === 'badge' && WC_BADGES[it.id] ? `<span style="color:${WC_BADGES[it.id].color}">${badgeSvg(it.id)}</span>` : coin(64);
    const act = has ? '<span class="tag">✓ Possédé à vie</span>'
      : price == null ? '<span class="mute">Bientôt disponible</span>'
      : `<button data-b="${esc(it.id)}" ${left > 0 || w.err ? 'disabled' : ''}>${w.err ? 'Solde indisponible' : left > 0 ? `Il te manque ${fmtN(left)}` : 'Acheter'}</button>`;
    return `<article class="card wc-it ${has ? 'own' : ''}">${has ? '<span class="wc-own">ACHETÉ</span>' : ''}
      <div class="wc-ph">${preview}</div>
      <h3>${esc(it.name)}</h3><p>${esc(it.desc)}</p>
      ${bar}<div class="wc-ft"><span class="wc-pr">${coin(22)}${price == null ? '–' : fmtN(price)}</span>${act}</div></article>`;
  };

  app.innerHTML = `<h1>Boutique</h1><p class="mute" style="margin:0 0 6px">Dépense tes WeakCoins pour débloquer des articles.</p>
    <div class="card wc-bal">${coin(64)}<div><small>Mon solde</small><b id="wcn">${w.err ? '–' : fmtN(bal)}<span>WeakCoins</span></b></div></div>
    ${w.err ? '<p class="err" style="margin:8px 0 0">Solde indisponible (connexion ?). <button class="link" id="wcretry" type="button">Réessayer</button></p>' : ''}
    <h2>Articles</h2>
    ${CATALOG.length ? `<div class="wc-grid">${CATALOG.map(card).join('')}</div><p class="mute" style="font-size:14px">D’autres articles arrivent bientôt.</p>` : '<div class="card wc-empty">La boutique est vide pour le moment. Reviens bientôt !</div>'}
    <h2>Quêtes</h2>${questsHtml(socials, claimed, prof, w)}
    <h2>Historique</h2><div id="wchist"><p class="mute">Chargement…</p></div>
    <h2>Gagner des WeakCoins</h2>
    <div class="card"><ul class="wc-how">
      <li>${icon('dumb')}<span><b>Terminer une séance</b><br><span class="mute">Coche tous les exercices (une fois par séance)</span></span><em>+${REWARD.seance}${coin(18)}</em></li>
      <li>${icon('user')}<span><b>Terminer des quêtes</b><br><span class="mute">Profil, séances, pesées, fidélité, réseaux : une fois chacune</span></span><em>10 à 60${coin(18)}</em></li>
      <li>${icon('flame')}<span><b>Quêtes du jour</b><br><span class="mute">3 nouvelles quêtes sport chaque jour, remises à zéro à minuit</span></span><em>+15${coin(18)}</em></li>
      <li>${icon('scale')}<span><b>Enregistrer ta pesée du jour</b><br><span class="mute">Une fois par jour</span></span><em>+${REWARD.poids}${coin(18)}</em></li>
    </ul></div>
    <div class="wg-ad" data-slot="boutique"></div>`;
  app.querySelectorAll('.wc-how .ic').forEach(i => { i.style.cssText = 'width:26px;height:26px;color:var(--acc);flex:none'; });

  const rt = $('#wcretry'); if (rt) rt.onclick = () => boutiquePage();
  wireQuests(claimed);
  wireDaily();
  wireFolds();
  wcHistory();
  app.querySelectorAll('[data-b]').forEach(b => b.onclick = () => {
    const it = CATALOG.find(x => x.id === b.dataset.b), price = prices[it.id];
    const m = wcSheet(`<h2 style="margin-top:0">Confirmer l’achat</h2>
      <p style="margin:0 0 14px"><b>${esc(it.name)}</b> pour <span class="wc-pr" style="font-size:18px">${coin(20)}${fmtN(price)}</span></p>
      <p class="mute" style="margin:0 0 4px">Solde après achat : <b>${fmtN(bal - price)}</b> WeakCoins. Un achat est définitif.</p>
      <p id="wce" class="err" hidden></p>
      <p class="row" style="margin:16px 0 0"><button id="wcy">Acheter</button><button class="alt" id="wcx" type="button">Annuler</button></p>`);
    m.q('#wcx').onclick = m.close;
    m.q('#wcy').onclick = async () => {
      const y = m.q('#wcy'); y.disabled = true;
      try { await buy(it, price); m.close(); celebrate(it); boutiquePage(); }
      catch (e) { const er = m.q('#wce'); er.textContent = e.code === 'permission-denied' ? 'Achat refusé : solde ou prix invalide. Réessaie.' : (e.message || 'Erreur'); er.hidden = false; y.disabled = false; }
    };
  });
}

/* ---------- historique : 20 dernières opérations (gains = wcClaims, achats = wcBuys) ---------- */
const claimLabel = x => {
  const r = String(x.ref || '');
  if (x.kind === 'seance') return 'Séance terminée';
  if (x.kind === 'bonus') return 'Exercice optionnel';
  if (x.kind === 'poids') return 'Pesée du jour';
  if (x.kind === 'quete') { const n = NETS.find(n => n.id === r); return 'Quête ' + (n ? n.name : r); }
  if (x.kind === 'defi') { const d = DEFIS.find(d => d.id === r); return d ? d.title : 'Quête'; }
  if (x.kind === 'daily') { const p = POOL.find(p => p.id === r.split('_')[1]); return 'Quête du jour' + (p ? ' · ' + p.title : ''); }
  if (x.kind === 'login') return 'Connexion quotidienne · jour ' + (((+x.streak || 1) - 1) % 7 + 1);
  if (x.kind === 'loginbadge') return 'Badge Assidu';
  return 'Gain';
};
async function wcHistory() {
  const box = document.getElementById('wchist'); if (!box) return;
  try {
    const [c, bu] = await Promise.all([db.collection('wcClaims').where('uid', '==', user.uid).get(),
      db.collection('wcBuys').where('uid', '==', user.uid).get().catch(() => ({docs: []}))]);
    const rows = [
      ...c.docs.map(d => { const x = d.data(); return {at: x.at || 0, amt: +x.amount || 0, t: claimLabel(x)}; }),
      ...bu.docs.map(d => { const x = d.data(), it = CATALOG.find(i => i.id === x.item); return {at: x.at || 0, amt: -(+x.price || 0), t: 'Achat · ' + (it ? it.name : x.item)}; })
    ].sort((p, q) => q.at - p.at).slice(0, 20);
    if (!document.body.contains(box)) return;
    const li = r => `<li><span><b>${esc(r.t)}</b><br><span class="mute">${new Date(r.at).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})}</span></span><em class="${r.amt < 0 ? 'neg' : ''}">${r.amt < 0 ? '−' : '+'}${fmtN(Math.abs(r.amt))}${coin(18)}</em></li>`;
    box.innerHTML = rows.length ? `<div class="card">${foldHtml('hist', rows.map(li), 3, 'opérations', s => `<ul class="wc-how">${s}</ul>`)}</div>`
      : '<div class="card wc-empty">Aucune opération pour le moment.</div>';
    wireFolds();
  } catch (e) { box.innerHTML = ''; }
}

/* écran de confirmation après un achat */
function celebrate(it) {
  const bd = WC_BADGES[it.id], sp = [[-62, -50], [62, -44], [-70, 18], [70, 26], [0, -72], [-30, 66], [34, 64]];
  const m = wcSheet(`<div class="wc-win">
    <div class="wc-big">${sp.map(([x, y]) => `<i style="--x:${x}px;--y:${y}px"></i>`).join('')}${bd ? `<span style="color:${bd.color}">${badgeSvg(it.id)}</span>` : coin(100)}</div>
    <h2>Achat réussi !</h2>
    <p style="margin:0 0 4px"><b>${esc(it.name)}</b> est à toi.</p>
    <p class="mute" style="margin:0">${bd ? 'Il s’affiche désormais à côté de ton nom, sur ton profil et tes publications. Tu le gardes à vie.' : 'Tu le gardes à vie.'}</p>
    <p class="row" style="margin:18px 0 0">${bd ? '<button class="alt" id="wcp">Voir mon profil</button>' : ''}<button id="wcok">Super !</button></p></div>`);
  m.q('#wcok').onclick = m.close;
  const p = m.q('#wcp'); if (p) p.onclick = () => { m.close(); location.hash = '#/profil/' + user.uid; };
}

/* ---------- « Mes badges » sur son propre profil : débloquer et choisir ceux qu'on affiche ---------- */
const keysOf = b => Array.isArray(b) ? b : b && typeof b === 'object' ? Object.keys(b).filter(k => b[k]) : [];
const only = (b, keep) => Array.isArray(b) ? b.filter(keep) : b && typeof b === 'object' ? Object.fromEntries(Object.entries(b).filter(([k]) => keep(k))) : b;
/* badges donnés par l'admin (Fondateur, Vérifié…) : affichés par social.js, on retire ceux que le membre masque */
const baseBadges = window.wgBadges;
if (baseBadges) window.wgBadges = u => baseBadges(u && u.badgesOff ? {...u, badges: only(u.badges, k => !u.badgesOff.includes(k))} : u);

async function myBadges(box) {
  const uid = user.uid;
  const [ud, cl] = await Promise.all([db.collection('users').doc(uid).get(), db.collection('wcClaims').where('uid', '==', uid).get()]);
  const u = ud.data() || {}, items = u.items || [], off = new Set(u.badgesOff || []), done = new Set(cl.docs.map(d => d.id));
  const preview = k => WC_BADGES[k] ? `<span class="vb" style="color:${WC_BADGES[k].color}">${badgeSvg(k)}</span> ${esc(WC_BADGES[k].label)}`
    : `${baseBadges ? baseBadges({uid, badges: only(u.badges, x => x === k)}) : ''} ${esc(k)}`;
  const mine = [...new Set([...keysOf(u.badges), ...items.filter(k => WC_BADGES[k])])];
  const row = 'display:flex;align-items:center;gap:10px;min-height:44px;margin:0';
  box.innerHTML = `<h2 style="margin-top:0">Mes badges</h2><p class="mute">Coche ceux que tu veux afficher.</p>
    ${mine.map(k => `<label style="${row}"><input type="checkbox" data-show="${esc(k)}" ${off.has(k) ? '' : 'checked'} style="width:auto"><span>${preview(k)}</span></label>`).join('') || '<p class="mute">Aucun badge pour le moment.</p>'}
    <h3>À débloquer</h3>
    ${Object.entries(EARN).filter(([k]) => !items.includes(k)).map(([k, q]) => `<div style="${row}"><span style="flex:1">${preview(k)}<br><small class="mute">${esc(DEFIS.find(d => d.id === q).title)}</small></span>
      ${done.has(`${uid}_defi_${q}`) ? `<button data-get="${k}">Récupérer</button>` : '<a class="btn alt" href="#/boutique">Quête</a>'}</div>`).join('') || '<p class="mute">Tu as tout débloqué.</p>'}`;
  const save = async data => {
    try { await db.collection('users').doc(uid).update(data); if (typeof myProf !== 'undefined' && myProf) Object.assign(myProf, data); await myBadges(box); wcToast('Badges mis à jour.'); }
    catch (e) { wcToast('Impossible d’enregistrer, réessaie.'); }
  };
  box.querySelectorAll('[data-show]').forEach(c => c.onchange = () => { c.checked ? off.delete(c.dataset.show) : off.add(c.dataset.show); save({badgesOff: [...off]}); });
  box.querySelectorAll('[data-get]').forEach(b => b.onclick = () => { b.disabled = true; save({items: [...items, b.dataset.get]}); });
}
new MutationObserver(() => {
  const m = /^#\/profil(?:\/([^/?]+))?/.exec(location.hash), ph = m && document.querySelector('.ph');
  if (!ph || typeof user === 'undefined' || !user || (m[1] && m[1] !== user.uid) || document.getElementById('mybadges')) return;
  const box = document.createElement('div'); box.className = 'card'; box.id = 'mybadges';
  ph.after(box); myBadges(box).catch(() => { box.hidden = true; });
}).observe(document.body, {childList: true, subtree: true});

window.boutiquePage = boutiquePage;
window.wcBalance = async () => balanceOf(await getWallet());
/* utilisé par connexion.js */
window.wcApi = {coin, WC_BADGES, badgeSvg, wcToast, wcSheet, setBal: n => { lastBal = n; }};
})();
