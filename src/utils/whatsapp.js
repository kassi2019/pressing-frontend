/**
 * =============================================================================
 * MESSAGES WHATSAPP (étape 1 : envoi manuel, gratuit)
 * =============================================================================
 * L'application ouvre WhatsApp (application ou WhatsApp Web) avec le message
 * déjà écrit ; l'employé n'a plus qu'à appuyer sur « Envoyer ». Aucun coût.
 * Étape 2 (plus tard) : envoi automatique par l'API WhatsApp Business
 * (payante, par message), avec les mêmes modèles de messages.
 *
 * Numéros : stockés en chiffres. Un numéro ivoirien à 10 chiffres reçoit
 * l'indicatif 225 ; un numéro étranger garde le sien (common/telephone.ts).
 * =============================================================================
 */
import { date, montant } from './format'

/** « 0707123456 » → « 2250707123456 » (format international sans +) */
export function numeroInternational(telephone) {
  const chiffres = String(telephone || '').replace(/\D/g, '')
  return chiffres.length === 10 ? `225${chiffres}` : chiffres
}

/** Lien qui ouvre WhatsApp avec le message prêt à envoyer. */
export const lienWhatsapp = (telephone, message) =>
  `https://wa.me/${numeroInternational(telephone)}?text=${encodeURIComponent(message)}`

/** Ouvre WhatsApp dans un nouvel onglet (WhatsApp Web) ou l'application. */
export function ouvrirWhatsapp(telephone, message) {
  window.open(lienWhatsapp(telephone, message), '_blank', 'noopener')
}

const prenom = (nomComplet) => (nomComplet || '').trim()
const lieu = (pressing, agence) => [pressing?.nom, agence?.nom].filter(Boolean).join(' – ')

/** Commande prête (ou relance si le retrait prévu est passé). */
export function messageRetrait(commande, pressing) {
  const c = commande
  const nb = c._count?.vetements ?? c.vetements?.length ?? 0
  const solde = Number(c.solde) || 0
  const debut = c.enRetard
    ? `Bonjour ${prenom(c.client.nomComplet)}, votre commande ${c.numero} (${nb} vêtement(s)) vous attend depuis le ${date(c.retraitPrevuLe)} au pressing ${lieu(pressing, c.agence)}.`
    : `Bonjour ${prenom(c.client.nomComplet)}, votre commande ${c.numero} (${nb} vêtement(s)) est prête au pressing ${lieu(pressing, c.agence)}.`
  const paiement = solde > 0 ? `Reste à payer : ${montant(solde)}.` : 'Elle est entièrement réglée.'
  const contact = c.agence?.telephone || pressing?.telephone
  return [debut, paiement, contact ? `Renseignements : ${contact}.` : '', 'À bientôt !'].filter(Boolean).join('\n')
}

/** Après le retrait : remerciement, avec les points de fidélité s'il y en a. */
export function messageRemerciement(commande) {
  const c = commande
  return [
    `Merci ${prenom(c.client.nomComplet)} ! Vous avez récupéré votre commande ${c.numero} au pressing ${c.pressing?.nom || ''}.`.replace(' .', '.'),
    c.pointsGagnes > 0 ? `Vous avez gagné ${c.pointsGagnes} points de fidélité : votre solde est de ${c.client.soldePoints} points.` : '',
    'À bientôt !',
  ].filter(Boolean).join('\n')
}

/** Réduction lisible : « −20 % », « −1 000 F » */
export const libelleReduction = (p) => (p.type === 'POURCENTAGE' ? `−${Number(p.valeur)} %` : `−${montant(p.valeur)}`)

const JOURS = ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']

/** Promotion partagée avec un client qui accepte les offres. */
export function messagePromotion(promotion, client, pressingNom) {
  const p = promotion
  const cible = [p.typeVetement?.nom, p.prestation?.nom].filter(Boolean).join(' – ')
  const conditions = [
    cible ? `sur ${cible}` : '',
    p.joursSemaine?.length ? `le ${p.joursSemaine.map((j) => JOURS[j]).join(', ')}` : '',
    p.montantMinimum ? `dès ${montant(p.montantMinimum)} de commande` : '',
    p.agence ? `à l'agence ${p.agence.nom}` : '',
  ].filter(Boolean).join(', ')
  return [
    `Bonjour ${prenom(client.nomComplet)}, ${pressingNom || 'votre pressing'} vous offre ${libelleReduction(p)} : ${p.nom}${conditions ? ` (${conditions})` : ''}.`,
    p.description || '',
    `Valable du ${date(p.debutLe)} au ${date(p.finLe)}.`,
    p.code ? `Donnez le code ${p.code} au comptoir.` : '',
    client.soldePoints > 0 ? `Vous avez aussi ${client.soldePoints} points de fidélité.` : '',
    'Pour ne plus recevoir nos offres, répondez STOP.',
  ].filter(Boolean).join('\n')
}
