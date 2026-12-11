/**
 * =============================================================================
 * STORE VUEX : données partagées entre les écrans
 * =============================================================================
 * Un fichier par sujet dans modules/.
 * ➜ Pour ajouter un module (ex. commandes) : créer modules/commandes.js
 *   (copier la structure de notifications.js) puis l'ajouter ci-dessous.
 * =============================================================================
 */
import { createStore } from 'vuex'
import auth, { pluginSauvegardeSession } from './modules/auth'
import notifications from './modules/notifications'

export default createStore({
  strict: import.meta.env.DEV,
  modules: {
    auth, // utilisateur connecté, jetons, agence choisie
    notifications, // messages de succès / d'erreur
  },
  plugins: [pluginSauvegardeSession],
})
