# SEQNCE Studio · Espace Pro

Outil interne de SEQNCE Studio (prospection, calendrier, statistiques, URSSAF).

- `SEQNCE_EspacePro.ps1` + `version.json` : appli Windows. Le lanceur (`outil/Demarrer.ps1`) installe automatiquement la dernière version publiée ici.
- `app/` : version iPhone (appli web installable), publiée via GitHub Pages.
- `apps-script/Code.gs` : serveur Google Apps Script (lit les données dans le Google Drive du propriétaire, protégé par une clé secrète).

Aucune donnée (prospects, clients, e-mails) n'est stockée dans ce dépôt.
