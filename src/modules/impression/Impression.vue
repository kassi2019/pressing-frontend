<!--
  =============================================================================
  IMPRESSION : TICKET DE DÉPÔT, REÇUS 80 mm ET ÉTIQUETTES (cahier §5.8, §12)
  =============================================================================
  Routes /impression/:id/ticket, /impression/:id/etiquettes,
         /impression/:id/recu/:paiement, /impression/:id/retrait/:retrait
  1. la demande est enregistrée par le serveur (original ou DUPLICATA, RG-012) ;
  2. le document est mis en page puis la fenêtre d'impression s'ouvre ;
  3. on demande si le document est bien sorti : il n'est compté « imprimé »
     qu'après confirmation (§12.3). En cas d'échec, on relance sans créer de
     nouvelle vente.
  Ticket : imprimante thermique 80 mm. Étiquettes : 50 × 30 mm, une par vêtement
  (plus proposées dans l'application ; la route reste disponible).
  Ticket d'une NOUVELLE commande (?suite=reception) : une fois l'impression
  confirmée, retour direct au formulaire de nouvelle commande.
  Ticket et reçus : si l'AGENT D'IMPRESSION est installé sur le PC (Paramètres >
  Imprimante de ce poste), ils partent directement en ESC/POS, sans fenêtre
  (comme l'application de la pharmacie : rapide et net). Sinon, fenêtre
  d'impression du navigateur. Les étiquettes passent toujours par le navigateur.
  IMPRIMANTE A4 (réglage du pressing, choisi par l'administrateur) : ticket et
  reçus s'impriment sur une DEMI-FEUILLE A4 (voir components/RecuDemiA4.vue,
  utils/recuA4.js), 8 lignes d'articles au plus par reçu. Feuille neuve : reçu
  en haut, ligne de découpe, la moitié du bas est gardée pour le client suivant
  (mémorisé par agence) ; la fois suivante, on propose d'imprimer sur cette
  demi-feuille (format A5). Pas d'agent ESC/POS dans ce cas.
  =============================================================================
-->
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import QRCode from 'qrcode'
import { apiCommandes } from '@/api'
import { messageErreur } from '@/api/http'
import { date, dateHeure, LIBELLES_MOYEN, montant, urlQr } from '@/utils/format'
import { etatAgent, imprimanteEnregistree, imprimerOctets, IMPRIMANTE_NON_ENREGISTREE } from '@/utils/agentImpression'
import { versEscPos } from '@/utils/escpos'
import { colonnesPapier, lignesDocument } from '@/utils/ticketsPressing'
import Icone from '@/components/Icone.vue'
import RecuDemiA4 from '@/components/RecuDemiA4.vue'
import { decouperEnRecus, feuillesA4, lignesDepot, lignesRetrait, resteDemiFeuille } from '@/utils/recuA4'

const route = useRoute()
const router = useRouter()
const store = useStore()

const id = Number(route.params.id)
const document_ = route.params.document
const reference = route.params.ref ? Number(route.params.ref) : undefined
const TYPES = { ticket: 'TICKET_DEPOT', etiquettes: 'ETIQUETTE_VETEMENT', recu: 'RECU_PAIEMENT', retrait: 'RECU_RETRAIT' }
const TITRES = { ticket: 'Ticket de dépôt', etiquettes: 'Étiquettes des vêtements', recu: 'Reçu de paiement', retrait: 'Reçu de retrait' }
const typeDocument = TYPES[document_]
const estTicket = document_ === 'ticket'
const estEtiquettes = document_ === 'etiquettes'
const estRecu = document_ === 'recu'
const estRetrait = document_ === 'retrait'

const etat = ref('chargement') // chargement | choix-support (A4) | apercu | confirmation | termine | erreur
const erreur = ref('')
const impression = ref(null)
const commande = ref(null)
const images = ref({}) // jeton → image du QR
const enCours = ref(false)
const parAgent = ref(false) // dernier envoi fait par l'agent d'impression (pas de fenêtre)
/** Imprimante A4 : 'A4' (feuille neuve, reçu en haut) | 'A5' (demi-feuille restante) */
const support = ref('A4')

// --- Format de page (thermique 80 mm ou étiquette 50 × 30 mm) ---
const stylePage = document.createElement('style')
stylePage.textContent = estEtiquettes
  ? '@page { size: 50mm 30mm; margin: 0; }'
  : '@page { size: 80mm 200mm; margin: 0; }'
const ticket = ref(null)

/**
 * Hauteur de page = hauteur réelle du ticket. Chrome ne gère pas « size: 80mm auto » :
 * il prend alors la hauteur de papier du pilote (jusqu'à plusieurs mètres sur les
 * pilotes POS-80), que Windows transforme en une énorme image : impression très lente.
 */
function ajusterHauteurPage() {
  if (estEtiquettes || estA4.value || !ticket.value) return
  const mm = Math.ceil((ticket.value.getBoundingClientRect().height * 25.4) / 96) + 4
  stylePage.textContent = `@page { size: 80mm ${mm}mm; margin: 0; }`
}
onMounted(() => document.head.appendChild(stylePage))
onBeforeUnmount(() => {
  stylePage.remove()
  window.removeEventListener('afterprint', apresImpression)
})

async function lancer() {
  etat.value = 'chargement'
  erreur.value = ''
  try {
    // Agent d'impression sur ce PC ? (réponse immédiate s'il est absent)
    // Imprimante A4 : pas d'agent ESC/POS (thermique uniquement)
    const thermique = store.getters['auth/typeImprimante'] !== 'A4'
    const agent = estEtiquettes || !thermique ? null : await etatAgent()
    if (agent && !imprimanteEnregistree(agent.configuration)) throw new Error(IMPRIMANTE_NON_ENREGISTREE)

    const r = await apiCommandes.demanderImpression(id, typeDocument, reference)
    impression.value = r.impression
    commande.value = r.commande

    if (agent && !estA4.value) {
      parAgent.value = true
      try {
        const c = agent.configuration
        await imprimerOctets(versEscPos(lignesDocument(typeDocument, r, reference, colonnesPapier(c.largeur)), c))
      } catch (e) {
        // Rien n'est sorti : la demande est notée ÉCHEC, « Réessayer » relance
        apiCommandes.resultatImpression(r.impression.id, 'ECHEC').catch(() => {})
        throw e
      }
      etat.value = 'confirmation'
      return
    }
    parAgent.value = false
    const jetons = estTicket ? [r.commande.jeton] : estEtiquettes ? r.commande.vetements.filter((v) => v.statut !== 'CANCELLED').map((v) => v.jeton) : []
    const liste = await Promise.all(jetons.filter(Boolean).map(async (j) => [j, await QRCode.toDataURL(urlQr(j), { margin: 0, width: 300, errorCorrectionLevel: 'M' })]))
    images.value = Object.fromEntries(liste)
    if (estA4.value) {
      // Demi-feuille restante dans cette agence et reçu sur une seule moitié : on demande
      if (r.commande.agence.demiFeuilleDisponible && recusA4.value.length === 1) {
        support.value = 'A5'
        etat.value = 'choix-support'
        return
      }
      support.value = 'A4'
    }
    await imprimerNavigateur()
  } catch (e) {
    erreur.value = messageErreur(e)
    etat.value = 'erreur'
  }
}
onMounted(lancer)

/** Affiche le document puis ouvre la fenêtre d'impression du navigateur. */
async function imprimerNavigateur() {
  if (estA4.value) {
    stylePage.textContent = support.value === 'A5'
      ? '@page { size: A5 landscape; margin: 0; }'
      : '@page { size: A4 portrait; margin: 0; }'
  }
  etat.value = 'apercu'
  await nextTick()
  // Images (QR, logo) affichées avant la mesure et l'impression
  await Promise.all([...document.querySelectorAll('.ticket img, .feuille img')].map((i) => i.decode?.().catch(() => {})))
  ajusterHauteurPage()
  window.addEventListener('afterprint', apresImpression, { once: true })
  window.print()
}

/** Choix du caissier (imprimante A4, demi-feuille disponible) */
function choisirSupport(choix) {
  support.value = choix
  imprimerNavigateur().catch((e) => {
    erreur.value = messageErreur(e)
    etat.value = 'erreur'
  })
}

function apresImpression() {
  if (etat.value === 'apercu') etat.value = 'confirmation'
}

async function confirmer(sortie) {
  enCours.value = true
  try {
    // Imprimante A4 : la moitié du bas reste-t-elle libre pour le client suivant ?
    const extra = sortie && estA4.value && !parAgent.value
      ? { demiFeuilleRestante: support.value === 'A4' && resteDemiFeuille(recusA4.value.length) }
      : {}
    await apiCommandes.resultatImpression(impression.value.id, sortie ? 'IMPRIME' : 'ECHEC', extra)
    if (sortie && extra.demiFeuilleRestante) store.dispatch('notifications/info', 'Gardez la moitié du bas de la feuille : elle servira pour le prochain reçu.')
    if (!sortie) await lancer()
    else if (estTicket && route.query.suite === 'reception') {
      // Nouvelle commande : retour direct au formulaire pour le client suivant
      store.dispatch('notifications/succes', `Ticket imprimé — commande ${commande.value.numero}`)
      router.replace({ name: 'reception' })
    } else etat.value = 'termine'
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    enCours.value = false
  }
}

// --- Contenu ---
/** « Jean Kouadio » → « Jean K. » (ticket : nom abrégé, cahier §12.4) */
const nomAbrege = computed(() => {
  const mots = (commande.value?.client.nomComplet || '').trim().split(/\s+/)
  return mots.length > 1 ? `${mots[0]} ${mots.slice(1).map((m) => `${m[0].toUpperCase()}.`).join(' ')}` : mots[0]
})

/** Vêtements regroupés pour le ticket : « 3 × Chemise — Lavage + repassage » */
const lignesTicket = computed(() => {
  const groupes = new Map()
  for (const v of commande.value?.vetements || []) {
    if (v.statut === 'CANCELLED') continue
    const cle = `${v.libelle}|${v.prixUnitaire}`
    const g = groupes.get(cle) || { libelle: v.libelle, quantite: 0, montant: 0 }
    g.quantite += 1
    g.montant += Number(v.montantLigne)
    groupes.set(cle, g)
  }
  return [...groupes.values()]
})

const moyens = computed(() => [...new Set((commande.value?.paiements || []).filter((p) => p.statut === 'CONFIRME').map((p) => LIBELLES_MOYEN[p.moyen] || p.moyen))].join(', '))
const vetementsAEtiqueter = computed(() => (commande.value?.vetements || []).filter((v) => v.statut !== 'CANCELLED'))
const libelleCourt = (v) => v.typeVetement?.nom ? `${v.typeVetement.nom}${v.prestation ? ` · ${v.prestation.nom}` : ''}` : v.libelle

// --- Reçus ---
const paiement = computed(() => (estRecu ? commande.value?.paiements.find((p) => p.id === reference) : null))
const retrait = computed(() => (estRetrait ? commande.value?.retraits.find((r) => r.id === reference) : null))
const rendu = computed(() => (paiement.value?.montantRecu ? Number(paiement.value.montantRecu) - Number(paiement.value.montant) : 0))
/** Paiements jusqu'à celui du reçu inclus : le reçu montre le payé et le solde À CE MOMENT-LÀ */
const situationRecu = computed(() => {
  if (!paiement.value) return null
  let paye = 0
  for (const p of commande.value.paiements) {
    if (p.statut !== 'CONFIRME') continue
    paye += Number(p.montant) * (p.type === 'REMBOURSEMENT' ? -1 : 1)
    if (p.id === paiement.value.id) break
  }
  return { paye, reste: Number(commande.value.montantTotal) - paye }
})
const nonRetires = computed(() => (commande.value?.vetements || []).filter((v) => !['DELIVERED', 'CANCELLED'].includes(v.statut)).length)
const numeroRecu = (n) => String(n).padStart(6, '0')
const titreDocument = TITRES[document_]

// --- Imprimante A4 : reçus sur demi-feuille, 8 lignes au plus par reçu ---
const estA4 = computed(() => !estEtiquettes && commande.value?.pressing?.typeImprimante === 'A4')
const documentA4 = estTicket ? 'ticket' : estRecu ? 'recu' : 'retrait'
const recusA4 = computed(() => {
  if (!estA4.value) return []
  if (estTicket) return decouperEnRecus(lignesDepot(commande.value))
  if (estRetrait) return decouperEnRecus(lignesRetrait(retrait.value))
  return [[]]
})
/** Feuilles imprimées : A4 = deux reçus par feuille ; A5 = un seul reçu */
const feuilles = computed(() => (support.value === 'A5' ? [recusA4.value] : feuillesA4(recusA4.value)))
const numeroDansCommande = (f, i) => (support.value === 'A5' ? 1 : f * 2 + i + 1)

const allerA = (destination) => router.push(destination)
</script>

<template>
  <div class="page-impression">
    <!-- Barre d'actions (jamais imprimée) -->
    <div class="barre no-print">
      <button class="btn secondaire" type="button" @click="allerA({ name: 'commande', params: { id } })">
        <Icone nom="ticket" /> Voir la commande
      </button>
      <strong>{{ titreDocument }}</strong>
      <span v-if="impression?.duplicata" class="badge orange">Duplicata n° {{ impression.numeroCopie }}</span>
      <button v-if="etat === 'apercu' || etat === 'termine'" class="btn secondaire" type="button" :disabled="enCours" @click="lancer">Réimprimer</button>
    </div>

    <div v-if="etat === 'chargement'" class="message no-print">Préparation de l'impression…</div>
    <div v-else-if="etat === 'erreur'" class="message no-print">
      <div class="erreur-formulaire">{{ erreur }}</div>
      <div class="boutons">
        <button class="btn" type="button" @click="lancer">Réessayer</button>
        <button class="btn secondaire" type="button" @click="allerA({ name: 'imprimante-poste' })"><Icone nom="imprimante" /> Imprimante de ce poste</button>
      </div>
    </div>

    <!-- Confirmation après la fenêtre d'impression -->
    <div v-if="etat === 'confirmation'" class="carte confirmation no-print" role="dialog" aria-label="Confirmer l'impression">
      <h2>{{ estEtiquettes ? 'Les étiquettes sont-elles bien sorties ?' : estTicket ? 'Le ticket est-il bien sorti ?' : 'Le reçu est-il bien sorti ?' }}</h2>
      <p class="doux">Vérifiez l'imprimante avant de confirmer.</p>
      <div class="boutons">
        <button class="btn succes" type="button" :disabled="enCours" @click="confirmer(true)"><Icone nom="coche" /> Oui, c'est imprimé</button>
        <button class="btn secondaire" type="button" :disabled="enCours" @click="confirmer(false)">Non, relancer</button>
      </div>
    </div>

    <div v-if="etat === 'termine'" class="carte confirmation no-print">
      <h2><Icone nom="coche" /> {{ estEtiquettes ? 'Étiquettes imprimées' : estTicket ? 'Ticket imprimé' : 'Reçu imprimé' }}</h2>
      <p class="doux">Commande {{ commande.numero }}</p>
      <div class="boutons">
        <button v-if="estRecu" class="btn secondaire" type="button" @click="allerA({ name: 'caisse' })"><Icone nom="caisse" /> Retour à la caisse</button>
        <button v-else-if="estRetrait" class="btn secondaire" type="button" @click="allerA({ name: 'retraits' })"><Icone nom="retrait" /> Retrait suivant</button>
        <button v-else class="btn secondaire" type="button" @click="allerA({ name: 'reception' })"><Icone nom="plus" /> Nouvelle commande</button>
      </div>
    </div>

    <!-- Imprimante A4 : feuille neuve ou demi-feuille restante ? -->
    <div v-if="etat === 'choix-support'" class="carte confirmation choix no-print" role="dialog" aria-label="Choisir le papier">
      <h2>Sur quel papier imprimer ?</h2>
      <p class="doux">Une demi-feuille reste du reçu précédent de cette agence.</p>
      <div class="supports">
        <button class="support" :class="{ actif: support === 'A5' }" type="button" @click="choisirSupport('A5')">
          <span class="schema demi" aria-hidden="true"><span class="zone"></span></span>
          <strong>Demi-feuille restante</strong>
          <span class="doux">Mettez la demi-feuille dans le bac (format A5).</span>
        </button>
        <button class="support" :class="{ actif: support === 'A4' }" type="button" @click="choisirSupport('A4')">
          <span class="schema entiere" aria-hidden="true"><span class="zone"></span><span class="ciseaux">✂</span></span>
          <strong>Feuille A4 neuve</strong>
          <span class="doux">Reçu en haut ; gardez la moitié du bas.</span>
        </button>
      </div>
    </div>

    <!-- ===================== IMPRIMANTE A4 : reçus sur demi-feuille ===================== -->
    <div v-if="commande && estA4 && ['apercu', 'confirmation', 'termine'].includes(etat)" class="feuilles">
      <section v-for="(feuille, f) in feuilles" :key="f" class="feuille" :class="support === 'A5' ? 'a5' : 'a4'">
        <template v-for="(lignesRecu, i) in feuille" :key="i">
          <div class="demi">
            <RecuDemiA4
              :document="documentA4" :commande="commande" :impression="impression" :paiement="paiement" :retrait="retrait"
              :lignes="lignesRecu" :page="numeroDansCommande(f, i)" :pages="recusA4.length"
              :qr="images[commande.jeton] || ''" :situation="situationRecu" :non-retires="nonRetires" />
          </div>
        </template>
        <!-- Ligne de découpe entre les deux moitiés (feuille A4) -->
        <div v-if="support === 'A4'" class="decoupe" aria-hidden="true"><span>✂</span></div>
        <div v-if="support === 'A4' && feuille.length === 1" class="demi libre no-print">
          <span>Moitié libre — à garder pour le prochain client</span>
        </div>
      </section>
    </div>

    <!-- ===================== TICKET 80 mm ===================== -->
    <article v-if="commande && estTicket && !estA4 && etat !== 'chargement'" ref="ticket" class="ticket">
      <header>
        <img v-if="commande.pressing.logoUrl" :src="commande.pressing.logoUrl" alt="" class="logo" />
        <h1>{{ commande.pressing.nom }}</h1>
        <p v-if="commande.pressing.enteteTicket" class="pre">{{ commande.pressing.enteteTicket }}</p>
        <p>Agence : {{ commande.agence.nom }}</p>
        <p v-if="commande.agence.telephone || commande.pressing.telephone">Tél : {{ commande.agence.telephone || commande.pressing.telephone }}</p>
        <p v-if="commande.agence.adresse">{{ commande.agence.adresse }}</p>
      </header>
      <p v-if="impression?.duplicata" class="duplicata">*** DUPLICATA n° {{ impression.numeroCopie }} ***</p>
      <hr />
      <p class="numero">COMMANDE : {{ commande.numero }}</p>
      <p>Client : {{ nomAbrege }} ({{ commande.client.telephoneMasque }})</p>
      <p>Dépôt : {{ dateHeure(commande.deposeLe) }}</p>
      <p><strong>Retrait prévu : {{ date(commande.retraitPrevuLe) }}</strong></p>
      <p v-if="commande.priorite === 'EXPRESS'" class="express">EXPRESS</p>
      <hr />
      <table>
        <tbody>
          <tr v-for="l in lignesTicket" :key="l.libelle + l.montant">
            <td>{{ l.quantite }} × {{ l.libelle }}</td>
            <td class="d">{{ montant(l.montant) }}</td>
          </tr>
          <tr v-for="s in commande.supplements" :key="'s' + s.id">
            <td>{{ s.libelle }}</td>
            <td class="d">{{ montant(s.montant) }}</td>
          </tr>
          <tr v-if="Number(commande.montantRemise) > 0">
            <td>Remise</td>
            <td class="d">− {{ montant(commande.montantRemise) }}</td>
          </tr>
          <tr v-if="Number(commande.montantPromotion) > 0">
            <td>{{ commande.promotion?.nom || 'Promotion' }}</td>
            <td class="d">− {{ montant(commande.montantPromotion) }}</td>
          </tr>
          <tr v-if="Number(commande.montantPoints) > 0">
            <td>Points fidélité ({{ commande.pointsUtilises }})</td>
            <td class="d">− {{ montant(commande.montantPoints) }}</td>
          </tr>
        </tbody>
      </table>
      <hr />
      <table class="totaux">
        <tbody>
          <tr class="fort"><td>TOTAL</td><td class="d">{{ montant(commande.montantTotal) }}</td></tr>
          <tr><td>{{ Number(commande.solde) > 0 ? 'AVANCE' : 'PAYÉ' }}</td><td class="d">{{ montant(commande.montantPaye) }}</td></tr>
          <tr class="fort"><td>RESTE</td><td class="d">{{ montant(commande.solde) }}</td></tr>
        </tbody>
      </table>
      <p v-if="moyens">Paiement : {{ moyens }}</p>
      <p v-if="commande.pointsGagnes > 0 || commande.client?.soldePoints > 0">
        Points fidélité<template v-if="commande.pointsGagnes > 0"> : +{{ commande.pointsGagnes }}</template> · solde {{ commande.client.soldePoints }}
      </p>
      <hr />
      <p class="centre">Scanner le QR pour identifier<br />la commande auprès du pressing.</p>
      <img v-if="images[commande.jeton]" :src="images[commande.jeton]" alt="QR Code de la commande" class="qr" />
      <p class="centre">{{ vetementsAEtiqueter.length }} pièce(s)</p>
      <p class="centre pre">{{ commande.pressing.piedTicket || 'Conservez ce ticket pour le retrait. MERCI !' }}</p>
      <p class="centre petit">Reçu par {{ commande.creePar.matricule }}<template v-if="impression?.duplicata"> · réimprimé le {{ dateHeure(impression.creeLe) }}</template></p>
      <template v-if="commande.pressing.conditionsTicket?.trim()">
        <hr />
        <p class="pre conditions">{{ commande.pressing.conditionsTicket.trim() }}</p>
      </template>
    </article>

    <!-- ===================== REÇUS 80 mm (paiement, retrait) ===================== -->
    <article v-if="commande && (paiement || retrait) && !estA4 && etat !== 'chargement'" ref="ticket" class="ticket">
      <header>
        <img v-if="commande.pressing.logoUrl" :src="commande.pressing.logoUrl" alt="" class="logo" />
        <h1>{{ commande.pressing.nom }}</h1>
        <p v-if="commande.pressing.enteteTicket" class="pre">{{ commande.pressing.enteteTicket }}</p>
        <p>Agence : {{ commande.agence.nom }}</p>
        <p v-if="commande.agence.telephone || commande.pressing.telephone">Tél : {{ commande.agence.telephone || commande.pressing.telephone }}</p>
      </header>
      <hr />
      <p class="titre-recu">{{ paiement?.type === 'REMBOURSEMENT' ? 'REÇU DE REMBOURSEMENT' : paiement ? 'REÇU DE PAIEMENT' : 'REÇU DE RETRAIT' }}</p>
      <p v-if="impression?.duplicata" class="duplicata">*** DUPLICATA n° {{ impression.numeroCopie }} ***</p>
      <p class="centre">N° {{ paiement ? 'P' : 'R' }}{{ numeroRecu(paiement?.id || retrait.id) }} · {{ dateHeure(paiement?.payeLe || retrait.remisLe) }}</p>
      <hr />
      <p class="numero">COMMANDE : {{ commande.numero }}</p>
      <p>Client : {{ nomAbrege }} ({{ commande.client.telephoneMasque }})</p>

      <template v-if="paiement">
        <hr />
        <table class="totaux">
          <tbody>
            <tr class="fort"><td>{{ paiement.type === 'REMBOURSEMENT' ? 'REMBOURSÉ' : 'PAYÉ' }}</td><td class="d">{{ montant(paiement.montant) }}</td></tr>
            <tr><td>Moyen</td><td class="d">{{ LIBELLES_MOYEN[paiement.moyen] || paiement.moyen }}</td></tr>
            <tr v-if="paiement.reference"><td>Référence</td><td class="d">{{ paiement.reference }}</td></tr>
            <tr v-if="paiement.montantRecu"><td>Reçu</td><td class="d">{{ montant(paiement.montantRecu) }}</td></tr>
            <tr v-if="paiement.montantRecu"><td>Rendu</td><td class="d">{{ montant(rendu) }}</td></tr>
          </tbody>
        </table>
        <p v-if="paiement.motif">Motif : {{ paiement.motif }}</p>
        <hr />
        <table class="totaux">
          <tbody>
            <tr><td>Total commande</td><td class="d">{{ montant(commande.montantTotal) }}</td></tr>
            <tr><td>Total payé</td><td class="d">{{ montant(situationRecu.paye) }}</td></tr>
            <tr class="fort"><td>RESTE</td><td class="d">{{ montant(situationRecu.reste) }}</td></tr>
          </tbody>
        </table>
        <p class="centre petit">Encaissé par {{ paiement.recuPar.matricule }}<template v-if="impression?.duplicata"> · réimprimé le {{ dateHeure(impression.creeLe) }}</template></p>
      </template>

      <template v-else>
        <p>Remis à : {{ retrait.retireePar || nomAbrege }}</p>
        <hr />
        <p><strong>{{ retrait.vetements.length }} pièce(s) remise(s) :</strong></p>
        <table>
          <tbody>
            <tr v-for="v in retrait.vetements" :key="v.id"><td>{{ v.code }}</td><td class="d">{{ v.libelle.split(' — ')[0] }}</td></tr>
          </tbody>
        </table>
        <p v-if="nonRetires">Restent au pressing : {{ nonRetires }} pièce(s)</p>
        <hr />
        <table class="totaux">
          <tbody>
            <tr><td>Total commande</td><td class="d">{{ montant(commande.montantTotal) }}</td></tr>
            <tr v-if="retrait.paiement"><td>Payé au retrait</td><td class="d">{{ montant(retrait.paiement.montant) }}</td></tr>
            <tr class="fort"><td>RESTE DÛ</td><td class="d">{{ montant(retrait.soldeRestant) }}</td></tr>
          </tbody>
        </table>
        <p v-if="Number(retrait.soldeRestant) > 0">Crédit autorisé : {{ retrait.motifCredit }}</p>
        <p class="signature">Signature du client :</p>
        <p class="centre petit">Remis par {{ retrait.remisPar.matricule }}<template v-if="impression?.duplicata"> · réimprimé le {{ dateHeure(impression.creeLe) }}</template></p>
      </template>
      <p class="centre">MERCI DE VOTRE CONFIANCE !</p>
    </article>

    <!-- ===================== ÉTIQUETTES 50 × 30 mm ===================== -->
    <div v-if="commande && estEtiquettes && etat !== 'chargement'" class="etiquettes">
      <article v-for="(v, i) in vetementsAEtiqueter" :key="v.id" class="etiquette">
        <img v-if="images[v.jeton]" :src="images[v.jeton]" alt="" class="qr-etiquette" />
        <div class="texte">
          <strong class="code">{{ v.code }}</strong>
          <span>{{ libelleCourt(v) }}</span>
          <span v-if="v.couleur">{{ v.couleur }}</span>
          <span>{{ i + 1 }}/{{ vetementsAEtiqueter.length }} · {{ date(commande.retraitPrevuLe) }}</span>
          <span v-if="commande.priorite === 'EXPRESS'" class="express">EXPRESS</span>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.page-impression { min-height: 100vh; background: #e5e9ee; padding: 1rem; }
.barre { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; max-width: 760px; margin: 0 auto 1rem; }
.barre strong { flex: 1; }
.message { max-width: 420px; margin: 3rem auto; text-align: center; }
.confirmation { max-width: 460px; margin: 0 auto 1rem; text-align: center; }
.confirmation h2 { display: flex; align-items: center; justify-content: center; gap: 0.5rem; margin-bottom: 0.4rem; }
.boutons { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; margin-top: 1rem; }

/* Choix du papier (imprimante A4) */
.choix { max-width: 560px; }
.supports { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-top: 1rem; }
.support {
  display: flex; flex-direction: column; align-items: center; gap: 0.35rem; padding: 1rem 0.75rem; cursor: pointer;
  background: #fff; border: 1px solid var(--bordure); border-radius: var(--rayon); font: inherit; text-align: center;
}
.support:hover { border-color: var(--primaire); }
.support.actif { border-color: var(--primaire); box-shadow: 0 0 0 2px var(--primaire); }
.schema { position: relative; display: block; width: 56px; border: 1.5px solid #64748b; border-radius: 3px; background: #fff; margin-bottom: 0.3rem; }
.schema.entiere { height: 78px; }
.schema.demi { height: 39px; margin-top: 39px; }
.schema .zone { position: absolute; inset: 5px 6px auto; height: 26px; background: var(--primaire-clair, #dbeafe); border: 1px solid var(--primaire); border-radius: 2px; }
.schema.entiere::after { content: ''; position: absolute; left: -4px; right: -4px; top: 50%; border-top: 1.5px dashed #64748b; }
.schema .ciseaux { position: absolute; left: -14px; top: calc(50% - 9px); font-size: 12px; color: #64748b; }
@media (max-width: 520px) { .supports { grid-template-columns: 1fr; } }

/* Feuilles A4 / demi-feuilles A5 (aperçu à l'écran, puis impression) */
.feuilles { display: flex; flex-direction: column; align-items: center; gap: 1rem; overflow-x: auto; }
.feuille { position: relative; width: 210mm; background: #fff; box-shadow: 0 6px 24px rgb(0 0 0 / 0.15); overflow: hidden; flex: none; }
.feuille.a4 { height: 297mm; }
.feuille.a5 { height: 148mm; }
.feuille .demi { height: 148.5mm; }
.feuille.a5 .demi { height: 148mm; }
.feuille .demi.libre { display: grid; place-items: center; color: #94a3b8; font-size: 0.9rem; font-style: italic; background: repeating-linear-gradient(-45deg, #fff, #fff 8px, #f8fafc 8px, #f8fafc 16px); }
.decoupe { position: absolute; left: 0; right: 0; top: 148.5mm; border-top: 0.3mm dashed #555; height: 0; }
.decoupe span { position: absolute; left: 5mm; top: -2.6mm; font-size: 11pt; line-height: 1; background: #fff; padding: 0 1mm; color: #333; }

/* Ticket : 72 mm imprimables sur un rouleau de 80 mm */
.ticket {
  width: 72mm; margin: 0 auto; padding: 4mm 3mm; background: #fff; color: #000; box-shadow: 0 6px 24px rgb(0 0 0 / 0.15);
  font-family: 'Courier New', Consolas, monospace; font-size: 11.5px; line-height: 1.35;
}
.ticket header { text-align: center; }
.ticket h1 { font-size: 15px; margin: 0 0 1mm; text-transform: uppercase; }
.ticket p { margin: 0; }
.ticket .logo { max-width: 40mm; max-height: 18mm; margin: 0 auto 1mm; display: block; }
.ticket hr { border: none; border-top: 1px dashed #000; margin: 2mm 0; }
.ticket .numero { font-weight: 700; font-size: 12.5px; }
.ticket .duplicata { text-align: center; font-weight: 700; margin-top: 1mm; }
.ticket .express { font-weight: 700; border: 1px solid #000; display: inline-block; padding: 0 2mm; margin-top: 1mm; }
.ticket table { width: 100%; border-collapse: collapse; }
.ticket td { padding: 0.3mm 0; border: none; vertical-align: top; font-size: 11.5px; }
.ticket td.d { text-align: right; white-space: nowrap; padding-left: 2mm; }
.ticket .fort td { font-weight: 700; font-size: 13px; }
.ticket .centre { text-align: center; }
.ticket .petit { font-size: 10px; margin-top: 1mm; }
.ticket .pre { white-space: pre-line; }
.ticket .conditions { font-size: 10px; line-height: 1.3; text-align: left; }
.ticket .titre-recu { text-align: center; font-weight: 700; font-size: 13px; }
.ticket .signature { margin-top: 4mm; padding-bottom: 8mm; border-bottom: 1px solid #000; }
.ticket .qr { width: 32mm; height: 32mm; display: block; margin: 2mm auto; image-rendering: pixelated; }

/* Étiquettes 50 × 30 mm */
.etiquettes { display: flex; flex-wrap: wrap; gap: 4mm; justify-content: center; }
.etiquette {
  width: 50mm; height: 30mm; padding: 2mm; background: #fff; color: #000; display: flex; gap: 2mm; align-items: center; overflow: hidden;
  box-shadow: 0 4px 14px rgb(0 0 0 / 0.12); font-family: Arial, sans-serif; font-size: 8px; line-height: 1.25;
}
.qr-etiquette { width: 21mm; height: 21mm; flex-shrink: 0; image-rendering: pixelated; }
.etiquette .texte { display: flex; flex-direction: column; min-width: 0; }
.etiquette .texte span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.etiquette .code { font-size: 8.5px; font-family: 'Courier New', monospace; letter-spacing: -0.03em; white-space: nowrap; }
.etiquette .express { font-weight: 700; }

@media print {
  .no-print { display: none !important; }
  .page-impression { background: none; padding: 0; min-height: 0; }
  .ticket { box-shadow: none; margin: 0; }
  .feuilles { display: block; overflow: visible; }
  .feuille { box-shadow: none; margin: 0; break-after: page; page-break-after: always; }
  .feuille:last-child { break-after: auto; page-break-after: auto; }
  .etiquettes { display: block; }
  .etiquette { box-shadow: none; break-after: page; page-break-after: always; }
  .etiquette:last-child { break-after: auto; page-break-after: auto; }
}
</style>
