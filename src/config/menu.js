/**
 * =============================================================================
 * MENU DE L'APPLICATION (écrans E02 à E15 du cahier des charges)
 * =============================================================================
 * Chaque entrée devient une route ET un lien du menu latéral.
 *   - permissions : l'entrée est visible si l'utilisateur a AU MOINS UNE de
 *                   ces permissions (le backend revérifie toujours) ;
 *   - aVenir      : écran pas encore développé (page « bientôt disponible »).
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
      { nom: 'reception', chemin: '/reception', libelle: 'Nouvelle commande', icone: 'plus', ecran: 'E03',
        permissions: ['commandes.creer'], composant: () => import('@/modules/reception/NouvelleCommande.vue') },
      { nom: 'commandes', chemin: '/commandes', libelle: 'Commandes', icone: 'ticket', ecran: 'E04',
        permissions: ['commandes.voir'], composant: () => import('@/modules/commandes/ListeCommandes.vue') },
      { nom: 'atelier', chemin: '/atelier', libelle: 'Atelier', icone: 'atelier', ecran: 'E06',
        permissions: ['production.voir'], composant: () => import('@/modules/production/Atelier.vue') },
      { nom: 'scanner', chemin: '/scanner', libelle: 'Scanner QR', icone: 'qr', ecran: 'E07',
        permissions: ['production.voir', 'commandes.voir'], composant: () => import('@/modules/production/Scanner.vue') },
      { nom: 'caisse', chemin: '/caisse', libelle: 'Caisse', icone: 'caisse', ecran: 'E08',
        permissions: ['caisse.encaisser'], composant: () => import('@/modules/caisse/Caisse.vue') },
      { nom: 'retraits', chemin: '/retraits', libelle: 'Retraits', icone: 'retrait', ecran: 'E09',
        permissions: ['retraits.confirmer'], composant: () => import('@/modules/retraits/Retraits.vue') },
      { nom: 'livraisons', chemin: '/livraisons', libelle: 'Livraisons', icone: 'livraison', ecran: '—',
        permissions: ['livraisons.voir'], aVenir: true },
      { nom: 'reclamations', chemin: '/reclamations', libelle: 'Réclamations', icone: 'alerte', ecran: 'E10',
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
      { nom: 'admin-pressings', chemin: '/admin/pressings', libelle: 'Pressings abonnés', icone: 'plateforme', ecran: 'E15',
        permissions: ['plateforme.pressings'], composant: () => import('@/modules/saas-admin/Pressings.vue') },
      { nom: 'admin-formules', chemin: '/admin/formules', libelle: "Formules d'abonnement", icone: 'argent', ecran: 'E15',
        permissions: ['plateforme.abonnements'], composant: () => import('@/modules/saas-admin/Formules.vue') },
    ],
  },
]

/** Toutes les entrées, à plat. */
export const ENTREES = MENU.flatMap((s) => s.entrees)

/** Première page accessible pour une liste de permissions (page d'accueil). */
export function premierePageAccessible(permissions) {
  const entree = ENTREES.find((e) => !e.aVenir && e.permissions.some((p) => permissions.includes(p)))
    || ENTREES.find((e) => e.permissions.some((p) => permissions.includes(p)))
  return entree ? entree.nom : 'profil'
}
