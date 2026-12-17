/**
 * =============================================================================
 * MISE EN FORME DES MONTANTS, DATES ET STATUTS
 * =============================================================================
 * Les dates arrivent du serveur en UTC ; elles sont affichées dans le fuseau
 * du pressing (Africa/Abidjan par défaut, cahier RG-015).
 * =============================================================================
 */
const FUSEAU = 'Africa/Abidjan'

/** 6000 → « 6 000 F » */
export function montant(valeur, devise = 'F') {
  const n = Number(valeur || 0)
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n).replace(/ /g, ' ')} ${devise}`
}

/** « 08/12/2026 » */
export function date(valeur) {
  if (!valeur) return '—'
  return new Date(valeur).toLocaleDateString('fr-FR', { timeZone: FUSEAU })
}

/** « 08/12/2026 09:30 » */
export function dateHeure(valeur) {
  if (!valeur) return '—'
  return new Date(valeur).toLocaleString('fr-FR', { timeZone: FUSEAU, dateStyle: 'short', timeStyle: 'short' })
}

/** « 09:30 » */
export function heure(valeur) {
  if (!valeur) return '—'
  return new Date(valeur).toLocaleTimeString('fr-FR', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' })
}

/** Libellés français des statuts (codes du cahier §4.3). */
export const LIBELLES_STATUT = {
  // Vêtements
  RECEIVED: 'Réceptionné',
  SORTING: 'Tri',
  QUEUED: 'En attente',
  CLEANING: 'Lavage',
  DRYING: 'Séchage',
  IRONING: 'Repassage',
  QUALITY_CHECK: 'Contrôle qualité',
  PACKAGING: 'Emballage',
  READY: 'Prêt',
  DELIVERED: 'Remis',
  ON_HOLD: 'Bloqué',
  CANCELLED: 'Annulé',
  // Commandes
  IN_PROGRESS: 'En production',
  PARTIALLY_DELIVERED: 'Retrait partiel',
  // Pressings / abonnements
  ACTIF: 'Actif',
  SUSPENDU: 'Suspendu',
  FERME: 'Fermé',
  EXPIRE: 'Expiré',
  RESILIE: 'Résilié',
}
export const libelleStatut = (code) => LIBELLES_STATUT[code] || code

export const LIBELLES_MOYEN = {
  ESPECES: 'Espèces',
  MOBILE_MONEY: 'Mobile Money',
  CARTE: 'Carte',
  AUTRE: 'Autre',
}

/** « 0707123456 » → « 07 07 12 34 56 » (numéros enregistrés en chiffres) */
export function telephone(valeur) {
  if (!valeur) return '—'
  const chiffres = String(valeur)
  return chiffres.length === 10 ? chiffres.replace(/(\d{2})(?=\d)/g, '$1 ') : `+${chiffres}`
}

/** Valeur d'un champ date (AAAA-MM-JJ) → date ISO à 18 h (heure d'Abidjan = UTC). */
export const dateSaisieVersIso = (jour) => (jour ? `${jour}T18:00:00.000Z` : undefined)

/** Date → AAAA-MM-JJ pour un champ <input type="date"> */
export const dateVersSaisie = (d) => new Date(d).toISOString().slice(0, 10)

// -----------------------------------------------------------------------------
// QR Codes (cahier §4.2) : le QR contient seulement une adresse de l'application
// avec un jeton opaque, ex. https://…/q/3f9a…  Aucune donnée personnelle.
// -----------------------------------------------------------------------------
export const urlQr = (jeton) => `${window.location.origin}/q/${jeton}`

/**
 * Extrait le jeton d'une saisie : adresse scannée par une douchette (mode
 * clavier) ou jeton seul. Renvoie null si ce n'est pas un QR de l'application.
 */
export function jetonDepuisScan(texte) {
  const t = String(texte || '').trim().toLowerCase()
  const m = t.match(/\/q\/([0-9a-f]{32})\b/) || t.match(/^([0-9a-f]{32})$/)
  return m ? m[1] : null
}

/** Couleur de badge selon le statut d'une commande ou d'un vêtement */
export function couleurStatut(code) {
  if (['READY', 'DELIVERED'].includes(code)) return 'vert'
  if (['ON_HOLD', 'CANCELLED'].includes(code)) return 'rouge'
  if (['PARTIALLY_DELIVERED'].includes(code)) return 'orange'
  return 'bleu'
}

// -----------------------------------------------------------------------------
// Formules d'abonnement : null = illimité
// -----------------------------------------------------------------------------
export const limite = (valeur) => (valeur == null ? 'illimité' : new Intl.NumberFormat('fr-FR').format(valeur).replace(/ /g, ' '))

/** Période d'abonnement : « mois », « 2 mois » */
export const periode = (dureeMois) => (dureeMois > 1 ? `${dureeMois} mois` : 'mois')

/** « 25 000 F / 2 mois » */
export const prixAbonnement = (f) => (f ? `${montant(f.prixAbonnement)} / ${periode(f.dureeMois)}` : '—')

/** Date (AAAA-MM-JJ) `mois` mois après `jour` (AAAA-MM-JJ), la veille : fin d'une période d'abonnement. */
export function finDePeriode(jour, mois) {
  if (!jour || !mois) return ''
  const d = new Date(`${jour}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + mois)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** « 3 agences · 20 utilisateurs · commandes illimitées » */
export function limitesFormule(f) {
  if (!f) return '—'
  return [
    f.maxAgences != null ? `${f.maxAgences} agence(s)` : 'agences illimitées',
    f.maxUtilisateurs != null ? `${f.maxUtilisateurs} utilisateurs` : 'utilisateurs illimités',
    f.maxCommandesParMois != null ? `${limite(f.maxCommandesParMois)} commandes/mois` : 'commandes illimitées',
  ].join(' · ')
}

/** Temps écoulé depuis une date : « 25 min », « 3 h 10 », « 2 j 4 h » */
export function tempsEcoule(depuis, maintenant = Date.now()) {
  if (!depuis) return '—'
  const minutes = Math.max(0, Math.floor((maintenant - new Date(depuis).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min`
  const heures = Math.floor(minutes / 60)
  if (heures < 24) return `${heures} h ${String(minutes % 60).padStart(2, '0')}`
  return `${Math.floor(heures / 24)} j ${heures % 24} h`
}

/** Clé d'idempotence : la même tant qu'une opération financière n'a pas abouti */
export const nouvelleCle = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

/** Date du jour au format AAAA-MM-JJ (filtres « du / au ») */
export const aujourdhui = () => new Date().toISOString().slice(0, 10)

// -----------------------------------------------------------------------------
// Réclamations (cahier §4.5, écran E10)
// -----------------------------------------------------------------------------
export const TYPES_RECLAMATION = {
  DOMMAGE: 'Vêtement abîmé',
  PERTE: 'Vêtement perdu ou échangé',
  QUALITE: 'Traitement mal fait',
  RETARD: 'Retard',
  FACTURATION: 'Facturation',
  AUTRE: 'Autre',
}
export const STATUTS_RECLAMATION = {
  OUVERTE: 'Ouverte',
  EN_COURS: 'En cours',
  RESOLUE: 'Résolue',
  REJETEE: 'Rejetée',
  CLOTUREE: 'Clôturée',
}
export function couleurReclamation(statut) {
  if (statut === 'OUVERTE') return 'orange'
  if (statut === 'EN_COURS') return 'bleu'
  if (statut === 'RESOLUE') return 'vert'
  if (statut === 'REJETEE') return 'rouge'
  return ''
}

/** « Mariam Koné » */
export const nomPersonne = (u) => (u ? [u.prenoms, u.nom].filter(Boolean).join(' ') : '—')
