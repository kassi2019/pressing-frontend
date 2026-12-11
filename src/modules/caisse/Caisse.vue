<!--
  =============================================================================
  E08 — CAISSE (cahier §5.7, maquette E08)
  =============================================================================
  - Ma caisse : ouverte depuis, fond de caisse, encaissé par moyen, espèces
    attendues ; ouverture avec un fond, accès à la clôture. Sans ouverture
    explicite, le premier encaissement ouvre la caisse avec un fond de 0.
  - Recherche d'une commande : numéro, téléphone, nom, code vêtement ou scan
    du QR du ticket. Par défaut : les commandes avec un solde dû.
  - Encaissement : total, déjà payé, solde ; montant reçu et monnaie à rendre ;
    reçu de paiement imprimable. Un double clic n'encaisse jamais deux fois.
  - Historique de mes opérations du jour (réimpression des reçus).
  =============================================================================
-->
<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { apiCaisse, apiCommandes } from '@/api'
import { messageErreur } from '@/api/http'
import {
  aujourdhui, couleurStatut, dateHeure, heure, jetonDepuisScan, LIBELLES_MOYEN, libelleStatut, montant, nouvelleCle, telephone,
} from '@/utils/format'
import FormulairePaiement from '@/components/FormulairePaiement.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const route = useRoute()
const router = useRouter()
const peut = (code) => store.getters['auth/aLaPermission'](code)
const agenceId = computed(() => store.state.auth.agenceId)
const agences = computed(() => store.getters['auth/agences'])

// --- Ma caisse ---
const sessions = ref([])
const fond = ref(0)
const agenceOuverture = ref(null)
const ouverture = ref(false)
const sessionsAffichees = computed(() => (agenceId.value ? sessions.value.filter((s) => s.agenceId === agenceId.value) : sessions.value))
const agencesSansCaisse = computed(() => agences.value.filter((a) => !sessions.value.some((s) => s.agenceId === a.id)))
const peutOuvrir = computed(() => peut('caisse.cloturer') && (agenceId.value ? !sessionsAffichees.value.length : agencesSansCaisse.value.length > 0))

async function chargerSessions() {
  try {
    sessions.value = await apiCaisse.mesSessions()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

async function ouvrirCaisse() {
  const id = agenceId.value || agenceOuverture.value || (agencesSansCaisse.value.length === 1 ? agencesSansCaisse.value[0].id : null)
  if (!id) return store.dispatch('notifications/erreur', "Choisissez l'agence de la caisse")
  ouverture.value = true
  try {
    const { message } = await apiCaisse.ouvrir(id, Number(fond.value) || 0)
    store.dispatch('notifications/succes', message)
    fond.value = 0
    await chargerSessions()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    ouverture.value = false
  }
}

// --- Recherche ---
const recherche = ref('')
const resultats = ref([])
const chargement = ref(false)
const titreListe = computed(() => (recherche.value.trim() ? 'Résultats de la recherche' : 'Commandes avec un solde dû'))

async function chercher() {
  chargement.value = true
  try {
    const texte = recherche.value.trim()
    const filtres = { agenceId: agenceId.value || undefined }
    if (texte) filtres.recherche = texte
    else filtres.statut = 'SOLDE_DU'
    resultats.value = (await apiCommandes.rechercher(filtres)).elements
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
let attente = null
watch(recherche, () => { clearTimeout(attente); attente = setTimeout(chercher, 350) })
watch(agenceId, () => { chercher(); chargerOperations() })

/** Entrée : un QR scanné ouvre directement la commande */
async function valider() {
  const jeton = jetonDepuisScan(recherche.value.trim())
  try {
    if (jeton) {
      const r = await apiCommandes.resoudreQr(jeton)
      recherche.value = ''
      return choisir(r.commandeId)
    }
    if (resultats.value.length === 1) choisir(resultats.value[0].id)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

// --- Encaissement ---
const commande = ref(null)
const paiement = reactive({ montant: 0, moyen: 'ESPECES', reference: '', montantRecu: null })
const enCours = ref(false)
const dernier = ref(null) // { paiementId, montant, monnaie, commandeId, numero }
let cle = nouvelleCle()
const solde = computed(() => Number(commande.value?.solde || 0))

async function choisir(id) {
  dernier.value = null
  try {
    commande.value = await apiCommandes.detail(id)
    Object.assign(paiement, { montant: Number(commande.value.solde), moyen: 'ESPECES', reference: '', montantRecu: null })
    cle = nouvelleCle()
    if (String(route.query.commande) !== String(id)) router.replace({ query: { ...route.query, commande: id } })
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

const erreurPaiement = computed(() => {
  const m = Number(paiement.montant) || 0
  if (!(m > 0)) return 'Indiquez le montant'
  if (m > solde.value) return 'Le montant dépasse le reste à payer'
  if (paiement.moyen === 'ESPECES' && paiement.montantRecu && Number(paiement.montantRecu) < m) return 'Le montant reçu ne couvre pas le paiement'
  return ''
})

async function encaisser() {
  if (erreurPaiement.value || enCours.value) return
  enCours.value = true
  try {
    const donnees = {
      montant: Number(paiement.montant),
      moyen: paiement.moyen,
      reference: paiement.moyen !== 'ESPECES' ? paiement.reference.trim() || undefined : undefined,
      montantRecu: paiement.moyen === 'ESPECES' && Number(paiement.montantRecu) > 0 ? Number(paiement.montantRecu) : undefined,
    }
    const { data, message } = await apiCaisse.encaisser(commande.value.id, donnees, cle)
    cle = nouvelleCle()
    commande.value = data.commande
    dernier.value = {
      paiementId: data.paiementId,
      commandeId: data.commande.id,
      numero: data.commande.numero,
      montant: donnees.montant,
      monnaie: donnees.montantRecu ? donnees.montantRecu - donnees.montant : 0,
    }
    Object.assign(paiement, { montant: Number(data.commande.solde), reference: '', montantRecu: null })
    store.dispatch('notifications/succes', message)
    chercher()
    chargerSessions()
    chargerOperations()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
    // Le solde a pu changer (autre poste) : on relit la commande
    if (e.response?.status === 409) choisir(commande.value.id)
  } finally {
    enCours.value = false
  }
}

function imprimerRecu(commandeId, paiementId) {
  router.push({ name: 'impression', params: { id: commandeId, document: 'recu', ref: paiementId } })
}

function fermerCommande() {
  commande.value = null
  dernier.value = null
  const { commande: _, ...reste } = route.query
  router.replace({ query: reste })
}

// --- Mes opérations du jour ---
const operations = ref({ elements: [], totaux: { encaisse: 0, rembourse: 0, net: 0 } })
async function chargerOperations() {
  try {
    const jour = aujourdhui()
    operations.value = await apiCaisse.operations({ du: jour, au: jour, agenceId: agenceId.value || undefined })
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
const nomUtilisateur = (u) => (u ? [u.prenoms, u.nom].filter(Boolean).join(' ') : '—')

onMounted(async () => {
  chargerSessions()
  chercher()
  chargerOperations()
  if (route.query.commande) choisir(Number(route.query.commande))
})
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Caisse</h1>
      <p>Encaisser une avance, un solde ou un complément.</p>
    </div>
    <router-link v-if="peut('caisse.cloturer') || peut('caisse.superviser') || peut('rapports.caisse')" :to="{ name: 'caisse-sessions' }" class="btn secondaire">
      <Icone nom="rapport" /> Sessions de caisse
    </router-link>
  </div>

  <!-- Ma caisse -->
  <section class="ma-caisse">
    <article v-for="s in sessionsAffichees" :key="s.id" class="carte session">
      <div class="session-titre">
        <span class="badge vert">Ouverte</span>
        <strong>Ma caisse · {{ s.agence.nom }}</strong>
        <span class="doux">depuis {{ dateHeure(s.ouverteLe) }}</span>
      </div>
      <dl class="chiffres">
        <div><dt>Fond de caisse</dt><dd>{{ montant(s.fondDeCaisse) }}</dd></div>
        <div v-for="(l, code) in s.totaux.parMoyen" :key="code" v-show="l.nombre || code === 'ESPECES'">
          <dt>{{ LIBELLES_MOYEN[code] || code }}</dt><dd>{{ montant(l.net) }}</dd>
        </div>
        <div class="fort"><dt>Espèces attendues</dt><dd>{{ montant(s.totaux.especesAttendues) }}</dd></div>
      </dl>
      <router-link v-if="peut('caisse.cloturer')" :to="{ name: 'caisse-session', params: { id: s.id } }" class="btn secondaire">
        Clôturer ma caisse
      </router-link>
    </article>

    <article v-if="peutOuvrir" class="carte session fermee">
      <div class="session-titre">
        <span class="badge">Fermée</span>
        <strong>Ma caisse{{ agenceId ? ` · ${store.getters['auth/agenceCourante']?.nom}` : '' }}</strong>
      </div>
      <form class="ouvrir" @submit.prevent="ouvrirCaisse">
        <div v-if="!agenceId && agencesSansCaisse.length > 1">
          <label for="agence-caisse">Agence</label>
          <select id="agence-caisse" v-model="agenceOuverture" required>
            <option :value="null" disabled>Choisir…</option>
            <option v-for="a in agencesSansCaisse" :key="a.id" :value="a.id">{{ a.nom }}</option>
          </select>
        </div>
        <div>
          <label for="fond">Fond de caisse (espèces au départ)</label>
          <input id="fond" v-model.number="fond" type="number" min="0" step="500" inputmode="numeric" />
        </div>
        <button class="btn" type="submit" :disabled="ouverture">Ouvrir ma caisse</button>
      </form>
      <p class="doux">Sans ouverture, le premier encaissement ouvre la caisse avec un fond de 0 F.</p>
    </article>
  </section>

  <div class="grille-caisse">
    <!-- Recherche -->
    <section class="carte">
      <label for="recherche-caisse">Rechercher une commande</label>
      <input id="recherche-caisse" v-model="recherche" type="search" autocomplete="off"
             placeholder="N° de commande, téléphone, nom, code vêtement ou scan du ticket" @keydown.enter.prevent="valider" />
      <h2 class="titre-liste">{{ titreListe }}</h2>
      <p v-if="chargement && !resultats.length" class="doux">Recherche…</p>
      <p v-else-if="!resultats.length" class="vide">{{ recherche.trim() ? 'Aucune commande trouvée.' : 'Aucun solde dû. 👍' }}</p>
      <ul v-else class="liste-commandes">
        <li v-for="r in resultats" :key="r.id">
          <button type="button" :class="{ choisie: commande?.id === r.id }" @click="choisir(r.id)">
            <span class="ligne1">
              <strong class="mono">{{ r.numero }}</strong>
              <span class="badge" :class="couleurStatut(r.statut)">{{ libelleStatut(r.statut) }}</span>
            </span>
            <span>{{ r.client.nomComplet }} <span class="doux">· {{ telephone(r.client.telephone) }}</span></span>
            <span class="ligne3">
              <span class="doux">Total {{ montant(r.montantTotal) }}</span>
              <strong :class="Number(r.solde) > 0 ? 'du' : 'regle'">{{ Number(r.solde) > 0 ? `Reste ${montant(r.solde)}` : 'Réglée' }}</strong>
            </span>
          </button>
        </li>
      </ul>
    </section>

    <!-- Encaissement -->
    <section class="carte encaissement" :class="{ active: !!commande }" aria-live="polite">
      <template v-if="!commande">
        <div class="vide">
          <Icone nom="caisse" class="grande-icone" />
          <p>Choisissez une commande dans la liste,<br />ou scannez le QR du ticket.</p>
        </div>
      </template>
      <template v-else>
        <div class="entete-commande">
          <div>
            <router-link :to="{ name: 'commande', params: { id: commande.id } }" class="mono">{{ commande.numero }}</router-link>
            <p class="doux">{{ commande.client.nomComplet }} · {{ commande.agence.nom }}</p>
          </div>
          <button class="btn-icone" type="button" title="Fermer" @click="fermerCommande"><Icone nom="fermer" /></button>
        </div>
        <dl class="montants">
          <div><dt>Total</dt><dd>{{ montant(commande.montantTotal) }}</dd></div>
          <div><dt>Déjà payé</dt><dd>{{ montant(commande.montantPaye) }}</dd></div>
          <div class="reste" :class="{ regle: solde <= 0 }"><dt>Reste à payer</dt><dd>{{ montant(solde) }}</dd></div>
        </dl>

        <div v-if="dernier" class="succes-paiement" role="status">
          <p><Icone nom="coche" /> <strong>{{ montant(dernier.montant) }}</strong> encaissés<template v-if="dernier.monnaie > 0"> · monnaie à rendre <strong>{{ montant(dernier.monnaie) }}</strong></template></p>
          <button class="btn secondaire petit" type="button" @click="imprimerRecu(dernier.commandeId, dernier.paiementId)"><Icone nom="ticket" /> Imprimer le reçu</button>
        </div>

        <p v-if="commande.statut === 'CANCELLED'" class="erreur-formulaire">Commande annulée : aucun encaissement possible.</p>
        <p v-else-if="solde <= 0" class="regle-complet"><Icone nom="coche" /> Commande entièrement payée.</p>
        <form v-else @submit.prevent="encaisser">
          <FormulairePaiement v-model="paiement" :solde="solde" prefixe="caisse" />
          <button class="btn bloc grand" type="submit" :disabled="!!erreurPaiement || enCours">
            <Icone nom="argent" /> {{ enCours ? 'Encaissement…' : `Encaisser ${montant(paiement.montant)}` }}
          </button>
          <p v-if="erreurPaiement && Number(paiement.montant) > 0" class="aide-erreur">{{ erreurPaiement }}</p>
        </form>
      </template>
    </section>
  </div>

  <!-- Opérations du jour -->
  <section class="carte">
    <div class="titre-operations">
      <h2>{{ peut('caisse.superviser') ? "Opérations du jour" : 'Mes opérations du jour' }}</h2>
      <span class="doux">Encaissé {{ montant(operations.totaux.encaisse) }}<template v-if="operations.totaux.rembourse"> · remboursé {{ montant(operations.totaux.rembourse) }}</template> · net <strong>{{ montant(operations.totaux.net) }}</strong></span>
    </div>
    <p v-if="!operations.elements.length" class="vide">Aucune opération aujourd'hui.</p>
    <div v-else class="tableau-conteneur">
      <table>
        <thead><tr><th>Heure</th><th>Commande</th><th>Client</th><th>Moyen</th><th v-if="peut('caisse.superviser')">Par</th><th class="d">Montant</th><th></th></tr></thead>
        <tbody>
          <tr v-for="o in operations.elements" :key="o.id">
            <td>{{ heure(o.payeLe) }}</td>
            <td><router-link :to="{ name: 'commande', params: { id: o.commande.id } }" class="mono">{{ o.commande.numero }}</router-link></td>
            <td>{{ o.commande.client.nomComplet }}</td>
            <td>{{ LIBELLES_MOYEN[o.moyen] || o.moyen }}<span v-if="o.reference" class="doux"> · {{ o.reference }}</span></td>
            <td v-if="peut('caisse.superviser')">{{ nomUtilisateur(o.recuPar) }}</td>
            <td class="d" :class="{ rembourse: o.type === 'REMBOURSEMENT' }">
              {{ o.type === 'REMBOURSEMENT' ? '− ' : '' }}{{ montant(o.montant) }}
              <span v-if="o.type === 'REMBOURSEMENT'" class="doux" :title="o.motif"><br />remboursement</span>
            </td>
            <td class="actions">
              <button v-if="o.type === 'PAIEMENT'" class="btn-icone" type="button" title="Imprimer le reçu" @click="imprimerRecu(o.commande.id, o.id)"><Icone nom="ticket" /></button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.ma-caisse { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1rem; margin-bottom: 1rem; }
.ma-caisse .carte + .carte { margin-top: 0; }
.session { display: flex; flex-direction: column; gap: 0.75rem; border-left: 4px solid var(--succes); }
.session.fermee { border-left-color: var(--bordure); }
.session-titre { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.chiffres { display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; margin: 0; }
.chiffres div { display: flex; flex-direction: column; }
.chiffres dt { font-size: 0.8rem; color: var(--texte-doux); }
.chiffres dd { margin: 0; font-weight: 600; }
.chiffres .fort dd { color: var(--primaire); font-size: 1.1rem; }
.session .btn { align-self: flex-start; }
.ouvrir { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: flex-end; }
.ouvrir > div { flex: 1; min-width: 160px; }
.session p { margin: 0; }

.grille-caisse { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem; align-items: start; margin-bottom: 1rem; }
.grille-caisse .carte + .carte { margin-top: 0; }
.titre-liste { font-size: 0.95rem !important; margin: 1rem 0 0.5rem !important; color: var(--texte-doux); }
.liste-commandes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; max-height: 520px; overflow-y: auto; }
.liste-commandes button {
  width: 100%; display: flex; flex-direction: column; gap: 0.2rem; text-align: left; padding: 0.65rem 0.8rem;
  border: 1px solid var(--bordure); border-radius: var(--rayon); background: var(--surface); font: inherit; color: inherit; cursor: pointer;
}
.liste-commandes button:hover { border-color: var(--primaire); }
.liste-commandes button.choisie { border-color: var(--primaire); background: var(--primaire-clair); }
.ligne1, .ligne3 { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
.du { color: var(--alerte); }
.regle { color: var(--succes); }

.encaissement { position: sticky; top: 1rem; }
.encaissement .vide { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; }
.grande-icone { width: 48px; height: 48px; color: var(--primaire); }
.entete-commande { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; }
.entete-commande .mono { font-size: 1.1rem; }
.entete-commande p { margin: 0.2rem 0 0; }
.montants { margin: 0.75rem 0 1rem; }
.montants div { display: flex; justify-content: space-between; padding: 0.25rem 0; }
.montants dt, .montants dd { margin: 0; }
.montants .reste { font-weight: 700; font-size: 1.15rem; color: var(--alerte); background: var(--alerte-clair); border-radius: var(--rayon); padding: 0.55rem 0.75rem; margin-top: 0.3rem; }
.montants .reste.regle { color: var(--succes); background: var(--succes-clair); }
.succes-paiement { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; padding: 0.65rem 0.8rem; margin-bottom: 1rem; border-radius: var(--rayon); background: var(--succes-clair); color: var(--succes); }
.succes-paiement p { margin: 0; display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; }
.regle-complet { display: flex; align-items: center; gap: 0.4rem; color: var(--succes); font-weight: 600; }
.btn.grand { min-height: 52px; font-size: 1.05rem; }
.aide-erreur { color: var(--danger); font-size: 0.88rem; margin: 0.4rem 0 0; }

.titre-operations { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.5rem; margin-bottom: 0.75rem; }
.titre-operations h2 { margin: 0 !important; }
th.d, td.d { text-align: right; white-space: nowrap; }
td.rembourse { color: var(--danger); }
@media (max-width: 900px) {
  .grille-caisse { grid-template-columns: 1fr; }
  .encaissement { position: static; }
  .encaissement.active { order: -1; }
}
</style>
