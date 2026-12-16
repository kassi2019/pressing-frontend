/**
 * =============================================================================
 * REÇUS SUR IMPRIMANTE A4 (pressing réglé « A4 » par l'administrateur)
 * =============================================================================
 * Un reçu occupe une DEMI-FEUILLE A4 (210 × 148,5 mm, soit un A5 paysage) :
 *   - feuille neuve : le reçu s'imprime en haut, une ligne de découpe ✂ sépare
 *     la moitié du bas, que le pressing garde pour le client suivant ;
 *   - demi-feuille restante : le reçu s'imprime sur toute la demi-feuille
 *     (papier A5 dans le bac ou en alimentation manuelle).
 * Au plus 8 lignes d'articles par reçu : au-delà, la suite part sur un 2e reçu
 * (moitié du bas, puis feuille suivante).
 * =============================================================================
 */

/** Lignes d'articles au plus par demi-feuille (lisibilité). */
export const LIGNES_PAR_RECU = 8

/** Hauteur d'une demi-feuille A4, en mm. */
export const HAUTEUR_DEMI_A4 = 148.5

/**
 * Lignes du ticket de dépôt : vêtements identiques regroupés
 * (« 3 × Chemise — Lavage + repassage »), puis les suppléments.
 */
export function lignesDepot(commande) {
  const groupes = new Map()
  for (const v of commande.vetements || []) {
    if (v.statut === 'CANCELLED') continue
    const cle = `${v.libelle}|${v.prixUnitaire}`
    const g = groupes.get(cle) || { cle, quantite: 0, libelle: v.libelle, prixUnitaire: Number(v.prixUnitaire), montant: 0 }
    g.quantite += 1
    g.montant += Number(v.montantLigne)
    groupes.set(cle, g)
  }
  const supplements = (commande.supplements || []).map((s) => ({
    cle: `s${s.id}`, quantite: null, libelle: s.libelle, prixUnitaire: null, montant: Number(s.montant), supplement: true,
  }))
  return [...groupes.values(), ...supplements]
}

/** Lignes du reçu de retrait : un vêtement remis par ligne. */
export const lignesRetrait = (retrait) =>
  (retrait?.vetements || []).map((v) => ({ cle: `v${v.id}`, code: v.code, libelle: v.libelle }))

/** Découpe les lignes en reçus de `n` lignes au plus (toujours au moins un reçu). */
export function decouperEnRecus(lignes, n = LIGNES_PAR_RECU) {
  const recus = []
  for (let i = 0; i < lignes.length; i += n) recus.push(lignes.slice(i, i + n))
  return recus.length ? recus : [[]]
}

/** Reçus regroupés par feuille A4 : deux par feuille (haut, bas). */
export function feuillesA4(recus) {
  const feuilles = []
  for (let i = 0; i < recus.length; i += 2) feuilles.push(recus.slice(i, i + 2))
  return feuilles
}

/**
 * Après impression sur une feuille A4 neuve, reste-t-il une moitié libre ?
 * Oui si le dernier reçu est seul en haut de sa feuille (nombre impair).
 */
export const resteDemiFeuille = (nombreRecus) => nombreRecus % 2 === 1
