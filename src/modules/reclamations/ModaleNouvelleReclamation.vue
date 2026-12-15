<!--
  =============================================================================
  NOUVELLE RÉCLAMATION (cahier §4.5)
  =============================================================================
  <ModaleNouvelleReclamation :commande="c" :vetement-id="v.id" @fermer="…" @creee="(r) => …" />
  - depuis une commande : la commande est déjà connue ;
  - depuis la liste des réclamations : on recherche d'abord la commande
    (numéro, nom ou téléphone du client, code d'un vêtement).
  La réclamation est liée à la commande et, si possible, au vêtement concerné.
  Les photos choisies sont envoyées juste après la création.
  =============================================================================
-->
<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { apiCommandes, apiReclamations } from '@/api'
import { messageErreur } from '@/api/http'
import { date, montant, nomPersonne, TYPES_RECLAMATION } from '@/utils/format'
import { compresserPhoto } from '@/utils/photos'
import FenetreModale from '@/components/FenetreModale.vue'
import Icone from '@/components/Icone.vue'

const props = defineProps({
  /** Détail de la commande (avec ses vêtements) ; absent = recherche */
  commande: { type: Object, default: null },
  vetementId: { type: Number, default: null },
})
const emit = defineEmits(['fermer', 'creee'])
const store = useStore()

const choisie = ref(props.commande)
const form = reactive({ vetementId: props.vetementId || '', type: 'DOMMAGE', description: '', responsableId: '' })
const photos = ref([]) // fichiers choisis, envoyés après la création
const responsables = ref([])
const erreur = ref('')
const enCours = ref(false)
/** Réclamation créée : la fenêtre reste ouverte (voir FenetreModale), la fiche s'ouvre à la fermeture */
const creee = ref(null)
const succes = ref('')
const fermer = () => (creee.value ? emit('creee', creee.value) : emit('fermer'))

onMounted(async () => {
  try {
    responsables.value = await apiReclamations.responsables()
  } catch {
    responsables.value = []
  }
})

// --- Recherche de la commande (depuis la liste) ---
const recherche = ref('')
const resultats = ref([])
let minuteur = null
watch(recherche, (texte) => {
  clearTimeout(minuteur)
  if (texte.trim().length < 3) { resultats.value = []; return }
  minuteur = setTimeout(async () => {
    try {
      resultats.value = (await apiCommandes.rechercher({ recherche: texte.trim() })).elements.slice(0, 8)
    } catch (e) {
      erreur.value = messageErreur(e)
    }
  }, 300)
})
async function choisirCommande(id) {
  try {
    choisie.value = await apiCommandes.detail(id)
    form.vetementId = ''
  } catch (e) {
    erreur.value = messageErreur(e)
  }
}

const vetements = computed(() => choisie.value?.vetements || [])
const valide = computed(() => choisie.value && form.type && form.description.trim().length >= 5)

function ajouterPhotos(e) {
  photos.value = [...photos.value, ...e.target.files].slice(0, 10)
  e.target.value = ''
}

async function enregistrer() {
  if (!valide.value || enCours.value) return
  erreur.value = ''
  enCours.value = true
  try {
    const { data } = await apiReclamations.creer({
      commandeId: choisie.value.id,
      vetementId: form.vetementId || undefined,
      type: form.type,
      description: form.description.trim(),
      responsableId: form.responsableId || undefined,
    })
    let echecs = 0
    for (const f of photos.value) {
      try {
        await apiReclamations.ajouterPhoto(data.id, await compresserPhoto(f))
      } catch {
        echecs += 1
      }
    }
    if (echecs) store.dispatch('notifications/erreur', `${echecs} photo(s) non envoyée(s) : ajoutez-les depuis la fiche de la réclamation.`)
    creee.value = data
    succes.value = `Réclamation${data.numero ? ` ${data.numero}` : ''} enregistrée. Sa fiche s'ouvrira à la fermeture.`
  } catch (e) {
    erreur.value = messageErreur(e)
    // Une réclamation est déjà en cours sur cette commande : on propose de l'ouvrir
    const existante = e.response?.data?.data?.reclamationId
    if (existante) emit('creee', { id: existante, existante: true })
  } finally {
    enCours.value = false
  }
}
</script>

<template>
  <FenetreModale titre="Nouvelle réclamation" large :succes="succes" @fermer="fermer">
    <form id="form-reclamation" @submit.prevent="enregistrer">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>

      <!-- 1. Commande -->
      <div v-if="!choisie" class="champ">
        <label for="recherche-cmd">Commande concernée</label>
        <input id="recherche-cmd" v-model="recherche" type="search" autocomplete="off" autofocus
               placeholder="Numéro de commande, code vêtement, nom ou téléphone du client" />
        <ul v-if="resultats.length" class="resultats">
          <li v-for="r in resultats" :key="r.id">
            <button type="button" @click="choisirCommande(r.id)">
              <span class="mono">{{ r.numero }}</span>
              <span>{{ r.client.nomComplet }}</span>
              <span class="doux">{{ date(r.deposeLe) }} · {{ r._count.vetements }} pièce(s) · {{ montant(r.montantTotal) }}</span>
            </button>
          </li>
        </ul>
        <p v-else-if="recherche.trim().length >= 3" class="doux">Aucune commande trouvée.</p>
      </div>
      <div v-else class="commande-choisie">
        <div>
          <span class="mono">{{ choisie.numero }}</span> · {{ choisie.client.nomComplet }}
          <span class="doux"> · déposée le {{ date(choisie.deposeLe) }}</span>
        </div>
        <button v-if="!commande" class="btn secondaire petit" type="button" @click="choisie = null">Changer</button>
      </div>

      <template v-if="choisie">
        <div class="grille-2">
          <div class="champ">
            <label for="rec-type">Type</label>
            <select id="rec-type" v-model="form.type" required>
              <option v-for="(libelle, code) in TYPES_RECLAMATION" :key="code" :value="code">{{ libelle }}</option>
            </select>
          </div>
          <div class="champ">
            <label for="rec-vetement">Vêtement concerné</label>
            <select id="rec-vetement" v-model="form.vetementId">
              <option value="">Toute la commande</option>
              <option v-for="v in vetements" :key="v.id" :value="v.id">{{ v.code }} — {{ v.libelle }}</option>
            </select>
          </div>
        </div>
        <div class="champ">
          <label for="rec-description">Description (ce que signale le client)</label>
          <textarea id="rec-description" v-model="form.description" rows="4" maxlength="1000" required
                    placeholder="Ex. tache restée sur le col, bouton manquant, chemise rendue froissée…" />
        </div>
        <div class="grille-2">
          <div class="champ">
            <label for="rec-responsable">Responsable du traitement</label>
            <select id="rec-responsable" v-model="form.responsableId">
              <option value="">À désigner</option>
              <option v-for="r in responsables" :key="r.id" :value="r.id">{{ nomPersonne(r) }} ({{ r.matricule }})</option>
            </select>
          </div>
          <div class="champ">
            <label>Photos (constat)</label>
            <label class="btn secondaire petit choix-photos">
              <Icone nom="photo" /> {{ photos.length ? `${photos.length} photo(s) choisie(s)` : 'Choisir des photos' }}
              <input type="file" accept="image/*" multiple hidden @change="ajouterPhotos" />
            </label>
            <p class="aide">Les photos sont compressées puis jointes à la réclamation.</p>
          </div>
        </div>
      </template>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="emit('fermer')">Annuler</button>
      <button class="btn" type="submit" form="form-reclamation" :disabled="!valide || enCours">
        {{ enCours ? 'Enregistrement…' : 'Enregistrer la réclamation' }}
      </button>
    </template>
  </FenetreModale>
</template>

<style scoped>
.resultats { list-style: none; margin: 0.5rem 0 0; padding: 0; border: 1px solid var(--bordure); border-radius: var(--rayon); max-height: 300px; overflow-y: auto; }
.resultats li + li { border-top: 1px solid var(--bordure); }
.resultats button {
  width: 100%; text-align: left; background: none; border: none; padding: 0.6rem 0.8rem; cursor: pointer;
  display: grid; grid-template-columns: auto 1fr; gap: 0.1rem 0.75rem; font: inherit; color: inherit;
}
.resultats button:hover { background: var(--primaire-clair); }
.resultats .doux { grid-column: 1 / -1; }
.commande-choisie {
  display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap;
  background: var(--fond); border-radius: var(--rayon); padding: 0.6rem 0.8rem; margin-bottom: 1rem;
}
.choix-photos { cursor: pointer; display: inline-flex; }
</style>
