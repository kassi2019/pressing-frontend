<!--
  =============================================================================
  GALERIE DE PHOTOS (vêtement ou réclamation)
  =============================================================================
  <GaleriePhotos :photos="v.photos" :envoyer="(f) => apiPhotos.ajouterAuVetement(v.id, f)"
                 :peut-ajouter="true" @ajoutee="charger" />
  - les images sont privées : elles sont lues avec le jeton de connexion puis
    affichées depuis la mémoire du navigateur (jamais d'adresse publique) ;
  - « Ajouter une photo » propose l'appareil photo ou la galerie sur un
    téléphone, l'explorateur de fichiers sur un ordinateur ;
  - la photo est compressée avant l'envoi (utils/photos.js) ;
  - clic sur une miniature : affichage en grand.
  =============================================================================
-->
<script setup>
import { onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { apiPhotos } from '@/api'
import { messageErreur } from '@/api/http'
import { dateHeure, nomPersonne } from '@/utils/format'
import { compresserPhoto } from '@/utils/photos'
import FenetreModale from './FenetreModale.vue'
import Icone from './Icone.vue'

const props = defineProps({
  photos: { type: Array, default: () => [] },
  peutAjouter: { type: Boolean, default: false },
  /** (fichier) => Promise : envoie la photo au serveur */
  envoyer: { type: Function, default: null },
  max: { type: Number, default: 10 },
  vide: { type: String, default: 'Aucune photo.' },
})
const emit = defineEmits(['ajoutee'])
const store = useStore()

const urls = reactive({}) // id → adresse locale de l'image
const enErreur = reactive({})
const agrandie = ref(null)
const envoi = ref(0) // nombre de photos en cours d'envoi
const champ = ref(null)

async function chargerImage(id) {
  if (urls[id] || enErreur[id]) return
  try {
    urls[id] = URL.createObjectURL(await apiPhotos.lire(id))
  } catch {
    enErreur[id] = true
  }
}
watch(() => props.photos.map((p) => p.id), (ids) => ids.forEach(chargerImage), { immediate: true })
onBeforeUnmount(() => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)))

async function choisir(evenement) {
  const fichiers = [...(evenement.target.files || [])].slice(0, Math.max(0, props.max - props.photos.length))
  evenement.target.value = ''
  for (const fichier of fichiers) {
    envoi.value += 1
    try {
      const { message } = await props.envoyer(await compresserPhoto(fichier))
      store.dispatch('notifications/succes', message)
      emit('ajoutee')
    } catch (e) {
      store.dispatch('notifications/erreur', e.response ? messageErreur(e) : e.message)
    } finally {
      envoi.value -= 1
    }
  }
}
</script>

<template>
  <div class="galerie">
    <ul v-if="photos.length || envoi" class="miniatures">
      <li v-for="p in photos" :key="p.id">
        <button type="button" class="miniature" :title="p.legende || 'Agrandir'" @click="agrandie = p">
          <img v-if="urls[p.id]" :src="urls[p.id]" :alt="p.legende || `Photo ${p.id}`" />
          <span v-else class="attente">{{ enErreur[p.id] ? 'Indisponible' : '…' }}</span>
        </button>
        <span class="date">{{ dateHeure(p.creeLe) }}</span>
      </li>
      <li v-for="n in envoi" :key="'envoi' + n"><span class="miniature attente">Envoi…</span></li>
    </ul>
    <p v-else class="doux">{{ vide }}</p>

    <template v-if="peutAjouter && envoyer && photos.length < max">
      <input ref="champ" type="file" accept="image/*" multiple hidden @change="choisir" />
      <button class="btn secondaire petit" type="button" :disabled="envoi > 0" @click="champ.click()">
        <Icone nom="photo" /> Ajouter une photo
      </button>
    </template>

    <FenetreModale v-if="agrandie" :titre="agrandie.legende || 'Photo'" large @fermer="agrandie = null">
      <img v-if="urls[agrandie.id]" :src="urls[agrandie.id]" :alt="agrandie.legende || 'Photo'" class="grande" />
      <p class="doux">Prise le {{ dateHeure(agrandie.creeLe) }} par {{ nomPersonne(agrandie.creePar) }} ({{ agrandie.creePar?.matricule }})</p>
    </FenetreModale>
  </div>
</template>

<style scoped>
.miniatures { list-style: none; margin: 0 0 0.75rem; padding: 0; display: flex; flex-wrap: wrap; gap: 0.6rem; }
.miniatures li { display: flex; flex-direction: column; gap: 0.2rem; }
.miniature {
  width: 96px; height: 96px; padding: 0; border: 1px solid var(--bordure); border-radius: var(--rayon);
  background: var(--fond); overflow: hidden; cursor: zoom-in; display: flex; align-items: center; justify-content: center;
}
.miniature img { width: 100%; height: 100%; object-fit: cover; }
.attente { color: var(--texte-doux); font-size: 0.8rem; cursor: default; }
.date { font-size: 0.72rem; color: var(--texte-doux); }
.grande { display: block; max-width: 100%; max-height: 70vh; margin: 0 auto 0.75rem; border-radius: var(--rayon); }
</style>
