/**
 * SEQNCE Studio · Espace Pro — version téléphone
 * Google Apps Script : lit et modifie les fichiers de l'Espace Pro dans Google Drive
 * (dossier « SEQNCE Studio / Espace Pro (données partagées) »), les mêmes que sur tes PC.
 */

var DOSSIER = ['SEQNCE Studio', 'Espace Pro (données partagées)'];
var TZ = 'Europe/Paris';
var STATUTS_CLOS = ['Client gagné', 'Refus', 'À ne plus relancer', 'Abandonné / fermé'];
var STATUTS_AVANT_RDV = ['À contacter', 'Premier mail envoyé', 'Relancé', 'À relancer', 'Réponse reçue', 'En discussion', 'À vérifier'];

/* ---------- API (appelée par l'appli iPhone hébergée sur GitHub) ----------
 * Publication : Application Web · Exécuter en tant que : Moi · Accès : Tout le monde
 * Protection : chaque appel doit fournir la clé secrète (créée par creerCle, stockée dans les propriétés du script).
 */
var ACTIONS = {
  getData: getData_, majProspect: majProspect_, ajouterRdv: ajouterRdv_, marquerRdvFait: marquerRdvFait_,
  supprimerRdv: supprimerRdv_, ajouterRecette: ajouterRecette_, majRecette: majRecette_, marquerUrssafDeclaree: marquerUrssafDeclaree_,
  facturesGmail: facturesGmail_, classerFacture: classerFacture_, importerFacture: importerFacture_,
  lireSyncPC: lireSyncPC_, ecrireSyncPC: ecrireSyncPC_
};

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function cleOk_(k) {
  var vraie = PropertiesService.getScriptProperties().getProperty('CLE_API');
  if (!vraie || !k || String(k).length !== vraie.length) return false;
  var diff = 0;
  for (var i = 0; i < vraie.length; i++) diff |= vraie.charCodeAt(i) ^ String(k).charCodeAt(i);
  return diff === 0;
}

function executer_(k, action, args) {
  if (!cleOk_(k)) { Utilities.sleep(800); return { ok: false, error: 'Clé invalide.' }; }
  var fn = ACTIONS[action];
  if (!fn) return { ok: false, error: 'Action inconnue.' };
  try { return { ok: true, data: fn.apply(null, args || []) }; }
  catch (e) { return { ok: false, error: String(e && e.message ? e.message : e) }; }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.a) return json_(executer_(p.k, p.a, []));
  return HtmlService.createHtmlOutput('<p style="font-family:sans-serif">SEQNCE Studio · serveur de l\'Espace Pro. Ouvre l\'appli depuis ton écran d\'accueil.</p>');
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'Requête invalide.' }); }
  return json_(executer_(body.k, body.a, body.args));
}

/** À lancer UNE fois depuis l'éditeur : crée la clé secrète et affiche le lien d'installation pour l'iPhone. */
function creerCle() {
  var props = PropertiesService.getScriptProperties();
  var k = props.getProperty('CLE_API');
  if (!k) {
    k = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('CLE_API', k);
  }
  var url = ScriptApp.getService().getUrl() || '';
  Logger.log('Ta clé : ' + k);
  Logger.log('Lien d\'installation iPhone (ouvre-le dans Safari) :');
  if (/\/exec$/.test(url)) {
    Logger.log('https://alexandrepey.github.io/seqnce-espacepro/app/#u=' + encodeURIComponent(url) + '&k=' + k);
  } else {
    // depuis l'editeur, Google renvoie parfois l'URL de test (/dev) qui exige une connexion : on laisse l'appli utiliser l'URL publiee
    Logger.log('https://alexandrepey.github.io/seqnce-espacepro/app/#k=' + k);
    Logger.log('(Si ton URL d\'application Web a changé, ajoute-la : Déployer > Gérer les déploiements > copie l\'URL /exec.)');
  }
}

/** En cas de perte du téléphone : crée une nouvelle clé (l'ancienne ne marche plus). */
function changerCle() {
  PropertiesService.getScriptProperties().deleteProperty('CLE_API');
  creerCle();
}

/* ---------- accès aux fichiers ---------- */

function dossier_() {
  var props = PropertiesService.getUserProperties();
  var id = props.getProperty('dossierId');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { props.deleteProperty('dossierId'); }
  }
  var f = DriveApp.getRootFolder();
  for (var i = 0; i < DOSSIER.length; i++) {
    var it = f.getFoldersByName(DOSSIER[i]);
    if (!it.hasNext()) throw new Error('Dossier introuvable dans ton Drive : ' + DOSSIER.join(' / ') + '. Active d\'abord « Synchroniser entre mes PC » dans l\'Espace Pro.');
    f = it.next();
  }
  props.setProperty('dossierId', f.getId());
  return f;
}

function fichier_(nom) {
  // Le PC enregistre via un fichier temporaire : Google Drive cree alors un NOUVEAU fichier a chaque sauvegarde
  // et met l'ancien a la corbeille. On prend donc le fichier non supprime le plus recent.
  var it = dossier_().getFilesByName(nom), best = null;
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed()) continue;
    if (!best || f.getLastUpdated() > best.getLastUpdated()) best = f;
  }
  return best;
}

function lire_(nom, defaut) {
  var f = fichier_(nom);
  if (!f) return defaut;
  var txt = f.getBlob().getDataAsString('UTF-8').replace(/^﻿/, '');
  if (!txt.trim()) return defaut;
  return JSON.parse(txt);
}

function ecrire_(nom, data) {
  var txt = JSON.stringify(data);
  var f = fichier_(nom);
  if (f) f.setContent(txt);
  else dossier_().createFile(nom, txt, 'application/json');
}

function maintenant_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function aujourdhui_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function modifie_() { return Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm') + ' (téléphone)'; }
function plusJours_(n) { var d = new Date(); d.setDate(d.getDate() + n); return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }

/* ---------- lecture (version allégée pour le téléphone) ---------- */

function allege_(p) {
  var o = {};
  for (var k in p) { if (k !== 'Historique' && k !== 'Emails') o[k] = p[k]; }
  var h = (p.Historique || []).slice(-15);
  var m = (p.Emails || []).slice(-6).map(function (x) {
    return { Date: x.Date, Sens: x.Sens, De: x.De, Objet: x.Objet, Extrait: x.Extrait, ThreadId: x.ThreadId };
  });
  o.Historique = h;
  o.Emails = m;
  o.NbEmails = (p.Emails || []).length;
  o.Recus = (p.Emails || []).filter(function (x) { return x.Sens === 'Reçu'; }).length;
  o.PremierRecu = '';
  (p.Emails || []).forEach(function (x) { if (x.Sens === 'Reçu' && (!o.PremierRecu || x.Date < o.PremierRecu)) o.PremierRecu = x.Date; });
  o.Envois = (p.Historique || []).filter(function (x) { return x.Type === 'Envoi' || x.Type === 'Relance'; }).map(function (x) { return [x.Type, String(x.Date).substring(0, 10)]; });
  return o;
}

function getData_() {
  var etatGmail = lire_('gmail_etat.json', {});
  return {
    prospects: lire_('prospects.json', []).map(allege_),
    events: lire_('rendez-vous.json', []),
    google: lire_('agenda-google.json', { MisAJour: '', Events: [] }),
    recettes: lire_('recettes.json', []),
    urssaf: lire_('urssaf.json', null),
    gmail: etatGmail.Email || '',
    verifGmail: {
      derniere: PropertiesService.getScriptProperties().getProperty('derniereVerifGmail') || '',
      erreur: PropertiesService.getScriptProperties().getProperty('verifGmailErreur') || '',
      crees: PropertiesService.getScriptProperties().getProperty('derniersCrees') || ''
    },
    chargeLe: maintenant_()
  };
}

/* ---------- modifications ---------- */

function avecVerrou_(fn) {
  var lock = LockService.getUserLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function hist_(p, type, texte) {
  p.Historique = p.Historique || [];
  p.Historique.push({ Date: maintenant_(), Type: type, Texte: texte, Source: 'Téléphone', Lien: '' });
}

function statut_(p, nouveau) {
  if (!nouveau || p.Statut === nouveau) return;
  hist_(p, 'Suivi', 'Statut : ' + p.Statut + ' → ' + nouveau);
  p.Statut = nouveau;
  if (STATUTS_CLOS.indexOf(nouveau) >= 0) { p.ProchaineRelance = ''; if (p.ATraiter) { p.ATraiter = ''; p.TraiteLe = maintenant_(); } }
}

function nbRelances_(p) { return (p.Historique || []).filter(function (x) { return x.Type === 'Relance'; }).length; }

/** action : note | statut | traite | traite-discussion | relance-faite | relance-aucune | relance-plus-tard | relance-date */
function majProspect_(id, action, valeur) {
  return avecVerrou_(function () {
    var list = lire_('prospects.json', []);
    var p = null;
    for (var i = 0; i < list.length; i++) { if (list[i].Id === id) { p = list[i]; break; } }
    if (!p) throw new Error('Prospect introuvable (il a peut-être été supprimé sur un PC).');
    switch (action) {
      case 'note':
        if (!valeur || !String(valeur).trim()) throw new Error('La note est vide.');
        hist_(p, 'Note', String(valeur).trim());
        break;
      case 'statut':
        statut_(p, valeur);
        if (valeur === 'Client gagné' && !p.DateSignature) p.DateSignature = aujourdhui_();
        break;
      case 'traite':
        p.TraiteLe = maintenant_(); p.ATraiter = '';
        hist_(p, 'Suivi', 'Réponse traitée : pas de réponse nécessaire');
        if (p.Statut === 'Réponse reçue') statut_(p, 'En discussion');
        break;
      case 'traite-discussion':
        p.TraiteLe = maintenant_(); p.ATraiter = '';
        hist_(p, 'Suivi', 'Réponse traitée : répondu (téléphone ou autre canal)');
        statut_(p, 'En discussion');
        break;
      case 'relance-faite':
        var deja = nbRelances_(p) > 0;
        statut_(p, 'Relancé');
        p.DernierContact = aujourdhui_();
        if (deja) { hist_(p, 'Relance', 'Dernière relance envoyée · plus de relance prévue'); p.ProchaineRelance = ''; }
        else { hist_(p, 'Relance', 'Relance envoyée'); p.ProchaineRelance = plusJours_(14); }
        break;
      case 'relance-aucune':
        p.ProchaineRelance = '';
        hist_(p, 'Suivi', 'Relance annulée (plus de relance prévue)');
        break;
      case 'relance-plus-tard':
        p.ProchaineRelance = plusJours_(7);
        hist_(p, 'Suivi', 'Relance repoussée de 7 jours');
        break;
      case 'relance-date':
        p.ProchaineRelance = valeur || '';
        hist_(p, 'Suivi', valeur ? 'Prochaine relance fixée au ' + valeur.split('-').reverse().join('/') : 'Relance retirée');
        break;
      default:
        throw new Error('Action inconnue : ' + action);
    }
    p.Modifie = modifie_();
    ecrire_('prospects.json', list);
    return allege_(p);
  });
}

function ajouterRdv_(rdv) {
  var r = avecVerrou_(function () {
    if (!rdv || !rdv.Titre || !rdv.Date) throw new Error('Titre et date obligatoires.');
    var events = lire_('rendez-vous.json', []);
    var e = { Id: Utilities.getUuid(), Titre: String(rdv.Titre), Date: rdv.Date, Debut: rdv.Debut || '', Fin: rdv.Fin || '',
              Lieu: rdv.Lieu || '', ProspectId: rdv.ProspectId || '', ProspectNom: '', Notes: rdv.Notes || '' };
    var majP = null;
    if (e.ProspectId) {
      var list = lire_('prospects.json', []);
      for (var i = 0; i < list.length; i++) {
        if (list[i].Id === e.ProspectId) {
          e.ProspectNom = list[i].Entreprise;
          if (STATUTS_AVANT_RDV.indexOf(list[i].Statut) >= 0) {
            statut_(list[i], 'RDV pris');
            list[i].Modifie = modifie_();
            ecrire_('prospects.json', list);
            majP = allege_(list[i]);
          }
          break;
        }
      }
    }
    events.push(e);
    ecrire_('rendez-vous.json', events);
    return { event: e, prospect: majP };
  });
  synchroAgendaSilencieuse_();
  return r;
}

function marquerRdvFait_(id, fait) {
  return avecVerrou_(function () {
    var events = lire_('rendez-vous.json', []), e = null;
    events.forEach(function (x) { if (x.Id === id) e = x; });
    if (!e) throw new Error('Rendez-vous introuvable (supprimé sur un PC ?).');
    e.Statut = fait ? 'Fait' : ''; e.FaitLe = fait ? maintenant_() : '';
    ecrire_('rendez-vous.json', events);
    var majP = null;
    if (fait && e.ProspectId) {
      var list = lire_('prospects.json', []);
      for (var i = 0; i < list.length; i++) {
        if (list[i].Id === e.ProspectId) {
          hist_(list[i], 'Échange', 'Rendez-vous effectué : ' + e.Titre + ' (' + e.Date.split('-').reverse().join('/') + ')');
          list[i].Modifie = modifie_();
          ecrire_('prospects.json', list);
          majP = allege_(list[i]);
          break;
        }
      }
    }
    return { event: e, prospect: majP };
  });
}

function supprimerRdv_(id) {
  avecVerrou_(function () {
    var events = lire_('rendez-vous.json', []).filter(function (e) { return e.Id !== id; });
    ecrire_('rendez-vous.json', events);
    return true;
  });
  synchroAgendaSilencieuse_();
  return true;
}

function ajouterRecette_(r) {
  return avecVerrou_(function () {
    var m = parseFloat(String(r.Montant || '').replace(/\s/g, '').replace(',', '.'));
    if (!r.Client || !(m > 0) || !r.Date) throw new Error('Client, date et montant obligatoires.');
    var list = lire_('recettes.json', []);
    var x = { Id: Utilities.getUuid(), Date: r.Date, Client: String(r.Client), ProspectId: r.ProspectId || '', Libelle: r.Libelle || '',
              Montant: String(m), Statut: r.Statut === 'En attente' ? 'En attente' : 'Payé', Notes: '', Cree: maintenant_() };
    list.push(x);
    ecrire_('recettes.json', list);
    return x;
  });
}

function majRecette_(id, statut) {
  return avecVerrou_(function () {
    var list = lire_('recettes.json', []);
    var x = null;
    list.forEach(function (r) { if (r.Id === id) { r.Statut = statut; x = r; } });
    if (!x) throw new Error('Recette introuvable.');
    ecrire_('recettes.json', list);
    return x;
  });
}

function marquerUrssafDeclaree_(cle) {
  return avecVerrou_(function () {
    var u = lire_('urssaf.json', null) || {};
    u.Declarees = u.Declarees || [];
    if (u.Declarees.indexOf(cle) < 0) u.Declarees.push(cle);
    ecrire_('urssaf.json', u);
    return u;
  });
}

/** À lancer une fois depuis l'éditeur pour autoriser l'accès au Drive et vérifier que tout est trouvé. */
function testerConnexion() {
  var d = getData_();
  Logger.log('OK : %s prospects, %s rendez-vous, %s recettes', d.prospects.length, d.events.length, d.recettes.length);
}


/* ---------- vérification Gmail automatique (toutes les 10 min, même PC éteints) ----------
 * À lancer UNE fois depuis l'éditeur : installerVerifGmail (Google demande l'autorisation de lire Gmail).
 * Repère les mails envoyés aux prospects (relances) et leurs réponses, comme la synchro des PC.
 */
var DOMAINES_GENERIQUES = ['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.fr', 'outlook.com', 'outlook.fr', 'live.com', 'live.fr',
  'yahoo.com', 'yahoo.fr', 'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr', 'laposte.net', 'icloud.com', 'me.com', 'msn.com', 'aol.com', 'neuf.fr', 'bbox.fr'];
var STATUTS_ATTENTE = ['À contacter', 'Premier mail envoyé', 'Relancé', 'À relancer', 'À vérifier', 'Mail non distribué'];

/* ---------- clôture automatique (17/12/2026) ----------
 * Alex ne fait plus rien à la main dans l'Espace Pro, il consulte seulement. À chaque passage Gmail :
 * - réponse négative reçue (pas de besoin, déjà une agence, pas intéressé…) → « Refus », plus de relance ;
 * - après la première relance, un « dernier message » envoyé (ou une 2e relance) → « À ne plus relancer ».
 * Un prospect fermé ainsi qui répond plus tard autre chose qu'un refus revient tout seul en « Réponse reçue ».
 * Une réponse ambiguë (refus + question, tarifs, rendez-vous…) n'est pas fermée : elle reste à traiter.
 */
var SOURCE_CLOTURE = 'Clôture auto';
var RE_REFUS = new RegExp([
  "pas (?:de |d'|du )?(?:besoin|int[ée]r[êe]t)", "n'(?:avons|ai|a) pas (?:de |d')?(?:besoin|budget)",
  'pas int[ée]ress', 'ne (?:sommes|suis) pas (?:int[ée]ress|à la recherche|en recherche|demandeur)',
  'ne (?:recherchons|cherchons) pas', 'ne (?:souhaitons|souhaite) pas',
  '(?:donner|donnerons|donnerai) (?:pas )?suite', 'sans suite',
  'travaill\\w* d[ée]j[àa] avec', '(?:avons|a|ai) d[ée]j[àa] (?:un|une|nos|notre|des|mon|ma|son|sa) (?:prestataire|photographe|vid[ée]aste|agence|[ée]quipe|partenaire|monteur|r[ée]alisateur|graphiste|service)',
  '(?:g[ée]r[ée]e?s?|fait|faits|r[ée]alis[ée]e?s?) en interne', 'pas (?:le |de |du )budget',
  '(?:ne plus|pas) (?:nous |me )?(?:re)?contacter', 'retir\\w+ (?:de|du) (?:votre|vos) (?:liste|fichier)', 'd[ée]sinscri',
  'd[ée]clin(?:er|ons|e)', "garde\\w* (?:pr[ée]cieusement )?(?:vos|votre) (?:coordonn[ée]es|contact|carte|mail)",
  "n'h[ée]siter\\w* pas [àa] (?:revenir|reprendre contact|vous recontacter)"
].join('|'), 'i');
var RE_OUVERTURE = /\?|tarif|devis|\bprix\b|disponib|rendez-?vous|\brdv\b|rencontr|t[ée]l[ée]phon|\bappel(?:er|ez|ons)?\b|exemple|portfolio|int[ée]ress[ée]e?s? par/i;
var RE_DERNIER = /dernier (?:message|mot|mail|e-?mail|petit mot)|derni[èe]re (?:relance|fois)|ne vous (?:embêterai|d[ée]rangerai|solliciterai) plus|je n'insiste pas/i;

/** Texte écrit par l'expéditeur, sans le message cité en dessous. */
function texteReponse_(t) {
  var s = String(t || '').replace(/\s+/g, ' ');
  var i = s.search(/\b(?:De|From|Envoy[ée]|Sent)\s?:|\bLe (?:\w+\.? )?\d{1,2}(?:er)? [^\d]{2,15}\d{4}[\s\S]{0,140}? a [ée]crit|\bLe [^.]{3,80} a [ée]crit|\bOn [\s\S]{3,140}? wrote|-{3,}|_{5,}|\s>\s/);
  return i > 0 ? s.substring(0, i) : s;
}
function estRefus_(texte) { var t = texteReponse_(texte); return RE_REFUS.test(t) && !RE_OUVERTURE.test(t); }
function jourFr_(d) { return String(d || '').substring(0, 10).split('-').reverse().join('/'); }

function fermerAuto_(p, statut, texte) {
  statut_(p, statut);
  p.ProchaineRelance = ''; p.ATraiter = '';
  p.Historique = p.Historique || [];
  p.Historique.push({ Date: maintenant_(), Type: 'Suivi', Texte: texte, Source: SOURCE_CLOTURE, Lien: '' });
  p.Modifie = modifie_().replace('téléphone', 'clôture auto');
}

/** Passe sur tous les prospects (sans lecture Gmail) ; renvoie ceux qui ont changé. */
function cloturesAuto_(list) {
  var changes = [];
  list.forEach(function (p) {
    var vrais = (p.Emails || []).filter(function (x) { return x.Sens === 'Envoyé' || x.Sens === 'Reçu'; })
      .sort(function (a, b) { return a.Date < b.Date ? -1 : a.Date > b.Date ? 1 : 0; });
    if (!vrais.length) return;
    var der = vrais[vrais.length - 1];
    var recus = vrais.filter(function (x) { return x.Sens === 'Reçu'; });

    // fermé automatiquement puis nouvelle réponse qui n'est pas un refus → on rouvre
    if (p.Statut === 'Refus' || p.Statut === 'À ne plus relancer') {
      var clo = (p.Historique || []).filter(function (h) { return h.Source === SOURCE_CLOTURE; }).pop();
      if (clo && der.Sens === 'Reçu' && der.Date > String(clo.Date) && !estRefus_(der.Extrait)) {
        statut_(p, 'Réponse reçue');
        p.ATraiter = '1'; p.DerniereReponse = der.Date;
        p.Historique.push({ Date: maintenant_(), Type: 'Échange', Texte: 'Nouvelle réponse le ' + jourFr_(der.Date) + ' : « ' + der.Objet + ' » → prospect rouvert', Source: SOURCE_CLOTURE, Lien: '' });
        changes.push(p);
      }
      return;
    }
    if (STATUTS_CLOS.indexOf(p.Statut) >= 0) return;

    // 1) réponse négative (dernière réponse reçue ; un simple « merci » envoyé ensuite ne change rien)
    var derRecu = recus[recus.length - 1];
    if (derRecu && estRefus_(derRecu.Extrait)) {
      fermerAuto_(p, 'Refus', 'Réponse négative reçue le ' + jourFr_(derRecu.Date) + ' (« ' + texteReponse_(derRecu.Extrait).substring(0, 140).trim() + ' ») → Refus, plus de relance.');
      changes.push(p);
      return;
    }
    // 2) dernier message envoyé après une première relance, sans aucune réponse
    if (der.Sens !== 'Envoyé' || recus.length || STATUTS_ATTENTE.indexOf(p.Statut) < 0 || p.Statut === 'Mail non distribué') return;
    var jours = {};
    vrais.forEach(function (x) { jours[String(x.Date).substring(0, 10)] = 1; });
    var nbJours = Object.keys(jours).length;
    var dernierMot = RE_DERNIER.test(texteReponse_((der.Objet || '') + ' ' + (der.Extrait || '')));
    if (nbJours >= 3 || (nbJours >= 2 && dernierMot)) {
      fermerAuto_(p, 'À ne plus relancer', 'Dernier message envoyé le ' + jourFr_(der.Date) + ' sans réponse après ' + (nbJours - 1) + ' relance(s) → fin du suivi, plus de relance.');
      changes.push(p);
    }
  });
  return changes;
}

function installerVerifGmail() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['verifierGmail', 'envoyerATraiterClaude'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('verifierGmail').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('envoyerATraiterClaude').timeBased().everyDays(1).atHour(6).inTimezone(TZ).create();
  var r = verifierGmail(45);
  Logger.log('Vérification Gmail installée (toutes les 10 min). Premier passage : ' + r);
  Logger.log('Liste « À traiter » pour Claude : chaque matin vers 6 h. Test maintenant : ' + envoyerATraiterClaude());
}

function adresses_(s) { return (String(s || '').toLowerCase().match(/[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g) || []); }
function domaine_(a) { var d = (a.split('@')[1] || '').replace(/^www\./, ''); return (d.indexOf('.') > 0 && DOMAINES_GENERIQUES.indexOf(d) < 0) ? d : ''; }

/* ---------- nouveaux prospects créés automatiquement (14/12/2026) ----------
 * Un premier mail de prospection envoyé à une adresse inconnue de l'Espace Pro crée la fiche tout seul,
 * même PC éteint. Critères (pour ne jamais créer de fiche à partir d'un mail perso) :
 * - c'est le premier message de la conversation et c'est toi qui l'as envoyé ;
 * - l'objet ne commence pas par Re/TR/Fwd et ne parle pas de facture, devis ou bon de commande ;
 * - le mail porte ta signature pro « Créateur d'images pour entreprises » ;
 * - ni l'adresse ni le nom de domaine ne sont déjà dans l'Espace Pro, et l'adresse n'a pas été écartée
 *   dans la fenêtre « Nouveaux prospects » du PC (gmail_nouveaux_contacts.json).
 */
var SIGNATURE_PRO = /cr[ée]ateur d.images pour entreprises/i;
var PREFIXES_GENERIQUES = /^(contact|bonjour|hello|info|infos|accueil|communication|organisation|team|equipe|admin|commercial|commerce|direction)[._-]+/;

function titre_(s) {
  return String(s || '').replace(/[-_.]+/g, ' ').replace(/\d+$/, '').trim()
    .split(/\s+/).map(function (w) { return w ? w.charAt(0).toUpperCase() + w.slice(1) : w; }).join(' ');
}

function nomProspect_(adresse) {
  var d = domaine_(adresse);
  if (d) return titre_(d.split('.')[0]);
  return titre_(adresse.split('@')[0].replace(PREFIXES_GENERIQUES, ''));
}

function contactDepuisEntete_(entete, adresse) {
  var parts = String(entete || '').split(',');
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].toLowerCase().indexOf(adresse) < 0) continue;
    var m = parts[i].match(/^\s*"?([^"<]+?)"?\s*</);
    if (m && m[1].indexOf('@') < 0) return m[1].trim();
  }
  return '';
}

function nouveauProspect_(adresse, m, th, moi, entete) {
  var date = Utilities.formatDate(m.getDate(), TZ, 'yyyy-MM-dd HH:mm'), j = date.substring(0, 10);
  var rel = new Date(j + 'T12:00:00'); rel.setDate(rel.getDate() + 14);
  var lien = 'https://mail.google.com/mail/u/?authuser=' + encodeURIComponent(moi) + '#all/' + th.getId();
  var p = {
    Id: Utilities.getUuid(), Entreprise: nomProspect_(adresse), Type: '', Secteur: '', Ville: '', Contact: contactDepuisEntete_(entete, adresse),
    Email: adresse, Email2: '', Telephone: '', Site: '', Statut: 'Premier mail envoyé',
    PremierContact: j, DernierContact: j, ProchaineRelance: Utilities.formatDate(rel, TZ, 'yyyy-MM-dd'),
    DerniereReponse: '', ATraiter: '', TraiteLe: '', MontantDevis: '', DateSignature: '', LienGmail: lien, Source: 'Gmail',
    Notes: '', Cree: Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy'), Modifie: modifie_().replace('téléphone', 'Gmail'),
    Historique: [{ Date: date, Type: 'Envoi', Texte: 'Premier mail envoyé : « ' + (m.getSubject() || '') + ' » (repéré dans Gmail, fiche créée automatiquement)', Source: 'Gmail', Lien: lien }],
    Emails: []
  };
  return p;
}

function adresseNouveauProspect_(m, th, moi, parMail, parDom, ignores) {
  var premiers = th.getMessages();
  if (!premiers.length || premiers[0].getId() !== m.getId()) return '';
  var objet = m.getSubject() || '';
  if (/^\s*(re|tr|fwd?|r[ée]p)\s*:/i.test(objet) || /facture|devis n|bon de commande/i.test(objet)) return '';
  if (!SIGNATURE_PRO.test(String(m.getPlainBody() || '').replace(/[’‘]/g, "'"))) return '';
  var dest = adresses_(m.getTo());
  var choix = '';
  for (var i = 0; i < dest.length; i++) {
    var a = dest[i];
    if (a === moi) continue;
    var d = domaine_(a);
    if (parMail[a] || (d && parDom[d])) return '';
    if (!choix) choix = a;
  }
  if (!choix || ignores[choix]) return '';
  return choix;
}

function verifierGmail(jours) {
  var manuel = (typeof jours === 'number' && jours > 0);
  var props = PropertiesService.getScriptProperties();
  var debut = Math.floor(Date.now() / 1000);
  try {
    var r = verifierGmailInterne_(manuel ? jours : 3, manuel ? 0 : Number(props.getProperty('verifGmailDepuis') || 0));
    props.setProperty('verifGmailDepuis', String(debut));
    props.deleteProperty('verifGmailErreur');
    return r;
  } catch (e) {
    props.setProperty('verifGmailErreur', maintenant_() + ' · ' + String(e && e.message ? e.message : e));
    throw e;
  }
}

function verifierGmailInterne_(jours, depuis) {
  return avecVerrou_(function () {
    var moi = Session.getEffectiveUser().getEmail().toLowerCase();
    var list = lire_('prospects.json', []);
    var etatPc = lire_('gmail_nouveaux_contacts.json', {});
    var ignores = {};
    (etatPc.Ignores || []).forEach(function (a) { ignores[String(a).toLowerCase()] = 1; });
    var crees = [];
    var parMail = {}, parDom = {}, connus = {};
    list.forEach(function (p) {
      [p.Email, p.Email2].forEach(function (e) {
        if (!e) return;
        var k = String(e).trim().toLowerCase(); parMail[k] = p;
        var d = domaine_(k); if (d && !parDom[d]) parDom[d] = p;
      });
      (p.Emails || []).forEach(function (m) { connus[m.Id] = 1; });
    });
    var touches = {}, n = 0;
    // Seulement les conversations qui ont bougé depuis le dernier passage réussi (marge d'1 h) : beaucoup moins
    // de lectures Gmail, pour ne plus dépasser le quota quotidien de Google.
    var filtre = depuis > 0 ? 'after:' + (depuis - 3600) : 'newer_than:' + jours + 'd';
    var threads = GmailApp.search(filtre + ' -in:chats -category:promotions -category:social', 0, 200);
    threads.forEach(function (th) {
      th.getMessages().forEach(function (m) {
        var id = m.getId();
        if (connus[id]) return;
        var de = m.getFrom(), deA = adresses_(de);
        var envoye = deA.indexOf(moi) >= 0;
        var cands = envoye ? adresses_(m.getTo() + ' ' + m.getCc()) : deA;
        var p = null, i;
        for (i = 0; i < cands.length && !p; i++) p = parMail[cands[i]] || null;
        for (i = 0; i < cands.length && !p; i++) { var d = domaine_(cands[i]); if (d) p = parDom[d] || null; }
        if (!p && envoye) {
          var nouv = adresseNouveauProspect_(m, th, moi, parMail, parDom, ignores);
          if (nouv) {
            p = nouveauProspect_(nouv, m, th, moi, m.getTo());
            list.push(p); crees.push(p.Entreprise);
            parMail[nouv] = p;
            var dn = domaine_(nouv); if (dn && !parDom[dn]) parDom[dn] = p;
          }
        }
        if (!p) return;
        rattacher_(p, m, th, envoye);
        connus[id] = 1; touches[p.Id] = p; n++;
      });
    });
    // Filet de sécurité (15/12/2026) : relit en entier les conversations des prospects dont la relance est due.
    // Sans ça, un envoi raté par le passage rapide (fenêtre « depuis le dernier passage » dépassée, ou fichier
    // réécrit entre-temps par un PC) n'était jamais rattrapé, et la relance restait « à faire » alors qu'elle était partie.
    var props = PropertiesService.getScriptProperties();
    var dernierFil = Number(props.getProperty('relectureFilsDepuis') || 0);
    if (jours > 3 || depuis <= 0 || Date.now() - dernierFil > 55 * 60 * 1000) {
      n += relireFilsDus_(list, moi, connus, touches);
      props.setProperty('relectureFilsDepuis', String(Date.now()));
    }
    // mails revenus en erreur -> « Mail non distribué », plus de relance
    var rebondsVus = JSON.parse(PropertiesService.getScriptProperties().getProperty('rebondsVus') || '[]');
    GmailApp.search('from:(mailer-daemon OR postmaster) newer_than:' + jours + 'd', 0, 50).forEach(function (th) {
      th.getMessages().forEach(function (m) {
        var id = m.getId();
        if (rebondsVus.indexOf(id) >= 0) return;
        rebondsVus.push(id);
        var adrs = adresses_(m.getHeader('X-Failed-Recipients'));
        if (!adrs.length) adrs = adresses_(String(m.getPlainBody() || '').substring(0, 1500)).filter(function (a) { return a !== moi && !/mailer-daemon|postmaster/.test(a); });
        adrs.forEach(function (a) {
          var p = parMail[a];
          if (!p || STATUTS_CLOS.indexOf(p.Statut) >= 0 || p.Statut === 'Mail non distribué') return;
          statut_(p, 'Mail non distribué');
          p.ProchaineRelance = '';
          p.Historique.push({ Date: maintenant_(), Type: 'Suivi', Texte: 'Adresse invalide : mail à ' + a + ' revenu non distribué le ' + Utilities.formatDate(m.getDate(), TZ, 'dd/MM/yyyy') + ' (repéré dans Gmail). Plus de relance prévue.', Source: 'Gmail', Lien: '' });
          p.Modifie = modifie_().replace('téléphone', 'Gmail');
          touches[p.Id] = touches[p.Id] || p; n++;
        });
      });
    });
    PropertiesService.getScriptProperties().setProperty('rebondsVus', JSON.stringify(rebondsVus.slice(-300)));

    // rattrapage : relances envoyees avant la date prevue (deja rattachees mais pas comptees)
    list.forEach(function (p) {
      if (touches[p.Id] || !p.Emails || !p.Emails.length || !p.ProchaineRelance) return;
      var env = p.Emails.filter(function (x) { return x.Sens === 'Envoyé'; }).sort(function (a, b) { return a.Date < b.Date ? -1 : 1; });
      if (env.length && STATUTS_CLOS.indexOf(p.Statut) < 0 && p.Statut !== 'Mail non distribué' && relanceFaite_(p, env[env.length - 1])) touches[p.Id] = p;
    });
    Object.keys(touches).forEach(function (k) { if (touches[k].Emails) majDepuisMails_(touches[k]); });
    // après la mise à jour : refus reçus et « derniers messages » envoyés → prospect fermé tout seul
    var fermes = cloturesAuto_(list);
    fermes.forEach(function (p) { touches[p.Id] = p; });
    var ids = Object.keys(touches);
    if (ids.length) ecrire_('prospects.json', list);
    PropertiesService.getScriptProperties().setProperty('derniereVerifGmail', maintenant_());
    if (crees.length) PropertiesService.getScriptProperties().setProperty('derniersCrees', maintenant_() + ' · ' + crees.join(', '));
    return n + ' e-mail(s) rattaché(s) à ' + ids.length + ' prospect(s)' + (fermes.length ? ' · ' + fermes.length + ' mis à jour automatiquement : ' + fermes.map(function (p) { return p.Entreprise + ' (' + p.Statut + ')'; }).join(', ') : '') + (crees.length ? ' · ' + crees.length + ' nouveau(x) prospect(s) : ' + crees.join(', ') : '');
  });
}

function rattacher_(p, m, th, envoye) {
  var de = m.getFrom(), objet = m.getSubject() || '';
  var sens = envoye ? 'Envoyé' : (/r[ée]ponse automatique|automatic reply|auto.?reply|absen|out of office|cong[ée]s|accus[ée] de r[ée]ception|undeliverable|non remis|delivery status/i.test(objet) ? 'Auto' : 'Reçu');
  var extrait = String(m.getPlainBody() || '').replace(/\s+/g, ' ').trim().substring(0, 200);
  if (sens === 'Reçu' && (/no-?reply|ne-?pas-?repondre|notification|support@|ticket/i.test(de) || /au-dessus de cette ligne|above this line|votre demande \(?\d+|ticket #?\d+/i.test(extrait))) sens = 'Auto';
  if (sens === 'Reçu' && /mailer-daemon|postmaster/i.test(de)) sens = 'Auto';
  p.Emails = p.Emails || [];
  p.Emails.push({ Id: m.getId(), ThreadId: th.getId(), Date: Utilities.formatDate(m.getDate(), TZ, 'yyyy-MM-dd HH:mm'), Sens: sens, De: de, Objet: objet, Extrait: extrait });
}

/** Relit les conversations connues des prospects ouverts dont la relance est due (ou presque) et rattache
 *  tout message manquant : tes relances envoyées dans le fil, mais aussi une réponse venue d'une autre adresse. */
function relireFilsDus_(list, moi, connus, touches) {
  var limite = plusJours_(2), n = 0, lus = 0, MAX_FILS = 60;
  var dus = list.filter(function (p) {
    return p.ProchaineRelance && p.ProchaineRelance <= limite && STATUTS_CLOS.indexOf(p.Statut) < 0
      && p.Statut !== 'Mail non distribué' && (p.Emails || []).length;
  });
  dus.sort(function (a, b) { return a.ProchaineRelance < b.ProchaineRelance ? -1 : 1; });
  dus.forEach(function (p) {
    var fils = {};
    p.Emails.forEach(function (x) { if (x.ThreadId) fils[x.ThreadId] = 1; });
    Object.keys(fils).slice(-3).forEach(function (tid) {
      if (lus >= MAX_FILS) return;
      lus++;
      var th = null;
      try { th = GmailApp.getThreadById(tid); } catch (e) { th = null; }
      if (!th) return;
      th.getMessages().forEach(function (m) {
        if (connus[m.getId()] || m.isDraft()) return;
        var envoye = adresses_(m.getFrom()).indexOf(moi) >= 0;
        rattacher_(p, m, th, envoye);
        connus[m.getId()] = 1; touches[p.Id] = p; n++;
      });
    });
  });
  return n;
}

function relanceFaite_(p, last) {
  if (p.DernierContact >= p.ProchaineRelance) return true;
  if (!last || STATUTS_ATTENTE.indexOf(p.Statut) < 0) return false;
  var j = String(last.Date).substring(0, 10), lastRelH = '';
  (p.Historique || []).forEach(function (h) { var d = String(h.Date || '').substring(0, 10); if (h.Type === 'Relance' && /^\d{4}-/.test(d) && d > lastRelH) lastRelH = d; });
  var lim = new Date(p.ProchaineRelance + 'T12:00:00'); lim.setDate(lim.getDate() - 10);
  var limite = Utilities.formatDate(lim, TZ, 'yyyy-MM-dd');
  return j > (p.PremierContact || '') && j > lastRelH && j >= limite && /^\s*(re|tr|fwd?)\s*:/i.test(last.Objet || '');
}

function majDepuisMails_(p) {
  p.Emails.sort(function (a, b) { return a.Date < b.Date ? -1 : a.Date > b.Date ? 1 : 0; });
  var env = p.Emails.filter(function (x) { return x.Sens === 'Envoyé'; });
  var rec = p.Emails.filter(function (x) { return x.Sens === 'Reçu'; });
  if (env.length) {
    var ld = env[env.length - 1].Date.substring(0, 10);
    if (!p.DernierContact || ld > p.DernierContact) p.DernierContact = ld;
    if (!p.PremierContact) p.PremierContact = env[0].Date.substring(0, 10);
    // relance faite : un envoi le jour prevu ou apres, ou un « Re: » envoye dans le fil jusqu'a 10 jours avant
    if (p.ProchaineRelance && STATUTS_CLOS.indexOf(p.Statut) < 0 && p.Statut !== 'Mail non distribué' && relanceFaite_(p, env[env.length - 1])) {
      var premiere = ['À contacter', 'Premier mail envoyé', 'À relancer', 'À vérifier'].indexOf(p.Statut) >= 0;
      var quand = env[env.length - 1].Date.split(' ')[0].split('-').reverse().join('/');
      if (premiere) {
        statut_(p, 'Relancé');
        var d = new Date(p.DernierContact + 'T12:00:00'); d.setDate(d.getDate() + 14);
        p.ProchaineRelance = Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
        p.Historique.push({ Date: maintenant_(), Type: 'Relance', Texte: 'Relance envoyée le ' + quand + ' (repérée dans Gmail) · dernière relance prévue le ' + p.ProchaineRelance.split('-').reverse().join('/'), Source: 'Gmail', Lien: '' });
      } else {
        p.ProchaineRelance = '';
        p.Historique.push({ Date: maintenant_(), Type: 'Relance', Texte: 'Relance envoyée le ' + quand + ' (repérée dans Gmail) · plus de relance prévue', Source: 'Gmail', Lien: '' });
      }
    }
  }
  if (rec.length) {
    var lr = rec[rec.length - 1].Date;
    if (!p.DerniereReponse || lr > p.DerniereReponse) {
      p.DerniereReponse = lr;
      var vrais = p.Emails.filter(function (x) { return x.Sens !== 'Auto'; });
      if (vrais.length && vrais[vrais.length - 1].Sens === 'Reçu' && STATUTS_CLOS.indexOf(p.Statut) < 0) {
        p.ATraiter = '1';
        if (STATUTS_ATTENTE.indexOf(p.Statut) >= 0) {
          p.Historique = p.Historique || [];
          p.Historique.push({ Date: maintenant_(), Type: 'Échange', Texte: 'Réponse reçue par e-mail : « ' + rec[rec.length - 1].Objet + ' » (statut précédent : ' + p.Statut + ')', Source: 'Gmail', Lien: '' });
          p.Statut = 'Réponse reçue';
        }
      }
    }
  }
  p.Modifie = modifie_().replace('téléphone', 'Gmail');
}


/* ---------- liste « À traiter » envoyée chaque matin dans ton Gmail pour Claude ----------
 * Un mail « [SEQNCE] À traiter » (archivé et lu, il n'encombre pas ta boîte) que Claude lit chaque matin
 * pour vérifier les relances dans Gmail et préparer les brouillons. Installé par installerVerifGmail.
 */
function envoyerATraiterClaude() {
  // juste avant le rapport : passage Gmail complet (avec relecture des fils dus) pour ne pas lister des relances déjà parties
  try { verifierGmail(3); } catch (e) { }
  var d = aTraiter_();
  var moi = Session.getEffectiveUser().getEmail();
  var sujet = '[SEQNCE] À traiter du ' + d.date.split('-').reverse().join('/');
  GmailApp.sendEmail(moi, sujet, JSON.stringify(d, null, 1));
  Utilities.sleep(4000);
  GmailApp.search('subject:"[SEQNCE] À traiter" in:inbox').forEach(function (t) { t.markRead(); t.moveToArchive(); });
  return sujet + ' : ' + d.reponsesATraiter.length + ' réponse(s), ' + d.relancesDues.length + ' relance(s)';
}

function aTraiter_() {
  var auj = aujourdhui_();
  var list = lire_('prospects.json', []);
  var reponses = [], relances = [];
  list.forEach(function (p) {
    if (STATUTS_CLOS.indexOf(p.Statut) >= 0) return;
    var rep = p.ATraiter === '1';
    var rel = !rep && p.ProchaineRelance && p.ProchaineRelance <= auj;
    if (!rep && !rel) return;
    var hist = p.Historique || [];
    var nbRel = hist.filter(function (x) { return x.Type === 'Relance'; }).length;
    var plan = hist.filter(function (x) { return x.Type === 'Relance prévue'; }).pop();
    var o = {
      Entreprise: p.Entreprise, Email: p.Email, Email2: p.Email2 || '', Type: p.Type || '', Secteur: p.Secteur || '', Ville: p.Ville || '',
      Statut: p.Statut, PremierContact: p.PremierContact, DernierContact: p.DernierContact, ProchaineRelance: p.ProchaineRelance,
      RelancesDejaEnvoyees: nbRel, ADecider: rel && nbRel > 0,
      Notes: String(p.Notes || '').slice(-300),
      Prevu: plan ? String(plan.Texte || '').slice(0, 300) : '',
      DerniersMails: (p.Emails || []).slice(-3).map(function (m) { return { Id: m.Id, ThreadId: m.ThreadId, Date: m.Date, Sens: m.Sens, Objet: m.Objet }; })
    };
    (rep ? reponses : relances).push(o);
  });
  relances.sort(function (a, b) { return a.ProchaineRelance < b.ProchaineRelance ? -1 : 1; });
  return { date: auj, reponsesATraiter: reponses, relancesDues: relances };
}


/* ---------- copie des rendez-vous dans Google Agenda (toutes les 10 min, même PC éteints) ----------
 * À lancer UNE fois depuis l'éditeur : installerAgenda (Google demande l'autorisation d'accéder à l'Agenda).
 * Sens unique : Espace Pro (iPhone ou PC) → agenda principal du compte Google.
 * - rdv ajouté (date d'aujourd'hui ou à venir) → événement créé, avec rappels la veille et 1 h avant ;
 * - rdv modifié → événement mis à jour ; rdv supprimé dans l'Espace Pro → événement supprimé ;
 * - un événement supprimé à la main dans Google Agenda n'est pas recréé (sauf si le rdv est modifié ensuite).
 * Le lien rdv ↔ événement est gardé dans les propriétés du script : rendez-vous.json n'est jamais modifié.
 */
var AGENDA_PREFIXE = 'agenda_';
var AGENDA_RAPPELS_MIN = [24 * 60, 60];          // la veille (même heure) et 1 h avant
var AGENDA_RAPPEL_JOURNEE_MIN = 15 * 60;          // rdv sans heure : la veille à 9 h

function agendaEmpreinte_(e) {
  return [e.Titre, e.Date, e.Debut, e.Fin, e.Lieu, e.ProspectNom, e.Notes].map(function (x) { return String(x || ''); }).join('|');
}

function agendaDescription_(e) {
  var l = [];
  if (e.ProspectNom) l.push('Prospect : ' + e.ProspectNom);
  if (e.Notes) l.push(String(e.Notes));
  l.push('— Ajouté depuis l\'Espace Pro SEQNCE Studio');
  return l.join('\n\n');
}

function agendaHeures_(e) {
  var deb = /^\d{1,2}:\d{2}$/.test(String(e.Debut || '')) ? e.Debut : '';
  if (!deb) return null;
  var d1 = Utilities.parseDate(e.Date + ' ' + deb, TZ, 'yyyy-MM-dd HH:mm');
  var fin = /^\d{1,2}:\d{2}$/.test(String(e.Fin || '')) ? e.Fin : '';
  var d2 = fin ? Utilities.parseDate(e.Date + ' ' + fin, TZ, 'yyyy-MM-dd HH:mm') : null;
  if (!d2 || d2 <= d1) d2 = new Date(d1.getTime() + 60 * 60 * 1000);
  return [d1, d2];
}

function agendaRappels_(ev, journee) {
  ev.removeAllReminders();
  if (journee) ev.addPopupReminder(AGENDA_RAPPEL_JOURNEE_MIN);
  else AGENDA_RAPPELS_MIN.forEach(function (m) { ev.addPopupReminder(m); });
}

function agendaCreer_(cal, e) {
  var h = agendaHeures_(e), ev;
  var opt = { description: agendaDescription_(e), location: String(e.Lieu || '') };
  if (h) ev = cal.createEvent(String(e.Titre), h[0], h[1], opt);
  else ev = cal.createAllDayEvent(String(e.Titre), Utilities.parseDate(e.Date, TZ, 'yyyy-MM-dd'), opt);
  ev.setTag('espacepro_id', e.Id);
  agendaRappels_(ev, !h);
  return ev;
}

function agendaMaj_(ev, e) {
  var h = agendaHeures_(e);
  ev.setTitle(String(e.Titre));
  if (h) ev.setTime(h[0], h[1]);
  else ev.setAllDayDate(Utilities.parseDate(e.Date, TZ, 'yyyy-MM-dd'));
  ev.setLocation(String(e.Lieu || ''));
  ev.setDescription(agendaDescription_(e));
  agendaRappels_(ev, !h);
}

/** Copie les rendez-vous de l'Espace Pro dans Google Agenda. Renvoie un petit bilan. */
function synchroAgenda() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return 'Synchro agenda déjà en cours.';
  try {
    var cal = CalendarApp.getDefaultCalendar();
    var props = PropertiesService.getScriptProperties();
    var tout = props.getProperties();
    var events = lire_('rendez-vous.json', []);
    var auj = aujourdhui_(), vus = {}, n = { crees: 0, modifies: 0, supprimes: 0, erreurs: 0 };

    events.forEach(function (e) {
      if (!e || !e.Id || !e.Titre || !/^\d{4}-\d{2}-\d{2}$/.test(String(e.Date || ''))) return;
      var cle = AGENDA_PREFIXE + e.Id;
      vus[cle] = 1;
      var lien = tout[cle] ? String(tout[cle]).split('§') : null;   // [idEvenement, empreinte]
      var emp = agendaEmpreinte_(e);
      try {
        if (!lien) {
          if (e.Date < auj || e.Statut === 'Fait') return;          // pas de copie des rdv passés ou déjà faits
          var ev = agendaCreer_(cal, e);
          props.setProperty(cle, ev.getId() + '§' + emp); n.crees++;
        } else if (lien[1] !== emp) {
          var ev2 = cal.getEventById(lien[0]);
          if (ev2) agendaMaj_(ev2, e);
          else if (e.Date >= auj) ev2 = agendaCreer_(cal, e);
          if (ev2) { props.setProperty(cle, ev2.getId() + '§' + emp); n.modifies++; }
          else props.setProperty(cle, lien[0] + '§' + emp);
        }
      } catch (x) { n.erreurs++; Logger.log('Agenda, rdv « %s » : %s', e.Titre, x); }
    });

    Object.keys(tout).forEach(function (cle) {
      if (cle.indexOf(AGENDA_PREFIXE) !== 0 || vus[cle]) return;
      try {
        var ev = cal.getEventById(String(tout[cle]).split('§')[0]);
        if (ev) { ev.deleteEvent(); n.supprimes++; }
        props.deleteProperty(cle);
      } catch (x) { n.erreurs++; Logger.log('Agenda, suppression : %s', x); }
    });

    var nbG = 0;
    try { nbG = exporterAgendaGoogle_(cal); } catch (x) { n.erreurs++; Logger.log('Agenda, lecture Google : %s', x); }

    return 'Agenda : ' + n.crees + ' créé(s), ' + n.modifies + ' modifié(s), ' + n.supprimes + ' supprimé(s), ' + nbG + ' rdv Google lu(s)' + (n.erreurs ? ', ' + n.erreurs + ' erreur(s)' : '') + '.';
  } finally { lock.releaseLock(); }
}

/** Copie immédiate après un ajout ou une suppression depuis l'iPhone ; si ça échoue, la synchro des 10 min prend le relais. */
function synchroAgendaSilencieuse_() {
  try { synchroAgenda(); } catch (x) { Logger.log('Synchro agenda reportée : %s', x); }
}

/** À lancer UNE fois depuis l'éditeur : autorise l'accès à l'Agenda, installe la copie toutes les 10 min et fait un premier passage. */
function installerAgenda() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'synchroAgenda') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('synchroAgenda').timeBased().everyMinutes(10).create();
  var r = synchroAgenda();
  Logger.log('Copie des rendez-vous dans Google Agenda installée (toutes les 10 min). Premier passage : ' + r);
  return r;
}


/* Sens Google Agenda → Espace Pro (lecture seule) : les rdv de l'agenda principal des 30 prochains jours,
 * sauf ceux qui viennent déjà de l'Espace Pro, sont écrits dans agenda-google.json (lu par l'appli). */
var AGENDA_GOOGLE_JOURS = 30;

function exporterAgendaGoogle_(cal) {
  var debut = new Date(); debut.setHours(0, 0, 0, 0);
  var fin = new Date(debut.getTime() + (AGENDA_GOOGLE_JOURS + 1) * 864e5);
  var liste = [];
  cal.getEvents(debut, fin).forEach(function (ev) {
    if (ev.getTag('espacepro_id')) return;
    var jour = ev.isAllDayEvent(), d1 = jour ? ev.getAllDayStartDate() : ev.getStartTime(), d2 = jour ? null : ev.getEndTime();
    liste.push({
      Id: 'g_' + ev.getId() + '_' + d1.getTime(), Titre: ev.getTitle() || '(sans titre)',
      Date: Utilities.formatDate(d1, TZ, 'yyyy-MM-dd'),
      Debut: jour ? '' : Utilities.formatDate(d1, TZ, 'HH:mm'), Fin: jour ? '' : Utilities.formatDate(d2, TZ, 'HH:mm'),
      Lieu: ev.getLocation() || '', Notes: String(ev.getDescription() || '').replace(/<[^>]+>/g, ' ').slice(0, 500), Source: 'Google'
    });
  });
  ecrire_('agenda-google.json', { MisAJour: maintenant_(), Events: liste });
  return liste.length;
}


/* ---------- Factures : recherche dans Gmail et classement dans Drive (appelé par l'app Home Studio du PC) ----------
 * Rien n'est classé sans validation : facturesGmail liste, classerFacture copie la pièce jointe choisie dans
 * Mon Drive > « Facture Pro » | « Facture Perso » > AAAA-MM. Aucun mail n'est modifié.
 */
var RE_FACTURE = /factur|invoice|re[çc]u|receipt|avoir|quittance|commande|order|ticket|caisse|adh[ée]sion|abonnement|paiement|payment|bill/i;

function fournisseur_(from) {
  var m = String(from || '').match(/^\s*"?([^"<]+?)"?\s*<([^>]+)>/);
  var nom = m ? m[1].trim() : '', mail = (m ? m[2] : String(from || '')).trim().toLowerCase();
  if (!nom || /@/.test(nom)) { var d = (mail.split('@')[1] || '').replace(/^(mail|email|e|billing|factur\w*|invoice\w*|noreply|no-reply|info)\./, ''); nom = d.split('.').slice(-2, -1)[0] || mail; nom = nom.charAt(0).toUpperCase() + nom.slice(1); }
  return nom.replace(/\s+(via|par)\s+.*$/i, '').slice(0, 60);
}

function pjFactures_(msg) {
  return msg.getAttachments({ includeInlineImages: false, includeAttachments: true }).map(function (a, i) {
    return { i: i, nom: a.getName(), type: a.getContentType(), taille: a.getSize() };
  }).filter(function (a) {
    if (/pdf/i.test(a.type) || /\.pdf$/i.test(a.nom)) return true;
    return /^image\//i.test(a.type) && a.taille > 40000 && RE_FACTURE.test(a.nom);
  });
}

function facturesGmail_(jours) {
  jours = Math.max(1, Math.min(365, Number(jours) || 45));
  var moi = (Session.getEffectiveUser().getEmail() || '').toLowerCase();
  // Tous les mails récents avec un PDF (ou une pièce jointe au mot-clé facture), puis tri par RE_FACTURE ci-dessous :
  // l'ancienne requête par mots-clés Gmail ratait les « ticket de caisse » (Weldom, PDF « Sales Order… »).
  var q = 'has:attachment newer_than:' + jours + 'd -in:chats -in:sent -in:drafts -category:promotions -category:social (filename:pdf OR facture OR factures OR invoice OR reçu OR receipt OR ticket OR quittance OR filename:facture OR filename:invoice OR filename:receipt)';
  var out = [];
  var threads = [], page;
  for (var start = 0; start < 300; start += 100) { page = GmailApp.search(q, start, 100); threads = threads.concat(page); if (page.length < 100) break; }
  threads.forEach(function (th) {
    th.getMessages().forEach(function (m) {
      if (out.length >= 300) return;
      var from = m.getFrom(); if (moi && from.toLowerCase().indexOf(moi) >= 0) return;
      var pj = pjFactures_(m); if (!pj.length) return;
      var sujet = m.getSubject() || '';
      if (!RE_FACTURE.test(sujet + ' ' + pj.map(function (a) { return a.nom; }).join(' ')) && !/factur|invoice|receipt/i.test(m.getPlainBody().slice(0, 3000))) return;
      out.push({ id: m.getId(), date: Utilities.formatDate(m.getDate(), TZ, 'yyyy-MM-dd'), fournisseur: fournisseur_(from), de: from, sujet: sujet.slice(0, 140), pj: pj });
    });
  });
  try { migrerFactures_(); } catch (e) {}
  out.sort(function (a, b) { return b.date.localeCompare(a.date); });
  return { recherche: maintenant_(), jours: jours, factures: out };
}

var DOSSIERS_FACTURES = { pro: 'Facture Pro', perso: 'Facture Perso' };

function dossierRacine_(nom) {
  var r = DriveApp.getRootFolder(), it = r.getFoldersByName(nom);
  return it.hasNext() ? it.next() : r.createFolder(nom);
}

function sousDossier_(parent, nom) {
  var it = parent.getFoldersByName(nom);
  return it.hasNext() ? it.next() : parent.createFolder(nom);
}

// Une seule fois : déplace ce qui était rangé dans Espace Pro > Factures > Pro|Perso vers « Facture Pro » / « Facture Perso »
// (à la racine du Drive). Les fichiers gardent leur identifiant, donc les liens déjà donnés restent valables. Rien n'est supprimé.
function migrerFactures_() {
  var props = PropertiesService.getUserProperties();
  if (props.getProperty('facturesMigrees') === '1') return;
  var it = dossier_().getFoldersByName('Factures');
  if (it.hasNext()) {
    var ancien = it.next();
    [['Pro', 'pro'], ['Perso', 'perso']].forEach(function (c) {
      var src = ancien.getFoldersByName(c[0]); if (!src.hasNext()) return;
      var de = src.next(), vers = dossierRacine_(DOSSIERS_FACTURES[c[1]]);
      var mois = de.getFolders();
      while (mois.hasNext()) {
        var m = mois.next(), cible = sousDossier_(vers, m.getName()), fs = m.getFiles();
        while (fs.hasNext()) fs.next().moveTo(cible);
      }
      var vrac = de.getFiles(); while (vrac.hasNext()) vrac.next().moveTo(vers);
    });
  }
  props.setProperty('facturesMigrees', '1');
}

function dossierFactures_(cat, date) {
  migrerFactures_();
  return sousDossier_(dossierRacine_(cat === 'perso' ? DOSSIERS_FACTURES.perso : DOSSIERS_FACTURES.pro), String(date || aujourdhui_()).slice(0, 7));
}

function ranger_(blob, cat, date, fournisseur, nomOrigine) {
  var nom = (date + ' ' + (fournisseur ? fournisseur + ' - ' : '') + nomOrigine).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 180);
  var dossier = dossierFactures_(cat, date), it = dossier.getFilesByName(nom);
  while (it.hasNext()) { var x = it.next(); if (!x.isTrashed()) return { nom: nom, url: x.getUrl(), deja: true }; }
  var f = dossier.createFile(blob.setName(nom));
  return { nom: nom, url: f.getUrl(), deja: false };
}

function classerFacture_(id, i, cat) {
  var m = GmailApp.getMessageById(String(id)); if (!m) throw new Error('Mail introuvable.');
  var a = m.getAttachments({ includeInlineImages: false, includeAttachments: true })[Number(i) || 0];
  if (!a) throw new Error('Pièce jointe introuvable.');
  return ranger_(a.copyBlob(), cat, Utilities.formatDate(m.getDate(), TZ, 'yyyy-MM-dd'), fournisseur_(m.getFrom()), a.getName());
}

function importerFacture_(nom, base64, type, cat) {
  if (!base64 || String(base64).length > 20 * 1024 * 1024) throw new Error('Fichier vide ou trop lourd (20 Mo max).');
  var blob = Utilities.newBlob(Utilities.base64Decode(String(base64)), type || 'application/octet-stream', String(nom || 'facture'));
  return ranger_(blob, cat, aujourdhui_(), '', String(nom || 'facture'));
}


/* ---------- Synchro entre les PC de l'app Home Studio ----------
 * Un seul fichier JSON privé dans le dossier Espace Pro du Drive : réglages, état, logo, dossiers.
 * Jamais de clé : chaque PC garde sa clé Espace Pro pour lui.
 */
var SYNC_PC = 'homestudio-sync.json';

function lireSyncPC_() { return lire_(SYNC_PC, null); }

function ecrireSyncPC_(data) {
  if (!data || typeof data !== 'object' || !data.t || !data.keys) throw new Error('Synchro invalide.');
  if (JSON.stringify(data).length > 8 * 1024 * 1024) throw new Error('Synchro trop lourde.');
  var actuel = lire_(SYNC_PC, null);
  if (actuel && actuel.t > data.t) return { t: actuel.t, ignore: true };
  ecrire_(SYNC_PC, data);
  return { t: data.t };
}
