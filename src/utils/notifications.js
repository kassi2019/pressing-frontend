/**
 * =============================================================================
 * NOTIFICATIONS (bibliothèque notification-js)
 * =============================================================================
 * Petits messages qui apparaissent EN HAUT À DROITE, juste sous le bandeau,
 * puis disparaissent seuls après leur durée (bouton × pour fermer avant).
 * Pas de pause au survol : les messages s'affichent à l'endroit des boutons
 * d'action ; un curseur resté dessus (ou un toucher sur tablette, qui ne
 * « quitte » jamais) les laissait affichés indéfiniment.
 *
 * Dans les écrans, on passe toujours par le store :
 *     store.dispatch('notifications/succes', 'Commande enregistrée')
 *     store.dispatch('notifications/erreur', 'Accès refusé')
 *     store.dispatch('notifications/info', 'Caisse clôturée avec un écart')
 *     store.dispatch('notifications/avertissement', 'Solde restant à payer')
 *
 * Lisibilité : texte de 16 px, couleurs foncées sur lesquelles le texte blanc
 * reste bien contrasté, largeur limitée pour éviter les lignes trop longues.
 * Les messages sont affichés comme du texte brut (pas de HTML : aucune
 * injection possible depuis un message du serveur).
 * =============================================================================
 */
import notification from 'notification-js'
import 'notification-js/src/notification.css'

/** Hauteur du bandeau du haut (64 px) + marge : les messages ne cachent pas ses boutons. */
const DISTANCE_HAUT = 76

notification.configProfile('global', {
  notification: {
    position: ['right', 'top'],
    distances: [20, DISTANCE_HAUT, 10],
    height: 64,
    maxWidth: 440,
    roundCorners: [10, 10, 10, 10],
  },
  symbol: { roundCorners: [8, 8, 8, 8] },
  message: { color: '#FFFFFF', textSize: 16 },
  dismiss: { visible: true, color: '#FFFFFF' },
  behaviour: { autoHide: 5, onMouseover: false, stacking: true, limit: true, htmlMode: false },
  animations: { enabled: true, duration: [0.45, 0.35] },
})

// Couleurs (contraste du texte blanc supérieur à 4,5:1)
notification.configProfile('success', { notification: { color: '#15803D' } })
notification.configProfile('error', { notification: { color: '#B91C1C' }, behaviour: { autoHide: 8 } })
notification.configProfile('info', { notification: { color: '#0B5C8A' } })
notification.configProfile('warning', { notification: { color: '#B45309' }, behaviour: { autoHide: 7 } })

/** Types de l'application → profils de la bibliothèque */
const PROFILS = { succes: 'success', erreur: 'error', info: 'info', avertissement: 'warning' }

// -----------------------------------------------------------------------------
// File d'attente : notification-js superpose les messages ouverts à moins d'une
// demi-seconde d'intervalle (ex. « réclamation enregistrée » puis une erreur de
// photo). On affiche donc le suivant seulement quand le précédent est en place.
// -----------------------------------------------------------------------------
const file = []
let occupe = false
let dernier = { texte: '', moment: 0 }

function suivant() {
  if (occupe || !file.length) return
  occupe = true
  const { profil, texte, duree } = file.shift()
  let libere = false
  const liberer = () => {
    if (libere) return
    libere = true
    occupe = false
    suivant()
  }
  notification.notify(profil, texte, {
    ...(duree ? { behaviour: { autoHide: duree } } : {}),
    callbacks: { onOpened: liberer },
  })
  // Sécurité si l'événement de fin d'animation ne vient pas (onglet en arrière-plan)
  setTimeout(liberer, 900)
}

/**
 * Affiche une notification.
 * @param {'succes'|'erreur'|'info'|'avertissement'} type
 * @param {string} texte
 * @param {number} [duree] durée d'affichage en secondes (facultatif)
 */
export function notifier(type, texte, duree) {
  if (!texte) return
  const message = String(texte)
  // Même message répété dans la seconde (double clic) : affiché une seule fois
  const maintenant = Date.now()
  if (message === dernier.texte && maintenant - dernier.moment < 1000) return
  dernier = { texte: message, moment: maintenant }
  file.push({ profil: PROFILS[type] || 'default', texte: message, duree })
  suivant()
}

/** Ferme toutes les notifications (ex. à la déconnexion). */
export function toutFermer() {
  file.length = 0
  notification.clearAll(false)
}
