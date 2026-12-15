<!--
  AVATAR D'UN UTILISATEUR : sa photo de profil, sinon ses initiales.
  La photo est protégée (lue avec le jeton de connexion) : on la télécharge
  une fois puis on la garde en mémoire tant que « version » ne change pas.

  <AvatarUtilisateur :utilisateur="u" taille="38" />
  (u : { id, nom, prenoms, aPhoto, photoVersion })
-->
<script>
/** Cache partagé entre tous les avatars : « id-version » → URL de l'image */
const cache = new Map()
</script>

<script setup>
import { computed, ref, watch } from 'vue'
import { apiProfil } from '@/api'

const props = defineProps({
  utilisateur: { type: Object, default: null },
  taille: { type: [Number, String], default: 38 },
})

const url = ref('')
const initiales = computed(() =>
  [props.utilisateur?.prenoms, props.utilisateur?.nom].filter(Boolean).join(' ')
    .split(/\s+/).filter(Boolean).map((m) => m[0]).slice(0, 2).join('').toUpperCase() || '?')

watch(
  () => [props.utilisateur?.id, props.utilisateur?.aPhoto, props.utilisateur?.photoVersion],
  async ([id, aPhoto, version]) => {
    if (!id || !aPhoto) { url.value = ''; return }
    const cle = `${id}-${version}`
    if (!cache.has(cle)) {
      cache.set(cle, apiProfil.photo(id).then((blob) => URL.createObjectURL(blob)).catch(() => ''))
    }
    url.value = await cache.get(cle)
  },
  { immediate: true },
)
</script>

<template>
  <span class="avatar" :style="{ width: `${taille}px`, height: `${taille}px`, fontSize: `${Number(taille) * 0.38}px` }">
    <img v-if="url" :src="url" alt="" />
    <template v-else>{{ initiales }}</template>
  </span>
</template>

<style scoped>
.avatar {
  border-radius: 50%; background: var(--primaire-clair); color: var(--primaire);
  display: inline-grid; place-items: center; font-weight: 700; overflow: hidden; flex-shrink: 0;
}
.avatar img { width: 100%; height: 100%; object-fit: cover; }
</style>
