/* WeakGym — Calendrier de l'Avent (1er → 25 décembre) + badge « Noël WeakGym ».
   Fichier à part, chargé par index.html APRÈS boutique.js et connexion.js. Il s'appuie sur les variables globales
   du site (user, db, myProf, icon…) et sur window.wcApi exposé par boutique.js.

   Principe :
   - 25 cases, une par jour du 1er au 25 décembre : chacune donne des WeakCoins (voir AMT) ;
   - les cases des jours PASSÉS restent ouvrables (rattrapage) jusqu'au 31 décembre ; les jours futurs sont verrouillés ;
   - quand les 25 cases sont ouvertes (dans n'importe quel ordre) : badge « Noël WeakGym » (une seule fois) ;
   - chaque case = une preuve wcClaims/<uid>_advent_<jour> (kind « advent ») ;
     la liste des cases ouvertes = adventState/<uid> (champ « days ») ;
     le badge = preuve wcClaims/<uid>_adventbadge_noel + « badge-noel » ajouté dans users/<uid>.items.
   Les règles Firestore correspondantes sont dans firestore-noel.rules.txt.
   CHAQUE ANNÉE : changer YEAR ici ET dans les règles (fonction adventOk). */
(() => {
'use strict';

const YEAR = 2026;
const DAYS = 25;
const BADGE = 'badge-noel';                  // doit rester identique aux règles Firestore et à boutique.js
/* montants : doit rester identique à adventAmount() dans les règles */
const AMT = n => n === 25 ? 50 : n === 24 ? 30 : n % 5 === 0 ? 20 : 10;

const api = () => window.wcApi;
const hasBadge = () => !!(myProf && Array.isArray(myProf.items) && myProf.items.includes(BADGE));
const sref = uid => db.collection('adventState').doc(uid);
const cref = (n, uid) => db.collection('wcClaims').doc(`${uid || user.uid}_advent_${n}`);
const msToMidnight = () => { const n = new Date(), m = new Date(n); m.setHours(24, 0, 0, 0); return m - n; };

/* jour de décembre (1…31) si on est en décembre de YEAR, 0 avant, -1 après */
function dom() {
  const n = new Date(), y = n.getFullYear();
  if (y < YEAR || (y === YEAR && n.getMonth() < 11)) return 0;
  return y === YEAR ? n.getDate() : -1;
}
const openable = () => { const d = dom(); return d > 0 ? Math.min(d, DAYS) : d; };   // dernière case ouvrable
function daysToXmas() {
  const n = new Date(); n.setHours(0, 0, 0, 0);
  return Math.round((new Date(YEAR, 11, 25) - n) / 864e5);
}

/* ---------- état : quelles cases sont déjà ouvertes ? ---------- */
async function opened() {
  const s = await sref(user.uid).get();
  return new Set(s.exists && Array.isArray(s.data().days) ? s.data().days.map(Number) : []);
}

/* ---------- ouverture d'une case : preuve + liste + solde (+ badge) dans une seule transaction ---------- */
async function claimDay(n) {
  const uid = user.uid;
  const sr = sref(uid), wr = db.collection('wallet').doc(uid), ur = db.collection('users').doc(uid);
  const cr = cref(n, uid), br = db.collection('wcClaims').doc(`${uid}_adventbadge_noel`);
  let out = null;
  await db.runTransaction(async tx => {
    out = null;
    const [s, w, u, c, bd] = await Promise.all([tx.get(sr), tx.get(wr), tx.get(ur), tx.get(cr), tx.get(br)]);
    const days = s.exists && Array.isArray(s.data().days) ? s.data().days.map(Number) : [];
    if (days.includes(n)) return;
    const amount = AMT(n), now = Date.now(), nd = [...days, n];
    const items = u.exists && Array.isArray(u.data().items) ? u.data().items : [];
    const has = items.includes(BADGE) || bd.exists, gainBadge = nd.length === DAYS && !has;
    const d = w.exists ? w.data() : null, id = `${uid}_advent_${n}`;
    let gained = 0;
    if (!c.exists) {   // (cas rare : preuve déjà là mais case pas notée → on ne recrédite pas)
      gained = amount;
      api().setBal(d ? (d.earned || 0) + amount - (d.spent || 0) : amount);
      tx.set(cr, {uid, kind: 'advent', ref: String(n), amount, at: now});
      if (d) tx.update(wr, {earned: (d.earned || 0) + amount, last: id, lastKind: 'claim'});
      else tx.set(wr, {uid, earned: amount, spent: 0, last: id, lastKind: 'claim'});
    }
    if (s.exists) tx.update(sr, {days: nd, at: now}); else tx.set(sr, {uid, days: nd, at: now});
    if (gainBadge) {
      tx.set(br, {uid, kind: 'adventbadge', ref: 'noel', amount: 0, at: now});
      tx.update(ur, {items: firebase.firestore.FieldValue.arrayUnion(BADGE)});
    }
    out = {n, amount: gained, badge: gainBadge};
  });
  if (out && out.badge) myProf.items = [...new Set([...(myProf.items || []), BADGE])];
  return out;
}

/* ---------- styles ---------- */
if (!document.getElementById('ad-style')) {
  const st = document.createElement('style'); st.id = 'ad-style';
  st.textContent = `
.ad{padding:16px;border-color:color-mix(in srgb,#dc2626 45%,var(--line));background:linear-gradient(135deg,color-mix(in srgb,#dc2626 9%,var(--card)),var(--card) 70%)}
.ad-h{display:flex;justify-content:space-between;align-items:center;gap:6px 10px;flex-wrap:wrap}
.ad-t{display:flex;align-items:center;gap:8px;font:700 17px var(--hf);letter-spacing:-.01em}
.ad-t svg{width:22px;height:22px;color:#dc2626;flex:none}
.ad-s{color:var(--mute);font-size:13.5px;font-weight:700}
.ad-bar{height:8px;border-radius:99px;background:var(--soft);margin:12px 0 8px;overflow:hidden}
.ad-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#dc2626,var(--acc));transition:width .4s}
.ad-f{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.ad-n{flex:1 1 150px;font-size:14px;color:var(--mute)}.ad-n b{color:var(--ink)}
.ad-go{display:inline-flex;align-items:center;gap:8px}
.ad-dot{min-width:20px;height:20px;padding:0 6px;border-radius:99px;background:#dc2626;color:#fff;font:800 12px var(--hf);display:inline-flex;align-items:center;justify-content:center}
.ad-g{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px;margin:12px 0}
.ad-c{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:62px;padding:6px 0;border-radius:12px;border:1px solid var(--line);background:var(--soft);color:var(--mute);font-weight:700;cursor:default;box-shadow:none}
.ad-c small{font-size:11.5px;font-weight:700}
.ad-c b{font:800 14px var(--hf);color:var(--ink)}
.ad-c svg{width:22px;height:22px}
.ad-c.open{background:color-mix(in srgb,var(--ok) 18%,var(--soft));border-color:transparent}.ad-c.open b{color:var(--ok)}
.ad-c.av{cursor:pointer;background:var(--card);border-color:var(--acc)}
.ad-c.av.late{border-style:dashed}
.ad-c.av.now{outline:2px solid #dc2626;outline-offset:-2px;border-color:#dc2626}
.ad-c.lock{opacity:.55}.ad-c.lock b{color:var(--mute)}
.ad-c:disabled{opacity:1}.ad-c.lock:disabled{opacity:.55}
.ad-c.big{grid-column:span 1}
.ad-rw{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
@media(prefers-reduced-motion:no-preference){.ad-c.av.now{animation:adpulse 2s ease-in-out infinite}}
@keyframes adpulse{0%,100%{outline-color:#dc2626}50%{outline-color:color-mix(in srgb,#dc2626 35%,transparent)}}`;
  document.head.appendChild(st);
}

const GIFT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5V20h14v-7.500M12 8.500V20M12 8.500c-1.500-3.500-5-3.500-5-1.500s3 2 5 1.500zM12 8.500c1.500-3.500 5-3.500 5-1.500s-3 2-5 1.500z"/></svg>';
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/></svg>';
const badgeIco = px => `<span style="color:${api().WC_BADGES[BADGE].color}" title="Badge Noël WeakGym">${api().badgeSvg(BADGE).replace('<svg ', `<svg width="${px}" height="${px}" `)}</span>`;

/* ---------- bandeau de l'accueil : « Noël dans X jours » + accès au calendrier ---------- */
let cur = null, midT = 0, lastDom = -2;
async function mount(el) {
  if (!el || !user || !api()) return;
  if (openable() < 0) { el.innerHTML = ''; return; }   // l'Avent est terminé
  let days; try { days = await opened(); } catch (e) { el.innerHTML = ''; return; }   // règles / réseau indisponibles
  if (!document.body.contains(el)) return;
  cur = {el, days};
  lastDom = dom();
  paint();
  clearTimeout(midT); midT = setTimeout(() => { if (cur && document.body.contains(cur.el)) mount(cur.el); }, msToMidnight() + 1500);
}
const availList = days => Array.from({length: Math.max(openable(), 0)}, (_, i) => i + 1).filter(n => !days.has(n));
function paint() {
  const {el, days} = cur, A = api(), coin = A.coin, avail = availList(days).length, xm = daysToXmas(), nOpen = days.size;
  const sub = xm > 1 ? `Noël dans ${xm} jours` : xm === 1 ? 'Noël, c’est demain !' : xm === 0 ? 'Joyeux Noël !' : 'Dernières cases à récupérer';
  const note = nOpen >= DAYS ? `Calendrier complet ! ${hasBadge() ? 'Ton badge Noël WeakGym est à toi.' : ''}`
    : openable() === 0 ? 'Les cases s’ouvrent à partir du <b>1<sup>er</sup> décembre</b>.'
    : avail > 0 ? `<b>${avail}</b> case${avail > 1 ? 's' : ''} à ouvrir${coin(15)}${hasBadge() ? '' : ' · un <b>badge spécial</b> à la fin !'}`
    : 'Tout est ouvert pour aujourd’hui. Reviens demain !';
  el.innerHTML = `<div class="card ad"><div class="ad-h"><span class="ad-t">${GIFT}Calendrier de l’Avent</span><span class="ad-s">${sub}</span></div>
    <div class="ad-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${DAYS}" aria-valuenow="${nOpen}"><i style="width:${Math.round(nOpen / DAYS * 100)}%"></i></div>
    <div class="ad-f"><span class="ad-n">${nOpen} / ${DAYS} cases ouvertes. ${note}</span>
    <button id="adgo" class="ad-go" type="button">Ouvrir le calendrier${avail > 0 ? `<span class="ad-dot">${avail}</span>` : ''}</button></div></div>`;
  el.querySelector('#adgo').onclick = openSheet;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || lastDom === -2 || dom() === lastDom) return;
  if (cur && document.body.contains(cur.el)) mount(cur.el);
});

/* ---------- fenêtre du calendrier (25 cases) ---------- */
function openSheet() {
  if (!cur) return;
  const A = api(), coin = A.coin;
  const m = A.wcSheet(`<h2 style="margin-top:0">Calendrier de l’Avent</h2>
    <p class="mute" style="margin:0" id="adsub"></p>
    <div id="adbody"></div>
    <p class="mute" style="margin:0;font-size:14px">Une case par jour, du 1<sup>er</sup> au 25 décembre. Tu as raté un jour ? Pas de souci : les cases passées restent ouvrables jusqu’au 31 décembre. Ouvre les <b>25 cases</b> pour gagner le <b>badge Noël WeakGym</b> (affiché à côté de ton nom, à vie).</p>
    <p class="row" style="margin:16px 0 0"><button id="adx" type="button">Fermer</button></p>`);
  m.q('#adx').onclick = m.close;
  let busy = false;

  const render = () => {
    const days = cur.days, last = openable(), d0 = dom(), has = hasBadge();
    const cells = Array.from({length: DAYS}, (_, i) => {
      const n = i + 1, isOpen = days.has(n), av = !isOpen && n <= last, late = av && d0 > 0 && n < d0, now = av && n === d0;
      const inner = isOpen ? '<b>✓</b>' : !av ? LOCK : n === DAYS && !has ? badgeIco(22) : `<b>+${AMT(n)}</b>`;
      const label = `Jour ${n}, ${isOpen ? 'ouvert' : av ? 'à ouvrir, ' + AMT(n) + ' WeakCoins' : 'verrouillé'}`;
      return `<button type="button" class="ad-c ${isOpen ? 'open' : av ? 'av' : 'lock'} ${late ? 'late' : ''} ${now ? 'now' : ''}" data-d="${n}" ${av && !busy ? '' : 'disabled'} aria-label="${label}"><small>${n}</small>${inner}</button>`;
    }).join('');
    const list = availList(days), sum = list.reduce((s, n) => s + AMT(n), 0);
    m.q('#adsub').textContent = `${days.size} / ${DAYS} cases ouvertes`;
    m.q('#adbody').innerHTML = `<div class="ad-g">${cells}</div>` + (list.length > 1
      ? `<div class="ad-rw" style="margin:0 0 12px"><span class="mute" style="font-size:14px">${list.length} cases en attente</span><button id="adall" type="button" ${busy ? 'disabled' : ''}>Tout ouvrir · +${sum}${coin(16)}</button></div>` : '');
    m.q('#adbody').querySelectorAll('.ad-c.av').forEach(b => { b.onclick = () => run([+b.dataset.d]); });
    const all = m.q('#adall'); if (all) all.onclick = () => run(list);
  };

  async function run(list) {
    if (busy) return;
    busy = true; render();
    let total = 0, count = 0, badge = false, failed = false;
    for (const n of list) {
      try {
        const r = await claimDay(n);
        cur.days.add(n);
        if (r) { total += r.amount; count++; if (r.badge) badge = true; }
      } catch (e) { console.info('WeakCoin : case de l’Avent non créditée', e && e.code); failed = true; break; }
    }
    busy = false;
    if (count) A.wcToast(`+${total} WeakCoins · Calendrier de l’Avent, ${count > 1 ? count + ' cases' : 'jour ' + list[0]}`);
    if (failed) A.wcToast('Validation impossible, réessaie.');
    if (document.body.contains(m.el)) render();
    if (document.body.contains(cur.el)) paint();
    if (badge) celebrate();
  }
  render();
}

/* ---------- écran de félicitations (badge obtenu) ---------- */
function celebrate() {
  const A = api(), sp = [[-62, -50], [62, -44], [-70, 18], [70, 26], [0, -72], [-30, 66], [34, 64]];
  const m = A.wcSheet(`<div class="wc-win">
    <div class="wc-big">${sp.map(([x, y]) => `<i style="--x:${x}px;--y:${y}px"></i>`).join('')}${badgeIco(100)}</div>
    <h2>Calendrier complet !</h2>
    <p style="margin:0 0 4px">Tu as ouvert les 25 cases et obtenu le <b>badge Noël WeakGym</b>. Joyeux Noël !</p>
    <p class="mute" style="margin:0">Il s’affiche désormais à côté de ton nom, sur ton profil et tes publications. Tu le gardes à vie.</p>
    <p class="row" style="margin:18px 0 0"><button class="alt" id="adp" type="button">Voir mon profil</button><button id="adok" type="button">Super !</button></p></div>`);
  m.q('#adok').onclick = m.close;
  m.q('#adp').onclick = () => { m.close(); location.hash = '#/profil/' + user.uid; };
}

window.wcAventMount = mount;       // à appeler avec l'élément qui doit recevoir le bandeau
window.wcAventOpen = async () => { if (!cur) { const el = document.getElementById('wcnoel'); if (el) await mount(el); } if (cur) openSheet(); };   // pour ouvrir depuis ton « Noël dans X jours » existant
window.__wcAvent = {AMT, dom, openable, daysToXmas, claimDay, opened};   // pour les tests
})();
