<!--
  =============================================================================
  COMMANDES : recherche et liste (cahier §5 « recherche rapide »)
  =============================================================================
  Une seule zone de recherche : numéro de commande, code vêtement, nom ou
  téléphone du client. Un QR Code lu par une douchette (qui « tape » l'adresse
  /q/…) ouvre directement la commande.
  L'agence suit le sélecteur du bandeau (toutes mes agences par défaut).
  =============================================================================
-->
<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { apiCommandes } from '@/api'
import { messageErreur } from '@/api/http'
import { couleurStatut, date, dateHeure, jetonDepuisScan, libelleStatut, montant, telephone } from '@/utils/format'
import Icone from '@/components/Icone.vue'

const store = useStore()
const route = useRoute()
const router = useRouter()

const FILTRES_STATUT = [
  { valeur: '', libelle: 'Tous les statuts' },
  { valeur: 'EN_COURS', libelle: 'En cours (non remises)' },
  { valeur: 'EN_RETARD', libelle: 'En retard' },
  { valeur: 'SOLDE_DU', libelle: 'Avec reste à payer' },
  { valeur: 'RECEIVED', libelle: 'Réceptionnées' },
  { valeur: 'IN_PROGRESS', libelle: 'En production' },
  { valeur: 'READY', libelle: 'Prêtes' },
  { valeur: 'PARTIALLY_DELIVERED', libelle: 'Retrait partiel' },
  { valeur: 'DELIVERED', libelle: 'Remises' },
  { valeur: 'CANCELLED', libelle: 'Annulées' },
]

const filtres = reactive({
  recherche: route.query.recherche || '',
  statut: route.query.statut || '',
  du: '',
  au: '',
  page: 1,
})
const resultat = ref({ elements: [], total: 0, page: 1, taille: 25 })
const chargement = ref(false)
const agenceId = computed(() => store.state.auth.agenceId)
const nbPages = computed(() => Math.max(1, Math.ceil(resultat.value.total / resultat.value.taille)))

async function charger() {
  chargement.value = true
  try {
    const params = { ...filtres, agenceId: agenceId.value || undefined }
    Object.keys(params).forEach((k) => (params[k] === '' || params[k] === undefined) && delete params[k])
    resultat.value = await apiCommandes.rechercher(params)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
onMounted(charger)
watch(agenceId, () => { filtres.page = 1; charger() })
watch(() => [filtres.statut, filtres.du, filtres.au], () => { filtres.page = 1; charger() })

let minuterie = null
watch(() => filtres.recherche, () => {
  clearTimeout(minuterie)
  minuterie = setTimeout(() => { filtres.page = 1; charger() }, 350)
})

/** Entrée : un QR scanné ouvre directement la commande */
async function valider() {
  const jeton = jetonDepuisScan(filtres.recherche)
  if (!jeton) return charger()
  filtres.recherche = ''
  router.push({ name: 'qr', params: { jeton } })
}

function page(n) {
  filtres.page = n
  charger()
}

const enRetard = (c) => c.retraitPrevuLe && new Date(c.retraitPrevuLe) < new Date() && ['RECEIVED', 'IN_PROGRESS'].includes(c.statut)
const ouvrir = (c) => router.push({ name: 'commande', params: { id: c.id } })
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Commandes</h1>
      <p>{{ resultat.total }} commande(s){{ agenceId ? ` · ${store.getters['auth/agenceCourante']?.nom}` : '' }}</p>
    </div>
    <router-link v-if="store.getters['auth/aLaPermission']('commandes.creer')" :to="{ name: 'reception' }" class="btn">
      <Icone nom="plus" /> Nouvelle commande
    </router-link>
  </div>

  <div class="filtres">
    <input v-model="filtres.recherche" type="search" class="recherche" placeholder="N° de commande, code vêtement, client, téléphone ou scan QR"
           aria-label="Rechercher une commande" @keydown.enter.prevent="valider" />
    <select v-model="filtres.statut" aria-label="Statut">
      <option v-for="s in FILTRES_STATUT" :key="s.valeur" :value="s.valeur">{{ s.libelle }}</option>
    </select>
    <input v-model="filtres.du" type="date" aria-label="Déposées depuis le" title="Déposées depuis le" />
    <input v-model="filtres.au" type="date" aria-label="Déposées jusqu'au" title="Déposées jusqu'au" />
  </div>

  <div class="tableau-conteneur">
    <table>
      <thead>
        <tr><th>Commande</th><th>Client</th><th>Dépôt</th><th>Retrait prévu</th><th>Pièces</th><th>Statut</th><th class="d">Total</th><th class="d">Reste</th></tr>
      </thead>
      <tbody>
        <tr v-for="c in resultat.elements" :key="c.id" class="cliquable" tabindex="0" @click="ouvrir(c)" @keydown.enter="ouvrir(c)">
          <td>
            <span class="mono">{{ c.numero }}</span>
            <span v-if="c.priorite === 'EXPRESS'" class="badge orange">Express</span>
            <br /><span class="doux">{{ c.agence.nom }}</span>
          </td>
          <td>{{ c.client.nomComplet }}<br /><span class="doux">{{ telephone(c.client.telephone) }}</span></td>
          <td class="doux">{{ dateHeure(c.deposeLe) }}</td>
          <td :class="{ retard: enRetard(c) }">{{ date(c.retraitPrevuLe) }}<span v-if="enRetard(c)"> · en retard</span></td>
          <td>{{ c._count.vetements }}</td>
          <td><span class="badge" :class="couleurStatut(c.statut)">{{ libelleStatut(c.statut) }}</span></td>
          <td class="d">{{ montant(c.montantTotal) }}</td>
          <td class="d" :class="{ du: Number(c.solde) > 0 && c.statut !== 'CANCELLED' }">{{ montant(c.solde) }}</td>
        </tr>
        <tr v-if="!chargement && resultat.elements.length === 0">
          <td colspan="8" class="vide">Aucune commande ne correspond à la recherche.</td>
        </tr>
      </tbody>
    </table>
  </div>

  <nav v-if="nbPages > 1" class="pagination" aria-label="Pages">
    <button class="btn secondaire petit" :disabled="filtres.page <= 1" @click="page(filtres.page - 1)">Précédent</button>
    <span>Page {{ filtres.page }} / {{ nbPages }}</span>
    <button class="btn secondaire petit" :disabled="filtres.page >= nbPages" @click="page(filtres.page + 1)">Suivant</button>
  </nav>
</template>

<style scoped>
.filtres { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) 160px 160px; gap: 0.5rem; margin-bottom: 1rem; }
.cliquable { cursor: pointer; }
.cliquable:hover td, .cliquable:focus-visible td { background: var(--primaire-clair); }
.cliquable:focus-visible { outline: 2px solid var(--primaire); }
th.d, td.d { text-align: right; white-space: nowrap; }
.retard { color: var(--danger); font-weight: 600; }
.du { color: var(--alerte); font-weight: 700; }
.pagination { display: flex; align-items: center; justify-content: center; gap: 1rem; margin-top: 1rem; }
@media (max-width: 860px) {
  .filtres { grid-template-columns: 1fr 1fr; }
  .recherche { grid-column: 1 / -1; }
}
</style>
