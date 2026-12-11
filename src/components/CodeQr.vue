<!--
  QR Code (image générée dans le navigateur, sans appel extérieur).
  <CodeQr :jeton="commande.jeton" :taille="120" />
  Le QR contient l'adresse /q/<jeton> : un jeton opaque, sans donnée
  personnelle (cahier §4.2, RG-005). Émet « pret » une fois l'image prête
  (utile avant de lancer une impression).
-->
<script setup>
import { ref, watch } from 'vue'
import QRCode from 'qrcode'
import { urlQr } from '@/utils/format'

const props = defineProps({
  jeton: { type: String, default: null },
  taille: { type: Number, default: 120 },
  /** Libellé lu par les lecteurs d'écran */
  libelle: { type: String, default: 'QR Code' },
})
const emit = defineEmits(['pret'])
const image = ref('')

watch(
  () => [props.jeton, props.taille],
  async () => {
    image.value = props.jeton
      ? await QRCode.toDataURL(urlQr(props.jeton), { margin: 1, width: props.taille * 2, errorCorrectionLevel: 'M' })
      : ''
    emit('pret')
  },
  { immediate: true },
)
</script>

<template>
  <img v-if="image" :src="image" :width="taille" :height="taille" :alt="libelle" class="qr" />
  <span v-else class="qr-absent" :style="{ width: `${taille}px`, height: `${taille}px` }">QR désactivé</span>
</template>

<style scoped>
.qr { display: block; image-rendering: pixelated; }
.qr-absent {
  display: grid; place-items: center; text-align: center; font-size: 0.75rem; color: var(--texte-doux);
  border: 1px dashed var(--bordure); border-radius: var(--rayon);
}
</style>
