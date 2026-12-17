<!--
  =============================================================================
  E12 — FICHE CLIENT : coordonnées, commandes précédentes, reste dû, réclamations,
  points de fidélité (solde, historique, correction par le gérant)
  =============================================================================
-->
<script setup>
import { computed, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { apiClients, apiFidelite } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer, demanderTexte } from '@/utils/alertes'
import {
  couleurReclamation, couleurStatut, date, dateHeure, libelleStatut, montant, STATUTS_RECLAMATION, telephone, TYPES_RECLAMATION,
} from '@/utils/format'
import Icone from '@/components/Icone.vue'
import ModaleClient from '@/components/ModaleClient.vue'

const store = useStore()
const route = useRoute()
const router = useRouter()
const peutGerer = computed(() => store.getters['auth/aLaPermission']('clients.gerer'))
const peutVoirCommandes = computed(() => store.getters['auth/aLaPermission']('commandes.voir'))

const peutGererFidelite = computed(() => store.getters['auth/aLaPermission']('promotions.gerer'))

const client = ref(null)
const erreur = ref('')
const modale = ref(false)
/** Points de fidélité : solde et historique (null si programme non disponible) */
const points = ref(null)
const fideliteDisponible = ref(false)

async function charger() {
  try {
    client.value = await apiClients.fiche(route.params.id)
  } catch (e) {
    erreur.value = messageErreur(e)
    return
  }
  try {
    const [regles, historique] = await Promise.all([
      apiFidelite.regles().catch(() => null),
      apiFidelite.pointsClient(route.params.id),
    ])
    fideliteDisponible.value = !!regles?.disponible
    points.value = historique
  } catch {
    points.value = null
  }
}

const TYPES_MOUVEMENT = {
  GAIN: 'Gagnés', UTILISATION: 'Utilisés', RESTITUTION: 'Rendus (annulation)', RETRAIT: 'Retirés (remboursement)', AJUSTEMENT: 'Correction',
}

async function corrigerPoints() {
  const saisie = await demanderTexte('Corriger les points', { placeholder: 'Nombre de points : 20 pour ajouter, -20 pour retirer', bouton: 'Suivant' })
  if (!saisie) return
  const nombre = Number(String(saisie).replace(/\s/g, ''))
  if (!Number.isInteger(nombre) || nombre === 0) {
    store.dispatch('notifications/erreur', 'Indiquez un nombre entier de points, différent de 0')
    return
  }
  const motif = await demanderTexte(`${nombre > 0 ? 'Ajouter' : 'Retirer'} ${Math.abs(nombre)} points : motif`, { placeholder: 'Geste commercial, erreur de saisie…', bouton: 'Enregistrer' })
  if (!motif) return
  try {
    const { data, message } = await apiFidelite.ajuster(client.value.id, nombre, motif)
    points.value = data
    store.dispatch('notifications/succes', message)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
watch(() => route.params.id, (id) => id && charger(), { immediate: true })

async function basculerArchive() {
  const archiver = !client.value.archive
  if (archiver && !(await confirmer(`Archiver la fiche de ${client.value.nomComplet} ?`, 'Elle ne sera plus proposée à la réception. Son historique est conservé.', { bouton: 'Archiver' }))) return
  try {
    const { message } = await apiClients.modifier(client.value.id, { archive: archiver })
    store.dispatch('notifications/succes', message)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

function apresModification() {
  modale.value = false
  charger()
}
</script>

<template>
  <div v-if="erreur" class="carte"><div class="erreur-formulaire">{{ erreur }}</div></div>
  <p v-else-if="!client" class="doux">Chargement…</p>
  <template v-else>
    <div class="page-entete">
      <div>
        <p class="fil"><router-link :to="{ name: 'clients' }">Clients</router-link> /</p>
        <h1>{{ client.nomComplet }} <span v-if="client.archive" class="badge">Archivé</span></h1>
        <p>{{ telephone(client.telephone) }}<template v-if="client.email"> · {{ client.email }}</template>
          · <span :class="client.accepteOffresWhatsapp ? 'badge vert' : 'doux'">{{ client.accepteOffresWhatsapp ? 'Accepte les offres WhatsApp' : 'Pas d’offres WhatsApp' }}</span></p>
      </div>
      <div v-if="peutGerer" class="actions">
        <button class="btn secondaire" type="button" @click="modale = true"><Icone nom="modifier" /> Modifier</button>
        <button class="btn secondaire" type="button" @click="basculerArchive">{{ client.archive ? 'Réactiver' : 'Archiver' }}</button>
      </div>
    </div>

    <div class="tuiles">
      <div class="carte tuile"><span class="doux">Commandes</span><strong>{{ client.commandes.length }}</strong></div>
      <div class="carte tuile"><span class="doux">Total payé</span><strong>{{ montant(client.totalDepense) }}</strong></div>
      <div class="carte tuile" :class="{ du: client.soldeDu > 0 }"><span class="doux">Reste dû</span><strong>{{ montant(client.soldeDu) }}</strong></div>
      <div class="carte tuile"><span class="doux">Réclamations</span><strong>{{ client.nbReclamations }}</strong></div>
    </div>

    <!-- Fidélité -->
    <section v-if="points && (fideliteDisponible || points.soldePoints || points.mouvements.length)" class="carte">
      <div class="entete-section">
        <h2>Points de fidélité : {{ points.soldePoints }}</h2>
        <button v-if="peutGererFidelite" class="btn secondaire petit" type="button" @click="corrigerPoints">Corriger</button>
      </div>
      <div v-if="points.mouvements.length" class="tableau-conteneur">
        <table>
          <thead><tr><th>Date</th><th>Mouvement</th><th>Commande</th><th class="d">Points</th><th class="d">Solde</th><th>Motif</th></tr></thead>
          <tbody>
            <tr v-for="m in points.mouvements" :key="m.id">
              <td>{{ dateHeure(m.creeLe) }}</td>
              <td>{{ TYPES_MOUVEMENT[m.type] || m.type }}</td>
              <td class="mono">{{ m.commande?.numero || '—' }}</td>
              <td class="d" :class="m.points > 0 ? 'plus' : 'moins'">{{ m.points > 0 ? '+' : '' }}{{ m.points }}</td>
              <td class="d">{{ m.soldeApres }}</td>
              <td class="doux">{{ m.motif || '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="vide">Aucun point pour l'instant.</p>
    </section>

    <section v-if="client.adresse || client.notes" class="carte">
      <p v-if="client.adresse"><strong>Adresse :</strong> {{ client.adresse }}</p>
      <p v-if="client.notes"><strong>Notes :</strong> {{ client.notes }}</p>
    </section>

    <section class="carte">
      <h2>Commandes</h2>
      <div v-if="client.commandes.length" class="tableau-conteneur">
        <table>
          <thead><tr><th>Commande</th><th>Dépôt</th><th>Retrait prévu</th><th>Pièces</th><th>Statut</th><th class="d">Total</th><th class="d">Reste</th></tr></thead>
          <tbody>
            <tr v-for="c in client.commandes" :key="c.id" :class="{ cliquable: peutVoirCommandes }"
                @click="peutVoirCommandes && router.push({ name: 'commande', params: { id: c.id } })">
              <td><span class="mono">{{ c.numero }}</span><br /><span class="doux">{{ c.agence.nom }}</span></td>
              <td>{{ date(c.deposeLe) }}</td>
              <td>{{ date(c.retraitPrevuLe) }}</td>
              <td>{{ c._count.vetements }}</td>
              <td><span class="badge" :class="couleurStatut(c.statut)">{{ libelleStatut(c.statut) }}</span></td>
              <td class="d">{{ montant(c.montantTotal) }}</td>
              <td class="d">{{ montant(c.solde) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="vide">Aucune commande.</p>
    </section>

    <section v-if="client.reclamations?.length" class="carte">
      <h2>Réclamations</h2>
      <div class="tableau-conteneur">
        <table>
          <thead><tr><th>Date</th><th>Commande</th><th>Type</th><th>Description</th><th>Statut</th></tr></thead>
          <tbody>
            <tr v-for="r in client.reclamations" :key="r.id" class="cliquable" @click="router.push({ name: 'reclamation', params: { id: r.id } })">
              <td>{{ date(r.creeLe) }}</td>
              <td class="mono">{{ r.commande.numero }}</td>
              <td>{{ TYPES_RECLAMATION[r.type] || r.type }}</td>
              <td>{{ r.description }}</td>
              <td><span class="badge" :class="couleurReclamation(r.statut)">{{ STATUTS_RECLAMATION[r.statut] }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <ModaleClient v-if="modale" :client="client" @fermer="modale = false" @enregistre="apresModification" />
  </template>
</template>

<style scoped>
.fil { margin: 0 0 0.2rem !important; font-size: 0.88rem; }
.fil a { color: var(--texte-doux); }
.actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.tuiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1rem; }
.tuile { display: flex; flex-direction: column; gap: 0.25rem; }
.carte.tuile + .carte.tuile { margin-top: 0; }
.tuile strong { font-size: 1.4rem; }
.tuile.du strong { color: var(--alerte); }
section.carte p { margin: 0.25rem 0; }
.cliquable { cursor: pointer; }
.cliquable:hover td { background: var(--primaire-clair); }
th.d, td.d { text-align: right; white-space: nowrap; }
.entete-section { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
td.plus { color: var(--succes); font-weight: 600; }
td.moins { color: var(--alerte); font-weight: 600; }
@media (max-width: 720px) { .tuiles { grid-template-columns: 1fr 1fr; } }
</style>
