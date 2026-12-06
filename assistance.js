/* WeakGym — Assistance : système de tickets (remplace l'ancienne messagerie).
   S'appuie sur les globales de index.html (user, db, app, esc, nm, isAdmin, pageUnsub…) et sur les règles
   Firestore « tickets » (voir firestore.rules : tickets, ticketMsgs, ticketQuota, ticketBans).

   Membre  : #/assistance (ses tickets) · #/assistance/nouveau (créer) · #/assistance/<id> (conversation)
   Admin   : #/assistance (tous les tickets, filtres, recherche, membres bloqués) · #/assistance/<id>

   Protections (doublées côté Firestore, le client ne fait qu'expliquer l'erreur) :
   - 5 tickets maximum par jour et par membre (compteur ticketQuota/<uid>_<jour UTC>)
   - 60 secondes minimum entre deux tickets
   - impossible d'envoyer deux fois le même ticket (identifiant = <uid>_<empreinte du contenu>)
   - 10 secondes minimum entre deux réponses d'un membre, 40 messages maximum par ticket
   - champ piège invisible (honeypot), durée minimale de saisie, 2 liens maximum
   - l'admin peut bloquer un membre des tickets (ticketBans/<uid>) sans le bloquer de l'appli */
(() => {
'use strict';

const LIMIT_DAY = 5, COOLDOWN_S = 60, REPLY_S = 10, MAX_MSGS = 40;
const SUBJ = [3, 100], TXT = [10, 2000];

const CATS = [
  {id: 'app', label: 'Problème avec l’application', hint: 'Bug, écran qui plante, lenteur…', c: '#ef4444'},
  {id: 'seance', label: 'Problème sur une séance', hint: 'Exercice, charges, séance qui ne s’enregistre pas…', c: '#ec4899'},
  {id: 'compte', label: 'Compte et connexion', hint: 'Connexion, mot de passe, profil, déconnexions…', c: '#3b82f6'},
  {id: 'coins', label: 'WeakCoins, quêtes et boutique', hint: 'Récompense manquante, achat, quête du jour…', c: '#8b5cf6'},
  {id: 'classe', label: 'Classé et points', hint: 'Rang, score, classement…', c: '#e8a317'},
  {id: 'social', label: 'Social et profils', hint: 'Publications, abonnements, signalement d’un membre…', c: '#06b6d4'},
  {id: 'notif', label: 'Notifications', hint: 'Rappels ou alertes qui n’arrivent pas…', c: '#f97316'},
  {id: 'idee', label: 'Suggestion ou idée', hint: 'Une fonction que tu aimerais voir arriver', c: '#2fb67c'},
  {id: 'autre', label: 'Autre demande', hint: 'Tout le reste', c: '#64748b'}
];
const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));
const ST = {
  open: {label: 'Ouvert', c: '#f97316'},
  progress: {label: 'En cours', c: '#3b82f6'},
  answered: {label: 'Répondu', c: '#2fb67c'},
  closed: {label: 'Fermé', c: '#64748b'}
};
const QUICK = [
  ['Merci du retour', 'Merci pour ton message, je regarde ça rapidement.'],
  ['Plus de détails', 'Peux-tu m’en dire plus ? Quel téléphone ou navigateur utilises-tu, et que s’est-il passé juste avant le problème ?'],
  ['Corrigé', 'C’est corrigé ! Mets l’appli à jour (ferme-la puis rouvre-la) et dis-moi si tout fonctionne bien.'],
  ['Pas reproductible', 'Je n’arrive pas à reproduire le problème de mon côté. Peux-tu m’envoyer une capture d’écran ou une description pas à pas ?']
];

const T = 'tickets', M = 'ticketMsgs', Q = 'ticketQuota', B = 'ticketBans';
const SV = () => firebase.firestore.FieldValue.serverTimestamp();
const ms = v => v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : Date.now();
const utcDay = () => new Date().toISOString().slice(0, 10);
const norm = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
const $ = s => document.querySelector(s);
const setUnsub = f => { try { pageUnsub = f; } catch (e) {} };

function when(t) {
  const d = new Date(t), n = Date.now(), s = Math.floor((n - t) / 1000);
  if (s < 45) return 'à l’instant';
  if (s < 3600) return 'il y a ' + Math.max(1, Math.round(s / 60)) + ' min';
  const same = new Date().toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'});
  if (same) return 'aujourd’hui à ' + hm;
  const y = new Date(n - 864e5).toDateString() === d.toDateString();
  if (y) return 'hier à ' + hm;
  return d.toLocaleDateString('fr-FR', {day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'}) + ' à ' + hm;
}
const short = t => { const s = Math.floor((Date.now() - t) / 1000); return s < 60 ? 'maintenant' : s < 3600 ? Math.round(s / 60) + ' min' : s < 86400 ? Math.round(s / 3600) + ' h' : s < 604800 ? Math.round(s / 86400) + ' j' : new Date(t).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'}); };

async function sha(str) {
  try {
    if (window.crypto && crypto.subtle) {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
    }
  } catch (e) {}
  let h1 = 0x811c9dc5, h2 = 0x01000193;   // repli : deux empreintes FNV 32 bits
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 + c, 2246822519) >>> 0; }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0') + (str.length % 65536).toString(16).padStart(4, '0');
}

/* ---------- style ---------- */
const css = document.createElement('style');
css.textContent = `
.tk [hidden]{display:none!important}
.tk-st{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:99px;font:800 11px var(--hf);letter-spacing:.04em;text-transform:uppercase;background:color-mix(in srgb,var(--tc) 16%,var(--soft));color:color-mix(in srgb,var(--tc) 62%,var(--ink))}
.tk-st:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--tc)}
.tk-ct{display:inline-block;padding:3px 10px;border-radius:99px;font:700 12px var(--hf);background:var(--soft);color:var(--ink);border:1px solid color-mix(in srgb,var(--tc) 40%,var(--line))}
.tk-top{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:6px 0 4px}
.tk-quota{display:flex;align-items:center;gap:12px;padding:14px 16px}
.tk-quota b{font:800 22px var(--hf)}.tk-quota span{font-size:14px;color:var(--mute)}
.tk-dots{display:flex;gap:5px;margin-left:auto}.tk-dots i{width:10px;height:10px;border-radius:50%;background:var(--line)}.tk-dots i.on{background:var(--acc)}
.tk-card{display:block;padding:14px 16px;margin:0 0 10px;text-decoration:none;color:inherit;position:relative}
.tk-card.un{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset}
.tk-card h3{margin:8px 0 4px;font:800 17px/1.25 var(--hf);overflow-wrap:anywhere}
.tk-card p{margin:0;color:var(--mute);font-size:14px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.tk-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.tk-meta{margin-left:auto;font-size:12.5px;color:var(--mute)}
.tk-dot{width:10px;height:10px;border-radius:50%;background:var(--acc);display:inline-block}
.tk-cats{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
.tk-cat{position:relative;display:block;margin:0!important}
.tk-cat input{position:absolute;opacity:0;inset:0;width:100%;height:100%;cursor:pointer;margin:0}
.tk-cat span{display:block;height:100%;padding:11px 13px;border-radius:14px;border:1.5px solid var(--line);background:var(--card)}
.tk-cat b{display:block;font:800 14px var(--hf)}.tk-cat small{color:var(--mute);font-size:12.5px;line-height:1.3}
.tk-cat input:checked+span{border-color:var(--tc);background:color-mix(in srgb,var(--tc) 10%,var(--card));box-shadow:0 0 0 1px var(--tc) inset}
.tk-cat input:focus-visible+span{outline:3px solid color-mix(in srgb,var(--acc) 45%,transparent);outline-offset:2px}
.tk-hp{position:absolute!important;left:-5000px;top:auto;width:1px;height:1px;overflow:hidden}
.tk-cnt{font-size:12.5px;color:var(--mute);text-align:right;margin:4px 0 0}
.tk-thr{display:flex;flex-direction:column;gap:10px;margin:14px 0}
.tk-b{max-width:92%;padding:10px 14px;border-radius:16px;background:var(--card);border:1px solid var(--line);line-height:1.45;overflow-wrap:anywhere;white-space:pre-wrap}
.tk-b small{display:block;margin-top:6px;font-size:12px;color:var(--mute);white-space:normal}
.tk-b em{display:block;font:800 12px var(--hf);font-style:normal;margin-bottom:3px;letter-spacing:.03em;text-transform:uppercase;color:var(--acc)}
.tk-b.me{margin-left:auto;background:var(--acc);color:var(--acc-ink);border:0}
.tk-b.me small{color:inherit;opacity:.8}.tk-b.me em{color:inherit;opacity:.85}
.tk-q{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px}.tk-q button{padding:6px 11px;font-size:13px}
.tk-adm{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;align-items:end}
.tk-adm select{width:100%}
.tk-f{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 10px;scrollbar-width:none}.tk-f::-webkit-scrollbar{display:none}
.tk-f button{flex:none;padding:7px 14px;min-height:36px;border-radius:99px;background:var(--soft);color:var(--ink);border:1px solid var(--line);font:700 13px var(--hf)}
.tk-f button.on{background:var(--acc);color:var(--acc-ink);border-color:transparent}
.tk-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}
.tk-stats div{padding:10px 6px;border-radius:14px;background:var(--card);border:1px solid var(--line);text-align:center}
.tk-stats b{display:block;font:800 22px var(--hf)}.tk-stats span{font-size:11.5px;color:var(--mute)}
.tk-bar{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 10px}.tk-bar>*{flex:1 1 150px}
.tk-ok{color:var(--ok);font-weight:600;margin:10px 0 0}
.tk-info{padding:12px 14px;border-radius:14px;background:var(--soft);font-size:14px;line-height:1.45}
.tk-ban{display:flex;align-items:center;gap:8px;justify-content:space-between;padding:8px 0;border-top:1px solid var(--line)}
`;
document.head.appendChild(css);

const stBadge = s => `<span class="tk-st" style="--tc:${(ST[s] || ST.open).c}">${esc((ST[s] || ST.open).label)}</span>`;
const catBadge = c => { const k = CAT[c] || CAT.autre; return `<span class="tk-ct" style="--tc:${k.c}">${esc(k.label)}</span>`; };
const back = (href, txt) => `<p style="margin:0"><a class="link" href="${href}" style="padding-left:0">← ${txt}</a></p>`;

/* ---------- point d'entrée ---------- */
window.assistancePage = async function (id) {
  if (!user) return;
  if (id === 'nouveau') return newTicket();
  if (id) return ticketView(id);
  return isAdmin ? adminList() : userList();
};

/* ---------- membre : liste ---------- */
async function userList() {
  app.innerHTML = `<div class="tk">${back('#/plus', 'Compte')}<h1 style="margin-top:0">Assistance</h1>
    <p class="mute" style="margin:0 0 12px">Un problème, une question, une idée ? Ouvre un ticket : tu suis la réponse ici, au même endroit.</p>
    <div id="tkq"></div><div id="tkl"><p class="mute">Chargement…</p></div></div>`;
  let banned = false, used = 0, last = 0, list = [];
  const day = utcDay();
  try {
    const [bd, qd] = await Promise.all([db.collection(B).doc(user.uid).get(), db.collection(Q).doc(user.uid + '_' + day).get()]);
    banned = bd.exists; if (qd.exists) { used = qd.data().n || 0; last = ms(qd.data().last); }
  } catch (e) {}
  const drawTop = () => {
    const left = Math.max(0, LIMIT_DAY - used);
    $('#tkq').innerHTML = banned
      ? `<div class="card tk-info" style="border-color:var(--bad)"><b>Les tickets sont désactivés sur ton compte.</b><br>Tu ne peux plus en créer. Tu peux toujours consulter les anciens.</div>`
      : `<div class="card tk-quota"><div><b>${left} / ${LIMIT_DAY}</b><br><span>ticket${left > 1 ? 's' : ''} restant${left > 1 ? 's' : ''} aujourd’hui</span></div><div class="tk-dots" aria-hidden="true">${Array.from({length: LIMIT_DAY}, (_, i) => `<i class="${i < left ? 'on' : ''}"></i>`).join('')}</div></div>
         ${left ? '<p style="margin:12px 0"><a class="btn" href="#/assistance/nouveau" style="display:block;text-align:center">+ Nouveau ticket</a></p>' : '<p class="mute" style="margin:12px 0">Tu as atteint la limite du jour. Tu pourras en ouvrir un nouveau demain.</p>'}`;
  };
  drawTop();
  const draw = () => {
    const rows = [...list].sort((a, b) => (b.readByUser === false) - (a.readByUser === false) || ms(b.updatedAt) - ms(a.updatedAt));
    $('#tkl').innerHTML = rows.length ? `<h2>Mes tickets</h2>` + rows.map(t => card(t, false)).join('')
      : `<div class="card tk-info">Aucun ticket pour le moment. Si quelque chose ne va pas, on est là.</div>`;
  };
  const un = db.collection(T).where('uid', '==', user.uid).onSnapshot(sn => { list = sn.docs.map(d => ({id: d.id, ...d.data()})); draw(); },
    e => { $('#tkl').innerHTML = `<p class="err">${esc(e && e.code === 'permission-denied' ? 'Accès refusé : ajoute les règles Firestore « tickets » (voir firestore.rules).' : 'Impossible de charger tes tickets.')}</p>`; });
  setUnsub(un);
}

function card(t, adm) {
  const un = adm ? t.readByAdmin === false : t.readByUser === false;
  return `<a class="card tk-card ${un ? 'un' : ''}" href="#/assistance/${esc(t.id)}">
    <div class="tk-row">${stBadge(t.status)}${catBadge(t.cat)}<span class="tk-meta">${un ? '<span class="tk-dot" title="Nouveau"></span> ' : ''}${esc(short(ms(t.updatedAt)))}</span></div>
    <h3>${esc(t.subject)}</h3>
    <p>${adm ? '<b>' + esc(t.name || 'Membre') + '</b> · ' : ''}${esc(t.text)}</p></a>`;
}

/* ---------- membre : nouveau ticket ---------- */
function newTicket() {
  const shown = Date.now();
  app.innerHTML = `<div class="tk">${back('#/assistance', 'Assistance')}<h1 style="margin-top:0">Nouveau ticket</h1>
    <div class="card">
      <label style="margin-top:0">De quoi s’agit-il ?</label>
      <div class="tk-cats" role="radiogroup" aria-label="Catégorie">${CATS.map(c => `<label class="tk-cat" style="--tc:${c.c}"><input type="radio" name="tkc" value="${c.id}"><span><b>${esc(c.label)}</b><small>${esc(c.hint)}</small></span></label>`).join('')}</div>
      <label for="tks">Titre</label><input id="tks" maxlength="${SUBJ[1]}" placeholder="Résume ton problème en une phrase" autocomplete="off">
      <label for="tkt">Description</label><textarea id="tkt" rows="7" maxlength="${TXT[1]}" placeholder="Explique ce qui s’est passé, ce que tu attendais, et sur quel écran. Plus c’est précis, plus vite on peut t’aider."></textarea>
      <p class="tk-cnt"><span id="tkn">0</span> / ${TXT[1]}</p>
      <div class="tk-hp" aria-hidden="true"><label>Ne pas remplir<input id="tkw" name="website" tabindex="-1" autocomplete="off"></label></div>
      <p id="tke" class="err" role="alert" hidden></p>
      <p style="margin:14px 0 0"><button id="tkg" style="width:100%">Envoyer le ticket</button></p>
      <p class="mute" style="margin:10px 0 0;font-size:12.5px">Limites : ${LIMIT_DAY} tickets par jour, un ticket identique ne peut pas être envoyé deux fois.</p>
    </div></div>`;
  const err = m => { const e = $('#tke'); e.textContent = m; e.hidden = !m; if (m) e.scrollIntoView({block: 'center', behavior: 'smooth'}); };
  $('#tkt').oninput = () => { $('#tkn').textContent = $('#tkt').value.length; };
  $('#tkg').onclick = async () => {
    err('');
    const cat = (document.querySelector('input[name="tkc"]:checked') || {}).value, subject = $('#tks').value.trim().replace(/\s+/g, ' '), text = $('#tkt').value.trim();
    if (!cat) return err('Choisis une catégorie.');
    if (subject.length < SUBJ[0]) return err('Le titre est trop court.');
    if (text.length < TXT[0]) return err('Décris ton problème en quelques mots de plus (au moins ' + TXT[0] + ' caractères).');
    if ((text.match(/https?:\/\//gi) || []).length > 2) return err('Trop de liens : 2 maximum par ticket.');
    if ($('#tkw').value) { location.hash = '#/assistance'; return; }                       // champ piège rempli : on ignore sans rien dire
    if (Date.now() - shown < 3000) return err('Un instant… relis ton message puis renvoie-le.');
    const b = $('#tkg'); b.disabled = true; b.textContent = 'Envoi…';
    try {
      const day = utcDay(), uid = user.uid, tid = uid + '_' + await sha(norm(subject + '|' + text));
      const qref = db.collection(Q).doc(uid + '_' + day), tref = db.collection(T).doc(tid);
      const [bd, qd, td] = await Promise.all([db.collection(B).doc(uid).get(), qref.get(), tref.get().catch(() => null)]);
      if (bd.exists) throw {tk: 'Les tickets sont désactivés sur ton compte.'};
      if (td && td.exists) throw {tk: 'Tu as déjà envoyé exactement ce ticket.', dup: tid};
      const n = qd.exists ? (qd.data().n || 0) : 0;
      if (n >= LIMIT_DAY) throw {tk: 'Limite atteinte : ' + LIMIT_DAY + ' tickets par jour. Réessaie demain.'};
      if (qd.exists) { const w = COOLDOWN_S - Math.floor((Date.now() - ms(qd.data().last)) / 1000); if (w > 0) throw {tk: 'Patiente encore ' + w + ' s avant d’envoyer un autre ticket.'}; }
      const bt = db.batch();
      bt.set(tref, {uid, name: String(nm(user) || 'Membre').slice(0, 100), cat, subject, text, hash: tid.slice(uid.length + 1), status: 'open', n: 1, createdAt: SV(), updatedAt: SV(), readByAdmin: false, readByUser: true, lastFrom: 'user'});
      bt.set(qref, {uid, day, n: n + 1, last: SV()});
      await bt.commit();
      location.hash = '#/assistance/' + tid;
    } catch (e) {
      b.disabled = false; b.textContent = 'Envoyer le ticket';
      if (e && e.tk) { err(e.tk); if (e.dup) { const x = $('#tke'); x.innerHTML = esc(e.tk) + ' <a href="#/assistance/' + esc(e.dup) + '">Ouvrir ce ticket</a>'; } return; }
      err(e && e.code === 'permission-denied' ? 'Envoi refusé : limite du jour atteinte, ticket en double, trop rapide, ou règles Firestore pas à jour. Réessaie dans une minute.' : 'Envoi impossible pour le moment, vérifie ta connexion.');
    }
  };
}

/* ---------- ticket : conversation (membre et admin) ---------- */
function ticketView(tid) {
  app.innerHTML = `<div class="tk">${back('#/assistance', isAdmin ? 'Tous les tickets' : 'Assistance')}<div id="tkh"><p class="mute">Chargement…</p></div></div>`;
  let t = null, msgs = [], owner = null, banned = false, replyBusy = false, started = false;
  const mine = isAdmin ? 'admin' : 'user';
  const bubbles = () => {
    const first = {from: 'user', text: t.text, at: t.createdAt, n: 1};
    return [first, ...[...msgs].sort((a, b) => a.n - b.n)].map(m => {
      const me = m.from === mine;
      return `<div class="tk-b ${me ? 'me' : ''}"><em>${m.from === 'admin' ? 'Support WeakGym' : esc(isAdmin ? t.name || 'Membre' : 'Toi')}</em>${esc(m.text)}<small>${esc(when(ms(m.at)))}</small></div>`;
    }).join('');
  };
  const draw = () => {
    if (!t) return;
    const closed = t.status === 'closed', full = (t.n || 1) >= MAX_MSGS;
    const keepText = $('#tkr') ? $('#tkr').value : '';
    $('#tkh').innerHTML = `
      <div class="tk-top">${stBadge(t.status)}${catBadge(t.cat)}</div>
      <h1 style="margin:4px 0 2px;overflow-wrap:anywhere">${esc(t.subject)}</h1>
      <p class="mute" style="margin:0">${isAdmin ? esc(t.name || 'Membre') + (owner && owner.email ? ' · ' + esc(owner.email) : '') + ' · ' : ''}ouvert ${esc(when(ms(t.createdAt)))}</p>
      ${isAdmin ? adminTools() : ''}
      <div class="tk-thr" aria-live="polite">${bubbles()}</div>
      ${closed ? `<div class="tk-info">${isAdmin ? 'Ce ticket est fermé. Change son statut pour le rouvrir.' : 'Ce ticket est fermé. Si le problème revient, ouvre un nouveau ticket.'}</div>`
        : full ? `<div class="tk-info">Ce ticket a atteint ${MAX_MSGS} messages.${isAdmin ? '' : ' Ouvre-en un nouveau pour continuer.'}</div>`
        : (!isAdmin && banned) ? '<div class="tk-info">Les réponses sont désactivées sur ton compte.</div>'
        : `<div class="card">
            ${isAdmin ? `<div class="tk-q">${QUICK.map((q, i) => `<button type="button" class="alt" data-q="${i}">${esc(q[0])}</button>`).join('')}</div>` : ''}
            <label for="tkr" style="margin-top:0">${isAdmin ? 'Ta réponse' : 'Ajouter un message'}</label>
            <textarea id="tkr" rows="4" maxlength="${TXT[1]}" placeholder="Écris ici…"></textarea>
            <p id="tke" class="err" role="alert" hidden></p>
            <p class="row" style="margin:12px 0 0"><button id="tkg">Envoyer</button>${!isAdmin ? '<button id="tkx" class="alt" type="button">Marquer comme résolu</button>' : ''}</p>
          </div>`}`;
    if ($('#tkr')) $('#tkr').value = keepText;
    wire();
  };
  const err = m => { const e = $('#tke'); if (e) { e.textContent = m; e.hidden = !m; } };
  const adminTools = () => `<div class="card tk-adm" style="margin-top:12px">
      <div><label for="tkst" style="margin-top:0">Statut</label><select id="tkst">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
      <div><label for="tkct" style="margin-top:0">Catégorie</label><select id="tkct">${CATS.map(c => `<option value="${c.id}" ${t.cat === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></div>
      <div style="grid-column:1/-1" class="row"><a class="btn alt" href="#/activite/${esc(t.uid)}">Voir l’activité</a><button class="alt" id="tkban" type="button">${banned ? 'Débloquer les tickets' : 'Bloquer les tickets'}</button><button class="del" id="tkdel" type="button">Supprimer</button></div>
    </div>`;
  const wire = () => {
    const g = s => document.querySelector(s);
    if (g('#tkg')) g('#tkg').onclick = send;
    if (g('#tkx')) g('#tkx').onclick = async () => { if (!confirm('Marquer ce ticket comme résolu ? Il sera fermé.')) return; try { await db.collection(T).doc(tid).update({status: 'closed', updatedAt: SV(), readByAdmin: false}); } catch (e) { err('Action refusée.'); } };
    document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const r = g('#tkr'); r.value = (r.value ? r.value + '\n' : '') + QUICK[+b.dataset.q][1]; r.focus(); });
    if (isAdmin) {
      g('#tkst').onchange = e => db.collection(T).doc(tid).update({status: e.target.value, updatedAt: SV()}).catch(() => alert('Action refusée.'));
      g('#tkct').onchange = e => db.collection(T).doc(tid).update({cat: e.target.value}).catch(() => alert('Action refusée.'));
      g('#tkban').onclick = async () => {
        try {
          if (banned) await db.collection(B).doc(t.uid).delete();
          else { if (!confirm('Bloquer ' + (t.name || 'ce membre') + ' : il ne pourra plus créer de ticket ni répondre ?')) return; await db.collection(B).doc(t.uid).set({uid: t.uid, name: String(t.name || '').slice(0, 100), at: SV(), by: user.uid}); }
          banned = !banned; draw();
        } catch (e) { alert('Action refusée : vérifie les règles Firestore « ticketBans ».'); }
      };
      g('#tkdel').onclick = async () => {
        if (!confirm('Supprimer définitivement ce ticket et ses messages ?')) return;
        try { const b = db.batch(); msgs.forEach(m => b.delete(db.collection(M).doc(m.id))); b.delete(db.collection(T).doc(tid)); await b.commit(); location.hash = '#/assistance'; } catch (e) { alert('Suppression refusée.'); }
      };
    }
  };
  async function send() {
    if (replyBusy) return;
    const r = $('#tkr'), text = r.value.trim();
    err('');
    if (!text) return err('Écris un message.');
    if (text.length > TXT[1]) return err('Message trop long.');
    if (!isAdmin) {
      if ((text.match(/https?:\/\//gi) || []).length > 2) return err('Trop de liens : 2 maximum.');
      if (t.lastFrom === 'user') { const w = REPLY_S - Math.floor((Date.now() - ms(t.updatedAt)) / 1000); if (w > 0) return err('Patiente ' + w + ' s avant d’envoyer un autre message.'); }
    }
    const n = (t.n || 1) + 1; if (n > MAX_MSGS) return err('Ce ticket a atteint sa limite de messages.');
    replyBusy = true; const b = $('#tkg'); b.disabled = true;
    try {
      const bt = db.batch();
      bt.set(db.collection(M).doc(tid + '_' + n), {tid, uid: t.uid, from: mine, text, n, at: SV()});
      bt.update(db.collection(T).doc(tid), isAdmin
        ? {status: 'answered', n, updatedAt: SV(), readByAdmin: true, readByUser: false, lastFrom: 'admin'}
        : {status: 'open', n, updatedAt: SV(), readByAdmin: false, readByUser: true, lastFrom: 'user'});
      await bt.commit(); r.value = '';
    } catch (e) { err(e && e.code === 'permission-denied' ? 'Envoi refusé : trop rapide, ticket fermé ou limite atteinte.' : 'Envoi impossible, vérifie ta connexion.'); }
    replyBusy = false; const b2 = $('#tkg'); if (b2) b2.disabled = false;
  }
  const markRead = () => {
    if (!t) return;
    if (isAdmin && t.readByAdmin === false) db.collection(T).doc(tid).update({readByAdmin: true}).catch(() => {});
    if (!isAdmin && t.readByUser === false) db.collection(T).doc(tid).update({readByUser: true}).catch(() => {});
  };
  const un1 = db.collection(T).doc(tid).onSnapshot(async d => {
    if (!d.exists) { $('#tkh').innerHTML = '<div class="card tk-info">Ticket introuvable ou supprimé.</div>'; return; }
    t = {id: d.id, ...d.data()};
    if (isAdmin && !owner) { try { const u = await db.collection('users').doc(t.uid).get(); owner = u.exists ? u.data() : {}; } catch (e) { owner = {}; } try { banned = (await db.collection(B).doc(t.uid).get()).exists; } catch (e) {} }
    if (!isAdmin && !started) { try { banned = (await db.collection(B).doc(user.uid).get()).exists; } catch (e) {} }
    started = true; draw(); markRead();
  }, () => { $('#tkh').innerHTML = '<div class="card tk-info">Ticket introuvable ou accès refusé.</div>'; });
  const mq = isAdmin ? db.collection(M).where('tid', '==', tid) : db.collection(M).where('tid', '==', tid).where('uid', '==', user.uid);
  const un2 = mq.onSnapshot(sn => { msgs = sn.docs.map(d => ({id: d.id, ...d.data()})); if (t) draw(); }, () => {});
  setUnsub(() => { un1(); un2(); });
}

/* ---------- admin : liste ---------- */
function adminList() {
  app.innerHTML = `<div class="tk">${back('#/plus', 'Compte')}<h1 style="margin-top:0">Tickets d’assistance</h1>
    <div class="tk-stats" id="tks"></div>
    <div class="tk-f" id="tkf" role="group" aria-label="Filtrer par statut"></div>
    <div class="tk-bar"><input id="tkq" type="search" placeholder="Rechercher (nom, titre, texte)…" autocomplete="off"><select id="tkc" aria-label="Catégorie"><option value="">Toutes les catégories</option>${CATS.map(c => `<option value="${c.id}">${esc(c.label)}</option>`).join('')}</select></div>
    <div id="tkl"><p class="mute">Chargement…</p></div>
    <details class="card" id="tkb" style="margin-top:18px"><summary style="cursor:pointer;min-height:44px;display:flex;align-items:center"><b>Membres bloqués des tickets</b></summary><div id="tkbl" class="mute" style="margin-top:6px">Chargement…</div></details></div>`;
  let list = [], f = 'todo';
  const FILT = [['todo', 'À traiter'], ['answered', 'Répondus'], ['closed', 'Fermés'], ['all', 'Tous']];
  const inF = t => f === 'all' ? true : f === 'todo' ? (t.status === 'open' || t.status === 'progress') : t.status === f;
  const draw = () => {
    const q = norm($('#tkq').value), c = $('#tkc').value;
    const cnt = k => list.filter(t => t.status === k).length;
    $('#tks').innerHTML = ['open', 'progress', 'answered', 'closed'].map(k => `<div><b style="color:color-mix(in srgb,${ST[k].c} 70%,var(--ink))">${cnt(k)}</b><span>${ST[k].label}${k === 'open' && cnt(k) > 1 ? 's' : ''}</span></div>`).join('');
    $('#tkf').innerHTML = FILT.map(([k, l]) => `<button type="button" data-f="${k}" class="${f === k ? 'on' : ''}">${l}${k === 'todo' ? ' (' + (cnt('open') + cnt('progress')) + ')' : ''}</button>`).join('');
    const rows = list.filter(t => inF(t) && (!c || t.cat === c) && (!q || norm((t.name || '') + ' ' + t.subject + ' ' + t.text).includes(q)))
      .sort((a, b) => (b.readByAdmin === false) - (a.readByAdmin === false) || ms(b.updatedAt) - ms(a.updatedAt));
    $('#tkl').innerHTML = rows.length ? rows.map(t => card(t, true)).join('') : '<div class="card tk-info">Aucun ticket ne correspond.</div>';
  };
  $('#tkf').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { f = b.dataset.f; draw(); } };
  $('#tkq').oninput = draw; $('#tkc').onchange = draw;
  const un = db.collection(T).orderBy('updatedAt', 'desc').limit(300).onSnapshot(sn => { list = sn.docs.map(d => ({id: d.id, ...d.data()})); draw(); },
    e => { $('#tkl').innerHTML = `<p class="err">${esc(e && e.code === 'permission-denied' ? 'Accès refusé : ajoute les règles Firestore « tickets » (voir firestore.rules).' : 'Impossible de charger les tickets : ' + (e && e.message))}</p>`; });
  const unb = db.collection(B).onSnapshot(sn => {
    const bs = sn.docs.map(d => d.data());
    $('#tkbl').innerHTML = bs.length ? bs.map(x => `<div class="tk-ban"><span style="color:var(--ink)"><b>${esc(x.name || 'Membre')}</b></span><button class="alt" data-ub="${esc(x.uid)}" type="button">Débloquer</button></div>`).join('') : 'Aucun membre bloqué.';
    $('#tkbl').querySelectorAll('[data-ub]').forEach(b => b.onclick = () => db.collection(B).doc(b.dataset.ub).delete().catch(() => alert('Action refusée.')));
  }, () => { $('#tkbl').textContent = 'Lecture impossible (règles « ticketBans »).'; });
  setUnsub(() => { un(); unb(); });
}
})();
