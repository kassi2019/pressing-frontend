<!--
  =============================================================================
  SESSIONS DE CAISSE (clôtures par utilisateur et par agence, cahier §5.7)
  =============================================================================
  Chacun voit ses propres sessions ; un responsable (caisse.superviser) voit
  celles de toute l'équipe de ses agences et peut clôturer une caisse restée
  ouverte. Les caisses ouvertes apparaissent en premier ; les écarts sont mis
  en évidence.
  =============================================================================
-->
<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { apiCaisse } from '@/api'
import { messageErreur } from '@/api/http'
import { dateHeure, montant } from '@/utils/format'

const store = useStore()
const superviseur = computed(() => store.getters['auth/aLaPermission']('caisse.superviser'))
const agenceId = computed(() => store.state.auth.agenceId)

const filtres = reactive({ statut: '', du: '', au: '', page: 1 })
const resultat = ref({ elements: [], total: 0, taille: 50 })
const chargement = ref(true)

async function charger() {
  chargement.value = true
  try {
    const params = { ...filtres, agenceId: agenceId.value || undefined }
    Object.keys(params).forEach((k) => (params[k] === '' || params[k] === undefined) && delete params[k])
    resultat.value = await apiCaisse.sessions(params)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
onMounted(charger)
watch(agenceId, () => { filtres.page = 1; charger() })
watch(() => [filtres.statut, filtres.du, filtres.au], () => { filtres.page = 1; charger() })

const pages = computed(() => Math.max(1, Math.ceil(resultat.value.total / resultat.value.taille)))
const nomUtilisateur = (u) => (u ? [u.prenoms, u.nom].filter(Boolean).join(' ') : '—')
const signe = (n) => (n > 0 ? '+ ' : n < 0 ? '− ' : '')
</script>

<template>
  <div class="page-entete">
    <div>
      <p class="fil"><router-link :to="{ name: 'caisse' }">Caisse</router-link> /</p>
      <h1>Sessions de caisse</h1>
      <p>{{ superviseur ? "Toutes les caisses de l'équipe" : 'Mes caisses' }} · ouvertures, clôtures et écarts.</p>
    </div>
  </div>

  <div class="filtres">
    <div>
      <label for="statut">Statut</label>
      <select id="statut" v-model="filtres.statut">
        <option value="">Toutes</option>
        <option value="OUVERTE">Ouvertes</option>
        <option value="CLOTUREE">Clôturées</option>
      </select>
    </div>
    <div><label for="du">Ouvertes du</label><input id="du" v-model="filtres.du" type="date" /></div>
    <div><label for="au">au</label><input id="au" v-model="filtres.au" type="date" /></div>
  </div>

  <p v-if="chargement && !resultat.elements.length" class="doux">Chargement…</p>
  <p v-else-if="!resultat.elements.length" class="carte vide">Aucune session de caisse.</p>
  <div v-else class="tableau-conteneur">
    <table>
      <thead>
        <tr>
          <th>Statut</th><th v-if="superviseur">Caissier</th><th>Agence</th><th>Ouverte le</th><th>Clôturée le</th>
          <th class="d">Opérations</th><th class="d">Net encaissé</th><th class="d">Espèces attendues</th><th class="d">Écart</th><th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="s in resultat.elements" :key="s.id">
          <td><span class="badge" :class="s.statut === 'OUVERTE' ? 'vert' : ''">{{ s.statut === 'OUVERTE' ? 'Ouverte' : 'Clôturée' }}</span></td>
          <td v-if="superviseur">{{ nomUtilisateur(s.utilisateur) }} <span class="doux">{{ s.utilisateur.matricule }}</span></td>
          <td>{{ s.agence.nom }}</td>
          <td>{{ dateHeure(s.ouverteLe) }}</td>
          <td>{{ s.clotureeLe ? dateHeure(s.clotureeLe) : '—' }}</td>
          <td class="d">{{ s.nbOperations }}</td>
          <td class="d">{{ montant(s.totalNet) }}</td>
          <td class="d">{{ montant(s.montantAttendu) }}</td>
          <td class="d">
            <span v-if="s.ecart === null" class="doux">—</span>
            <span v-else-if="s.ecart === 0" class="badge vert">0</span>
            <span v-else class="badge" :class="s.ecart < 0 ? 'rouge' : 'orange'">{{ signe(s.ecart) }}{{ montant(Math.abs(s.ecart)) }}</span>
          </td>
          <td class="actions">
            <router-link :to="{ name: 'caisse-session', params: { id: s.id } }" class="btn secondaire petit">
              {{ s.statut === 'OUVERTE' ? 'Voir / clôturer' : 'Rapport' }}
            </router-link>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <div v-if="pages > 1" class="pagination">
    <button class="btn secondaire petit" type="button" :disabled="filtres.page <= 1" @click="filtres.page--; charger()">Précédent</button>
    <span class="doux">Page {{ filtres.page }} / {{ pages }}</span>
    <button class="btn secondaire petit" type="button" :disabled="filtres.page >= pages" @click="filtres.page++; charger()">Suivant</button>
  </div>
</template>

<style scoped>
.fil { margin: 0 0 0.2rem !important; font-size: 0.88rem; }
.fil a { color: var(--texte-doux); }
.filtres { display: grid; grid-template-columns: repeat(3, minmax(0, 200px)); gap: 0.75rem; margin-bottom: 1rem; }
th.d, td.d { text-align: right; white-space: nowrap; }
.pagination { display: flex; justify-content: center; align-items: center; gap: 1rem; margin-top: 1rem; }
@media (max-width: 720px) { .filtres { grid-template-columns: 1fr 1fr; } .filtres > div:first-child { grid-column: 1 / -1; } }
</style>
