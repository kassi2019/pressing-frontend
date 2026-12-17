/**
 * =============================================================================
 * TICKETS DU PRESSING EN TEXTE (imprimante thermique, via l'agent d'impression)
 * =============================================================================
 * Même principe que l'application de la pharmacie : chaque document est décrit
 * UNE fois en lignes de texte à largeur fixe (48 caractères en 80 mm, 32 en
 * 58 mm), puis :
 *   - converti en ESC/POS (utils/escpos.js) et envoyé par l'agent ;
 *   - affiché en aperçu (versHtml).
 * Contenu identique aux tickets du cahier (§12.1, §12.4) :
 *   TICKET_DEPOT   ticket de dépôt avec le QR de la commande
 *   RECU_PAIEMENT  reçu de paiement / remboursement
 *   RECU_RETRAIT   reçu de retrait (place pour la signature)
 * Les données viennent de POST /commandes/:id/impressions.
 * =============================================================================
 */
import { date, dateHeure, LIBELLES_MOYEN, montant, urlQr } from './format.js'

/**
 * Caractères par ligne (police A) : 48 en 80 mm — toute la zone imprimable
 * (72 mm), comme l'application mobile —, 32 en 58 mm. À 42, une large marge
 * restait vide à droite du ticket.
 */
export const CLE_COLONNES_80 = 'impression.colonnes80'
/** Caractères par ligne choisis pour le 80 mm sur ce poste (48 par défaut, 42 si l'imprimante coupe). */
export const colonnes80Poste = () => (Number(localStorage.getItem(CLE_COLONNES_80)) === 42 ? 42 : 48)
export const colonnesPapier = (largeur, colonnes80 = colonnes80Poste()) =>
  Number(largeur) === 58 ? 32 : Number(colonnes80) === 42 ? 42 : 48

// ---------------------------------------------------------------------------
// Mise en page en texte
// ---------------------------------------------------------------------------
/** Coupe un texte en lignes de n caractères au plus (sur les espaces si possible). */
export function decouper(texte, n) {
  const lignes = []
  for (const paragraphe of String(texte ?? '').split('\n')) {
    let reste = paragraphe.trim()
    while (reste.length > n) {
      let coupe = reste.lastIndexOf(' ', n)
      if (coupe < n / 2) coupe = n
      lignes.push(reste.slice(0, coupe).trimEnd())
      reste = reste.slice(coupe).trimStart()
    }
    lignes.push(reste)
  }
  return lignes
}

/** « gauche ........ droite » sur n caractères (gauche sur plusieurs lignes si trop long). */
export function deuxColonnes(gauche, droite, n) {
  gauche = String(gauche ?? '')
  droite = String(droite ?? '')
  if (gauche.length + droite.length + 1 <= n) return [gauche + ' '.repeat(n - gauche.length - droite.length) + droite]
  const morceaux = decouper(gauche, Math.max(8, n - droite.length - 1))
  const derniere = morceaux.pop()
  return [...morceaux, derniere + ' '.repeat(Math.max(1, n - derniere.length - droite.length)) + droite]
}

const texte = (t, options = {}) => ({ texte: t, ...options })

/** Montants « 9 000 F » avec une espace simple (la police de l'imprimante n'a pas d'espace fine). */
const m = (v) => montant(v).replace(/[\u00a0\u202f]/g, ' ')

/** « Jean Kouadio » → « Jean K. » (nom abrégé sur le ticket, §12.4) */
function nomAbrege(nom) {
  const mots = String(nom ?? '').trim().split(/\s+/)
  return mots.length > 1 ? `${mots[0]} ${mots.slice(1).map((x) => `${x[0].toUpperCase()}.`).join(' ')}` : mots[0]
}

const numeroRecu = (n) => String(n).padStart(6, '0')

/** Outils de mise en page pour une largeur donnée. */
function outils(L) {
  return {
    trait: (c = '-') => texte(c.repeat(L)),
    centre: (t, o = {}) => decouper(t, L).map((x) => texte(x, { align: 'c', ...o })),
    gauche: (t, o = {}) => decouper(t, L).map((x) => texte(x, o)),
    deux: (g, d, o = {}) => deuxColonnes(g, d, L).map((x) => texte(x, o)),
  }
}

function entete(c, L, avecAdresse) {
  const { centre } = outils(L)
  const lignes = [...centre(String(c.pressing.nom).toUpperCase(), { gras: true, grand: true })]
  if (c.pressing.enteteTicket) lignes.push(...centre(c.pressing.enteteTicket))
  lignes.push(...centre(`Agence : ${c.agence.nom}`))
  const tel = c.agence.telephone || c.pressing.telephone
  if (tel) lignes.push(...centre(`Tél : ${tel}`))
  if (avecAdresse && c.agence.adresse) lignes.push(...centre(c.agence.adresse))
  return lignes
}

const duplicata = (d, L) => (d.impression.duplicata ? outils(L).centre(`*** DUPLICATA n° ${d.impression.numeroCopie} ***`, { gras: true }) : [])
const reimpression = (d) => (d.impression.duplicata ? ` - réimprimé le ${dateHeure(d.impression.creeLe)}` : '')

// ---------------------------------------------------------------------------
// Ticket de dépôt
// ---------------------------------------------------------------------------
export function lignesTicketDepot(d, L = 48) {
  const c = d.commande
  const { trait, centre, gauche, deux } = outils(L)
  const actifs = c.vetements.filter((v) => v.statut !== 'CANCELLED')
  const lignes = [...entete(c, L, true), ...duplicata(d, L), trait()]
  lignes.push(...gauche(`COMMANDE : ${c.numero}`, { gras: true }))
  lignes.push(...gauche(`Client : ${nomAbrege(c.client.nomComplet)} (${c.client.telephoneMasque})`))
  lignes.push(...deux('Dépôt', dateHeure(c.deposeLe)))
  lignes.push(...deux('Retrait prévu', date(c.retraitPrevuLe), { gras: true }))
  if (c.priorite === 'EXPRESS') lignes.push(...centre('>> EXPRESS <<', { gras: true, grand: true }))
  lignes.push(trait())

  // « 3 x Chemise - Lavage + repassage » : vêtements identiques regroupés
  const groupes = new Map()
  for (const v of actifs) {
    const cle = `${v.libelle}|${v.prixUnitaire}`
    const g = groupes.get(cle) || { libelle: v.libelle, quantite: 0, montant: 0 }
    g.quantite += 1
    g.montant += Number(v.montantLigne)
    groupes.set(cle, g)
  }
  for (const g of groupes.values()) lignes.push(...deux(`${g.quantite} x ${g.libelle}`, m(g.montant)))
  for (const s of c.supplements || []) lignes.push(...deux(s.libelle, m(s.montant)))
  if (Number(c.montantRemise) > 0) lignes.push(...deux('Remise', `-${m(c.montantRemise)}`))
  if (Number(c.montantPromotion) > 0) lignes.push(...deux(c.promotion?.nom || 'Promotion', `-${m(c.montantPromotion)}`))
  if (Number(c.montantPoints) > 0) lignes.push(...deux(`Points fidélité (${c.pointsUtilises})`, `-${m(c.montantPoints)}`))
  lignes.push(trait())

  lignes.push(...deux('TOTAL', m(c.montantTotal), { gras: true }))
  lignes.push(...deux(Number(c.solde) > 0 ? 'AVANCE' : 'PAYÉ', m(c.montantPaye)))
  lignes.push(...deux('RESTE', m(c.solde), { gras: true }))
  const moyens = [...new Set((c.paiements || []).filter((p) => p.statut === 'CONFIRME').map((p) => LIBELLES_MOYEN[p.moyen] || p.moyen))]
  if (moyens.length) lignes.push(...gauche(`Paiement : ${moyens.join(', ')}`))
  if (c.pointsGagnes > 0 || c.client?.soldePoints > 0) {
    lignes.push(...gauche(`Points fidélité${c.pointsGagnes > 0 ? ` : +${c.pointsGagnes}` : ''} - solde ${c.client.soldePoints}`))
  }
  lignes.push(trait())

  lignes.push(...centre('Scanner le QR pour identifier la commande auprès du pressing.'))
  if (c.jeton) lignes.push({ qr: urlQr(c.jeton), taille: L === 32 ? 5 : 6 })
  lignes.push(...centre(`${actifs.length} pièce(s)`))
  lignes.push(...centre(c.pressing.piedTicket || 'Conservez ce ticket pour le retrait. MERCI !'))
  lignes.push(...centre(`Reçu par ${c.creePar.matricule}${reimpression(d)}`))
  // Conditions générales du pressing, à gauche, après un trait
  if (c.pressing.conditionsTicket?.trim()) {
    lignes.push(trait())
    lignes.push(...gauche(c.pressing.conditionsTicket.trim()))
  }
  return lignes
}

// ---------------------------------------------------------------------------
// Reçu de paiement / remboursement
// ---------------------------------------------------------------------------
export function lignesRecuPaiement(d, paiementId, L = 48) {
  const c = d.commande
  const p = c.paiements.find((x) => x.id === paiementId)
  if (!p) throw new Error('Paiement introuvable')
  const { trait, centre, gauche, deux } = outils(L)
  const remboursement = p.type === 'REMBOURSEMENT'
  const lignes = [...entete(c, L, false), trait()]
  lignes.push(...centre(remboursement ? 'REÇU DE REMBOURSEMENT' : 'REÇU DE PAIEMENT', { gras: true }))
  lignes.push(...duplicata(d, L))
  lignes.push(...centre(`N° P${numeroRecu(p.id)} - ${dateHeure(p.payeLe)}`))
  lignes.push(trait())
  lignes.push(...gauche(`COMMANDE : ${c.numero}`, { gras: true }))
  lignes.push(...gauche(`Client : ${nomAbrege(c.client.nomComplet)} (${c.client.telephoneMasque})`))
  lignes.push(trait())
  lignes.push(...deux(remboursement ? 'REMBOURSÉ' : 'PAYÉ', m(p.montant), { gras: true }))
  lignes.push(...deux('Moyen', LIBELLES_MOYEN[p.moyen] || p.moyen))
  if (p.reference) lignes.push(...deux('Référence', p.reference))
  if (p.montantRecu) {
    lignes.push(...deux('Reçu', m(p.montantRecu)))
    lignes.push(...deux('Rendu', m(Number(p.montantRecu) - Number(p.montant))))
  }
  if (p.motif) lignes.push(...gauche(`Motif : ${p.motif}`))
  lignes.push(trait())

  // Situation AU MOMENT du paiement (pas celle d'aujourd'hui)
  let paye = 0
  for (const x of c.paiements) {
    if (x.statut !== 'CONFIRME') continue
    paye += Number(x.montant) * (x.type === 'REMBOURSEMENT' ? -1 : 1)
    if (x.id === p.id) break
  }
  lignes.push(...deux('Total commande', m(c.montantTotal)))
  lignes.push(...deux('Total payé', m(paye)))
  lignes.push(...deux('RESTE', m(Number(c.montantTotal) - paye), { gras: true }))
  lignes.push(...centre(`Encaissé par ${p.recuPar.matricule}${reimpression(d)}`))
  lignes.push(...centre('MERCI DE VOTRE CONFIANCE !'))
  return lignes
}

// ---------------------------------------------------------------------------
// Reçu de retrait
// ---------------------------------------------------------------------------
export function lignesRecuRetrait(d, retraitId, L = 48) {
  const c = d.commande
  const r = c.retraits.find((x) => x.id === retraitId)
  if (!r) throw new Error('Retrait introuvable')
  const { trait, centre, gauche, deux } = outils(L)
  const nonRetires = c.vetements.filter((v) => !['DELIVERED', 'CANCELLED'].includes(v.statut)).length
  const lignes = [...entete(c, L, false), trait()]
  lignes.push(...centre('REÇU DE RETRAIT', { gras: true }))
  lignes.push(...duplicata(d, L))
  lignes.push(...centre(`N° R${numeroRecu(r.id)} - ${dateHeure(r.remisLe)}`))
  lignes.push(trait())
  lignes.push(...gauche(`COMMANDE : ${c.numero}`, { gras: true }))
  lignes.push(...gauche(`Client : ${nomAbrege(c.client.nomComplet)} (${c.client.telephoneMasque})`))
  lignes.push(...gauche(`Remis à : ${r.retireePar || nomAbrege(c.client.nomComplet)}`))
  lignes.push(trait())
  lignes.push(...gauche(`${r.vetements.length} pièce(s) remise(s) :`, { gras: true }))
  for (const v of r.vetements) lignes.push(...deux(v.code, v.libelle.split(' — ')[0]))
  if (nonRetires) lignes.push(...gauche(`Restent au pressing : ${nonRetires} pièce(s)`))
  lignes.push(trait())
  lignes.push(...deux('Total commande', m(c.montantTotal)))
  if (r.paiement) lignes.push(...deux('Payé au retrait', m(r.paiement.montant)))
  lignes.push(...deux('RESTE DÛ', m(r.soldeRestant), { gras: true }))
  if (Number(r.soldeRestant) > 0) lignes.push(...gauche(`Crédit autorisé : ${r.motifCredit ?? ''}`))
  lignes.push({ vide: true }, texte('Signature du client :'), { vide: true }, { vide: true }, { vide: true }, trait('_'))
  lignes.push(...centre(`Remis par ${r.remisPar.matricule}${reimpression(d)}`))
  lignes.push(...centre('MERCI DE VOTRE CONFIANCE !'))
  return lignes
}

/** Lignes du document demandé (type de l'API d'impression). */
export function lignesDocument(type, d, reference, L) {
  if (type === 'TICKET_DEPOT') return lignesTicketDepot(d, L)
  if (type === 'RECU_PAIEMENT') return lignesRecuPaiement(d, reference, L)
  if (type === 'RECU_RETRAIT') return lignesRecuRetrait(d, reference, L)
  throw new Error(`Document non pris en charge par l'imprimante de tickets : ${type}`)
}

// ---------------------------------------------------------------------------
// Ticket de test (réglage de l'imprimante)
// ---------------------------------------------------------------------------
export const COMMANDE_EXEMPLE = {
  impression: { duplicata: false, numeroCopie: 1, creeLe: new Date().toISOString() },
  commande: {
    numero: 'TEST-0001',
    priorite: 'NORMAL',
    deposeLe: new Date().toISOString(),
    retraitPrevuLe: new Date(Date.now() + 3 * 86400000).toISOString(),
    montantTotal: 9000, montantPaye: 5000, montantRemise: 0, solde: 4000,
    jeton: 'exemple',
    pressing: { nom: 'Mon pressing', telephone: '+225 07 00 00 00 00', enteteTicket: null, piedTicket: null },
    agence: { nom: 'Agence principale', telephone: null, adresse: 'Cocody Angré' },
    client: { nomComplet: 'Client Exemple', telephoneMasque: '07 ** ** ** 00' },
    creePar: { matricule: 'TEST' },
    supplements: [],
    vetements: [
      { statut: 'RECEIVED', libelle: 'Chemise — Lavage + repassage', prixUnitaire: 1000, montantLigne: 1000 },
      { statut: 'RECEIVED', libelle: 'Costume — Nettoyage à sec', prixUnitaire: 3000, montantLigne: 3000 },
      { statut: 'RECEIVED', libelle: 'Couette — Lavage + repassage', prixUnitaire: 5000, montantLigne: 5000 },
    ],
    paiements: [{ statut: 'CONFIRME', moyen: 'ESPECES' }],
  },
}

/** Ticket de test : bandeau, règle de largeur, accents, puis un ticket de dépôt fictif. */
export function lignesTicketTest(L = 48, poste = '') {
  const regle = '1234567890'.repeat(Math.ceil(L / 10)).slice(0, L)
  return [
    texte('*** TICKET DE TEST ***', { align: 'c', gras: true }),
    texte(poste ? `Poste ${poste}` : '', { align: 'c' }),
    texte(regle),
    texte('Accents : é è ê à ç ô û ù É È À Ç'),
    { vide: true },
    ...lignesTicketDepot(COMMANDE_EXEMPLE, L),
  ]
}

// ---------------------------------------------------------------------------
// Aperçu à l'écran
// ---------------------------------------------------------------------------
const echapper = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

export function versHtml(lignes) {
  return lignes
    .map((l) => {
      if (l.vide) return '<div class="l">&nbsp;</div>'
      if (l.qr) return '<div class="l a-c qr">[ QR Code ]</div>'
      if (l.coupe) return '<div class="l coupe"></div>'
      const classes = ['l', `a-${l.align ?? 'g'}`, l.gras && 'gras', l.grand && 'grand'].filter(Boolean).join(' ')
      return `<div class="${classes}">${echapper(l.texte) || '&nbsp;'}</div>`
    })
    .join('')
}
