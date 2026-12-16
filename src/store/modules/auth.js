/**
 * =============================================================================
 * STORE « auth » : utilisateur connecté, jetons, agence sélectionnée
 * =============================================================================
 * Utilisation dans un écran :
 *     this.$store.state.auth.utilisateur          // profil, rôles, agences
 *     this.$store.getters['auth/aLaPermission']('commandes.creer')
 *     this.$store.dispatch('auth/connexion', { matricule, motDePasse })
 *
 * Les jetons sont gardés dans le localStorage pour rester connecté après un
 * rafraîchissement de la page. Le jeton d'accès dure 15 min ; il est renouvelé
 * automatiquement (voir api/http.js).
 * =============================================================================
 */
import { apiAuth } from '@/api'
import { masqueParAffectation } from '@/config/menu'

const CLE = 'pressing_session'

function lireSession() {
  try {
    return JSON.parse(localStorage.getItem(CLE)) || {}
  } catch {
    return {}
  }
}

const session = lireSession()

export default {
  namespaced: true,

  state: () => ({
    jetonAcces: session.jetonAcces || null,
    jetonRenouvellement: session.jetonRenouvellement || null,
    utilisateur: session.utilisateur || null,
    /** Agence choisie dans le sélecteur du bandeau (null = toutes) */
    agenceId: session.agenceId || null,
  }),

  getters: {
    estConnecte: (state) => !!state.jetonAcces && !!state.utilisateur,
    estAdminPlateforme: (state) => !!state.utilisateur?.estAdminPlateforme,
    permissions: (state) => state.utilisateur?.permissions || [],
    aLaPermission: (state, getters) => (code) => getters.permissions.includes(code),
    /** Vrai si l'utilisateur a AU MOINS une des permissions de la liste */
    aUneDesPermissions: (state, getters) => (codes = []) =>
      codes.length === 0 || codes.some((c) => getters.permissions.includes(c)),
    agences: (state) => state.utilisateur?.agences || [],
    agenceCourante: (state, getters) => getters.agences.find((a) => a.id === state.agenceId) || null,
    /** Circuit du pressing : SIMPLE (dépôt → retrait) ou COMPLET (avec atelier) */
    modeCircuit: (state) => state.utilisateur?.pressing?.modeCircuit || 'COMPLET',
    /** Imprimante des reçus du pressing : THERMIQUE | A4 */
    typeImprimante: (state) => state.utilisateur?.pressing?.typeImprimante || 'THERMIQUE',
    circuitSimple: (state, getters) => !!state.utilisateur?.pressing && getters.modeCircuit === 'SIMPLE',
    /** Gestion des abonnements activée sur la plateforme (sinon en veille) */
    abonnementsActifs: (state) => !!state.utilisateur?.abonnementsActifs,
    /**
     * Page visible : permissions ET circuit (pages « complet » masquées en
     * circuit simple) ET abonnements (pages « abonnement » masquées en veille)
     * ET menus affectés à l'utilisateur (meta.menu, ou nom d'une entrée du menu)
     */
    menus: (state) => state.utilisateur?.menus ?? null,
    pageAccessible: (state, getters) => (meta = {}) =>
      getters.aUneDesPermissions(meta.permissions || [])
      && !masqueParAffectation(meta.menu ?? meta.nom, getters.menus)
      && !(meta.complet && getters.circuitSimple)
      && !(meta.abonnement && !getters.abonnementsActifs),
    nomComplet: (state) => [state.utilisateur?.prenoms, state.utilisateur?.nom].filter(Boolean).join(' '),
  },

  mutations: {
    ouvrirSession(state, { jetonAcces, jetonRenouvellement, utilisateur }) {
      state.jetonAcces = jetonAcces
      state.jetonRenouvellement = jetonRenouvellement
      state.utilisateur = utilisateur
      // Agence par défaut : la seule autorisée s'il n'y en a qu'une
      const ids = (utilisateur?.agences || []).map((a) => a.id)
      if (!ids.includes(state.agenceId)) state.agenceId = ids.length === 1 ? ids[0] : null
    },
    majUtilisateur(state, utilisateur) {
      state.utilisateur = utilisateur
    },
    choisirAgence(state, agenceId) {
      state.agenceId = agenceId
    },
    vider(state) {
      state.jetonAcces = null
      state.jetonRenouvellement = null
      state.utilisateur = null
      state.agenceId = null
    },
  },

  actions: {
    async connexion({ commit }, { matricule, motDePasse }) {
      commit('ouvrirSession', await apiAuth.connexion(matricule, motDePasse))
    },

    async renouveler({ state, commit }) {
      commit('ouvrirSession', await apiAuth.renouveler(state.jetonRenouvellement))
    },

    /** Relit le profil (droits, agences) depuis le serveur. */
    async rafraichirProfil({ commit }) {
      commit('majUtilisateur', await apiAuth.moi())
    },

    async deconnexion({ state, commit }) {
      try {
        if (state.jetonAcces) await apiAuth.deconnexion(state.jetonRenouvellement)
      } catch {
        // Déconnexion locale même si le serveur ne répond pas
      }
      commit('vider')
    },
  },
}

/** Sauvegarde la session dans le localStorage à chaque changement (branché dans store/index.js). */
export function pluginSauvegardeSession(store) {
  store.subscribe((mutation, state) => {
    if (!mutation.type.startsWith('auth/')) return
    const { jetonAcces, jetonRenouvellement, utilisateur, agenceId } = state.auth
    if (jetonAcces) localStorage.setItem(CLE, JSON.stringify({ jetonAcces, jetonRenouvellement, utilisateur, agenceId }))
    else localStorage.removeItem(CLE)
  })
}
