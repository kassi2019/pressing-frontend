<!--
  =============================================================================
  E12 — CLIENTS : recherche par téléphone ou par nom, création
  =============================================================================
-->
<script setup>
import { onMounted, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRouter } from 'vue-router'
import { apiClients } from '@/api'
import { messageErreur } from '@/api/http'
import { date, montant, telephone } from '@/utils/format'
import Icone from '@/components/Icone.vue'
import ModaleClient from '@/components/ModaleClient.vue'

const store = useStore()
const router = useRouter()
const peutGerer = store.getters['auth/aLaPermission']('clients.gerer')

const recherche = ref('')
const archives = ref(false)
const clients = ref([])
const chargement = ref(true)
const modale = ref(false)

async function charger() {
  chargement.value = true
  try {
    clients.value = await apiClients.rechercher(recherche.value.trim(), archives.value)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
onMounted(charger)
let minuterie = null
watch(recherche, () => { clearTimeout(minuterie); minuterie = setTimeout(charger, 300) })
watch(archives, charger)

const ouvrir = (c) => router.push({ name: 'client', params: { id: c.id } })
function apresCreation(client) {
  modale.value = false
  ouvrir(client)
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Clients</h1>
      <p>{{ recherche.trim() ? `${clients.length} résultat(s)` : 'Derniers clients enregistrés' }}</p>
    </div>
    <button v-if="peutGerer" class="btn" type="button" @click="modale = true"><Icone nom="plus" /> Nouveau client</button>
  </div>

  <div class="filtres">
    <input v-model="recherche" type="search" inputmode="search" placeholder="Téléphone ou nom" aria-label="Rechercher un client" />
    <label class="case"><input v-model="archives" type="checkbox" /> Inclure les fiches archivées</label>
  </div>

  <div class="tableau-conteneur">
    <table>
      <thead><tr><th>Client</th><th>Téléphone</th><th>Commandes</th><th class="d">Reste dû</th><th>Client depuis</th></tr></thead>
      <tbody>
        <tr v-for="c in clients" :key="c.id" class="cliquable" :class="{ inactif: c.archive }" tabindex="0" @click="ouvrir(c)" @keydown.enter="ouvrir(c)">
          <td><strong>{{ c.nomComplet }}</strong> <span v-if="c.archive" class="badge">Archivé</span><br /><span v-if="c.adresse" class="doux">{{ c.adresse }}</span></td>
          <td>{{ telephone(c.telephone) }}</td>
          <td>{{ c.nbCommandes }}</td>
          <td class="d" :class="{ du: c.soldeDu > 0 }">{{ montant(c.soldeDu) }}</td>
          <td class="doux">{{ date(c.creeLe) }}</td>
        </tr>
        <tr v-if="!chargement && clients.length === 0">
          <td colspan="5" class="vide">{{ recherche.trim() ? 'Aucun client trouvé.' : 'Aucun client pour le moment.' }}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <ModaleClient v-if="modale" :telephone-initial="/^[\d\s+]+$/.test(recherche) ? recherche : ''" :nom-initial="/^[\d\s+]+$/.test(recherche) ? '' : recherche"
                @fermer="modale = false" @enregistre="apresCreation" />
</template>

<style scoped>
.filtres { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
.filtres input[type='search'] { max-width: 420px; flex: 1; }
.filtres .case { margin: 0; }
.cliquable { cursor: pointer; }
.cliquable:hover td, .cliquable:focus-visible td { background: var(--primaire-clair); }
th.d, td.d { text-align: right; }
.du { color: var(--alerte); font-weight: 700; }
</style>
