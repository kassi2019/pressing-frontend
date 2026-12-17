/**
 * =============================================================================
 * MENU DE L'APPLICATION (écrans E02 à E15 du cahier des charges)
 * =============================================================================
 * Chaque entrée devient une route ET un lien du menu latéral.
 *   - permissions : l'entrée est visible si l'utilisateur a AU MOINS UNE de
 *                   ces permissions (le backend revérifie toujours) ;
 *   - aVenir      : écran pas encore développé (page « bientôt disponible »).
 *   - complet     : écran du circuit COMPLET uniquement (masqué quand le
 *                   pressing est en circuit SIMPLE : dépôt → retrait) ;
 *   - libelleSimple : libellé affiché en circuit SIMPLE, s'il diffère ;
 *   - abonnement  : écran de gestion des abonnements (masqué tant que les
 *                   abonnements sont en veille, ABONNEMENTS_ACTIFS côté serveur).
 *
 * Menus affectés à un utilisateur (écran Utilisateurs) : si le gérant a choisi
 * ses menus, seuls ceux-là apparaissent. Les entrées des sections ci-dessous
 * (sauf « Plateforme ») sont affectables : leur « nom » doit exister dans
 * pressing-backend/src/common/menus.ts.
 *
 * ➜ Quand un module est développé : retirer « aVenir: true » et indiquer le
 *   composant dans « composant ».
 * =============================================================================
 */
export const MENU = [
  {
    section: 'Activité',
    entrees: [
      { nom: 'tableau-de-bord', chemin: '/tableau-de-bord', libelle: 'Tableau de bord', icone: 'tableau', ecran: 'E02',
        permissions: ['tableau_de_bord.voir'], composant: () => import('@/modules/dashboard/TableauDeBord.vue') },
      { nom: 'reception', chemin: '/reception', libelle: 'Nouvelle commande', libelleSimple: 'Dépôt', icone: 'plus', ecran: 'E03',
        permissions: ['commandes.creer'], composant: () => import('@/modules/reception/NouvelleCommande.vue') },
      { nom: 'commandes', chemin: '/commandes', libelle: 'Commandes', icone: 'ticket', ecran: 'E04',
        permissions: ['commandes.voir'], composant: () => import('@/modules/commandes/ListeCommandes.vue') },
      { nom: 'atelier', complet: true, chemin: '/atelier', libelle: 'Atelier', icone: 'atelier', ecran: 'E06',
        permissions: ['production.voir'], composant: () => import('@/modules/production/Atelier.vue') },
      { nom: 'scanner', complet: true, chemin: '/scanner', libelle: 'Scanner QR', icone: 'qr', ecran: 'E07',
        permissions: ['production.voir', 'commandes.voir'], composant: () => import('@/modules/production/Scanner.vue') },
      { nom: 'caisse', complet: true, chemin: '/caisse', libelle: 'Caisse', icone: 'caisse', ecran: 'E08',
        permissions: ['caisse.encaisser'], composant: () => import('@/modules/caisse/Caisse.vue') },
      { nom: 'retraits', chemin: '/retraits', libelle: 'Retraits', icone: 'retrait', ecran: 'E09',
        permissions: ['retraits.confirmer'], composant: () => import('@/modules/retraits/Retraits.vue') },
      { nom: 'retraits-du-jour', chemin: '/retraits-du-jour', libelle: 'Retraits du jour', icone: 'calendrier', ecran: '—',
        permissions: ['notifications.envoyer'], composant: () => import('@/modules/notifications/RetraitsDuJour.vue') },
      { nom: 'livraisons', complet: true, chemin: '/livraisons', libelle: 'Livraisons', icone: 'livraison', ecran: '—',
        permissions: ['livraisons.voir'], aVenir: true },
      { nom: 'reclamations', complet: true, chemin: '/reclamations', libelle: 'Réclamations', icone: 'alerte', ecran: 'E10',
        permissions: ['reclamations.voir'], composant: () => import('@/modules/reclamations/Reclamations.vue') },
      { nom: 'clients', chemin: '/clients', libelle: 'Clients', icone: 'clients', ecran: 'E12',
        permissions: ['clients.voir'], composant: () => import('@/modules/clients/Clients.vue') },
    ],
  },
  {
    section: 'Gestion',
    entrees: [
      { nom: 'catalogue', chemin: '/catalogue', libelle: 'Catalogue et tarifs', icone: 'catalogue', ecran: 'E11',
        permissions: ['catalogue.voir'], composant: () => import('@/modules/catalogue/Catalogue.vue') },
      { nom: 'rapports', chemin: '/rapports', libelle: 'Rapports', icone: 'rapport', ecran: 'E13',
        permissions: ['rapports.financiers', 'rapports.caisse'], composant: () => import('@/modules/rapports/Rapports.vue') },
      { nom: 'promotions', chemin: '/promotions', libelle: 'Promotions et fidélité', icone: 'cadeau', ecran: '—',
        permissions: ['promotions.gerer'], composant: () => import('@/modules/promotions/PromotionsFidelite.vue') },
    ],
  },
  {
    section: 'Paramètres',
    entrees: [
      { nom: 'mon-pressing', chemin: '/parametres/pressing', libelle: 'Mon pressing', icone: 'boutique', ecran: 'E14',
        permissions: ['parametres.gerer'], composant: () => import('@/modules/settings/MonPressing.vue') },
      { nom: 'agences', chemin: '/parametres/agences', libelle: 'Agences', icone: 'agence', ecran: 'E14',
        permissions: ['parametres.gerer'], composant: () => import('@/modules/settings/Agences.vue') },
      { nom: 'utilisateurs', chemin: '/parametres/utilisateurs', libelle: 'Utilisateurs', icone: 'utilisateurs', ecran: 'E14',
        permissions: ['utilisateurs.gerer'], composant: () => import('@/modules/settings/Utilisateurs.vue') },
      // Réglage propre au PC (agent d'impression) : ouvert à tous ceux qui impriment
      { nom: 'imprimante-poste', chemin: '/parametres/imprimante', libelle: 'Imprimante de ce poste', icone: 'imprimante', ecran: 'E14',
        permissions: ['commandes.creer', 'caisse.encaisser', 'retraits.confirmer', 'parametres.gerer'],
        composant: () => import('@/modules/settings/ImprimantePoste.vue') },
    ],
  },
  {
    section: 'Plateforme',
    entrees: [
      { nom: 'admin-pressings', chemin: '/admin/pressings', libelle: 'Pressings', icone: 'plateforme', ecran: 'E15',
        permissions: ['plateforme.pressings'], composant: () => import('@/modules/saas-admin/Pressings.vue') },
      { nom: 'admin-formules', abonnement: true, chemin: '/admin/formules', libelle: "Formules d'abonnement", icone: 'argent', ecran: 'E15',
        permissions: ['plateforme.abonnements'], composant: () => import('@/modules/saas-admin/Formules.vue') },
    ],
  },
]

/** Toutes les entrées, à plat. */
export const ENTREES = MENU.flatMap((s) => s.entrees)

/** Sections dont les menus peuvent être affectés à un utilisateur */
export const SECTIONS_AFFECTABLES = MENU.filter((s) => s.section !== 'Plateforme')
/** Codes (nom) des menus affectables */
export const CODES_MENUS_AFFECTABLES = SECTIONS_AFFECTABLES.flatMap((s) => s.entrees.map((e) => e.nom))

/**
 * Menu masqué par l'affectation de menus de l'utilisateur ?
 * menus : liste affectée (null = menus selon les rôles).
 */
export const masqueParAffectation = (nom, menus) =>
  Array.isArray(menus) && CODES_MENUS_AFFECTABLES.includes(nom) && !menus.includes(nom)

/** Libellé d'une entrée selon le circuit du pressing. */
export const libelleEntree = (e, circuitSimple) => (circuitSimple && e.libelleSimple) || e.libelle

/**
 * Première page accessible (page d'accueil) pour une liste de permissions ;
 * en circuit simple, les écrans « complet » sont ignorés, ainsi que les menus
 * non affectés à l'utilisateur (menus = null : selon les rôles).
 */
export function premierePageAccessible(permissions, circuitSimple = false, menus = null) {
  const possibles = ENTREES.filter((e) => !(circuitSimple && e.complet) && !masqueParAffectation(e.nom, menus))
  const entree = possibles.find((e) => !e.aVenir && e.permissions.some((p) => permissions.includes(p)))
    || possibles.find((e) => e.permissions.some((p) => permissions.includes(p)))
  return entree ? entree.nom : 'profil'
}
