/**
 * =============================================================================
 * NAVIGATION ENTRE LES PAGES (Vue Router)
 * =============================================================================
 * Les pages de l'application sont déclarées dans config/menu.js.
 * Contrôles avant chaque changement de page :
 *   1. page protégée sans connexion → écran de connexion ;
 *   2. mot de passe provisoire → changement obligatoire ;
 *   3. permission manquante → retour à la page d'accueil de l'utilisateur.
 * =============================================================================
 */
import { createRouter, createWebHistory } from 'vue-router'
import store from '@/store'
import { ENTREES, premierePageAccessible } from '@/config/menu'
import MainLayout from '@/layouts/MainLayout.vue'

const pagesDuMenu = ENTREES.map((e) => ({
  path: e.chemin.replace(/^\//, ''),
  name: e.nom,
  component: e.aVenir ? () => import('@/modules/commun/AVenir.vue') : e.composant,
  meta: { titre: e.libelle, menu: e.nom, permissions: e.permissions, ecran: e.ecran, complet: !!e.complet, abonnement: !!e.abonnement },
}))

const routes = [
  {
    path: '/connexion',
    name: 'connexion',
    component: () => import('@/modules/connexion/PageConnexion.vue'),
    meta: { public: true, titre: 'Connexion' },
  },
  {
    path: '/',
    component: MainLayout,
    children: [
      { path: '', name: 'accueil', redirect: () => ({ name: premierePageAccessible(store.getters['auth/permissions'], store.getters['auth/circuitSimple'], store.getters['auth/menus']) }) },
      ...pagesDuMenu,
      // Pages ouvertes depuis une liste (hors menu)
      {
        path: 'commandes/:id(\\d+)',
        name: 'commande',
        component: () => import('@/modules/commandes/DetailCommande.vue'),
        meta: { titre: 'Commande', permissions: ['commandes.voir'], ecran: 'E04' },
      },
      {
        path: 'clients/:id(\\d+)',
        name: 'client',
        component: () => import('@/modules/clients/FicheClient.vue'),
        meta: { titre: 'Fiche client', permissions: ['clients.voir'], ecran: 'E12' },
      },
      {
        path: 'vetements/:id(\\d+)',
        name: 'vetement',
        component: () => import('@/modules/production/FicheVetement.vue'),
        meta: { titre: 'Fiche vêtement', permissions: ['production.voir', 'commandes.voir'], ecran: 'E05' },
      },
      {
        path: 'retraits/:id(\\d+)',
        name: 'retrait',
        component: () => import('@/modules/retraits/Retraits.vue'),
        meta: { titre: 'Retrait', permissions: ['retraits.confirmer'], ecran: 'E09' },
      },
      {
        path: 'reclamations/:id(\\d+)',
        name: 'reclamation',
        component: () => import('@/modules/reclamations/FicheReclamation.vue'),
        meta: { titre: 'Réclamation', permissions: ['reclamations.voir'], ecran: 'E10', complet: true },
      },
      {
        path: 'caisse/sessions',
        name: 'caisse-sessions',
        component: () => import('@/modules/caisse/SessionsCaisse.vue'),
        meta: { titre: 'Sessions de caisse', permissions: ['caisse.cloturer', 'caisse.superviser', 'rapports.caisse'], ecran: 'E08' },
      },
      {
        path: 'caisse/sessions/:id(\\d+)',
        name: 'caisse-session',
        component: () => import('@/modules/caisse/SessionCaisse.vue'),
        meta: { titre: 'Session de caisse', permissions: ['caisse.encaisser', 'caisse.cloturer', 'caisse.superviser', 'rapports.caisse'], ecran: 'E08' },
      },
      {
        // Adresse contenue dans les QR Codes imprimés
        path: 'q/:jeton',
        name: 'qr',
        component: () => import('@/modules/commun/ResolutionQr.vue'),
        meta: { titre: 'QR Code', permissions: ['commandes.voir', 'production.voir'] },
      },
      {
        path: 'profil',
        name: 'profil',
        component: () => import('@/modules/connexion/MonProfil.vue'),
        meta: { titre: 'Mon profil' },
      },
    ],
  },
  {
    // Ticket 80 mm, étiquettes, reçus : pages sans menu, faites pour l'impression
    // ref : id du paiement (recu) ou du retrait (retrait)
    path: '/impression/:id(\\d+)/:document(ticket|etiquettes|recu|retrait)/:ref(\\d+)?',
    name: 'impression',
    component: () => import('@/modules/impression/Impression.vue'),
    meta: { titre: 'Impression', permissions: ['commandes.voir'] },
  },
  {
    path: '/impression/caisse/:id(\\d+)',
    name: 'impression-cloture',
    component: () => import('@/modules/impression/ImpressionCloture.vue'),
    meta: { titre: 'Ticket de clôture', permissions: ['caisse.cloturer', 'caisse.superviser', 'rapports.caisse'] },
  },
  { path: '/:chemin(.*)*', redirect: '/' },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach((vers) => {
  const connecte = store.getters['auth/estConnecte']

  if (vers.meta.public) {
    return connecte && vers.name === 'connexion' ? { name: 'accueil' } : true
  }
  if (!connecte) return { name: 'connexion', query: vers.fullPath !== '/' ? { retour: vers.fullPath } : {} }

  // Mot de passe provisoire : changement obligatoire avant tout le reste
  if (store.state.auth.utilisateur?.doitChangerMdp && vers.name !== 'profil') {
    return { name: 'profil', query: { obligatoire: '1' } }
  }

  // Permissions, et écrans réservés au circuit complet (atelier…)
  if (!store.getters['auth/pageAccessible'](vers.meta)) {
    return { name: 'accueil' }
  }
  return true
})

router.afterEach((vers) => {
  document.title = vers.meta.titre ? `${vers.meta.titre} · PRESSING SMART CI` : 'PRESSING SMART CI'
})

export default router
