/**
 * =============================================================================
 * CLIENT HTTP : communication avec l'API (backend NestJS)
 * =============================================================================
 * Exemple :
 *     import http from '@/api/http'
 *     const agences = await http.get('/agences')        // renvoie directement "data"
 *     await http.post('/agences', { code: 'MAR', nom: 'Marcory' })
 *
 * L'API répond toujours { success, data, message } (cahier §11.1).
 * Les fonctions ci-dessous renvoient directement "data". Pour lire aussi le
 * message, utiliser http.brut.post(...) qui renvoie la réponse complète.
 *
 * Comportements automatiques :
 *   1. le jeton d'accès est ajouté à chaque requête ;
 *   2. jeton expiré (401) : renouvellement automatique UNE fois avec le jeton
 *      de renouvellement, puis la requête est rejouée ; si cela échoue,
 *      l'utilisateur est déconnecté et renvoyé vers l'écran de connexion ;
 *   3. période d'essai du pressing terminée (401 + code ESSAI_EXPIRE) : pas de
 *      renouvellement, retour direct à la connexion avec un message dédié.
 * =============================================================================
 */
import axios from 'axios'
import store from '@/store'
import router from '@/router'

/** Code renvoyé par le backend quand la période d'essai du pressing est terminée. */
const estEssaiExpire = (erreur) => erreur?.response?.data?.data?.code === 'ESSAI_EXPIRE'

const brut = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 30000,
})

brut.interceptors.request.use((config) => {
  const jeton = store.state.auth.jetonAcces
  if (jeton) config.headers.Authorization = `Bearer ${jeton}`
  return config
})

// Un seul renouvellement à la fois, même si plusieurs requêtes échouent ensemble
let renouvellementEnCours = null

brut.interceptors.response.use(
  (reponse) => reponse,
  async (erreur) => {
    const requete = erreur.config
    const estRouteAuth = /\/auth\/(connexion|renouveler)/.test(requete?.url || '')

    let essaiExpire = estEssaiExpire(erreur)

    if (erreur.response?.status === 401 && !essaiExpire && !estRouteAuth && !requete._rejouee && store.state.auth.jetonRenouvellement) {
      requete._rejouee = true
      try {
        renouvellementEnCours = renouvellementEnCours || store.dispatch('auth/renouveler')
        await renouvellementEnCours
        return brut(requete)
      } catch (e) {
        // Renouvellement impossible : on déconnecte (voir plus bas)
        essaiExpire = estEssaiExpire(e)
      } finally {
        renouvellementEnCours = null
      }
    }

    if (erreur.response?.status === 401 && !estRouteAuth) {
      store.commit('auth/vider')
      if (router.currentRoute.value.name !== 'connexion') {
        router.push({ name: 'connexion', query: essaiExpire ? { motif: 'essai' } : { expiree: '1' } })
      }
    }
    return Promise.reject(erreur)
  },
)

/** Message d'erreur lisible à partir d'une erreur axios. */
export function messageErreur(erreur) {
  if (!erreur.response) return 'Le serveur ne répond pas. Vérifiez la connexion réseau.'
  return erreur.response.data?.message || `Erreur ${erreur.response.status}`
}

const http = {
  brut,
  get: (url, config) => brut.get(url, config).then((r) => r.data.data),
  post: (url, donnees, config) => brut.post(url, donnees, config).then((r) => r.data.data),
  patch: (url, donnees, config) => brut.patch(url, donnees, config).then((r) => r.data.data),
  delete: (url, config) => brut.delete(url, config).then((r) => r.data.data),
}

export default http
