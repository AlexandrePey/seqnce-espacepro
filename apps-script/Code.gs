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
  supprimerRdv: supprimerRdv_, ajouterRecette: ajouterRecette_, majRecette: majRecette_, marquerUrssafDeclaree: marquerUrssafDeclaree_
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
  var it = dossier_().getFilesByName(nom);
  return it.hasNext() ? it.next() : null;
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
    recettes: lire_('recettes.json', []),
    urssaf: lire_('urssaf.json', null),
    gmail: etatGmail.Email || '',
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
  if (STATUTS_CLOS.indexOf(nouveau) >= 0) p.ProchaineRelance = '';
}

/** action : note | statut | traite | traite-discussion | relance-faite | relance-plus-tard | relance-date */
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
        statut_(p, 'Relancé');
        hist_(p, 'Relance', 'Relance envoyée');
        p.DernierContact = aujourdhui_();
        p.ProchaineRelance = plusJours_(7);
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
  return avecVerrou_(function () {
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
  return avecVerrou_(function () {
    var events = lire_('rendez-vous.json', []).filter(function (e) { return e.Id !== id; });
    ecrire_('rendez-vous.json', events);
    return true;
  });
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
