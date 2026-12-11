<!--
  =============================================================================
  E06 — ATELIER / PRODUCTION (cahier §5.6, maquette §7.2)
  =============================================================================
  Une colonne par étape (Réceptionné → Prêt, plus Bloqué). Express d'abord,
  puis la date de retrait la plus proche. Chaque carte indique depuis combien
  de temps le vêtement est à l'étape, et propose les actions rapides :
  « Passer à l'étape suivante », « Bloquer » / « Débloquer ».
  Filtres : agence (bandeau), prestation, priorité, code ou scan.
  Actualisation automatique toutes les 30 secondes.
  Sur smartphone : une étape à la fois (onglets).
  =============================================================================
-->
<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRouter } from 'vue-router'
import { apiCatalogue, apiProduction } from '@/api'
import { messageErreur } from '@/api/http'
import { date, jetonDepuisScan, libelleStatut, tempsEcoule } from '@/utils/format'
import { changerStatut, libelleSuivante } from '@/utils/production'
import Icone from '@/components/Icone.vue'

const store = useStore()
const router = useRouter()
const peutModifier = computed(() => store.getters['auth/aLaPermission']('production.modifier'))
const agenceId = computed(() => store.state.auth.agenceId)

const filtres = reactive({ recherche: '', prestationId: '', priorite: '' })
const colonnes = ref([])
const prestations = ref([])
const chargement = ref(true)
const enCours = ref(null) // id du vêtement en cours de modification
const maintenant = ref(Date.now())
const colonneMobile = ref('RECEIVED')

async function charger() {
  try {
    const params = { ...filtres, agenceId: agenceId.value || undefined }
    Object.keys(params).forEach((k) => (params[k] === '' || params[k] === undefined) && delete params[k])
    colonnes.value = (await apiProduction.atelier(params)).colonnes
    maintenant.value = Date.now()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}

let minuterie = null
onMounted(async () => {
  charger()
  minuterie = setInterval(charger, 30_000)
  try { prestations.value = (await apiCatalogue.lire()).prestations } catch { /* filtre facultatif */ }
})
onBeforeUnmount(() => clearInterval(minuterie))
watch(agenceId, charger)
watch(() => [filtres.prestationId, filtres.priorite], charger)
let attente = null
watch(() => filtres.recherche, () => { clearTimeout(attente); attente = setTimeout(charger, 350) })

/** Entrée dans la recherche : un QR scanné (douchette) ou un code complet ouvre la fiche */
async function valider() {
  const texte = filtres.recherche.trim()
  const jeton = jetonDepuisScan(texte)
  if (jeton) {
    filtres.recherche = ''
    return router.push({ name: 'qr', params: { jeton } })
  }
  const trouves = colonnes.value.flatMap((c) => c.vetements)
  if (trouves.length === 1) router.push({ name: 'vetement', params: { id: trouves[0].id } })
}

const total = computed(() => colonnes.value.reduce((s, c) => s + c.total, 0))
const enRetard = (v) => v.commande.retraitPrevuLe && new Date(v.commande.retraitPrevuLe) < new Date(maintenant.value) && v.statut !== 'READY'

async function agir(v, nouveauStatut) {
  enCours.value = v.id
  try {
    const r = await changerStatut(v, nouveauStatut)
    if (r) {
      store.dispatch('notifications/succes', `${v.code} → ${libelleStatut(nouveauStatut)}`)
      await charger()
    }
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
    await charger()
  } finally {
    enCours.value = null
  }
}

const ouvrir = (v) => router.push({ name: 'vetement', params: { id: v.id } })
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Atelier</h1>
      <p>{{ total }} vêtement(s) en cours{{ agenceId ? ` · ${store.getters['auth/agenceCourante']?.nom}` : '' }} · actualisé toutes les 30 s</p>
    </div>
    <router-link :to="{ name: 'scanner' }" class="btn"><Icone nom="qr" /> Scanner</router-link>
  </div>

  <div class="filtres">
    <input v-model="filtres.recherche" type="search" placeholder="Code vêtement, n° de commande ou scan" aria-label="Rechercher un vêtement"
           @keydown.enter.prevent="valider" />
    <select v-model="filtres.prestationId" aria-label="Prestation">
      <option value="">Toutes les prestations</option>
      <option v-for="p in prestations" :key="p.id" :value="p.id">{{ p.nom }}</option>
    </select>
    <select v-model="filtres.priorite" aria-label="Priorité">
      <option value="">Toutes priorités</option>
      <option value="EXPRESS">Express</option>
      <option value="NORMAL">Normale</option>
    </select>
    <button class="btn secondaire" type="button" @click="charger">Actualiser</button>
  </div>

  <!-- Smartphone : choix de l'étape -->
  <div class="onglets-mobile" role="tablist" aria-label="Étapes">
    <button v-for="c in colonnes" :key="c.statut" type="button" role="tab" :aria-selected="colonneMobile === c.statut"
            :class="{ actif: colonneMobile === c.statut, bloque: c.statut === 'ON_HOLD' && c.total }" @click="colonneMobile = c.statut">
      {{ libelleStatut(c.statut) }} <span>{{ c.total }}</span>
    </button>
  </div>

  <p v-if="chargement" class="doux">Chargement…</p>
  <div v-else class="tableau-atelier">
    <section v-for="c in colonnes" :key="c.statut" class="colonne" :class="{ 'colonne-bloque': c.statut === 'ON_HOLD', 'colonne-prete': c.statut === 'READY', visible: colonneMobile === c.statut }"
             :aria-label="libelleStatut(c.statut)">
      <header>
        <h2>{{ libelleStatut(c.statut) }}</h2>
        <span class="compteur">{{ c.total }}</span>
      </header>
      <p v-if="c.total > c.vetements.length" class="doux plus">{{ c.vetements.length }} premiers affichés</p>

      <article v-for="v in c.vetements" :key="v.id" class="fiche" :class="{ express: v.commande.priorite === 'EXPRESS', retard: enRetard(v) }">
        <button type="button" class="corps" :title="`Ouvrir la fiche ${v.code}`" @click="ouvrir(v)">
          <span class="ligne1">
            <strong class="mono">{{ v.code }}</strong>
            <span v-if="v.commande.priorite === 'EXPRESS'" class="badge orange">Express</span>
          </span>
          <span class="libelle">{{ v.libelle }}<template v-if="v.couleur"> · {{ v.couleur }}</template></span>
          <span v-if="v.motifBlocage" class="motif"><Icone nom="alerte" /> {{ v.motifBlocage }}</span>
          <span class="meta">
            <span title="Temps passé à cette étape"><Icone nom="horloge" /> {{ tempsEcoule(v.statutDepuis, maintenant) }}</span>
            <span :class="{ 'texte-retard': enRetard(v) }">Retrait {{ date(v.commande.retraitPrevuLe) }}<template v-if="enRetard(v)"> · en retard</template></span>
          </span>
          <span v-if="v.emplacement" class="meta">Emplacement : {{ v.emplacement }}</span>
        </button>
        <div v-if="peutModifier" class="actions">
          <template v-if="v.statut === 'ON_HOLD'">
            <button class="btn petit" type="button" :disabled="enCours === v.id || !v.statutAvantBlocage" @click="agir(v, v.statutAvantBlocage)">
              Débloquer<template v-if="v.statutAvantBlocage"> ({{ libelleStatut(v.statutAvantBlocage) }})</template>
            </button>
          </template>
          <template v-else>
            <button v-if="v.etapeSuivante" class="btn petit" type="button" :disabled="enCours === v.id" @click="agir(v, v.etapeSuivante)">
              {{ libelleSuivante(v.etapeSuivante) }}
            </button>
            <button class="btn-icone" type="button" title="Bloquer (incident)" :disabled="enCours === v.id" @click="agir(v, 'ON_HOLD')"><Icone nom="pause" /></button>
          </template>
        </div>
      </article>
      <p v-if="c.vetements.length === 0" class="vide-colonne">—</p>
    </section>
  </div>
</template>

<style scoped>
.filtres { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) auto; gap: 0.5rem; margin-bottom: 1rem; }
.tableau-atelier { display: grid; grid-auto-flow: column; grid-auto-columns: 250px; gap: 0.75rem; overflow-x: auto; padding-bottom: 0.75rem; align-items: start; }
.colonne { background: #e9eef3; border-radius: var(--rayon-l); padding: 0.6rem; min-height: 120px; }
.colonne header { display: flex; align-items: center; justify-content: space-between; padding: 0.2rem 0.3rem 0.6rem; }
.colonne h2 { margin: 0; font-size: 0.92rem; }
.compteur { min-width: 26px; text-align: center; padding: 0.05rem 0.45rem; border-radius: 999px; background: var(--surface); font-weight: 700; font-size: 0.85rem; }
.colonne-bloque { background: var(--danger-clair); }
.colonne-prete { background: var(--succes-clair); }
.plus { margin: 0 0.3rem 0.5rem; font-size: 0.8rem; }
.fiche { background: var(--surface); border-radius: var(--rayon); box-shadow: var(--ombre); margin-bottom: 0.5rem; border-left: 4px solid transparent; }
.fiche.express { border-left-color: var(--alerte); }
.fiche.retard { border-left-color: var(--danger); }
.corps { display: flex; flex-direction: column; gap: 0.25rem; width: 100%; padding: 0.6rem 0.7rem 0.4rem; background: none; border: none; text-align: left; font: inherit; color: inherit; cursor: pointer; }
.corps:hover .mono { color: var(--primaire); text-decoration: underline; }
.ligne1 { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; }
.ligne1 .mono { font-size: 0.86rem; }
.libelle { font-size: 0.88rem; }
.motif { display: flex; gap: 0.3rem; align-items: flex-start; font-size: 0.82rem; color: var(--danger); font-weight: 600; }
.meta { display: flex; justify-content: space-between; gap: 0.4rem; flex-wrap: wrap; font-size: 0.78rem; color: var(--texte-doux); }
.meta span { display: inline-flex; align-items: center; gap: 0.2rem; }
.texte-retard { color: var(--danger); font-weight: 600; }
.actions { display: flex; align-items: center; gap: 0.3rem; padding: 0 0.6rem 0.6rem; }
.actions .btn { flex: 1; }
.vide-colonne { text-align: center; color: var(--texte-doux); margin: 0.5rem 0; }
.onglets-mobile { display: none; }

@media (max-width: 720px) {
  .filtres { grid-template-columns: 1fr 1fr; }
  .filtres input { grid-column: 1 / -1; }
  .onglets-mobile { display: flex; gap: 0.4rem; overflow-x: auto; margin-bottom: 0.75rem; padding-bottom: 0.25rem; }
  .onglets-mobile button {
    flex-shrink: 0; min-height: 40px; padding: 0.3rem 0.75rem; border: 1px solid var(--bordure); border-radius: 999px;
    background: var(--surface); font: inherit; font-size: 0.88rem; font-weight: 600; color: var(--texte); cursor: pointer;
  }
  .onglets-mobile button span { margin-left: 0.25rem; color: var(--texte-doux); }
  .onglets-mobile button.actif { background: var(--primaire); color: #fff; border-color: var(--primaire); }
  .onglets-mobile button.actif span { color: #fff; }
  .onglets-mobile button.bloque:not(.actif) { border-color: var(--danger); color: var(--danger); }
  .tableau-atelier { display: block; overflow: visible; }
  .colonne { display: none; }
  .colonne.visible { display: block; }
}
</style>
