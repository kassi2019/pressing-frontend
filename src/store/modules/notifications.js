/**
 * =============================================================================
 * STORE « notifications » : messages en haut à droite de l'écran
 * =============================================================================
 *     this.$store.dispatch('notifications/succes', 'Agence créée')
 *     this.$store.dispatch('notifications/erreur', 'Accès refusé')
 *     this.$store.dispatch('notifications/info', 'Caisse clôturée')
 *     this.$store.dispatch('notifications/avertissement', 'Solde restant dû')
 * L'affichage est fait par la bibliothèque notification-js (utils/notifications.js).
 * =============================================================================
 */
import { notifier } from '@/utils/notifications'

export default {
  namespaced: true,
  actions: {
    /** { type: 'succes' | 'erreur' | 'info' | 'avertissement', texte, duree? (secondes) } */
    afficher(_contexte, { type = 'info', texte, duree }) {
      notifier(type, texte, duree)
    },
    succes(_contexte, texte) {
      notifier('succes', texte)
    },
    erreur(_contexte, texte) {
      notifier('erreur', texte)
    },
    info(_contexte, texte) {
      notifier('info', texte)
    },
    avertissement(_contexte, texte) {
      notifier('avertissement', texte)
    },
  },
}
