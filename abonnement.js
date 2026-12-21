/* WeakGym — Abonnements (Essentiel 1 € · Plus 5 € · Premium 10 €).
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
  plus:    {name: 'Plus',      price: 5,  fiches: 25,       pesees: 5,        assistant: false},
  premium: {name: 'Premium',   price: 10, fiches: Infinity, pesees: Infinity, assistant: true}
};
const ORDER = ['basic', 'plus', 'premium'];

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

function changed() { syncBadge(); if (S.loaded && /^#\/abonnement/.test(location.hash || '') && typeof route === 'function') route(); }

function start(u) {
  S.off.forEach(f => { try { f(); } catch (e) {} }); S.off = [];
  S.uid = u ? u.uid : null; S.sub = null; S.vip = false; S.unlock = {ids: []}; S.loaded = false;
  if (!u) { S.ready = Promise.resolve(); return; }
  let left = 3, res; S.ready = new Promise(r => { res = r; });
  const one = () => { let d = false; return () => { if (d) return; d = true; if (--left === 0) { S.loaded = true; res(); syncBadge(); } }; };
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
.ab-mine{font-size:13px;color:var(--mute)}`;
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
    ${nx ? `<p style="margin:10px 0 0"><b>${esc(PLANS[nx].name)}</b> · ${PLANS[nx].price} €/mois</p>` : ''}</div>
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
    <p class="mute" style="margin:0 0 4px">Avec la formule <b>${esc(planName())}</b>, tu choisis <b>${L}</b> fiche${L > 1 ? 's' : ''} d’exercice. Tu en as débloqué <b>${used}</b>.</p>
    ${left > 0 ? `<p style="margin:10px 0 0">Débloquer <b>${esc(e.name)}</b> ? Il t’en restera ${left - 1}. Ce choix est définitif tant que tu gardes ta formule.</p>` : `<p style="margin:10px 0 0">Tu as utilisé toutes tes fiches.${nx ? ` La formule <b>${esc(PLANS[nx].name)}</b> en offre ${PLANS[nx].fiches === Infinity ? 'un accès illimité' : PLANS[nx].fiches}.` : ''}</p>`}</div>
    <p class="row" style="margin:16px 0 0"><button class="alt" id="abx" type="button">${mode === 'page' ? 'Retour' : 'Fermer'}</button>${left > 0 ? '<button id="abu" type="button">Débloquer cette fiche</button>' : ''}<button class="alt" id="abv" type="button">Abonnements</button></p>`;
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
const fdate = ms => new Date(ms).toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});
const PITCH = {
  basic:   ['Pour bien démarrer', [['10 fiches d’exercice', 'Choisis les mouvements que tu veux maîtriser.'], ['3 pesées par mois', 'Garde un œil sur ton évolution.']]],
  plus:    ['Pour progresser chaque semaine', [['25 fiches d’exercice', 'De quoi varier tes séances.'], ['5 pesées par mois', 'Un suivi plus régulier.']]],
  premium: ['Tout WeakGym, sans limite', [['Toutes les fiches', 'Tout le catalogue, sans avoir à choisir.'], ['Pesées illimitées', 'Suis ton poids aussi souvent que tu veux.'], ['Assistant de séance', 'Il génère tes séances, explique les mouvements et calcule ton 1RM.']]]
};
const feat = k => PITCH[k][1].map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join('')
  + (PLANS[k].assistant ? '' : '<li class="no">Assistant de séance</li>');
const table = () => `<div class="card ab-tb"><h2>Compare en un coup d’œil</h2><table><tr><th></th><th>Gratuit</th><th>Essentiel</th><th>Plus</th><th>Premium</th></tr>${
  [['Fiches', 'fiches'], ['Pesées / mois', 'pesees'], ['Assistant', 'assistant']].map(([n, key]) => `<tr><td>${n}</td>${['free', ...ORDER].map(k => {
    const v = PLANS[k][key]; return `<td>${v === Infinity ? 'Illimité' : v === true ? '✓' : v === false ? '–' : v}</td>`; }).join('')}</tr>`).join('')}</table></div>`;

async function page(id) {
  app.innerHTML = '<p class="mute">Chargement…</p>';
  await S.ready;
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
    : id === 'ok' ? `<div class="ab-ban" role="status">Merci ! Ton abonnement <b>${esc(planName())}</b> est actif.</div>`
    : id === 'annule' ? '<div class="ab-ban wait" role="status">Paiement annulé : rien n’a été débloqué ni débité.</div>' : '';
  const status = adm ? 'Accès illimité : tu es administrateur, tu n’as jamais besoin de payer.'
    : S.vip ? '👑 Badge Premium : accès complet offert, sans paiement.' + (sub && sub.src === 'stripe' && sub.until > Date.now() ? ' Tu as aussi un abonnement payant : tu peux l’arrêter ci-dessous.' : '')
    : cur === 'free' ? 'Tu utilises la formule gratuite.'
    : sub.src === 'beta' ? `Code bêta actif jusqu’au ${fdate(sub.until)}.`
    : sub.status === 'past_due' ? `Paiement en attente. Accès jusqu’au ${fdate(sub.until)}.`
    : `Actif jusqu’au ${fdate(sub.until)}, renouvelé automatiquement.`;
  const cards = ORDER.map(k => {
    const p = PLANS[k], mine = cur === k, top = k === 'premium';
    const day = (p.price / 30).toFixed(2).replace('.', ',');
    return `<div class="ab-p ${top ? 'top' : ''} ${mine ? 'me' : ''}">${top ? '<span class="ab-flag">Le plus complet</span>' : ''}<h3>${esc(p.name)}</h3><p class="ab-tag">${PITCH[k][0]}</p>
      <div class="ab-mine">Ton badge : ${badgeHtml(k)}</div>
      <div class="ab-pr">${p.price} €<small> / mois</small></div><div class="ab-day">environ ${day} € par jour</div><ul>${feat(k)}</ul>
      <button type="button" data-pl="${k}" ${mine || adm || S.vip ? 'disabled' : ''} class="${mine ? 'alt' : ''}">${mine ? 'Ta formule actuelle' : adm ? 'Admin : gratuit' : S.vip ? 'Inclus avec ton badge' : top ? 'Passer en Premium' : 'Choisir ' + esc(p.name)}</button></div>`;
  }).join('');
  const hero = cur === 'premium' || adm ? ['Tu as tout débloqué', 'Toutes les fiches, les pesées illimitées et l’assistant sont à toi.']
    : ['Entraîne-toi en sachant quoi faire', 'Débloque plus de fiches, suis ton poids de plus près et, en Premium, laisse l’assistant préparer tes séances.'];
  app.innerHTML = `${banner}<div class="ab-hero"><h1>${hero[0]}</h1><p>${hero[1]}</p></div>
    <div class="ab-grid">${cards}</div>
    <p id="aber" class="err" hidden></p>
    ${table()}
    <div class="card ab-cur"><h2>${esc(planName())}</h2><p class="mute" style="margin:0">${esc(status)}</p>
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
