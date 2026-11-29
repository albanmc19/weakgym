/* WeakGym — Confidentialité, cookies et publicité (Google AdSense).
   Fichier à part, chargé par index.html (après update.js).

   CE QUE FAIT CE FICHIER
   - page « Politique de confidentialité » (#/confidentialite), visible AVEC ou SANS compte ;
   - bandeau de consentement + fenêtre « Paramètres des cookies » (#/cookies) ;
   - chargement de Google AdSense UNIQUEMENT si le visiteur a accepté la publicité ;
   - emplacements publicitaires : <div class="wg-ad" data-slot="nom"></div> (remplis automatiquement) ;
   - petit pied de page avec les liens « Confidentialité » et « Cookies ».

   POUR ACTIVER LA PUB : remplis CFG ci-dessous (adsenseClient, et les coordonnées de la politique). */
(() => {
'use strict';

/* =====================  À REMPLIR  ===================== */
const CFG = {
  owner:   'À COMPLÉTER : ton nom (ou celui de ton entreprise)',
  email:   'À COMPLÉTER : ton e-mail de contact',
  address: 'À COMPLÉTER : ton adresse postale (obligatoire si tu es un professionnel, facultative sinon)',
  host:    'À COMPLÉTER : ton hébergeur (ex. Firebase Hosting / Google, Netlify, OVH…)',
  updated: '29 novembre 2026',

  adsenseClient: '',        // ton identifiant éditeur AdSense, ex. 'ca-pub-1234567890123456'. Vide = aucune pub, aucun bandeau.
  slots: {classe: '', accueil: ''},      // identifiants des blocs d'annonces (AdSense > Annonces > Par bloc d'annonces). Vide = annonces automatiques seulement.
  googleCmp: false,         // true si tu actives « Confidentialité et messages » dans AdSense (le message de Google remplace alors ce bandeau pour la pub)
  bannerWithoutAds: false   // true pour tester le bandeau même sans identifiant AdSense
};
/* ======================================================= */

const KEY = 'wg_consent', MONTHS = 12;
const OK_ID = /^ca-pub-\d{10,20}$/.test(CFG.adsenseClient);
const adsConfigured = () => OK_ID;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const ph = v => /^À COMPLÉTER/.test(v) ? `<mark>${esc(v)}</mark>` : esc(v);

/* ---------- consentement ---------- */
function getConsent() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c && c.v === 1 && typeof c.ads === 'boolean' && Date.now() - c.t < MONTHS * 30.5 * 864e5) return c;
  } catch (e) {}
  return null;
}
function setConsent(ads) {
  const was = adsOn;
  try { localStorage.setItem(KEY, JSON.stringify({v: 1, ads: !!ads, t: Date.now()})); } catch (e) {}
  closeAll();
  if (ads) loadAds();
  else if (was) location.reload();   // la pub est déjà chargée : on recharge pour qu'elle disparaisse
  try { window.dispatchEvent(new CustomEvent('wg:consent', {detail: {ads: !!ads}})); } catch (e) {}
}

/* ---------- Google AdSense (jamais chargé sans accord) ---------- */
let adsOn = false;
function loadAds() {
  if (adsOn || !adsConfigured()) return;
  adsOn = true;
  const s = document.createElement('script');
  s.async = true; s.crossOrigin = 'anonymous';
  s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(CFG.adsenseClient);
  document.head.appendChild(s);
  mountAds();
}
function mountAds() {
  if (!adsOn) return;
  document.querySelectorAll('.wg-ad:not([data-done])').forEach(el => {
    el.dataset.done = '1';
    const slot = CFG.slots[el.dataset.slot];
    if (!slot) return;   // pas de bloc configuré : AdSense place ses annonces automatiques tout seul
    el.innerHTML = `<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(CFG.adsenseClient)}" data-ad-slot="${esc(slot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    el.classList.add('on');
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
  });
}
new MutationObserver(() => { if (adsOn) mountAds(); }).observe(document.documentElement, {childList: true, subtree: true});

/* ---------- styles ---------- */
const st = document.createElement('style');
st.textContent = `
.wg-ad{margin:18px 0;text-align:center;min-height:0}.wg-ad:empty{display:none}
.wg-ad.on:before{content:"Publicité";display:block;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--mute);margin-bottom:4px}
#wg-foot{max-width:720px;margin:0 auto;padding:6px 16px 28px;text-align:center;font-size:13px;color:var(--mute)}
#wg-foot a,#wg-foot button{color:var(--mute);background:none;border:0;padding:4px 8px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:3px;border-radius:8px}
#wg-foot a:hover,#wg-foot button:hover{color:var(--ink);background:none;filter:none}
body.out #wg-foot{max-width:none}
@media(max-width:600px){body:not(.out) #wg-foot{padding-bottom:104px}}
#wg-cb{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:90;max-width:560px;margin:0 auto;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--sh);padding:16px}
@media(max-width:600px){body:not(.out) #wg-cb{bottom:calc(86px + env(safe-area-inset-bottom,0px))}}
#wg-cb b{font:700 17px var(--hf)}#wg-cb p{margin:6px 0 12px;font-size:14px;line-height:1.5;color:var(--mute)}
#wg-cb p a{color:var(--acc);font-weight:600}
.wg-cbb{display:flex;gap:8px;flex-wrap:wrap}.wg-cbb button{flex:1 1 110px;padding:10px 12px;font-size:15px}
#wg-cm{position:fixed;inset:0;z-index:300;background:rgba(5,8,18,.6);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);display:grid;place-items:center;padding:16px}
.wg-cmc{background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--sh);width:100%;max-width:520px;max-height:calc(100dvh - 32px);overflow:auto;padding:20px}
.wg-cmc h2{margin:0 0 6px}.wg-cmc>p{margin:0 0 14px;color:var(--mute);font-size:14px}
.wg-cat{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:10px 0;display:flex;gap:14px;align-items:flex-start;justify-content:space-between}
.wg-cat b{display:block}.wg-cat span.d{display:block;font-size:13px;color:var(--mute);margin-top:2px}
.wg-sw{position:relative;flex:none;width:46px;height:28px;margin-top:2px}
.wg-sw input{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:pointer;z-index:1;padding:0}
.wg-sw i{position:absolute;inset:0;border-radius:99px;background:var(--soft);border:1px solid var(--line);transition:background .15s}
.wg-sw i:after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:var(--mute);transition:transform .15s,background .15s}
.wg-sw input:checked+i{background:var(--acc);border-color:var(--acc)}.wg-sw input:checked+i:after{transform:translateX(18px);background:var(--acc-ink)}
.wg-sw input:disabled{cursor:default}.wg-sw input:disabled+i{opacity:.55}
.wg-sw input:focus-visible+i{outline:3px solid color-mix(in srgb,var(--acc) 60%,transparent);outline-offset:2px}
.wg-cmb{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}.wg-cmb button{flex:1 1 120px}
.wg-note{font-size:13px;color:var(--warn);margin:8px 0 0}
.lg h1{font-size:clamp(30px,6vw,42px)}.lg h2{margin-top:28px}.lg p,.lg li{line-height:1.6}
.lg ul{padding-left:20px}.lg mark{background:color-mix(in srgb,var(--warn) 25%,transparent);color:var(--ink);padding:0 4px;border-radius:4px}
.lg .tbw{overflow-x:auto;margin:10px 0}.lg table{border-collapse:collapse;width:100%;font-size:14px;min-width:480px}
.lg th,.lg td{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}.lg th{background:var(--soft)}
.lg a{color:var(--acc);font-weight:600}.lg .toc a{display:block;padding:3px 0;font-weight:500}
`;
document.head.appendChild(st);

/* ---------- bandeau + fenêtre de réglages ---------- */
function closeAll() { const b = document.getElementById('wg-cb'); if (b) b.remove(); closeModal(); }
function closeModal() {
  const m = document.getElementById('wg-cm'); if (!m) return;
  m.remove(); document.removeEventListener('keydown', onKey);
  if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
}
let lastFocus = null;
const onKey = e => { if (e.key === 'Escape') closeModal(); };

function banner() {
  if (document.getElementById('wg-cb') || getConsent()) return;
  if (!(adsConfigured() || CFG.bannerWithoutAds) || CFG.googleCmp) return;
  const b = document.createElement('div');
  b.id = 'wg-cb'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-labelledby', 'wg-cbt');
  b.innerHTML = `<b id="wg-cbt">Cookies et publicité</b>
    <p>WeakGym utilise des stockages indispensables (connexion, préférences). Avec ton accord, il affiche aussi des publicités Google AdSense, qui peuvent utiliser des cookies pour personnaliser les annonces et mesurer leur efficacité. Tu peux changer d’avis à tout moment. <a href="#/confidentialite">En savoir plus</a></p>
    <div class="wg-cbb"><button class="alt" id="wg-no">Tout refuser</button><button class="alt" id="wg-cu">Personnaliser</button><button id="wg-yes">Tout accepter</button></div>`;
  document.body.appendChild(b);
  b.querySelector('#wg-no').onclick = () => setConsent(false);
  b.querySelector('#wg-yes').onclick = () => setConsent(true);
  b.querySelector('#wg-cu').onclick = () => openSettings();
}

function openSettings() {
  if (document.getElementById('wg-cm')) return;
  lastFocus = document.activeElement;
  const c = getConsent(), on = !!(c && c.ads), live = adsConfigured();
  const m = document.createElement('div');
  m.id = 'wg-cm';
  m.innerHTML = `<div class="wg-cmc" role="dialog" aria-modal="true" aria-labelledby="wg-cmt">
    <h2 id="wg-cmt">Paramètres des cookies</h2>
    <p>Choisis ce que WeakGym peut utiliser sur cet appareil. Ton choix est conservé ${MONTHS} mois, puis redemandé.</p>
    <div class="wg-cat"><span><b>Essentiels</b><span class="d">Connexion, sécurité, préférences et fonctionnement de l’appli. Ils ne peuvent pas être désactivés.</span></span>
      <label class="wg-sw" aria-label="Essentiels (toujours actifs)"><input type="checkbox" checked disabled><i></i></label></div>
    <div class="wg-cat"><span><b>Publicité (Google AdSense)</b><span class="d">Permet à Google d’afficher des annonces, éventuellement personnalisées, et d’en mesurer l’efficacité. Sans cet accord, aucune annonce n’est chargée.</span></span>
      <label class="wg-sw" aria-label="Publicité"><input type="checkbox" id="wg-ads" ${on ? 'checked' : ''}><i></i></label></div>
    ${live ? '' : '<p class="wg-note">Aucune publicité n’est affichée pour l’instant : ce réglage s’appliquera dès qu’elles seront activées.</p>'}
    <div class="wg-cmb"><button class="alt" id="wg-m-no">Tout refuser</button><button class="alt" id="wg-m-yes">Tout accepter</button><button id="wg-m-save">Enregistrer</button></div>
    <p style="margin:14px 0 0;font-size:13px"><a href="#/confidentialite" style="color:var(--acc);font-weight:600" id="wg-m-pp">Lire la politique de confidentialité</a></p></div>`;
  document.body.appendChild(m);
  document.addEventListener('keydown', onKey);
  m.addEventListener('click', e => { if (e.target === m) closeModal(); });
  m.querySelector('#wg-m-no').onclick = () => setConsent(false);
  m.querySelector('#wg-m-yes').onclick = () => setConsent(true);
  m.querySelector('#wg-m-save').onclick = () => setConsent(m.querySelector('#wg-ads').checked);
  m.querySelector('#wg-m-pp').onclick = () => closeModal();
  m.querySelector('#wg-m-save').focus();
}

/* ---------- pied de page ---------- */
function footer() {
  if (document.getElementById('wg-foot')) return;
  const app = document.getElementById('app'); if (!app) return;
  const f = document.createElement('footer');
  f.id = 'wg-foot';
  f.innerHTML = '<a href="#/confidentialite">Confidentialité</a> · <button type="button" id="wg-fc">Paramètres des cookies</button>';
  app.after(f);
  f.querySelector('#wg-fc').onclick = () => openSettings();
}

/* ---------- page « Politique de confidentialité » ---------- */
const LS = [
  ['wg_keep, wg_in', 'Se souvenir que tu veux rester connecté(e).', 'Essentiel', 'Jusqu’à la déconnexion'],
  ['firebase:authUser… (stockage Firebase)', 'Maintenir ta session de connexion (Firebase Authentication).', 'Essentiel', 'Jusqu’à la déconnexion'],
  ['wg_consent', 'Mémoriser ton choix sur les cookies.', 'Essentiel', `${MONTHS} mois`],
  ['wg_draft_…, wg_chrono, wg_nlast, wg_rk_…', 'Brouillons de séance, chronomètre, rappels et mises en cache de ton classement sur l’appareil.', 'Essentiel', 'Jusqu’à leur remplacement ou la suppression des données du navigateur'],
  ['Cookies Google (AdSense) : ex. __gads, __gpi, IDE', 'Affichage et mesure des annonces, personnalisation éventuelle.', 'Publicité — seulement si tu acceptes', 'Fixée par Google (jusqu’à 13 mois environ)']
];

function privacyHtml() {
  const mail = CFG.email.startsWith('À COMPLÉTER') ? ph(CFG.email) : `<a href="mailto:${esc(CFG.email)}">${esc(CFG.email)}</a>`;
  const sec = [
    ['qui', 'Qui est responsable de tes données ?', `<p>Le responsable du traitement est <b>${ph(CFG.owner)}</b>, éditeur de WeakGym.<br>Adresse : ${ph(CFG.address)}<br>Contact : ${mail}</p>`],
    ['donnees', 'Quelles données collectons-nous ?', `<ul>
      <li><b>Compte</b> : nom ou prénom, adresse e-mail, photo (si tu te connectes avec Google), identifiant de compte. Si tu choisis un mot de passe, il est géré par Firebase Authentication et nous n’y avons pas accès en clair.</li>
      <li><b>Profil et vie sociale</b> : statut, photo, abonnements et abonnés, publications, commentaires, mentions « j’aime », messages envoyés à l’équipe, signalements.</li>
      <li><b>Entraînement</b> : séances créées, exercices cochés, charges, répétitions, notes, historique, poids corporel que tu saisis.</li>
      <li><b>Classé</b> : ton rating, ton rang, le nombre de séances comptées, <b>l’historique quotidien de ton rating et de ta position mondiale</b> (le graphique d’évolution), et ton choix d’afficher ou non ton badge.</li>
      <li><b>Boutique</b> : solde de WeakCoin (monnaie virtuelle de l’appli), gains, achats et articles possédés. Aucun paiement en argent réel n’est géré par WeakGym.</li>
      <li><b>Appareil</b> : identifiant technique de ton appareil pour les notifications, si tu les actives.</li>
      <li><b>Données techniques</b> : adresse IP, type d’appareil et de navigateur, traitées par Google (hébergement, Firebase) et, si tu acceptes la publicité, par Google AdSense.</li>
    </ul>
    <p>Le défi à la caméra de la boutique utilise l’appareil photo <b>uniquement quand tu le lances</b> ; la vidéo reste sur ton téléphone et n’est pas envoyée.</p>`],
    ['pourquoi', 'Pourquoi et sur quelle base légale ?', `<div class="tbw"><table><thead><tr><th>Finalité</th><th>Base légale (RGPD)</th></tr></thead><tbody>
      <tr><td>Créer ton compte, enregistrer tes séances, afficher ton classement et ton évolution, faire fonctionner le social et la boutique</td><td>Exécution du service que tu demandes (art. 6.1.b)</td></tr>
      <tr><td>Sécurité, lutte contre les abus et la fraude, modération</td><td>Intérêt légitime (art. 6.1.f)</td></tr>
      <tr><td>Afficher des publicités Google AdSense et mesurer leur efficacité</td><td>Ton consentement (art. 6.1.a), que tu peux retirer à tout moment</td></tr>
      <tr><td>Notifications, accès à l’appareil photo</td><td>Ton consentement, via les autorisations de ton appareil</td></tr>
      <tr><td>Répondre à tes demandes et respecter la loi</td><td>Obligation légale / intérêt légitime</td></tr></tbody></table></div>`],
    ['destinataires', 'Qui reçoit tes données ?', `<ul>
      <li><b>Google (Firebase Authentication et Cloud Firestore)</b> : hébergement de ton compte et de tes données, en tant que sous-traitant.</li>
      <li><b>Google AdSense</b> : uniquement si tu acceptes la publicité. Google agit alors pour ses propres finalités publicitaires, selon sa <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener">politique sur les sites partenaires</a>.</li>
      <li><b>Spotify</b> : seulement si tu relies ton compte dans la section Musique.</li>
      <li><b>YouTube (mode sans cookies) et Vimeo</b> : quand tu lis une vidéo d’exercice intégrée, ces services reçoivent ton adresse IP.</li>
      <li><b>Hébergeur du site</b> : ${ph(CFG.host)}.</li>
      <li><b>Les autres membres</b> : voient ton nom, ta photo, tes publications et, si tu l’actives, ton badge de rang. Tes séances et tes charges ne sont pas publiques.</li></ul>
    <p>Nous ne vendons pas tes données.</p>`],
    ['transferts', 'Transferts hors de l’Union européenne', `<p>Google peut traiter des données hors de l’Union européenne, notamment aux États-Unis. Ces transferts sont encadrés par les garanties prévues par le RGPD (clauses contractuelles types de la Commission européenne ou cadre de protection des données UE–États-Unis).</p>`],
    ['duree', 'Combien de temps ?', `<ul><li>Données du compte et d’entraînement : tant que ton compte existe. Si tu le supprimes ou si tu nous le demandes, elles sont effacées, sous réserve de ce que la loi nous oblige à conserver.</li>
      <li>Historique du classement : les 400 dernières journées enregistrées, ou jusqu’à la suppression du compte.</li>
      <li>Choix sur les cookies : ${MONTHS} mois.</li></ul>`],
    ['cookies', 'Cookies et stockage sur ton appareil', `<p>WeakGym utilise surtout le stockage local de ton navigateur, pas de cookies de suivi. Les stockages indispensables ne demandent pas ton accord. La publicité n’est chargée <b>qu’avec ton consentement</b>.</p>
      <div class="tbw"><table><thead><tr><th>Nom</th><th>À quoi ça sert</th><th>Type</th><th>Durée</th></tr></thead><tbody>${LS.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p><button type="button" id="lg-cset">Gérer mes cookies</button></p>
      <p>Tu peux aussi supprimer les cookies et données de site dans les réglages de ton navigateur.</p>`],
    ['pub', 'Publicité', `<p>Si tu l’acceptes, WeakGym affiche des annonces fournies par Google AdSense. Google et ses partenaires peuvent utiliser des cookies pour afficher des annonces adaptées à tes centres d’intérêt et en mesurer l’efficacité. Tu peux :</p>
      <ul><li>retirer ton accord à tout moment avec « Paramètres des cookies » (en bas de page) ;</li>
      <li>gérer la personnalisation des annonces Google sur <a href="https://adssettings.google.com" target="_blank" rel="noopener">adssettings.google.com</a> ;</li>
      <li>en savoir plus sur <a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener">la façon dont Google utilise les données publicitaires</a>.</li></ul>
      <p>${adsConfigured() ? 'La publicité est activée sur WeakGym.' : 'À ce jour, aucune publicité n’est affichée sur WeakGym.'}</p>`],
    ['droits', 'Tes droits', `<p>Tu peux à tout moment demander l’accès à tes données, leur rectification, leur effacement, la limitation ou l’opposition à leur traitement, ainsi que leur portabilité. Tu peux retirer ton consentement quand tu veux, sans effet sur ce qui s’est passé avant. Tu peux aussi donner des directives sur le sort de tes données après ton décès.</p>
      <p>Pour exercer ces droits : ${mail}. Nous répondons dans un délai d’un mois. Si tu estimes que tes droits ne sont pas respectés, tu peux saisir la <a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noopener">CNIL</a>.</p>`],
    ['mineurs', 'Mineurs', `<p>WeakGym n’est pas destiné aux enfants de moins de 15 ans. Si tu penses qu’un enfant de moins de 15 ans a créé un compte, écris-nous pour que nous le supprimions.</p>`],
    ['securite', 'Sécurité', `<p>Les échanges avec le site sont chiffrés (HTTPS) et l’accès aux données est limité par des règles d’accès côté serveur. Aucun système n’étant infaillible, nous ne pouvons pas garantir une sécurité absolue.</p>`],
    ['maj', 'Mises à jour', `<p>Cette politique peut évoluer, par exemple avec de nouvelles fonctions. La date de dernière mise à jour figure en haut de la page.</p>`]
  ];
  return `<div class="lg"><p style="margin:0"><a class="link" href="#/" style="padding-left:0">← Retour</a></p>
    <h1>Politique de confidentialité</h1><p class="mute">Dernière mise à jour : ${esc(CFG.updated)}</p>
    <p>Voici, simplement, ce que WeakGym fait de tes données, pourquoi, et comment garder la main dessus.</p>
    <div class="card toc"><b>Sommaire</b>${sec.map(([id, t], i) => `<a href="#/confidentialite" data-go="${id}">${i + 1}. ${esc(t)}</a>`).join('')}</div>
    ${sec.map(([id, t, h], i) => `<h2 id="lg-${id}">${i + 1}. ${esc(t)}</h2>${h}`).join('')}</div>`;
}

function legalPage(which) {
  const app = document.getElementById('app'); if (!app) return;
  app.innerHTML = privacyHtml();
  window.scrollTo(0, 0);
  const b = app.querySelector('#lg-cset'); if (b) b.onclick = () => openSettings();
  app.querySelectorAll('[data-go]').forEach(a => a.onclick = e => {
    e.preventDefault();
    const t = document.getElementById('lg-' + a.dataset.go); if (t) t.scrollIntoView({behavior: 'smooth', block: 'start'});
  });
  if (which === 'cookies') {
    const t = document.getElementById('lg-cookies'); if (t) t.scrollIntoView();
    openSettings();
  }
}

/* ---------- démarrage ---------- */
function init() {
  footer();
  if (CFG.googleCmp) loadAds();                    // le message de Google gère lui-même le consentement
  else { const c = getConsent(); if (c && c.ads) loadAds(); }
  setTimeout(banner, 1200);                         // laisse l'écran de démarrage se fermer d'abord
}
window.wgLegal = {page: legalPage, settings: openSettings, consent: getConsent, config: CFG};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
