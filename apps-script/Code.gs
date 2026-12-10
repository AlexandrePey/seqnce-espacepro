/**
 * SEQNCE Studio · Espace Pro — serveur Google (chargeur à mise à jour automatique)
 *
 * Ce fichier est le SEUL à coller dans Apps Script, une seule fois.
 * Il télécharge le vrai code du serveur depuis GitHub (apps-script/serveur.js) et le garde
 * en mémoire 10 minutes : chaque amélioration publiée sur GitHub est donc prise en compte
 * toute seule, sans recopier de code ni redéployer.
 */
var URL_SERVEUR = 'https://raw.githubusercontent.com/AlexandrePey/seqnce-espacepro/main/apps-script/serveur.js';
var MODULE_ = null;

function module_() {
  if (MODULE_) return MODULE_;
  var cache = CacheService.getScriptCache();
  var src = cache.get('serveur');
  if (!src) {
    try {
      var r = UrlFetchApp.fetch(URL_SERVEUR + '?t=' + Date.now(), { muteHttpExceptions: true });
      if (r.getResponseCode() === 200 && r.getContentText().indexOf('function doGet') >= 0) {
        src = r.getContentText();
        cache.put('serveur', src, 600);       // 10 min
        cache.put('serveurSecours', src, 21600); // 6 h, si GitHub ne répond pas
      }
    } catch (e) { }
    if (!src) src = cache.get('serveurSecours');
    if (!src) throw new Error('Code du serveur introuvable (GitHub injoignable). Réessaie dans quelques minutes.');
  }
  MODULE_ = new Function(src + '\nreturn { doGet: doGet, doPost: doPost, verifierGmail: verifierGmail, envoyerATraiterClaude: envoyerATraiterClaude,' +
    ' installerVerifGmail: installerVerifGmail, creerCle: creerCle, changerCle: changerCle, testerConnexion: testerConnexion,' +
    ' synchroAgenda: synchroAgenda, installerAgenda: installerAgenda };')();
  return MODULE_;
}

// Points d'entrée (appli iPhone, déclencheurs, éditeur)
function doGet(e) { return module_().doGet(e); }
function doPost(e) { return module_().doPost(e); }
function verifierGmail(jours) { return module_().verifierGmail(jours); }
function envoyerATraiterClaude() { return module_().envoyerATraiterClaude(); }
function installerVerifGmail() { return module_().installerVerifGmail(); }
function creerCle() { return module_().creerCle(); }
function changerCle() { return module_().changerCle(); }
function testerConnexion() { return module_().testerConnexion(); }
function synchroAgenda() { return module_().synchroAgenda(); }
function installerAgenda() { return module_().installerAgenda(); }

/** À lancer après avoir collé ce fichier : vérifie que le code GitHub se charge bien. */
function testerMiseAJourAuto() {
  CacheService.getScriptCache().remove('serveur');
  MODULE_ = null;
  module_();
  Logger.log('OK : le serveur se met maintenant à jour tout seul depuis GitHub (10 min maximum après chaque amélioration).');
  Logger.log(installerVerifGmail());
}

// Jamais appelée : sert seulement à ce que Google demande les bonnes autorisations (Drive, Gmail, Agenda, déclencheurs, Internet).
function autorisations_() {
  DriveApp.getRootFolder(); GmailApp.getInboxUnreadCount(); ScriptApp.getProjectTriggers();
  Session.getEffectiveUser().getEmail(); LockService.getUserLock(); UrlFetchApp.fetch('https://github.com');
  PropertiesService.getScriptProperties(); ContentService.createTextOutput(''); Utilities.getUuid();
  CalendarApp.getDefaultCalendar();
}
