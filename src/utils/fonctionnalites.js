/**
 * =============================================================================
 * FONCTIONNALITÉS SELON LE FORFAIT (offre commerciale)
 * =============================================================================
 * Miroir de pressing-backend/src/common/fonctionnalites.ts : garder les codes
 * alignés. Les fonctionnalités de base sont dans tous les forfaits ; les
 * optionnelles sont cochées formule par formule. Hors forfait, le backend
 * retire les permissions : les menus disparaissent d'eux-mêmes.
 * =============================================================================
 */

/** Incluses dans tous les forfaits (STARTER) */
export const FONCTIONNALITES_DE_BASE = [
  'Gestion des clients',
  'Enregistrement des vêtements',
  'Gestion des commandes',
  'Suivi des traitements',
  'Gestion des paiements',
  'Impression des reçus',
  'Historique des commandes',
  'Gestion des utilisateurs',
]

/** Optionnelles, choisies dans chaque formule */
export const FONCTIONNALITES = [
  { code: 'TABLEAU_DE_BORD', libelle: 'Statistiques et tableaux de bord' },
  { code: 'RAPPORTS', libelle: 'Suivi des recettes journalières et rapports financiers' },
  { code: 'RECLAMATIONS', libelle: 'Gestion des réclamations' },
  { code: 'NOTIFICATIONS', libelle: 'Notifications aux clients (WhatsApp)' },
  { code: 'PROMOTIONS_FIDELITE', libelle: 'Gestion des promotions et de la fidélité' },
  { code: 'LIVRAISONS', libelle: 'Gestion des livraisons' },
]

export const libelleFonctionnalite = (code) => FONCTIONNALITES.find((f) => f.code === code)?.libelle || code
