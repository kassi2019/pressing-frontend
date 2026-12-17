/**
 * =============================================================================
 * PÉRIODE D'ESSAI D'UN PRESSING (voir backend common/essai.ts)
 * =============================================================================
 * finEssaiLe = null : pas en essai. Passée la date, plus aucune connexion
 * possible pour le pressing (le backend coupe les sessions).
 * =============================================================================
 */

/** Durées proposées à la création d'un pressing (en jours) ; 15 jours = offre commerciale. */
export const DUREES_ESSAI = [7, 15, 30]
export const DUREE_ESSAI_DEFAUT = 15

const UN_JOUR = 24 * 3600 * 1000

/** Date (AAAA-MM-JJ) dans `jours` jours, pour les champs de type date. */
export function dansJours(jours) {
  return new Date(Date.now() + jours * UN_JOUR).toISOString().slice(0, 10)
}

/** Fin de journée (23:59:59, heure d'Abidjan = UTC) d'une date AAAA-MM-JJ, au format ISO. */
export const finDeJournee = (jour) => new Date(`${jour}T23:59:59Z`).toISOString()

/**
 * Jours restants avant la fin de l'essai (arrondi au supérieur, 0 = dernier
 * jour entamé), négatif si expiré, null si le pressing n'est pas en essai.
 */
export function joursRestantsEssai(finEssaiLe) {
  if (!finEssaiLe) return null
  const reste = new Date(finEssaiLe).getTime() - Date.now()
  return reste < 0 ? -1 : Math.ceil(reste / UN_JOUR) - 1
}

/** Libellé court : « Essai · 5 j », « Essai · dernier jour », « Essai expiré ». */
export function libelleEssai(finEssaiLe) {
  const j = joursRestantsEssai(finEssaiLe)
  if (j === null) return ''
  if (j < 0) return 'Essai expiré'
  return j === 0 ? 'Essai · dernier jour' : `Essai · ${j} j`
}
