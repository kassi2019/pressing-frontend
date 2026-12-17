<!--
  =============================================================================
  E04 — DÉTAIL D'UNE COMMANDE
  =============================================================================
  Numéro et QR Code global, client et agence, vêtements (QR, statut, prix),
  montants et paiements, chronologie des étapes.
  Actions : imprimer le ticket (ou un duplicata), les étiquettes, encaisser
  (caisse), remettre les vêtements (retrait), rembourser avec motif, annuler,
  reçus de paiement et de retrait, réclamation (une seule active à la fois).
  =============================================================================
-->
<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { apiCaisse, apiCommandes } from '@/api'
import { messageErreur } from '@/api/http'
import { demanderTexte } from '@/utils/alertes'
import {
  couleurReclamation, couleurStatut, date, dateHeure, LIBELLES_MOYEN, libelleStatut, montant, nouvelleCle, STATUTS_RECLAMATION, telephone,
  TYPES_RECLAMATION,
} from '@/utils/format'
import CodeQr from '@/components/CodeQr.vue'
import FenetreModale from '@/components/FenetreModale.vue'
import Icone from '@/components/Icone.vue'
import ModaleNouvelleReclamation from '@/modules/reclamations/ModaleNouvelleReclamation.vue'

const store = useStore()
const route = useRoute()
const router = useRouter()
const peut = (code) => store.getters['auth/aLaPermission'](code)
/** Circuit simple : remise dès le dépôt, encaissement au retrait, pas de réclamations */
const simple = computed(() => store.getters['auth/circuitSimple'])

const commande = ref(null)
const erreur = ref('')
const qrAgrandi = ref(null) // vêtement dont le QR est affiché en grand

async function charger() {
  erreur.value = ''
  try {
    commande.value = await apiCommandes.detail(route.params.id)
  } catch (e) {
    erreur.value = messageErreur(e)
  }
}
watch(() => route.params.id, (id) => id && charger(), { immediate: true })

const c = computed(() => commande.value)
const ticketImprime = computed(() => (c.value?.impressions?.TICKET_DEPOT || 0) > 0)
const peutImprimerTicket = computed(() => !ticketImprime.value || peut('impression.reimprimer'))
const annulable = computed(() => c.value && c.value.statut !== 'CANCELLED' && peut('commandes.annuler')
  && c.value.vetements.every((v) => v.statut === 'RECEIVED'))
const enRetard = computed(() => c.value?.retraitPrevuLe && new Date(c.value.retraitPrevuLe) < new Date() && ['RECEIVED', 'IN_PROGRESS'].includes(c.value.statut))
const nomUtilisateur = (u) => (u ? [u.prenoms, u.nom].filter(Boolean).join(' ') : '—')

function imprimer(document, ref) {
  router.push({ name: 'impression', params: { id: c.value.id, document, ref } })
}

// --- Caisse et retrait ---
const actif = computed(() => c.value && c.value.statut !== 'CANCELLED')
const peutEncaisser = computed(() => !simple.value && actif.value && Number(c.value.solde) > 0 && peut('caisse.encaisser'))
const nbPrets = computed(() => c.value?.vetements.filter((v) => (simple.value ? !['DELIVERED', 'CANCELLED'].includes(v.statut) : v.statut === 'READY')).length || 0)
const peutRetirer = computed(() => actif.value && nbPrets.value > 0 && peut('retraits.confirmer'))
const peutRembourser = computed(() => actif.value && c.value.statut !== 'DELIVERED' && Number(c.value.montantPaye) > 0 && peut('caisse.rembourser'))

const remboursement = reactive({ ouvert: false, montant: 0, moyen: 'ESPECES', motif: '', enCours: false })
let cleRemboursement = nouvelleCle()
function ouvrirRemboursement() {
  Object.assign(remboursement, { ouvert: true, montant: Number(c.value.montantPaye), moyen: 'ESPECES', motif: '' })
  cleRemboursement = nouvelleCle()
}
async function rembourser() {
  if (!(remboursement.montant > 0) || !remboursement.motif.trim() || remboursement.enCours) return
  remboursement.enCours = true
  try {
    const { data, message } = await apiCaisse.rembourser(
      c.value.id, { montant: Number(remboursement.montant), moyen: remboursement.moyen, motif: remboursement.motif.trim() }, cleRemboursement,
    )
    commande.value = data.commande
    remboursement.ouvert = false
    store.dispatch('notifications/succes', message)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    remboursement.enCours = false
  }
}

// --- Réclamation (§4.5) : une seule active par commande ---
const nouvelleReclamation = ref(false)
const reclamationActive = computed(() => c.value?.reclamations?.find((r) => ['OUVERTE', 'EN_COURS'].includes(r.statut)))
function ouvrirReclamation() {
  if (reclamationActive.value) router.push({ name: 'reclamation', params: { id: reclamationActive.value.id } })
  else nouvelleReclamation.value = true
}
function apresReclamation(r) {
  nouvelleReclamation.value = false
  router.push({ name: 'reclamation', params: { id: r.id } })
}

async function annuler() {
  const motif = await demanderTexte(`Annuler la commande ${c.value.numero} ?`, {
    placeholder: "Motif de l'annulation (obligatoire)", bouton: 'Annuler la commande',
  })
  if (!motif) return
  try {
    const { data, message } = await apiCommandes.annuler(c.value.id, motif)
    commande.value = data
    store.dispatch('notifications/succes', message)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
</script>

<template>
  <div v-if="erreur" class="carte">
    <div class="erreur-formulaire">{{ erreur }}</div>
    <router-link :to="{ name: 'commandes' }" class="btn secondaire">Retour aux commandes</router-link>
  </div>
  <p v-else-if="!c" class="doux">Chargement…</p>

  <template v-else>
    <div class="page-entete">
      <div>
        <p class="fil"><router-link :to="{ name: 'commandes' }">Commandes</router-link> /</p>
        <h1 class="mono">{{ c.numero }}</h1>
        <div class="badges">
          <span class="badge" :class="couleurStatut(c.statut)">{{ libelleStatut(c.statut) }}</span>
          <span v-if="c.priorite === 'EXPRESS'" class="badge orange">Express</span>
          <span v-if="enRetard" class="badge rouge">En retard</span>
        </div>
      </div>
      <div class="actions-entete">
        <button v-if="peutImprimerTicket" class="btn" type="button" @click="imprimer('ticket')">
          <Icone nom="ticket" /> {{ ticketImprime ? 'Duplicata du ticket' : 'Imprimer le ticket' }}
        </button>
        <router-link v-if="peutEncaisser" :to="{ name: 'caisse', query: { commande: c.id } }" class="btn"><Icone nom="caisse" /> Encaisser</router-link>
        <router-link v-if="peutRetirer" :to="{ name: 'retrait', params: { id: c.id } }" class="btn succes"><Icone nom="retrait" /> Remettre ({{ nbPrets }})</router-link>
        <button v-if="!simple && (peut('reclamations.gerer') || (reclamationActive && peut('reclamations.voir')))" class="btn secondaire" type="button" @click="ouvrirReclamation">
          <Icone nom="alerte" /> {{ reclamationActive ? 'Réclamation en cours' : 'Réclamation' }}
        </button>
        <button v-if="annulable" class="btn secondaire" type="button" @click="annuler">Annuler la commande</button>
      </div>
    </div>

    <div v-if="c.statut === 'CANCELLED'" class="bandeau-annule">
      Commande annulée le {{ dateHeure(c.annuleeLe) }} · motif : {{ c.motifAnnulation }}
    </div>

    <div class="grille-detail">
      <!-- Informations -->
      <section class="carte infos">
        <div class="qr-commande">
          <CodeQr :jeton="c.jeton" :taille="132" libelle="QR Code de la commande" />
          <span class="doux">QR de la commande</span>
        </div>
        <dl>
          <div><dt>Client</dt><dd><router-link :to="{ name: 'client', params: { id: c.client.id } }">{{ c.client.nomComplet }}</router-link><br /><span class="doux">{{ telephone(c.client.telephone) }}</span></dd></div>
          <div><dt>Agence</dt><dd>{{ c.agence.nom }}</dd></div>
          <div><dt>Dépôt</dt><dd>{{ dateHeure(c.deposeLe) }}<br /><span class="doux">par {{ nomUtilisateur(c.creePar) }} ({{ c.creePar.matricule }})</span></dd></div>
          <div><dt>Retrait prévu</dt><dd :class="{ retard: enRetard }">{{ date(c.retraitPrevuLe) }}</dd></div>
          <div v-if="c.observations"><dt>Observations</dt><dd>{{ c.observations }}</dd></div>
        </dl>
      </section>

      <!-- Montants -->
      <section class="carte">
        <h2>Montants</h2>
        <dl class="montants">
          <div><dt>Vêtements</dt><dd>{{ montant(c.sousTotal) }}</dd></div>
          <div v-for="s in c.supplements" :key="s.id" class="doux"><dt>{{ s.libelle }}</dt><dd>+ {{ montant(s.montant) }}</dd></div>
          <div v-if="Number(c.montantRemise) > 0" class="doux"><dt>Remise <small>({{ c.motifRemise }})</small></dt><dd>− {{ montant(c.montantRemise) }}</dd></div>
          <div v-if="Number(c.montantPromotion) > 0" class="doux"><dt>Promotion <small>({{ c.promotion?.nom }})</small></dt><dd>− {{ montant(c.montantPromotion) }}</dd></div>
          <div v-if="Number(c.montantPoints) > 0" class="doux"><dt>{{ c.pointsUtilises }} points de fidélité</dt><dd>− {{ montant(c.montantPoints) }}</dd></div>
          <div class="total"><dt>Total</dt><dd>{{ montant(c.montantTotal) }}</dd></div>
          <div><dt>Payé</dt><dd>{{ montant(c.montantPaye) }}</dd></div>
          <div class="reste" :class="{ solde: Number(c.solde) <= 0 }"><dt>Reste à payer</dt><dd>{{ montant(c.solde) }}</dd></div>
          <div v-if="c.pointsGagnes > 0" class="doux"><dt>Points gagnés</dt><dd>+ {{ c.pointsGagnes }}</dd></div>
          <div v-if="c.clientPrevenuLe" class="doux"><dt>Client prévenu (WhatsApp)</dt><dd>{{ dateHeure(c.clientPrevenuLe) }}</dd></div>
        </dl>
        <div class="titre-paiements">
          <h3>Paiements</h3>
          <button v-if="peutRembourser" class="lien" type="button" @click="ouvrirRemboursement">Rembourser</button>
        </div>
        <ul v-if="c.paiements.length" class="paiements">
          <li v-for="p in c.paiements" :key="p.id" :class="{ annule: p.statut === 'ANNULE', rembourse: p.type === 'REMBOURSEMENT' }">
            <span>
              {{ dateHeure(p.payeLe) }} · {{ LIBELLES_MOYEN[p.moyen] || p.moyen }}<template v-if="p.reference"> ({{ p.reference }})</template>
              <span class="doux"> · {{ p.recuPar.matricule }}</span>
              <template v-if="p.type === 'REMBOURSEMENT'"><br /><span class="doux">Remboursement : {{ p.motif }}</span></template>
            </span>
            <span class="montant-paiement">
              <strong>{{ p.type === 'REMBOURSEMENT' ? '− ' : '' }}{{ montant(p.montant) }}</strong>
              <button class="btn-icone petit" type="button" title="Imprimer le reçu" @click="imprimer('recu', p.id)"><Icone nom="ticket" /></button>
            </span>
          </li>
        </ul>
        <p v-else class="doux">Aucun paiement.</p>
      </section>
    </div>

    <!-- Vêtements -->
    <section class="carte">
      <h2>Vêtements ({{ c.vetements.length }})</h2>
      <div class="tableau-conteneur">
        <table>
          <thead><tr><th>QR</th><th>Code</th><th>Article</th><th>Détails</th><th>Statut</th><th class="d">Prix</th></tr></thead>
          <tbody>
            <tr v-for="v in c.vetements" :key="v.id" :class="{ surligne: v.code === route.query.vetement }">
              <td>
                <button class="btn-qr" type="button" :title="`Agrandir le QR de ${v.code}`" :disabled="!v.jeton" @click="qrAgrandi = v">
                  <CodeQr :jeton="v.jeton" :taille="44" :libelle="`QR ${v.code}`" />
                </button>
              </td>
              <td><router-link :to="{ name: 'vetement', params: { id: v.id } }" class="mono">{{ v.code }}</router-link></td>
              <td>{{ v.libelle }}</td>
              <td class="doux">
                {{ [v.couleur, v.marque, v.taille].filter(Boolean).join(' · ') || '—' }}
                <template v-if="v.defauts"><br /><span class="defaut">Défaut : {{ v.defauts }}</span></template>
                <template v-if="v.observations"><br />{{ v.observations }}</template>
              </td>
              <td>
                <span class="badge" :class="couleurStatut(v.statut)">{{ libelleStatut(v.statut) }}</span>
                <template v-if="v.motifBlocage"><br /><span class="doux">{{ v.motifBlocage }}</span></template>
              </td>
              <td class="d">{{ montant(v.montantLigne) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Retraits -->
    <section v-if="c.retraits.length" class="carte">
      <h2>Retraits ({{ c.retraits.length }})</h2>
      <ul class="retraits">
        <li v-for="r in c.retraits" :key="r.id">
          <div>
            <strong>{{ dateHeure(r.remisLe) }}</strong> · {{ r.vetements.length }} vêtement(s) remis à {{ r.retireePar || c.client.nomComplet }}
            <span class="doux"> · par {{ nomUtilisateur(r.remisPar) }}</span>
            <p class="doux codes">{{ r.vetements.map((v) => v.code).join(', ') }}</p>
            <p v-if="Number(r.soldeRestant) > 0" class="credit">Crédit autorisé : {{ montant(r.soldeRestant) }} · {{ r.motifCredit }}</p>
          </div>
          <button class="btn secondaire petit" type="button" @click="imprimer('retrait', r.id)"><Icone nom="ticket" /> Reçu</button>
        </li>
      </ul>
    </section>

    <!-- Réclamations -->
    <section v-if="c.reclamations?.length" class="carte">
      <h2>Réclamations ({{ c.reclamations.length }})</h2>
      <ul class="retraits">
        <li v-for="r in c.reclamations" :key="r.id">
          <div>
            <strong>{{ TYPES_RECLAMATION[r.type] || r.type }}</strong>
            <span class="doux"> · {{ dateHeure(r.creeLe) }}<template v-if="r.vetement"> · {{ r.vetement.code }}</template></span>
          </div>
          <span class="actions-reclamation">
            <span class="badge" :class="couleurReclamation(r.statut)">{{ STATUTS_RECLAMATION[r.statut] }}</span>
            <router-link v-if="peut('reclamations.voir')" :to="{ name: 'reclamation', params: { id: r.id } }" class="btn secondaire petit">Ouvrir</router-link>
          </span>
        </li>
      </ul>
    </section>

    <!-- Chronologie -->
    <section class="carte">
      <h2>Chronologie</h2>
      <ol class="chronologie">
        <li v-for="e in c.evenements" :key="e.id">
          <span class="quand">{{ dateHeure(e.survenuLe) }}</span>
          <span><span class="mono">{{ e.vetement.code }}</span> :
            <template v-if="e.ancienStatut">{{ libelleStatut(e.ancienStatut) }} → </template><strong>{{ libelleStatut(e.nouveauStatut) }}</strong>
            <span class="doux"> · {{ nomUtilisateur(e.utilisateur) }}<template v-if="e.source === 'SCAN'"> (scan)</template><template v-if="e.commentaire"> · {{ e.commentaire }}</template></span>
          </span>
        </li>
      </ol>
    </section>

    <FenetreModale v-if="remboursement.ouvert" titre="Rembourser le client" @fermer="remboursement.ouvert = false">
      <form @submit.prevent="rembourser">
        <p class="doux">Déjà payé : {{ montant(c.montantPaye) }}. Le remboursement est enregistré dans votre caisse.</p>
        <div class="grille-2">
          <div class="champ">
            <label for="montant-remb">Montant</label>
            <input id="montant-remb" v-model.number="remboursement.montant" type="number" min="0" :max="Number(c.montantPaye)" step="50" required />
          </div>
          <div class="champ">
            <label for="moyen-remb">Moyen</label>
            <select id="moyen-remb" v-model="remboursement.moyen">
              <option v-for="(libelle, code) in LIBELLES_MOYEN" :key="code" :value="code">{{ libelle }}</option>
            </select>
          </div>
        </div>
        <div class="champ">
          <label for="motif-remb">Motif (obligatoire)</label>
          <input id="motif-remb" v-model="remboursement.motif" maxlength="300" required placeholder="Ex. erreur d'encaissement, annulation" />
        </div>
        <button class="btn danger bloc" type="submit"
                :disabled="remboursement.enCours || !(remboursement.montant > 0) || remboursement.montant > Number(c.montantPaye) || !remboursement.motif.trim()">
          Rembourser {{ montant(remboursement.montant) }}
        </button>
      </form>
    </FenetreModale>

    <ModaleNouvelleReclamation v-if="nouvelleReclamation" :commande="c" @fermer="nouvelleReclamation = false" @creee="apresReclamation" />

    <FenetreModale v-if="qrAgrandi" :titre="`Vêtement ${qrAgrandi.code}`" @fermer="qrAgrandi = null">
      <div class="qr-grand">
        <CodeQr :jeton="qrAgrandi.jeton" :taille="240" :libelle="`QR ${qrAgrandi.code}`" />
        <p><strong>{{ qrAgrandi.libelle }}</strong></p>
        <p class="doux">{{ libelleStatut(qrAgrandi.statut) }}</p>
      </div>
    </FenetreModale>
  </template>
</template>

<style scoped>
.fil { margin: 0 0 0.2rem !important; font-size: 0.88rem; }
.fil a { color: var(--texte-doux); }
.page-entete h1 { margin-bottom: 0.4rem; }
.actions-entete { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.bandeau-annule { background: var(--danger-clair); color: var(--danger); padding: 0.75rem 1rem; border-radius: var(--rayon); font-weight: 600; margin-bottom: 1rem; }
.grille-detail { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 1rem; margin-bottom: 1rem; }
.grille-detail .carte + .carte { margin-top: 0; }
.infos { display: flex; gap: 1.25rem; align-items: flex-start; }
.qr-commande { display: flex; flex-direction: column; align-items: center; gap: 0.3rem; font-size: 0.8rem; }
.infos dl { margin: 0; flex: 1; display: grid; gap: 0.6rem; }
.infos dl div { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 0.5rem; }
.infos dt { color: var(--texte-doux); font-size: 0.88rem; }
.infos dd { margin: 0; }
.montants { margin: 0 0 1rem; }
.montants div { display: flex; justify-content: space-between; gap: 1rem; padding: 0.2rem 0; }
.montants dt, .montants dd { margin: 0; }
.montants .total { font-weight: 700; font-size: 1.1rem; border-top: 1px solid var(--bordure); margin-top: 0.3rem; padding-top: 0.5rem; }
.montants .reste { font-weight: 700; color: var(--alerte); background: var(--alerte-clair); border-radius: var(--rayon); padding: 0.5rem 0.75rem; margin-top: 0.3rem; }
.montants .reste.solde { color: var(--succes); background: var(--succes-clair); }
h3 { font-size: 0.95rem; margin: 0 0 0.5rem; }
.titre-paiements { display: flex; justify-content: space-between; align-items: baseline; }
.lien { background: none; border: none; padding: 0; color: var(--danger); font: inherit; font-size: 0.9rem; cursor: pointer; text-decoration: underline; }
.paiements li.rembourse strong { color: var(--danger); }
.montant-paiement { display: inline-flex; align-items: center; gap: 0.2rem; white-space: nowrap; }
.btn-icone.petit { width: 32px; height: 32px; }
.retraits { list-style: none; margin: 0; padding: 0; }
.retraits li { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; padding: 0.6rem 0; border-bottom: 1px solid var(--bordure); }
.retraits li:last-child { border-bottom: none; }
.retraits p { margin: 0.2rem 0 0; }
.codes { font-family: Consolas, 'Courier New', monospace; font-size: 0.82rem; }
.credit { color: var(--alerte); font-weight: 600; font-size: 0.9rem; }
.actions-reclamation { display: inline-flex; align-items: center; gap: 0.5rem; }
.paiements { list-style: none; margin: 0; padding: 0; }
.paiements li { display: flex; justify-content: space-between; gap: 1rem; padding: 0.4rem 0; border-bottom: 1px solid var(--bordure); font-size: 0.92rem; }
.paiements li.annule { text-decoration: line-through; color: var(--texte-doux); }
/* Vêtement dont le QR vient d'être scanné */
tr.surligne td { background: var(--alerte-clair); }
.btn-qr { border: none; background: none; padding: 0; cursor: zoom-in; display: block; }
th.d, td.d { text-align: right; white-space: nowrap; }
.defaut { color: var(--danger); }
.retard { color: var(--danger); font-weight: 600; }
.chronologie { list-style: none; margin: 0; padding: 0; }
.chronologie li { display: grid; grid-template-columns: 130px minmax(0, 1fr); gap: 0.75rem; padding: 0.45rem 0; border-bottom: 1px solid var(--bordure); font-size: 0.92rem; }
.chronologie li:last-child { border-bottom: none; }
.quand { color: var(--texte-doux); }
.qr-grand { display: flex; flex-direction: column; align-items: center; text-align: center; }
.qr-grand p { margin: 0.5rem 0 0; }
@media (max-width: 960px) {
  .grille-detail { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .infos { flex-direction: column; align-items: center; }
  .infos dl { width: 100%; }
  .infos dl div { grid-template-columns: 1fr; gap: 0; }
  .chronologie li { grid-template-columns: 1fr; gap: 0; }
}
</style>
