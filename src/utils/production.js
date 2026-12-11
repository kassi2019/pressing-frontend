/**
 * =============================================================================
 * CHANGER LE STATUT D'UN VÊTEMENT (atelier, fiche, scanner)
 * =============================================================================
 * Demande les informations nécessaires avant l'appel au serveur :
 *   - blocage : motif obligatoire ;
 *   - retour à une étape précédente : raison obligatoire ;
 *   - « Prêt » : confirmation (le client pourra venir le chercher).
 * Renvoie la réponse du serveur, ou null si l'utilisateur a annulé.
 * =============================================================================
 */
import { apiProduction } from '@/api'
import { confirmer, demanderTexte } from './alertes'
import { libelleStatut } from './format'

export async function changerStatut(vetement, nouveauStatut, { source = 'MANUEL', etapes = null } = {}) {
  let commentaire
  if (nouveauStatut === 'ON_HOLD') {
    commentaire = await demanderTexte(`Bloquer ${vetement.code} ?`, { placeholder: 'Motif : tache tenace, accroc, bouton manquant…', bouton: 'Bloquer' })
    if (!commentaire) return null
  } else if (etapes && vetement.statut !== 'ON_HOLD' && etapes.indexOf(nouveauStatut) < etapes.indexOf(vetement.statut)) {
    commentaire = await demanderTexte(`Revenir à « ${libelleStatut(nouveauStatut)} » ?`, { placeholder: 'Raison de la reprise (ex. tache encore visible)', bouton: 'Revenir' })
    if (!commentaire) return null
  } else if (nouveauStatut === 'READY') {
    if (!(await confirmer(`${vetement.code} est prêt ?`, 'Il sera signalé prêt au retrait.', { bouton: 'Oui, prêt' }))) return null
  }
  return apiProduction.changerStatut(vetement.id, { nouveauStatut, commentaire, source })
}

/** Libellé du bouton « étape suivante » : « Passer à Lavage » */
export const libelleSuivante = (etape) => (etape === 'READY' ? 'Marquer prêt' : `Passer à ${libelleStatut(etape)}`)
