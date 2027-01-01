/* WeakGym — Abonnements (Essentiel 1 € · Plus 2,99 € · Premium 4,90 € : promo de Noël).
   Fichier à part, chargé par index.html après boutique.js. S'appuie sur les variables globales du site
   (user, db, auth, app, esc, isAdmin, today, route…) et sur window.wcApi (fenêtres et messages de boutique.js).

   COMMENT ÇA MARCHE
   - L'abonnement d'un membre = le document subs/<uid>, écrit UNIQUEMENT par le Worker de paiement (abo-worker.js)
     après vérification chez Stripe. Cette appli ne fait que le LIRE : impossible de se l'attribuer soi-même.
   - Les fiches d'exercice débloquées « au choix » = subUnlock/<uid> (écrit par le membre, plafonné par les règles Firestore).
   - L'administrateur n'a aucune limite et ne paie jamais.

   POUR CHANGER UNE LIMITE OU UN PRIX AFFICHÉ : modifier le tableau PLANS ci-dessous (le vrai prix facturé se règle dans Stripe). */
(() => {
'use strict';

const API = 'https://weakgym-abo.albanmc29.workers.dev';   // adresse du Worker « abonnements » (voir abonnement-installation.md)

const PLANS = {
  free:    {name: 'Gratuit',   price: 0,  fiches: 3,        pesees: 2,        assistant: false},
  basic:   {name: 'Essentiel', price: 1,  fiches: 10,       pesees: 3,        assistant: false},
  plus:    {name: 'Plus',      price: 2.99, was: 5,  fiches: 25,       pesees: 5,        assistant: false},
  premium: {name: 'Premium',   price: 4.9, was: 10, fiches: Infinity, pesees: Infinity, assistant: true}
};
const ORDER = ['basic', 'plus', 'premium'];
const px = n => Number.isInteger(n) ? String(n) : n.toLocaleString((window.WG && WG.loc) || 'fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2});   // 4.9 → « 4,90 » (ou 4.90 en anglais)
const pn = n => n === 'Plus' ? '<span data-notr>Plus</span>' : esc(n);   // « Plus » est un nom de formule : le moteur de langue ne doit pas le traduire par « More »

/* ---------- état : abonnement + fiches débloquées (mis à jour en direct) ---------- */
const S = {uid: null, sub: null, unlock: {ids: []}, loaded: false, off: [], ready: Promise.resolve()};
const active = () => (S.vip ? 'premium' : S.sub && S.sub.until > Date.now() && PLANS[S.sub.plan] ? S.sub.plan : 'free');
const plan = () => (typeof isAdmin !== 'undefined' && isAdmin ? 'admin' : active());
const lim = k => (plan() === 'admin' ? Infinity : PLANS[plan()][k]);
const planName = () => (plan() === 'admin' ? 'Administrateur' : PLANS[plan()].name);
const unlockedIds = () => { const L = lim('fiches'); return Number.isFinite(L) ? (S.unlock.ids || []).slice(0, L) : (S.unlock.ids || []); };
const ficheOk = id => lim('fiches') === Infinity || unlockedIds().includes(id);
const assistOk = () => plan() === 'admin' || PLANS[plan()].assistant;
const nextPlan = (key, have) => ORDER.find(p => (key === 'assistant' ? PLANS[p].assistant : PLANS[p][key] > have));

function changed() { syncBadge(); if (S.loaded && /^#\/abonnement(?!\/admin)/.test(location.hash || '') && typeof route === 'function') route(); }

function start(u) {
  S.off.forEach(f => { try { f(); } catch (e) {} }); S.off = [];
  S.uid = u ? u.uid : null; S.sub = null; S.vip = false; S.unlock = {ids: []}; S.loaded = false;
  if (!u) { S.ready = Promise.resolve(); return; }
  let left = 3, res; S.ready = new Promise(r => { res = r; });
  const one = () => { let d = false; return () => { if (d) return; d = true; if (--left === 0) { S.loaded = true; res(); syncBadge(); setTimeout(promoToast, 2500); } }; };
  const a = one(), b = one(), c = one();
  S.off.push(db.collection('planBadge').onSnapshot(q => { badges = new Map(q.docs.map(d => [d.id, d.data()])); syncBadge(); decorate(); }, () => { badges = null; }));
  S.off.push(db.collection('vip').doc(u.uid).onSnapshot(d => { S.vip = d.exists; c(); changed(); }, () => { S.vip = false; c(); }));
  S.off.push(db.collection('subs').doc(u.uid).onSnapshot(d => { S.sub = d.exists ? d.data() : null; a(); changed(); }, () => { S.sub = null; a(); }));
  S.off.push(db.collection('subUnlock').doc(u.uid).onSnapshot(d => { S.unlock = d.exists && Array.isArray(d.data().ids) ? d.data() : {ids: []}; b(); }, () => { S.unlock = {ids: []}; b(); }));
}
try { auth.onAuthStateChanged(start); } catch (e) {}

/* ---------- badges de formule, visibles par tous les membres (planBadge/<uid>) ----------
   Chaque membre publie son propre badge ; les règles Firestore vérifient qu'il correspond à sa vraie formule. */
let badges = null, sent = '';
const BADGE = {basic: '◆ Essentiel', plus: '★ Plus', premium: '👑 Premium'};
const badgeHtml = (k, big) => `<span class="ab-bg ab-${k}${big ? ' ab-big' : ''}">${BADGE[k]}</span>`;

function syncBadge() {
  if (!S.loaded || !S.uid || !badges) return;
  const want = S.vip ? {plan: 'premium', until: 0} : S.sub && S.sub.until > Date.now() && BADGE[S.sub.plan] ? {plan: S.sub.plan, until: S.sub.until} : null;
  const have = badges.get(S.uid);
  if (want ? have && have.plan === want.plan && have.until === want.until : !have) return;
  const key = S.uid + JSON.stringify(want);
  if (sent === key) return;   // un seul essai, pour ne pas boucler si les règles refusent
  sent = key;
  const ref = db.collection('planBadge').doc(S.uid);
  (want ? ref.set(want) : ref.delete()).catch(() => {});
}

function putBadge(el, id, big) {
  const d = badges && badges.get(id), k = d && BADGE[d.plan] && (d.until === 0 || d.until > Date.now()) ? d.plan : null;
  const old = el.querySelector(':scope > .ab-bg');
  if (old && old.classList.contains('ab-' + k)) return;   // déjà en place : évite de boucler
  if (old) old.remove();
  if (k) el.insertAdjacentHTML('beforeend', badgeHtml(k, big));
}
function decorate() {
  document.querySelectorAll('a[href^="#/profil/"]').forEach(a => {
    const el = a.querySelector('b') || (a.textContent.trim() ? a : null);
    if (el) putBadge(el, a.getAttribute('href').split('/')[2]);
  });
  // ma propre ligne / marche du podium (lien « #/profil », sans identifiant)
  if (S.uid) document.querySelectorAll('a.rk-row[href="#/profil"] b, a.rk-p[href="#/profil"] b').forEach(el => putBadge(el, S.uid));
  const m = /^#\/profil(?:\/([^/?]+))?/.exec(location.hash), h = m && document.querySelector('.ph h1');
  if (h && (m[1] || S.uid)) putBadge(h, m[1] || S.uid, true);
}

/* ---------- appels au Worker (toujours avec le jeton de connexion : le serveur sait qui parle) ---------- */
async function post(path, body) {
  if (/REMPLACE-PAR/.test(API)) throw new Error('Le paiement n’est pas encore configuré.');
  const tok = await user.getIdToken();
  const r = await fetch(API + path, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + tok}, body: JSON.stringify(body || {})});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Erreur ' + r.status);
  return j;
}
const toast = t => { try { wcApi.wcToast(t); } catch (e) { alert(t); } };
const sheet = html => wcApi.wcSheet(html);

/* ---------- styles ---------- */
if (!document.getElementById('abo-style')) {
  const st = document.createElement('style'); st.id = 'abo-style';
  st.textContent = `
.ab-cur{padding:16px}.ab-cur h2{margin:0 0 2px;font:700 20px var(--hf)}
.ab-use{display:grid;gap:10px;margin-top:12px}
.ab-u{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:15px}
.ab-u b{font-weight:700}
.ab-bar{height:6px;border-radius:99px;background:var(--soft);overflow:hidden;margin-top:5px}.ab-bar i{display:block;height:100%;background:var(--acc);border-radius:99px}
.ab-ban{padding:12px 14px;border-radius:12px;margin:0 0 14px;font-size:15px;background:color-mix(in srgb,var(--ok) 14%,var(--card));border:1px solid color-mix(in srgb,var(--ok) 45%,var(--line))}
.ab-ban.wait{background:var(--soft);border-color:var(--line)}
.ab-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:14px 0}
.ab-p{display:flex;flex-direction:column;gap:10px;padding:16px;border:1px solid var(--line);border-radius:16px;background:var(--card)}
.ab-p.me{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset}
.ab-p h3{margin:0;font:700 18px var(--hf)}
.ab-pr{font:800 28px var(--hf);letter-spacing:-.02em}.ab-pr small{font:600 14px var(--hf);color:var(--mute)}
.ab-p ul{list-style:none;margin:0;padding:0;display:grid;gap:7px;font-size:14.5px;flex:1}
.ab-p li::before{content:'✓';color:var(--ok);font-weight:800;margin-right:8px}
.ab-p li.no{color:var(--mute)}.ab-p li.no::before{content:'–';color:var(--mute)}
.ab-leg{font-size:13px;color:var(--mute);margin:8px 0 0}
.ab-code{margin-top:16px}.ab-code summary{cursor:pointer;color:var(--mute);font-size:14px}
.ab-lk{text-align:center;padding:4px 0}.ab-lk .ico{font-size:34px;line-height:1}
.ab-load{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;background:color-mix(in srgb,var(--card) 96%,transparent)}
.ab-load i{display:block;width:52px;height:52px;margin:0 auto 18px;border-radius:50%;border:5px solid var(--line);border-top-color:var(--acc);animation:ab-spin .9s linear infinite}
.ab-load h2{margin:0 0 8px;font:700 20px var(--hf)}.ab-load p{max-width:320px;margin:0;color:var(--mute)}.ab-load button{margin-top:20px}
@keyframes ab-spin{to{transform:rotate(360deg)}}
.ab-hero{padding:24px 20px;border-radius:20px;margin:0 0 16px;background:linear-gradient(135deg,color-mix(in srgb,var(--acc) 30%,var(--card)),var(--card) 75%)}
.ab-hero h1{margin:0 0 8px;font:800 clamp(26px,6vw,38px)/1.12 var(--hf);letter-spacing:-.02em}.ab-hero p{margin:0;max-width:48ch}
.ab-grid{align-items:stretch}.ab-p{gap:12px}.ab-tag{margin:0;color:var(--mute);font-size:14px}
.ab-day{font-size:13px;color:var(--mute);margin-top:-8px}
.ab-p li b{display:inline}.ab-p li span{display:block;color:var(--mute);font-size:13px;margin-left:19px}
.ab-p button{width:100%;min-height:46px}
.ab-p.top{border:2px solid var(--acc);background:linear-gradient(180deg,color-mix(in srgb,var(--acc) 18%,var(--card)),var(--card) 60%);box-shadow:0 10px 30px color-mix(in srgb,var(--acc) 25%,transparent)}
.ab-flag{align-self:flex-start;background:var(--acc);color:#111;font-weight:800;font-size:12.5px;padding:4px 10px;border-radius:99px}
.ab-tb{overflow-x:auto;margin:0 0 16px}.ab-tb table{width:100%;border-collapse:collapse;font-size:14px;text-align:center}
.ab-tb th,.ab-tb td{padding:10px 6px;border-bottom:1px solid var(--line)}.ab-tb th:first-child,.ab-tb td:first-child{text-align:left}
.ab-tb td:last-child,.ab-tb th:last-child{background:color-mix(in srgb,var(--acc) 12%,transparent);font-weight:700}
@media(max-width:640px){.ab-p.top{order:-1}}
.ab-bg{display:inline-block;vertical-align:middle;margin-left:6px;border-radius:99px;font:700 11px/1.5 var(--hf);white-space:nowrap}
.ab-basic{padding:0 7px;border:1px solid var(--line);color:var(--mute)}
.ab-plus{padding:2px 9px;background:linear-gradient(135deg,#4f6df5,#8b4fe0);color:#fff;font-size:12px}
.ab-premium{padding:3px 11px;background:linear-gradient(135deg,#ffe27a,#f5a623 55%,#ffd35c);color:#3a2300;font-weight:800;font-size:12.5px;box-shadow:0 0 0 1px #fff3 inset,0 0 12px #f5a62399}
.ab-big{display:table;margin:8px 0 0;font-size:15px;padding:5px 14px}.ab-basic.ab-big{font-size:13px}.ab-premium.ab-big{font-size:17px}
.ab-mine{font-size:13px;color:var(--mute)}
/* badge à côté d'un nom : le nom peut passer à la ligne, le badge n'est jamais coupé */
a[href^="#/profil"] b:has(>.ab-bg){white-space:normal;overflow:visible;text-overflow:clip;max-width:100%}
.rk-p b>.ab-bg{display:table;margin:3px auto 0}
@media(max-width:640px){a[href^="#/profil"] b>.ab-bg{display:table;margin:3px 0 0;font-size:11px;padding:2px 8px}
a.rk-p b>.ab-bg{margin:3px auto 0;padding:2px 6px}}
.ab-was{font:600 18px var(--hf);color:var(--mute);margin-right:4px}
.ab-promo{align-self:flex-start;margin-top:-6px;font-size:12.5px;font-weight:800;color:var(--ok)}`;
  document.head.appendChild(st);
}

/* ---------- écran d'attente ---------- */
let box = null, slow = 0;
function hideLoad() { clearTimeout(slow); if (box) box.remove(); box = null; }
function showLoad(kind, title, text, closable) {
  if (box && box.dataset.kind === kind) return;   // déjà affiché : on ne relance pas le minuteur
  hideLoad();
  box = document.createElement('div'); box.className = 'ab-load'; box.dataset.kind = kind; box.setAttribute('role', 'status');
  box.innerHTML = `<div><i></i><h2>${esc(title)}</h2><p>${esc(text)}</p>${closable ? '<button class="alt" type="button">Fermer</button>' : ''}</div>`;
  if (closable) box.querySelector('button').onclick = () => { box.style.display = 'none'; };
  document.body.appendChild(box);
}
const prevPlan = v => { try { if (v === undefined) return sessionStorage.getItem('abPrev'); if (v === null) sessionStorage.removeItem('abPrev'); else sessionStorage.setItem('abPrev', v); } catch (e) {} return null; };
window.addEventListener('hashchange', () => { if (!/^#\/abonnement\/ok/.test(location.hash)) hideLoad(); });
window.addEventListener('pageshow', e => { if (e.persisted) { hideLoad(); if (/^#\/abonnement/.test(location.hash) && typeof route === 'function') route(); } });   // retour arrière depuis Stripe

/* ---------- fenêtre « réservé aux abonnés » ---------- */
const COPY = {
  assistant: {t: 'L’assistant est réservé au Premium', d: 'Il explique les mouvements, calcule ton 1RM et génère tes séances. Il est inclus dans l’abonnement Premium.'},
  pesees: {t: 'Limite de pesées atteinte', d: n => `Ta formule ${planName()} permet ${n} pesée${n > 1 ? 's' : ''} par mois et tu les as utilisées. Passe à une formule supérieure pour en ajouter.`},
  fiches: {t: 'Fiches d’exercice', d: 'Tu as utilisé toutes les fiches de ta formule. Passe à une formule supérieure pour en débloquer davantage.'}
};
function paywall(feature, n) {
  const c = COPY[feature], nx = nextPlan(feature, lim(feature === 'pesees' ? 'pesees' : 'fiches')), d = typeof c.d === 'function' ? c.d(n) : c.d;
  const m = sheet(`<div class="ab-lk"><div class="ico" aria-hidden="true">🔒</div><h2 style="margin:8px 0 6px">${esc(c.t)}</h2><p class="mute" style="margin:0 0 4px">${esc(d)}</p>
    ${nx ? `<p style="margin:10px 0 0"><b>${pn(PLANS[nx].name)}</b> · ${px(PLANS[nx].price)} €/mois</p>` : ''}</div>
    <p class="row" style="margin:16px 0 0"><button class="alt" id="abx" type="button">Plus tard</button><button id="abv" type="button">Voir les abonnements</button></p>`);
  m.q('#abx').onclick = m.close; m.q('#abv').onclick = () => { m.close(); location.hash = '#/abonnement'; };
}

/* ---------- les trois contrôles utilisés par le reste du site ---------- */

/* 1. Assistant. auto = true : ouverture automatique (pas de pop-up si non autorisé). Retourne true si l'accès est permis. */
async function assistGate(auto) {
  if (!user) return true;
  await S.ready;
  if (assistOk()) return true;
  if (!auto) paywall('assistant');
  return false;
}

/* 2. Pesées : retourne true si la pesée doit être REFUSÉE (limite du mois atteinte). rows = pesées déjà chargées, date = « AAAA-MM-JJ ». */
function weighGate(rows, date) {
  if (!user) return false;
  const L = lim('pesees'); if (L === Infinity) return false;
  const ym = String(date).slice(0, 7), n = (rows || []).filter(r => String(r.date).slice(0, 7) === ym && r.date !== date).length;   // corriger une pesée existante reste possible
  if (n < L) return false;
  paywall('pesees', L); return true;
}

/* 3. Fiches d'exercice. e = exercice, reopen = fonction qui réaffiche la fiche, mode = 'modal' (pop-up de séance) ou 'page'.
   Retourne true si l'affichage normal doit s'arrêter (fiche verrouillée ou abonnement encore en chargement). */
function gateFiche(e, reopen, mode) {
  if (!user) return false;
  if (!S.loaded) { S.ready.then(reopen); return true; }
  if (ficheOk(e.id)) return false;
  const L = lim('fiches'), used = unlockedIds().length, left = Math.max(L - used, 0), nx = nextPlan('fiches', L);
  const inner = `<div class="ab-lk"><div class="ico" aria-hidden="true">🔒</div><h2 style="margin:8px 0 6px">Fiche à débloquer</h2>
    <p class="mute" style="margin:0 0 4px">Avec la formule ${esc(planName())}, tu choisis ${L} fiche${L > 1 ? 's' : ''} d’exercice. Tu en as débloqué ${used}.</p>
    ${left > 0 ? `<p style="margin:10px 0 0">Débloquer « ${esc(e.name)} » ? Il t’en restera ${left - 1}. Ce choix est définitif tant que tu gardes ta formule.</p>` : `<p style="margin:10px 0 0">Tu as utilisé toutes tes fiches.</p>${nx ? `<p style="margin:6px 0 0">La formule ${esc(PLANS[nx].name)} en offre ${PLANS[nx].fiches === Infinity ? 'un accès illimité' : PLANS[nx].fiches}.</p>` : ''}`}</div>
    <p class="row" style="margin:16px 0 0"><button class="alt" id="abx" type="button">${mode === 'page' ? 'Retour' : 'Fermer'}</button>${left > 0 ? '<button id="abu" type="button">Débloquer cette fiche</button>' : ''}<button class="alt" id="abv" type="button">Voir les abonnements</button></p>`;
  let q, close = () => {};
  if (mode === 'page') {
    app.innerHTML = `<div class="xd"><p style="margin:0 0 12px"><a class="link" href="#/exercices/${esc(e.cat || '')}" style="padding-left:0">‹ Catalogue</a></p><h1>${esc(e.name)}</h1><div class="card">${inner}</div></div>`;
    q = s => app.querySelector(s);
    q('#abx').onclick = () => { location.hash = '#/exercices/' + (e.cat || ''); };
  } else {
    const m = sheet(inner); q = m.q; close = m.close; q('#abx').onclick = m.close;
  }
  q('#abv').onclick = () => { close(); location.hash = '#/abonnement'; };
  const u = q('#abu');
  if (u) u.onclick = async () => {
    u.disabled = true;
    try {
      const ids = [...unlockedIds().filter(x => x !== e.id), e.id];
      await db.collection('subUnlock').doc(user.uid).set({uid: user.uid, ids});
      S.unlock = {uid: user.uid, ids};
      close(); toast('Fiche débloquée : ' + e.name); reopen();
    } catch (x) { u.disabled = false; toast('Impossible de débloquer la fiche, réessaie.'); }
  };
  return true;
}

/* ---------- page « Abonnement » ---------- */
const loc = () => (window.WG && WG.loc) || 'fr-FR';
const fdate = ms => new Date(ms).toLocaleDateString(loc(), {day: 'numeric', month: 'long', year: 'numeric'});
const PITCH = {
  basic:   ['Pour bien démarrer', [['10 fiches d’exercice', 'Choisis les mouvements que tu veux maîtriser.'], ['3 pesées par mois', 'Garde un œil sur ton évolution.']]],
  plus:    ['Pour progresser chaque semaine', [['25 fiches d’exercice', 'De quoi varier tes séances.'], ['5 pesées par mois', 'Un suivi plus régulier.']]],
  premium: ['Tout WeakGym, sans limite', [['Toutes les fiches', 'Tout le catalogue, sans avoir à choisir.'], ['Pesées illimitées', 'Suis ton poids aussi souvent que tu veux.'], ['Assistant de séance', 'Il génère tes séances, explique les mouvements et calcule ton 1RM.']]]
};
const feat = k => PITCH[k][1].map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join('')
  + (PLANS[k].assistant ? '' : '<li class="no">Assistant de séance</li>');
const table = () => `<div class="card ab-tb"><h2>Compare en un coup d’œil</h2><table><tr><th></th><th>Gratuit</th><th>Essentiel</th><th><span data-notr>Plus</span></th><th>Premium</th></tr>${
  [['Fiches', 'fiches'], ['Pesées / mois', 'pesees'], ['Assistant', 'assistant']].map(([n, key]) => `<tr><td>${n}</td>${['free', ...ORDER].map(k => {
    const v = PLANS[k][key]; return `<td>${v === Infinity ? 'Illimité' : v === true ? '✓' : v === false ? '–' : v}</td>`; }).join('')}</tr>`).join('')}</table></div>`;

async function page(id) {
  app.innerHTML = '<p class="mute">Chargement…</p>';
  await S.ready;
  if (id === 'admin') { if (plan() !== 'admin') { location.hash = '#/abonnement'; return; } return dash(); }   // tableau de bord réservé à l’admin
  const adm = plan() === 'admin', cur = adm ? 'admin' : active(), sub = S.sub;
  let used = 0;
  try { const ym = today().slice(0, 7); used = (await db.collection('weights').where('uid', '==', user.uid).get()).docs.filter(d => String(d.data().date).slice(0, 7) === ym).length; } catch (e) {}
  const lf = lim('fiches'), lp = lim('pesees'), uf = unlockedIds().length;
  const bar = (n, L) => (Number.isFinite(L) ? `<div class="ab-bar"><i style="width:${Math.min(100, Math.round(n / Math.max(L, 1) * 100))}%"></i></div>` : '');
  const waiting = id === 'ok' && !adm && (cur === 'free' || cur === prevPlan());   // formule pas encore mise à jour
  if (waiting) {
    showLoad('wait', 'Abonnement en cours d’activation', 'Vérification du paiement, cela peut prendre un petit moment.');
    if (!slow) slow = setTimeout(() => { if (box) { hideLoad(); showLoad('slow', 'C’est plus long que prévu', 'Si tu as payé, ne paie pas une deuxième fois : actualise la page dans un instant.', true); box.dataset.kind = 'wait'; } }, 30000);
  } else { hideLoad(); slow = 0; if (id === 'ok') prevPlan(null); }
  const banner = waiting ? '<div class="ab-ban wait" role="status">Paiement reçu ? Vérification auprès de Stripe en cours…</div>'
    : id === 'ok' ? `<div class="ab-ban" role="status">Merci ! Ton abonnement <b>${pn(planName())}</b> est actif.</div>`
    : id === 'annule' ? '<div class="ab-ban wait" role="status">Paiement annulé : rien n’a été débloqué ni débité.</div>' : '';
  const status = adm ? 'Accès illimité : tu es administrateur, tu n’as jamais besoin de payer.'
    : S.vip ? '👑 Badge Premium : accès complet offert, sans paiement.' + (sub && sub.src === 'stripe' && sub.until > Date.now() ? ' Tu as aussi un abonnement payant : tu peux l’arrêter ci-dessous.' : '')
    : cur === 'free' ? 'Tu utilises la formule gratuite.'
    : sub.src === 'beta' ? `Code bêta actif jusqu’au ${fdate(sub.until)}.`
    : sub.status === 'past_due' ? `Paiement en attente. Accès jusqu’au ${fdate(sub.until)}.`
    : `Actif jusqu’au ${fdate(sub.until)}, renouvelé automatiquement.`;
  const cards = ORDER.map(k => {
    const p = PLANS[k], mine = cur === k, top = k === 'premium';
    const day = (p.price / 30).toLocaleString(loc(), {minimumFractionDigits: 2, maximumFractionDigits: 2});
    return `<div class="ab-p ${top ? 'top' : ''} ${mine ? 'me' : ''}">${top ? '<span class="ab-flag">Le plus complet</span>' : ''}<h3>${pn(p.name)}</h3><p class="ab-tag">${PITCH[k][0]}</p>
      <div class="ab-mine">Ton badge : ${badgeHtml(k)}</div>
      <div class="ab-pr">${p.was ? `<s class="ab-was">${px(p.was)} €</s> ` : ''}${px(p.price)} €<small> / mois</small></div>${p.was ? '<span class="ab-promo">Promo de Noël 🎄</span>' : ''}<div class="ab-day">environ ${day} € par jour</div><ul>${feat(k)}</ul>
      <button type="button" data-pl="${k}" ${mine || adm || S.vip ? 'disabled' : ''} class="${mine ? 'alt' : ''}">${mine ? 'Ta formule actuelle' : adm ? 'Admin : gratuit' : S.vip ? 'Inclus avec ton badge' : top ? 'Passer en Premium' : 'Choisir ' + esc(p.name)}</button></div>`;
  }).join('');
  const hero = cur === 'premium' || adm ? ['Tu as tout débloqué', 'Toutes les fiches, les pesées illimitées et l’assistant sont à toi.']
    : ['Entraîne-toi en sachant quoi faire', 'Débloque plus de fiches, suis ton poids de plus près et, en Premium, laisse l’assistant préparer tes séances.'];
  app.innerHTML = `${adm ? '<p style="margin:0 0 14px"><a class="btn" href="#/abonnement/admin">📊 Tableau de bord des abonnements</a></p>' : ''}${banner}<div class="ab-hero"><h1>${hero[0]}</h1><p>${hero[1]}</p></div>
    <div class="ab-grid">${cards}</div>
    <p id="aber" class="err" hidden></p>
    ${table()}
    <div class="card ab-cur"><h2>${pn(planName())}</h2><p class="mute" style="margin:0">${esc(status)}</p>
      <div class="ab-use">
        <div><div class="ab-u"><span>Fiches d’exercice débloquées</span><b>${Number.isFinite(lf) ? uf + ' / ' + lf : 'Illimité'}</b></div>${bar(uf, lf)}</div>
        <div><div class="ab-u"><span>Pesées ce mois-ci</span><b>${Number.isFinite(lp) ? used + ' / ' + lp : 'Illimité'}</b></div>${bar(used, lp)}</div>
        <div class="ab-u"><span>Assistant de séance</span><b>${assistOk() ? 'Inclus' : 'Non inclus'}</b></div>
      </div>
      ${!adm && sub && sub.src === 'stripe' && sub.cust ? '<p style="margin:14px 0 0"><button class="alt" id="abm" type="button">Gérer mon abonnement</button></p>' : ''}</div>
    <p class="ab-leg">Paiement sécurisé par Stripe : carte bancaire, Google Pay ou PayPal. WeakGym ne voit jamais tes données bancaires. Abonnement mensuel renouvelé automatiquement, résiliable à tout moment depuis « Gérer mon abonnement ».</p>
    ${adm ? '' : `<details class="ab-code"><summary>J’ai un code bêta</summary><div class="row nowrap" style="margin-top:10px"><input id="abc" autocomplete="off" autocapitalize="characters" placeholder="Code" aria-label="Code bêta"><button id="abg" type="button">Activer</button></div></details>`}`;

  const er = $('#aber'), fail = e => { er.textContent = e.message || 'Erreur'; er.hidden = false; };
  app.querySelectorAll('[data-pl]').forEach(b => b.onclick = async () => {
    er.hidden = true; b.disabled = true;
    prevPlan(cur); showLoad('pay', 'Ouverture du paiement', 'Redirection vers Stripe, patiente quelques secondes.');
    try { const r = await post('/abo/checkout', {plan: b.dataset.pl}); location.href = r.url; }
    catch (e) { hideLoad(); fail(e); b.disabled = false; }
  });
  const mg = $('#abm'); if (mg) mg.onclick = async () => { er.hidden = true; mg.disabled = true; try { location.href = (await post('/abo/portal')).url; } catch (e) { fail(e); mg.disabled = false; } };
  const bg = $('#abg'); if (bg) bg.onclick = async () => {
    er.hidden = true; const code = $('#abc').value.trim(); if (!code) return;
    bg.disabled = true;
    try { await post('/abo/code', {code}); toast('Code bêta activé !'); }
    catch (e) { fail(e); }
    bg.disabled = false;
  };
  if (waiting) setTimeout(() => { if (/^#\/abonnement\/ok/.test(location.hash) && (active() === 'free' || active() === prevPlan())) post('/abo/refresh').catch(() => {}); }, 5000);   // si le webhook tarde, le serveur redemande lui-même à Stripe
}

/* ---------- TABLEAU DE BORD ADMINISTRATEUR (#/abonnement/admin) ----------
   Réservé à l'administrateur. Lit subs (tous les abonnements), users (noms) et vip (badges offerts).
   Les montants sont des ESTIMATIONS calculées d'après les prix du tableau PLANS : le chiffre exact reste dans Stripe.
   Pour que la lecture de tous les abonnements marche, les règles Firestore doivent autoriser l'admin à lire subs (message affiché sinon). */
const DAY = 864e5, CW = 640, CH = 230, CL = 46, CR = 14, CT = 14, CB = 26;
const COL = {basic: '#3d9be0', plus: '#7b61e8', premium: '#f0a020', free: '#8a93a8'};
const eur = n => n.toLocaleString('fr-FR', {style: 'currency', currency: 'EUR', minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2});
const msOf = v => typeof v === 'number' ? v : v && typeof v.toMillis === 'function' ? v.toMillis() : 0;
const day0 = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addMonths = (t, k) => { const d = new Date(t); d.setMonth(d.getMonth() + k); return d.getTime(); };
const addDays = (t, k) => { const d = new Date(t); d.setDate(d.getDate() + k); return d.getTime(); };
const stripeFee = p => p * 0.015 + 0.25;   // estimation : carte européenne standard (1,5 % + 0,25 €)
const niceMax = v => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); return ([1, 2, 5, 10].find(m => m * p >= v) || 10) * p; };
const dShort = t => new Date(t).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'});
const dLong = t => new Date(t).toLocaleDateString('fr-FR', {weekday: 'short', day: 'numeric', month: 'short'});

if (!document.getElementById('dh-style')) {
  const st = document.createElement('style'); st.id = 'dh-style';
  st.textContent = `
.dh-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin:0 0 6px}
.dh-top h1{margin:0}.dh-top p{margin:4px 0 0}
.dh-rg{display:flex;gap:4px;background:var(--soft);border-radius:99px;padding:3px}
.dh-rg button{min-height:34px;padding:0 14px;border-radius:99px;border:0;background:none;color:var(--mute);font:600 14px var(--hf);cursor:pointer}
.dh-rg button[aria-pressed=true]{background:var(--card);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.18)}
.dh-hero{padding:0;overflow:hidden}
.dh-tabs{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--line)}
.dh-tabs button{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;padding:14px 16px 12px;border:0;border-bottom:3px solid transparent;border-radius:0;background:none;color:var(--ink);cursor:pointer;font-family:inherit;min-width:0}
.dh-tabs button span{font-size:13px;color:var(--mute);font-weight:600}
.dh-tabs button b{font:800 clamp(20px,5.5vw,30px)/1.1 var(--hf);letter-spacing:-.02em}
.dh-tabs button em{font-style:normal;font-size:12.5px;font-weight:700;color:var(--mute)}
.dh-tabs button em.up{color:var(--ok)}.dh-tabs button em.down{color:var(--bad)}
.dh-tabs button[aria-selected=true]{border-bottom-color:var(--acc);background:color-mix(in srgb,var(--acc) 7%,transparent)}
.dh-body{padding:14px 12px 10px}
.dh-note{margin:6px 6px 0;font-size:12.5px;color:var(--mute)}
.dh-ch{position:relative}.dh-ch svg{display:block;width:100%;height:auto;touch-action:pan-y;cursor:crosshair}
.dh-g{stroke:var(--line);stroke-width:1}.dh-t{fill:var(--mute);font:600 11px var(--hf)}
.dh-cur{stroke:var(--mute);stroke-width:1;stroke-dasharray:3 3}.dh-dot{stroke:var(--card);stroke-width:2}
.dh-tip{position:absolute;top:0;transform:translateX(-50%);pointer-events:none;background:var(--ink);color:var(--card);border-radius:10px;padding:6px 10px;font-size:12.5px;white-space:nowrap;display:grid;gap:1px;box-shadow:var(--sh)}
.dh-tip[hidden]{display:none}.dh-tip b{font-weight:700}
.dh-kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:12px 0}
.dh-k{padding:14px;border:1px solid var(--line);border-radius:var(--r);background:var(--card)}
.dh-k span{display:block;font-size:13px;color:var(--mute);font-weight:600}
.dh-k b{display:block;font:800 26px var(--hf);letter-spacing:-.02em;margin:4px 0 2px}
.dh-k small{color:var(--mute);font-size:12.5px}
.dh-mix{display:flex;gap:18px;align-items:center;flex-wrap:wrap}
.dh-mix svg{flex:0 0 auto;width:150px;height:150px}
.dh-mix table{flex:1;min-width:230px;border-collapse:collapse;font-size:14px}
.dh-mix th{font-size:12px;color:var(--mute);font-weight:600;text-align:right;padding:0 0 6px}.dh-mix th:first-child{text-align:left}
.dh-mix td{padding:8px 0;border-top:1px solid var(--line);text-align:right}.dh-mix td:first-child{text-align:left}
.dh-dt{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:8px;vertical-align:baseline}
.dh-bar{height:8px;border-radius:99px;background:var(--soft);overflow:hidden;margin-top:8px;display:flex}
.dh-bar i{display:block;height:100%}
.dh-lh{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 10px}.dh-lh input{flex:1;min-width:160px}
.dh-fl{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}
.dh-fl button{min-height:36px;padding:0 13px;border-radius:99px;border:1px solid var(--line);background:var(--card);color:var(--mute);font:600 13.5px var(--hf);cursor:pointer}
.dh-fl button[aria-pressed=true]{background:var(--ink);color:var(--card);border-color:var(--ink)}
.dh-r{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid var(--line)}
.dh-av{flex:0 0 auto;width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:800 16px var(--hf);color:#fff}
.dh-i{flex:1;min-width:0}.dh-i b{font-weight:700}.dh-i span{display:block;color:var(--mute);font-size:13px;overflow-wrap:anywhere}
.dh-p{text-align:right;font:700 14px var(--hf);white-space:nowrap}.dh-p small{display:block;color:var(--mute);font:500 12px var(--hf)}
.dh-st{display:inline-block;font-size:12px;font-weight:700;padding:1px 8px;border-radius:99px;background:var(--soft);color:var(--mute);margin-left:6px}
.dh-st.ok{color:var(--ok)}.dh-st.bad{color:var(--bad)}.dh-st.wn{color:var(--warn)}
.dh-pre{font:12.5px/1.5 ui-monospace,Menlo,monospace;background:var(--soft);padding:12px;border-radius:12px;overflow-x:auto;white-space:pre}`;
  document.head.appendChild(st);
}

/* ---------- données ---------- */
async function dashLoad() {
  const [sn, us, vp] = await Promise.all([
    db.collection('subs').get(),
    db.collection('users').get().catch(() => ({docs: []})),
    db.collection('vip').get().catch(() => ({docs: []}))
  ]);
  const now = Date.now(), names = new Map(us.docs.map(d => [d.id, d.data()])), vipIds = new Set(vp.docs.map(d => d.id)), rows = [];
  sn.docs.forEach(d => {
    const s = d.data(); if (!PLANS[s.plan] || s.plan === 'free') return;
    const until = msOf(s.until), start = msOf(s.start || s.since || s.created || s.createdAt || s.at || s.startedAt);
    rows.push({uid: d.id, plan: s.plan, until, start, src: s.src === 'beta' ? 'beta' : 'stripe', vip: vipIds.has(d.id), stop: !!(s.cancelAtPeriodEnd || s.cancel),
      state: until > now ? (s.status === 'past_due' ? 'late' : 'active') : 'expired'});
  });
  vipIds.forEach(id => { if (!rows.some(r => r.uid === id && r.state !== 'expired')) rows.push({uid: id, plan: 'premium', until: 0, start: 0, src: 'vip', vip: true, stop: false, state: 'active'}); });
  rows.forEach(r => { const u = names.get(r.uid) || {}; r.name = u.name || 'Membre ' + r.uid.slice(0, 5); r.email = u.email || ''; });
  return {rows, members: us.docs.length, now};
}

/* paiements estimés : un par mois en remontant depuis la fin de période (jusqu'à la date de début si le serveur la stocke, sinon seulement le dernier) */
function payments(rows) {
  const ev = [];
  rows.filter(r => r.src === 'stripe' && r.until).forEach(r => {
    const price = PLANS[r.plan].price;
    for (let k = 1; k <= 36; k++) { const t = addMonths(r.until, -k); if (k > 1 && (!r.start || t < r.start - 2 * DAY)) break; ev.push({t, v: price}); }
  });
  return ev;
}
/* renouvellements à venir (si tout le monde renouvelle) */
function renewals(rows, now, end) {
  const ev = [];
  rows.filter(r => r.src === 'stripe' && r.state !== 'expired' && !r.stop).forEach(r => {
    for (let k = 0; k < 4; k++) { const t = addMonths(r.until, k); if (t >= end) break; if (t >= now) ev.push({t, v: PLANS[r.plan].price}); }
  });
  return ev;
}
function series(ev, from, n, cum) {
  const days = Array.from({length: n}, (_, i) => ({t: addDays(from, i), v: 0, n: 0, c: 0}));
  ev.forEach(e => { const i = Math.round((day0(e.t) - days[0].t) / DAY); if (i >= 0 && i < n) { days[i].v += e.v; days[i].n++; } });
  let c = 0; days.forEach(d => { c += d.v; d.c = c; });
  return days;
}

/* ---------- graphique SVG (ligne ou barres) ---------- */
function chartSvg(days, o) {
  const n = days.length, iw = CW - CL - CR, ih = CH - CT - CB, key = o.key;
  const mx = niceMax(Math.max(...days.map(d => d[key]), 0)), step = o.bars ? iw / n : iw / Math.max(n - 1, 1);
  const X = i => CL + (o.bars ? (i + .5) * step : i * step), Y = v => CT + ih * (1 - v / mx);
  const grid = [0, .5, 1].map(f => `<line class="dh-g" x1="${CL}" x2="${CW - CR}" y1="${Y(mx * f)}" y2="${Y(mx * f)}"/><text class="dh-t" x="${CL - 8}" y="${Y(mx * f) + 4}" text-anchor="end">${o.fmt(mx * f)}</text>`).join('');
  const ticks = [...new Set([0, .25, .5, .75, 1].map(f => Math.round((n - 1) * f)))].map((i, j, a) => `<text class="dh-t" x="${X(i)}" y="${CH - 6}" text-anchor="${j === 0 ? 'start' : j === a.length - 1 ? 'end' : 'middle'}">${dShort(days[i].t)}</text>`).join('');
  let shape;
  if (o.bars) {
    const bw = Math.max(2, step * .68);
    shape = days.map((d, i) => d[key] ? `<rect x="${X(i) - bw / 2}" y="${Y(d[key])}" width="${bw}" height="${Y(0) - Y(d[key])}" rx="2" fill="${o.color}"/>` : '').join('');
  } else {
    const pts = days.map((d, i) => `${X(i).toFixed(1)},${Y(d[key]).toFixed(1)}`);
    shape = `<defs><linearGradient id="dhg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${o.color};stop-opacity:.32"/><stop offset="1" style="stop-color:${o.color};stop-opacity:0"/></linearGradient></defs>
      <path d="M${pts.join('L')}L${X(n - 1)},${Y(0)}L${X(0)},${Y(0)}Z" fill="url(#dhg)"/><path d="M${pts.join('L')}" fill="none" stroke="${o.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  return {X, Y, step, html: `<div class="dh-ch"><svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(o.label)}">${grid}${ticks}${shape}
    <line class="dh-cur" x1="0" x2="0" y1="${CT}" y2="${CT + ih}" style="display:none"/>${o.bars ? '' : `<circle class="dh-dot" r="5" fill="${o.color}" style="display:none"/>`}</svg><div class="dh-tip" hidden></div></div>`};
}
function wireChart(box, days, o, g) {
  const svg = box.querySelector('svg'), tip = box.querySelector('.dh-tip'), cur = svg.querySelector('.dh-cur'), dot = svg.querySelector('.dh-dot'), n = days.length;
  const show = ev => {
    const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * CW;
    const i = Math.max(0, Math.min(n - 1, o.bars ? Math.floor((px - CL) / g.step) : Math.round((px - CL) / g.step))), d = days[i], x = g.X(i);
    cur.setAttribute('x1', x); cur.setAttribute('x2', x); cur.style.display = '';
    if (dot) { dot.setAttribute('cx', x); dot.setAttribute('cy', g.Y(d[o.key])); dot.style.display = ''; }
    tip.innerHTML = `<b>${esc(dLong(d.t))}</b><span>${esc(o.tip(d))}</span>`;
    tip.style.left = Math.max(14, Math.min(86, x / CW * 100)) + '%'; tip.hidden = false;
  };
  const hide = () => { tip.hidden = true; cur.style.display = 'none'; if (dot) dot.style.display = 'none'; };
  svg.onpointermove = show; svg.onpointerdown = show; svg.onpointerleave = hide;
}

/* ---------- page ---------- */
async function dash() {
  app.innerHTML = '<p class="mute">Chargement du tableau de bord…</p>';
  let D;
  try { D = await dashLoad(); }
  catch (e) {
    app.innerHTML = `<p style="margin:0 0 12px"><a class="link" href="#/abonnement" style="padding-left:0">‹ Abonnements</a></p><h1>Tableau de bord</h1>
      <div class="card"><b>Impossible de lire les abonnements</b><p class="mute" style="margin:8px 0">Les règles Firestore n’autorisent pas encore l’administrateur à lire tous les abonnements. Dans Firebase › Firestore › Règles, remplace le bloc <code>subs</code> par celui-ci, puis publie :</p>
      <div class="dh-pre">${esc(`match /subs/{uid} {
  allow read: if request.auth != null && (request.auth.uid == uid
    || exists(/databases/$(database)/documents/admins/$(request.auth.uid)));
  allow write: if false;
}`)}</div></div>`;
    return;
  }
  const {rows, members, now} = D;
  const paid = rows.filter(r => r.src === 'stripe' && r.state === 'active'), late = rows.filter(r => r.src === 'stripe' && r.state === 'late');
  const live = rows.filter(r => r.state !== 'expired'), gifts = live.filter(r => r.src !== 'stripe'), expired = rows.filter(r => r.state === 'expired');
  const mrr = paid.reduce((a, r) => a + PLANS[r.plan].price, 0), net = paid.reduce((a, r) => a + PLANS[r.plan].price - stripeFee(PLANS[r.plan].price), 0);
  const pay = payments(rows), liveUsers = new Set(live.map(r => r.uid)).size, free = Math.max(members - liveUsers, 0);
  const conv = members ? Math.round((paid.length + late.length) / members * 1000) / 10 : 0;
  let tab = 'rev', range = 30, filt = 'live', qry = '';

  app.innerHTML = `<p style="margin:0 0 8px"><a class="link" href="#/abonnement" style="padding-left:0">‹ Abonnements</a></p>
    <div class="dh-top"><div><h1>Tableau de bord</h1><p class="mute">Qui a pris quelle formule, et ce que ça rapporte.</p></div>
      <div class="dh-rg" id="dhr" role="group" aria-label="Période"></div></div>
    <div class="card dh-hero" id="dhc"></div>
    <div class="dh-kp">
      <div class="dh-k"><span>Revenu mensuel récurrent</span><b>${eur(mrr)}</b><small>≈ ${eur(mrr * 12)} par an</small></div>
      <div class="dh-k"><span>Net estimé / mois</span><b>${eur(Math.round(net * 100) / 100)}</b><small>après frais Stripe (estimation)</small></div>
      <div class="dh-k"><span>Abonnés payants</span><b>${paid.length}</b><small>${late.length} en retard · ${gifts.length} offert${gifts.length > 1 ? 's' : ''}</small></div>
      <div class="dh-k"><span>Conversion</span><b>${String(conv).replace('.', ',')} %</b><small>sur ${members} inscrit${members > 1 ? 's' : ''}</small></div>
    </div>
    <div class="card"><h2 style="margin:0 0 12px">Répartition</h2><div class="dh-mix" id="dhm"></div></div>
    <div class="card"><h2 style="margin:0 0 12px">Abonnés</h2>
      <div class="dh-fl" id="dhf" role="group" aria-label="Filtrer"></div>
      <div class="dh-lh"><input id="dhq" type="search" placeholder="Rechercher un nom ou un e-mail" aria-label="Rechercher"><button class="alt" id="dhx" type="button">Exporter en CSV</button></div>
      <div id="dhl"></div></div>
    <p class="ab-leg">Montants estimés d’après les prix affichés dans l’appli (Essentiel ${px(PLANS.basic.price)} €, Plus ${px(PLANS.plus.price)} €, Premium ${px(PLANS.premium.price)} €). Les codes bêta et badges offerts ne rapportent rien. Les dates de paiement sont déduites de la fin de période de chaque abonnement ; le chiffre exact est dans ton tableau de bord Stripe.</p>`;

  /* --- graphique principal, façon « YouTube Studio » --- */
  const sum = (a, b) => pay.filter(e => e.t >= a && e.t < b).reduce((s, e) => s + e.v, 0), cnt = (a, b) => pay.filter(e => e.t >= a && e.t < b).length;
  const delta = (c, p) => !p ? (c ? '<em class="up">▲ nouveau</em>' : '<em>–</em>') : `<em class="${c >= p ? 'up' : 'down'}">${c >= p ? '▲' : '▼'} ${Math.abs(Math.round((c - p) / p * 100))} %</em>`;
  const drawChart = () => {
    const from = day0(addDays(now, -(range - 1))), prev = addDays(from, -range), end = now + 1;
    const rv = sum(from, end), rp = sum(prev, from), pc = cnt(from, end), pp = cnt(prev, from);
    const ren = renewals(rows, now, addDays(day0(now), range)), nx = ren.reduce((s, e) => s + e.v, 0);
    const T = {
      rev: {name: 'Revenus', big: eur(rv), d: delta(rv, rp), days: series(pay, from, range), o: {key: 'c', color: 'var(--acc)', fmt: eur, label: 'Revenus cumulés estimés', tip: d => `${eur(d.c)} cumulés · +${eur(d.v)} ce jour`}, note: `Revenus estimés sur ${range} jours, cumulés. Période précédente : ${eur(rp)}.`},
      pay: {name: 'Paiements', big: String(pc), d: delta(pc, pp), days: series(pay, from, range), o: {key: 'n', bars: true, color: 'var(--acc)', fmt: v => Number.isInteger(v) ? String(v) : '', label: 'Paiements par jour', tip: d => `${d.n} paiement${d.n > 1 ? 's' : ''} · ${eur(d.v)}`}, note: `Nombre de paiements estimés par jour sur ${range} jours.`},
      next: {name: 'À venir', big: eur(nx), d: `<em>${ren.length} renouvellement${ren.length > 1 ? 's' : ''}</em>`, days: series(ren, day0(now), range), o: {key: 'c', color: 'var(--ok)', fmt: eur, label: 'Revenus prévus cumulés', tip: d => `${eur(d.c)} prévus · +${eur(d.v)} ce jour`}, note: `Ce que tu encaisseras d’ici ${range} jours si tous les abonnés renouvellent (hors résiliations déjà demandées).`}
    };
    const cur = T[tab], g = chartSvg(cur.days, cur.o);
    $('#dhc').innerHTML = `<div class="dh-tabs" role="tablist">${Object.entries(T).map(([k, t]) => `<button type="button" role="tab" data-t="${k}" aria-selected="${k === tab}"><span>${t.name}</span><b>${t.big}</b>${t.d}</button>`).join('')}</div>
      <div class="dh-body" id="dhb">${g.html}<p class="dh-note">${esc(cur.note)}</p></div>`;
    $('#dhc').querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; drawChart(); });
    wireChart($('#dhb'), cur.days, cur.o, g);
  };
  const drawRange = () => {
    $('#dhr').innerHTML = [7, 30, 90].map(r => `<button type="button" data-r="${r}" aria-pressed="${r === range}">${r} jours</button>`).join('');
    $('#dhr').querySelectorAll('[data-r]').forEach(b => b.onclick = () => { range = +b.dataset.r; drawRange(); drawChart(); });
  };

  /* --- répartition : anneau + tableau --- */
  const parts = [...ORDER.map(k => ({k, n: new Set(live.filter(r => r.plan === k).map(r => r.uid)).size, rev: paid.filter(r => r.plan === k).reduce((s, r) => s + PLANS[r.plan].price, 0)})), {k: 'free', n: free, rev: 0}];
  const tot = parts.reduce((s, p) => s + p.n, 0) || 1, C = 2 * Math.PI * 50;
  let acc = 0;
  const rings = parts.filter(p => p.n).map(p => { const len = p.n / tot * C, s = `<circle cx="70" cy="70" r="50" fill="none" stroke="${COL[p.k]}" stroke-width="20" stroke-dasharray="${Math.max(len - 1.5, 0.5)} ${C}" stroke-dashoffset="${-acc}" transform="rotate(-90 70 70)"/>`; acc += len; return s; }).join('');
  $('#dhm').innerHTML = `<svg viewBox="0 0 140 140" role="img" aria-label="Répartition des membres par formule"><circle cx="70" cy="70" r="50" fill="none" stroke="var(--soft)" stroke-width="20"/>${rings}
      <text x="70" y="68" text-anchor="middle" style="font:800 24px var(--hf);fill:var(--ink)">${members}</text><text x="70" y="86" text-anchor="middle" class="dh-t">inscrits</text></svg>
    <table><tr><th></th><th>Membres</th><th>Part</th><th>Revenu / mois</th></tr>${parts.map(p => `<tr><td><span class="dh-dt" style="background:${COL[p.k]}"></span>${p.k === 'free' ? 'Gratuit' : esc(PLANS[p.k].name) + ' · ' + px(PLANS[p.k].price) + ' €'}</td><td><b>${p.n}</b></td><td>${Math.round(p.n / tot * 100)} %</td><td>${p.k === 'free' ? '–' : eur(p.rev)}</td></tr>`).join('')}</table>`;

  /* --- liste des abonnés --- */
  const ok = r => filt === 'live' ? r.state !== 'expired' : filt === 'expired' ? r.state === 'expired' : filt === 'gift' ? r.src !== 'stripe' && r.state !== 'expired' : r.plan === filt && r.state !== 'expired';
  const FILTERS = [['live', 'Actifs', live.length], ...ORDER.map(k => [k, PLANS[k].name, live.filter(r => r.plan === k).length]), ['gift', 'Offerts', gifts.length], ['expired', 'Expirés', expired.length]];
  const rank = {active: 0, late: 1, expired: 2};
  const SRC = {stripe: 'Payant', beta: 'Code bêta', vip: 'Badge offert'};
  const drawList = () => {
    $('#dhf').innerHTML = FILTERS.map(([k, t, n]) => `<button type="button" data-f="${k}" aria-pressed="${k === filt}">${esc(t)} (${n})</button>`).join('');
    $('#dhf').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filt = b.dataset.f; drawList(); });
    const q = qry.trim().toLowerCase();
    const f = rows.filter(r => ok(r) && (r.name + ' ' + r.email).toLowerCase().includes(q)).sort((a, b) => rank[a.state] - rank[b.state] || PLANS[b.plan].price - PLANS[a.plan].price || a.until - b.until);
    $('#dhl').innerHTML = f.length ? f.map(r => {
      const st = r.state === 'expired' ? `<span class="dh-st bad">Expiré</span>` : r.state === 'late' ? `<span class="dh-st wn">Paiement en retard</span>` : r.stop ? `<span class="dh-st wn">Résilié</span>` : `<span class="dh-st ok">Actif</span>`;
      const end = r.until ? (r.state === 'expired' ? 'Expiré le ' : 'Jusqu’au ') + fdate(r.until) : 'Sans date de fin';
      return `<div class="dh-r"><div class="dh-av" style="background:${COL[r.plan]}" aria-hidden="true">${esc((r.name.trim()[0] || '?').toUpperCase())}</div>
        <div class="dh-i"><b>${esc(r.name)}</b>${badgeHtml(r.plan)}${st}<span>${esc(r.email || r.uid)}</span><span>${SRC[r.src]}${r.vip && r.src !== 'vip' ? ' · 👑 badge offert' : ''} · ${end}</span></div>
        <div class="dh-p">${r.src === 'stripe' ? px(PLANS[r.plan].price) + ' €<small>par mois</small>' : 'Offert'}</div></div>`;
    }).join('') : '<p class="mute" style="margin:0">Personne dans cette catégorie.</p>';
  };
  $('#dhq').oninput = e => { qry = e.target.value; drawList(); };
  $('#dhx').onclick = () => {
    const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [['Nom', 'E-mail', 'Formule', 'Source', 'Statut', 'Fin de période', 'Prix mensuel (€)'].map(cell).join(';')].concat(rows.map(r => [r.name, r.email, PLANS[r.plan].name, SRC[r.src], {active: 'Actif', late: 'En retard', expired: 'Expiré'}[r.state], r.until ? new Date(r.until).toISOString().slice(0, 10) : '', r.src === 'stripe' ? PLANS[r.plan].price : 0].map(cell).join(';')));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], {type: 'text/csv;charset=utf-8'})); a.download = 'weakgym-abonnes-' + today() + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  drawRange(); drawChart(); drawList();
}

/* ---------- pop-up de promo (Noël) : proposée aux membres sans abonnement, une fois par jour ----------
   S'affiche tant qu'au moins une formule a un ancien prix (champ « was » dans PLANS). Pour arrêter la promo : retirer les « was ». */
if (!document.getElementById('abp-style')) {
  const st = document.createElement('style'); st.id = 'abp-style';
  st.textContent = `
.abp{position:fixed;left:50%;top:max(12px,env(safe-area-inset-top));z-index:99998;width:min(440px,calc(100vw - 24px));transform:translate(-50%,-140%);transition:transform .45s cubic-bezier(.2,.9,.3,1.1);display:flex;align-items:center;gap:12px;padding:12px 12px 12px 14px;border-radius:18px;background:linear-gradient(135deg,color-mix(in srgb,var(--acc) 26%,var(--card)),var(--card) 70%);border:1px solid color-mix(in srgb,var(--acc) 55%,var(--line));box-shadow:var(--sh);color:var(--ink);cursor:pointer;font-family:inherit}
.abp.on{transform:translate(-50%,0)}
.abp .e{font-size:28px;line-height:1}.abp .t{flex:1;min-width:0;text-align:left}.abp b{display:block;font:800 15px var(--hf)}.abp span{display:block;font-size:13.5px;color:var(--mute);margin-top:1px}
.abp .go{font-weight:800;font-size:13.5px;color:var(--acc);white-space:nowrap}
.abp .x{flex:0 0 auto;width:30px;height:30px;min-height:0;padding:0;border-radius:50%;border:0;background:var(--soft);color:var(--mute);font-size:16px;line-height:1;cursor:pointer}
@media(prefers-reduced-motion:reduce){.abp{transition:none}}`;
  document.head.appendChild(st);
}
function promoToast() {
  try {
    if (!S.loaded || !S.uid || plan() !== 'free' || document.querySelector('.abp') || document.body.classList.contains('onb')) return;
    if (/^#\/(abonnement|seance)/.test(location.hash || '')) return;   // pas pendant une séance ni sur la page d'abonnement
    const promo = ORDER.filter(k => PLANS[k].was); if (!promo.length) return;
    const key = new Date().toISOString().slice(0, 10);
    try { if (localStorage.getItem('abPromo') === key) return; } catch (e) {}
    const best = promo[promo.length - 1], b = document.createElement('div');
    b.className = 'abp'; b.setAttribute('role', 'status'); b.tabIndex = 0;
    b.innerHTML = `<div class="e" aria-hidden="true">🎄</div><div class="t"><b>Promo de Noël</b><span>${esc(PLANS[best].name)} à ${px(PLANS[best].price)} € au lieu de ${px(PLANS[best].was)} €, et dès ${px(PLANS.basic.price)} € / mois pour les autres.</span></div><span class="go">Voir ›</span><button class="x" type="button" aria-label="Fermer">✕</button>`;
    let tm = 0; const close = () => { clearTimeout(tm); b.classList.remove('on'); setTimeout(() => b.remove(), 500); };
    const arm = () => { clearTimeout(tm); tm = setTimeout(close, 9000); };
    b.onclick = e => { if (e.target.closest('.x')) { close(); return; } close(); location.hash = '#/abonnement'; };
    b.onkeydown = e => { if (e.key === 'Enter') b.click(); };
    b.onmouseenter = () => clearTimeout(tm); b.onmouseleave = arm;
    document.body.appendChild(b);
    requestAnimationFrame(() => requestAnimationFrame(() => b.classList.add('on')));
    arm();
    try { localStorage.setItem('abPromo', key); } catch (e) {}
  } catch (e) {}
}

/* ---------- badge Premium : boutons dans la page « Inscrits » (admin seulement) ---------- */
let vips = null;   // identifiants des membres qui ont le badge
function vipButtons() {
  if (!/^#\/inscrits/.test(location.hash) || typeof isAdmin === 'undefined' || !isAdmin) return;
  if (!vips) {
    vips = new Set(); let first = true;
    db.collection('vip').onSnapshot(q => { vips = new Set(q.docs.map(d => d.id)); first = false; vipButtons(); },
      () => { vips = null; if (first) toast('Badge Premium : publie les nouvelles règles Firestore.'); first = false; });
  }
  document.querySelectorAll('[data-bl]').forEach(bl => {
    const id = bl.dataset.bl;
    let b = bl.parentNode.querySelector('[data-vip]');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'alt'; b.dataset.vip = id;
      b.onclick = async () => {
        const has = vips && vips.has(id);
        if (!confirm(has ? 'Retirer le badge Premium à ce membre ?' : 'Donner le badge Premium (gratuit tant que tu ne le retires pas) ?')) return;
        b.disabled = true;
        try {
          const ref = db.collection('vip').doc(id);
          await (has ? ref.delete() : ref.set({uid: id, at: Date.now(), by: user.uid}));
          const bg = db.collection('planBadge').doc(id);
          await (has ? bg.delete() : bg.set({plan: 'premium', until: 0}));
          toast(has ? 'Badge Premium retiré.' : 'Badge Premium donné.');
        } catch (e) { toast('Impossible, vérifie les règles Firestore.'); }
        b.disabled = false;
      };
      bl.parentNode.appendChild(b);
    }
    const label = vips && vips.has(id) ? '👑 Retirer Premium' : 'Donner Premium';
    if (b.textContent !== label) b.textContent = label;   // évite de relancer l'observateur en boucle
  });
}
window.addEventListener('hashchange', decorate);
new MutationObserver(() => { vipButtons(); decorate(); }).observe(document.body, {childList: true, subtree: true});

window.wgAbo = {page, gateFiche, weighGate, assistGate, paywall, plan, label: () => planName(), ready: () => S.ready, PLANS};
})();
