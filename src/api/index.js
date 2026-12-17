/**
 * =============================================================================
 * APPELS À L'API, regroupés par sujet
 * =============================================================================
 * Chaque fonction renvoie directement les données ("data") de la réponse.
 * Les fonctions « ...AvecMessage » renvoient { data, message } pour afficher
 * le message du serveur (ex. « Utilisateur créé. Matricule : PSC-0006 »).
 * =============================================================================
 */
import http from './http'

const avecMessage = (promesse) => promesse.then((r) => ({ data: r.data.data, message: r.data.message }))

export const apiAuth = {
  connexion: (matricule, motDePasse) => http.post('/auth/connexion', { matricule, motDePasse }),
  renouveler: (jetonRenouvellement) => http.post('/auth/renouveler', { jetonRenouvellement }),
  deconnexion: (jetonRenouvellement) => http.post('/auth/deconnexion', { jetonRenouvellement }),
  moi: () => http.get('/auth/moi'),
  changerMotDePasse: (ancienMotDePasse, nouveauMotDePasse) =>
    avecMessage(http.brut.post('/auth/mot-de-passe', { ancienMotDePasse, nouveauMotDePasse })),
}

/** Profil de l'utilisateur connecté : nom, photo (chaque réponse = profil à jour) */
export const apiProfil = {
  modifier: (donnees) => avecMessage(http.brut.patch('/profil', donnees)),
  changerPhoto: (fichier) => {
    const formulaire = new FormData()
    formulaire.append('photo', fichier, fichier.name || 'photo.jpg')
    return avecMessage(http.brut.post('/profil/photo', formulaire, { timeout: 120000 }))
  },
  retirerPhoto: () => avecMessage(http.brut.delete('/profil/photo')),
  /** Photo de profil d'un utilisateur (Blob), lue avec le jeton de connexion */
  photo: (utilisateurId) => http.brut.get(`/profil/photo/${utilisateurId}`, { responseType: 'blob' }).then((r) => r.data),
}

export const apiTableauDeBord = {
  indicateurs: (agenceId) => http.get('/tableau-de-bord', { params: agenceId ? { agenceId } : {} }),
}

export const apiParametres = {
  monPressing: () => http.get('/mon-pressing'),
  modifierMonPressing: (donnees) => avecMessage(http.brut.patch('/mon-pressing', donnees)),

  agences: () => http.get('/agences'),
  creerAgence: (donnees) => avecMessage(http.brut.post('/agences', donnees)),
  modifierAgence: (id, donnees) => avecMessage(http.brut.patch(`/agences/${id}`, donnees)),

  utilisateurs: () => http.get('/utilisateurs'),
  creerUtilisateur: (donnees) => avecMessage(http.brut.post('/utilisateurs', donnees)),
  modifierUtilisateur: (id, donnees) => avecMessage(http.brut.patch(`/utilisateurs/${id}`, donnees)),
  reinitialiserMotDePasse: (id, motDePasse) =>
    avecMessage(http.brut.post(`/utilisateurs/${id}/mot-de-passe`, { motDePasse })),

  roles: () => http.get('/roles'),
  permissions: () => http.get('/roles/permissions'),
}

export const apiAdmin = {
  pressings: () => http.get('/admin/pressings'),
  formules: () => http.get('/admin/formules'),
  creerFormule: (donnees) => avecMessage(http.brut.post('/admin/formules', donnees)),
  modifierFormule: (id, donnees) => avecMessage(http.brut.patch(`/admin/formules/${id}`, donnees)),
  creerPressing: (donnees) => avecMessage(http.brut.post('/admin/pressings', donnees)),
  modifierPressing: (id, donnees) => avecMessage(http.brut.patch(`/admin/pressings/${id}`, donnees)),
  suspendre: (id, motif) => avecMessage(http.brut.post(`/admin/pressings/${id}/suspendre`, { motif })),
  reactiver: (id) => avecMessage(http.brut.post(`/admin/pressings/${id}/reactiver`)),
  nouvelAbonnement: (id, donnees) => avecMessage(http.brut.post(`/admin/pressings/${id}/abonnements`, donnees)),
  prolongerEssai: (id, finEssaiLe) => avecMessage(http.brut.post(`/admin/pressings/${id}/essai`, { finEssaiLe })),
  terminerEssai: (id) => avecMessage(http.brut.post(`/admin/pressings/${id}/fin-essai`)),
}

export const apiCatalogue = {
  lire: (tous = false) => http.get('/catalogue', { params: tous ? { tous: 1 } : {} }),
  creerType: (donnees) => avecMessage(http.brut.post('/catalogue/types', donnees)),
  modifierType: (id, donnees) => avecMessage(http.brut.patch(`/catalogue/types/${id}`, donnees)),
  creerPrestation: (donnees) => avecMessage(http.brut.post('/catalogue/prestations', donnees)),
  modifierPrestation: (id, donnees) => avecMessage(http.brut.patch(`/catalogue/prestations/${id}`, donnees)),
  fixerTarif: (donnees) => avecMessage(http.brut.put('/catalogue/tarifs', donnees)),
  historiqueTarifs: (params) => http.get('/catalogue/tarifs/historique', { params }),
  creerSupplement: (donnees) => avecMessage(http.brut.post('/catalogue/supplements', donnees)),
  modifierSupplement: (id, donnees) => avecMessage(http.brut.patch(`/catalogue/supplements/${id}`, donnees)),
}

export const apiClients = {
  rechercher: (recherche = '', archives = false) => http.get('/clients', { params: { recherche, ...(archives ? { archives: 1 } : {}) } }),
  fiche: (id) => http.get(`/clients/${id}`),
  creer: (donnees) => avecMessage(http.brut.post('/clients', donnees)),
  modifier: (id, donnees) => avecMessage(http.brut.patch(`/clients/${id}`, donnees)),
}

export const apiCommandes = {
  /** cle : clé d'idempotence, la même tant que le formulaire n'a pas abouti */
  creer: (donnees, cle) => avecMessage(http.brut.post('/commandes', donnees, { headers: { 'Idempotency-Key': cle } })),
  rechercher: (filtres) => http.get('/commandes', { params: filtres }),
  detail: (id) => http.get(`/commandes/${id}`),
  annuler: (id, motif) => avecMessage(http.brut.post(`/commandes/${id}/annuler`, { motif })),
  /** referenceId : paiement (RECU_PAIEMENT) ou retrait (RECU_RETRAIT) */
  demanderImpression: (id, typeDocument, referenceId) => http.post(`/commandes/${id}/impressions`, { typeDocument, referenceId }),
  /** extra : { demiFeuilleRestante } pour une imprimante A4 */
  resultatImpression: (id, statut, extra = {}) => http.patch(`/impressions/${id}`, { statut, ...extra }),
  resoudreQr: (jeton) => http.get(`/qr/${jeton}`),
}

export const apiProduction = {
  atelier: (filtres) => http.get('/atelier', { params: filtres }),
  fiche: (id) => http.get(`/vetements/${id}`),
  parCode: (code) => http.get(`/vetements/code/${encodeURIComponent(code)}`),
  /** donnees : { nouveauStatut, commentaire?, source?: 'SCAN' | 'MANUEL', emplacement? } */
  changerStatut: (id, donnees) => avecMessage(http.brut.post(`/vetements/${id}/statut`, donnees)),
  scan: (id) => http.post(`/vetements/${id}/scans`),
  modifier: (id, donnees) => avecMessage(http.brut.patch(`/vetements/${id}`, donnees)),
}

export const apiCaisse = {
  /** cle : clé d'idempotence, la même tant que l'encaissement n'a pas abouti */
  encaisser: (commandeId, donnees, cle) =>
    avecMessage(http.brut.post(`/commandes/${commandeId}/paiements`, donnees, { headers: { 'Idempotency-Key': cle } })),
  rembourser: (commandeId, donnees, cle) =>
    avecMessage(http.brut.post(`/commandes/${commandeId}/remboursements`, donnees, { headers: { 'Idempotency-Key': cle } })),
  mesSessions: () => http.get('/caisse/mes-sessions'),
  ouvrir: (agenceId, fondDeCaisse) => avecMessage(http.brut.post('/caisse/sessions', { agenceId, fondDeCaisse })),
  modifierFond: (id, fondDeCaisse) => avecMessage(http.brut.patch(`/caisse/sessions/${id}`, { fondDeCaisse })),
  sessions: (filtres) => http.get('/caisse/sessions', { params: filtres }),
  rapport: (id) => http.get(`/caisse/sessions/${id}`),
  cloturer: (id, montantCompte, observations) => avecMessage(http.brut.post(`/caisse/sessions/${id}/cloture`, { montantCompte, observations })),
  imprimerCloture: (id) => http.post(`/caisse/sessions/${id}/impressions`),
  operations: (filtres) => http.get('/caisse/operations', { params: filtres }),
}

export const apiRetraits = {
  /** donnees : { vetementIds, retireePar?, paiement?, motifCredit? } */
  confirmer: (commandeId, donnees, cle) =>
    avecMessage(http.brut.post(`/commandes/${commandeId}/retrait`, donnees, { headers: { 'Idempotency-Key': cle } })),
}

/** Envoie une photo (déjà compressée) dans un formulaire multipart. */
function envoyerPhoto(url, fichier, { legende, type } = {}) {
  const formulaire = new FormData()
  formulaire.append('photo', fichier, fichier.name || 'photo.jpg')
  if (legende) formulaire.append('legende', legende)
  if (type) formulaire.append('type', type)
  return avecMessage(http.brut.post(url, formulaire, { timeout: 120000 }))
}

export const apiPhotos = {
  /** Image protégée : lue avec le jeton de connexion, renvoyée sous forme de Blob */
  lire: (id) => http.brut.get(`/photos/${id}`, { responseType: 'blob' }).then((r) => r.data),
  ajouterAuVetement: (vetementId, fichier, options) => envoyerPhoto(`/vetements/${vetementId}/photos`, fichier, options),
}

export const apiReclamations = {
  lister: (filtres) => http.get('/reclamations', { params: filtres }),
  responsables: () => http.get('/reclamations/responsables'),
  fiche: (id) => http.get(`/reclamations/${id}`),
  /** donnees : { commandeId, vetementId?, type, description, responsableId? } */
  creer: (donnees) => avecMessage(http.brut.post('/reclamations', donnees)),
  /** donnees : { statut?, commentaire?, decision?, responsableId? } */
  suivre: (id, donnees) => avecMessage(http.brut.post(`/reclamations/${id}/suivis`, donnees)),
  ajouterPhoto: (id, fichier, options) => envoyerPhoto(`/reclamations/${id}/photos`, fichier, options),
}

export const apiRapports = {
  /** filtres : { du, au, agenceId?, utilisateurId? } */
  lire: (filtres) => http.get('/rapports', { params: filtres, timeout: 60000 }),
}

/** Promotions (forfait PREMIUM) */
export const apiPromotions = {
  lister: () => http.get('/promotions'),
  creer: (donnees) => avecMessage(http.brut.post('/promotions', donnees)),
  modifier: (id, donnees) => avecMessage(http.brut.patch(`/promotions/${id}`, donnees)),
  /** Clients qui acceptent les offres WhatsApp */
  destinataires: (id) => http.get(`/promotions/${id}/destinataires`),
  /** Réception : { agenceId, clientId?, base, lignes: [{ typeVetementId, prestationId, montant }], code? } */
  applicables: (donnees) => http.post('/promotions/applicables', donnees),
}

/** Programme de fidélité (points) */
export const apiFidelite = {
  regles: () => http.get('/fidelite'),
  modifierRegles: (donnees) => avecMessage(http.brut.patch('/fidelite', donnees)),
  pointsClient: (clientId) => http.get(`/fidelite/clients/${clientId}`),
  ajuster: (clientId, points, motif) => avecMessage(http.brut.post(`/fidelite/clients/${clientId}/ajustement`, { points, motif })),
}

/** Retraits du jour : prévenir les clients sur WhatsApp */
export const apiNotifications = {
  /** filtres : { jour?, enRetard?, agenceId? } */
  retraits: (filtres) => http.get('/notifications/retraits', { params: filtres }),
  /** { aPrevenir } : clients à prévenir aujourd'hui (badge du menu) */
  compteur: (agenceId) => http.get('/notifications/retraits/compteur', { params: { agenceId: agenceId || undefined } }),
  prevenu: (commandeId) => avecMessage(http.brut.post(`/notifications/commandes/${commandeId}/prevenu`)),
}
