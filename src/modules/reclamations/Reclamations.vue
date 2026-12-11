<!--
  =============================================================================
  E10 — RÉCLAMATIONS (liste)
  =============================================================================
  Onglets par statut (les réclamations actives d'abord), filtres par type,
  dates et recherche (numéro de commande, client, téléphone) ; l'agence suit
  le sélecteur d'agence du bandeau. Bouton « Nouvelle réclamation ».
  =============================================================================
-->
<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRouter } from 'vue-router'
import { apiReclamations } from '@/api'
import { messageErreur } from '@/api/http'
import { couleurReclamation, date, nomPersonne, STATUTS_RECLAMATION, TYPES_RECLAMATION } from '@/utils/format'
import Icone from '@/components/Icone.vue'
import ModaleNouvelleReclamation from './ModaleNouvelleReclamation.vue'

const store = useStore()
const router = useRouter()
const peutGerer = computed(() => store.getters['auth/aLaPermission']('reclamations.gerer'))
const agenceId = computed(() => store.state.auth.agenceId)

const ONGLETS = [
  { code: 'ACTIVES', libelle: 'À traiter' },
  { code: 'RESOLUE', libelle: 'Résolues' },
  { code: 'REJETEE', libelle: 'Rejetées' },
  { code: 'CLOTUREE', libelle: 'Clôturées' },
  { code: '', libelle: 'Toutes' },
]
const filtres = reactive({ statut: 'ACTIVES', type: '', du: '', au: '', recherche: '', page: 1 })
const resultat = ref({ elements: [], total: 0, taille: 50, parStatut: {} })
const chargement = ref(true)
const nouvelle = ref(false)

async function charger() {
  chargement.value = true
  try {
    const params = { ...filtres, agenceId: agenceId.value || undefined }
    Object.keys(params).forEach((k) => (params[k] === '' || params[k] === undefined) && delete params[k])
    resultat.value = await apiReclamations.lister(params)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
onMounted(charger)
watch(agenceId, () => { filtres.page = 1; charger() })
watch(() => [filtres.statut, filtres.type, filtres.du, filtres.au], () => { filtres.page = 1; charger() })
let minuteur = null
watch(() => filtres.recherche, () => {
  clearTimeout(minuteur)
  minuteur = setTimeout(() => { filtres.page = 1; charger() }, 350)
})

const compte = (code) => {
  const p = resultat.value.parStatut || {}
  if (code === 'ACTIVES') return (p.OUVERTE || 0) + (p.EN_COURS || 0)
  if (!code) return Object.values(p).reduce((s, n) => s + n, 0)
  return p[code] || 0
}
const pages = computed(() => Math.max(1, Math.ceil(resultat.value.total / resultat.value.taille)))
const ouvrir = (id) => router.push({ name: 'reclamation', params: { id } })
function apresCreation(r) {
  nouvelle.value = false
  ouvrir(r.id)
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Réclamations</h1>
      <p>Anomalies signalées par les clients : constat, décision et clôture.</p>
    </div>
    <button v-if="peutGerer" class="btn" type="button" @click="nouvelle = true"><Icone nom="plus" /> Nouvelle réclamation</button>
  </div>

  <div class="onglets" role="tablist">
    <button v-for="o in ONGLETS" :key="o.code" type="button" role="tab" :aria-selected="filtres.statut === o.code"
            :class="{ actif: filtres.statut === o.code }" @click="filtres.statut = o.code">
      {{ o.libelle }} <span class="compteur">{{ compte(o.code) }}</span>
    </button>
  </div>

  <div class="filtres">
    <div>
      <label for="rec-recherche">Recherche</label>
      <input id="rec-recherche" v-model="filtres.recherche" type="search" placeholder="N° de commande, client, téléphone" />
    </div>
    <div>
      <label for="rec-type">Type</label>
      <select id="rec-type" v-model="filtres.type">
        <option value="">Tous</option>
        <option v-for="(libelle, code) in TYPES_RECLAMATION" :key="code" :value="code">{{ libelle }}</option>
      </select>
    </div>
    <div><label for="rec-du">Signalées du</label><input id="rec-du" v-model="filtres.du" type="date" /></div>
    <div><label for="rec-au">au</label><input id="rec-au" v-model="filtres.au" type="date" /></div>
  </div>

  <p v-if="chargement && !resultat.elements.length" class="doux">Chargement…</p>
  <p v-else-if="!resultat.elements.length" class="carte vide">
    {{ filtres.statut === 'ACTIVES' ? 'Aucune réclamation à traiter.' : 'Aucune réclamation.' }}
  </p>
  <div v-else class="tableau-conteneur">
    <table>
      <thead>
        <tr><th>Signalée le</th><th>Commande</th><th>Type</th><th>Description</th><th>Responsable</th><th>Statut</th></tr>
      </thead>
      <tbody>
        <tr v-for="r in resultat.elements" :key="r.id" class="cliquable" tabindex="0" @click="ouvrir(r.id)" @keydown.enter="ouvrir(r.id)">
          <td>{{ date(r.creeLe) }}<br /><span class="doux">{{ r.agence?.nom }}</span></td>
          <td>
            <span class="mono">{{ r.commande.numero }}</span><br />
            <span class="doux">{{ r.commande.client.nomComplet }}<template v-if="r.vetement"> · {{ r.vetement.code }}</template></span>
          </td>
          <td>{{ TYPES_RECLAMATION[r.type] || r.type }}</td>
          <td class="description">
            {{ r.description }}
            <span v-if="r._count.photos" class="doux"> · <Icone nom="photo" /> {{ r._count.photos }}</span>
          </td>
          <td>{{ r.responsable ? nomPersonne(r.responsable) : '—' }}</td>
          <td><span class="badge" :class="couleurReclamation(r.statut)">{{ STATUTS_RECLAMATION[r.statut] }}</span></td>
        </tr>
      </tbody>
    </table>
  </div>
  <div v-if="pages > 1" class="pagination">
    <button class="btn secondaire petit" type="button" :disabled="filtres.page <= 1" @click="filtres.page--; charger()">Précédent</button>
    <span class="doux">Page {{ filtres.page }} / {{ pages }}</span>
    <button class="btn secondaire petit" type="button" :disabled="filtres.page >= pages" @click="filtres.page++; charger()">Suivant</button>
  </div>

  <ModaleNouvelleReclamation v-if="nouvelle" @fermer="nouvelle = false" @creee="apresCreation" />
</template>

<style scoped>
.onglets { display: flex; gap: 0.25rem; flex-wrap: wrap; margin-bottom: 1rem; border-bottom: 1px solid var(--bordure); }
.onglets button {
  background: none; border: none; border-bottom: 3px solid transparent; padding: 0.6rem 0.9rem; font: inherit; font-weight: 600;
  color: var(--texte-doux); cursor: pointer; margin-bottom: -1px;
}
.onglets button.actif { color: var(--primaire); border-bottom-color: var(--primaire); }
.compteur { display: inline-block; min-width: 1.5rem; padding: 0 0.4rem; border-radius: 999px; background: var(--fond); font-size: 0.78rem; text-align: center; }
.onglets button.actif .compteur { background: var(--primaire-clair); }
.filtres { display: grid; grid-template-columns: minmax(0, 2fr) repeat(3, minmax(0, 1fr)); gap: 0.75rem; margin-bottom: 1rem; }
.description { max-width: 360px; }
.cliquable { cursor: pointer; }
.cliquable:hover td, .cliquable:focus td { background: var(--primaire-clair); }
.pagination { display: flex; justify-content: center; align-items: center; gap: 1rem; margin-top: 1rem; }
@media (max-width: 720px) { .filtres { grid-template-columns: 1fr 1fr; } .filtres > div:first-child { grid-column: 1 / -1; } }
</style>
