<!--
  =============================================================================
  E07 — SCANNER QR (cahier §4.2, §12.3)
  =============================================================================
  Trois façons d'identifier un vêtement ou une commande :
   1. caméra (téléphone, tablette, webcam) : activée seulement à la demande
      (permission explicite). Lecture par BarcodeDetector si le navigateur
      le propose, sinon par la bibliothèque jsQR ;
   2. douchette USB/Bluetooth en mode clavier : elle « tape » l'adresse du QR
      puis Entrée dans le champ, qui garde le curseur ;
   3. saisie manuelle du code imprimé sur l'étiquette (ex. MAR26-000125-01).
  Vêtement → fiche vêtement (le scan est enregistré). Commande → dossier.
  La caméra exige une adresse sécurisée (https) ou « localhost ».
  =============================================================================
-->
<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import { useRouter } from 'vue-router'
import { apiCommandes, apiProduction } from '@/api'
import { messageErreur } from '@/api/http'
import { jetonDepuisScan } from '@/utils/format'
import Icone from '@/components/Icone.vue'

const store = useStore()
const router = useRouter()
const peut = (code) => store.getters['auth/aLaPermission'](code)

const saisie = ref('')
const champ = ref(null)
const message = ref('')
const recherche = ref(false)

// --- Caméra ---
const video = ref(null)
const cameraActive = ref(false)
const erreurCamera = ref('')
let flux = null
let boucle = null
let detecteur = null
let toile = null
let jsQR = null

async function activerCamera() {
  erreurCamera.value = ''
  if (!navigator.mediaDevices?.getUserMedia) {
    erreurCamera.value = window.isSecureContext
      ? "Ce navigateur ne permet pas d'utiliser la caméra."
      : 'La caméra nécessite une adresse sécurisée (https). Utilisez la saisie manuelle ou une douchette.'
    return
  }
  try {
    flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
  } catch (e) {
    erreurCamera.value = e.name === 'NotAllowedError'
      ? "Accès à la caméra refusé. Autorisez-le dans les réglages du navigateur."
      : "Aucune caméra disponible sur cet appareil."
    return
  }
  cameraActive.value = true
  await nextTick()
  video.value.srcObject = flux
  await video.value.play().catch(() => {})

  if ('BarcodeDetector' in window) {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats()
      if (formats.includes('qr_code')) detecteur = new window.BarcodeDetector({ formats: ['qr_code'] })
    } catch { detecteur = null }
  }
  if (!detecteur) {
    jsQR = (await import('jsqr')).default
    toile = document.createElement('canvas')
  }
  boucle = setInterval(lireImage, 250)
}

async function lireImage() {
  const v = video.value
  if (!v || v.readyState < 2 || recherche.value) return
  let texte = null
  if (detecteur) {
    const codes = await detecteur.detect(v).catch(() => [])
    texte = codes[0]?.rawValue || null
  } else {
    const l = v.videoWidth
    const h = v.videoHeight
    if (!l || !h) return
    toile.width = l
    toile.height = h
    const ctx = toile.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(v, 0, 0, l, h)
    const image = ctx.getImageData(0, 0, l, h)
    texte = jsQR(image.data, l, h, { inversionAttempts: 'dontInvert' })?.data || null
  }
  if (texte) {
    if (navigator.vibrate) navigator.vibrate(80)
    await traiter(texte)
  }
}

function arreterCamera() {
  clearInterval(boucle)
  boucle = null
  flux?.getTracks().forEach((t) => t.stop())
  flux = null
  cameraActive.value = false
}
onBeforeUnmount(arreterCamera)
onMounted(() => champ.value?.focus())

// --- Résolution ---
async function traiter(texte) {
  const valeur = String(texte || '').trim()
  if (!valeur || recherche.value) return
  recherche.value = true
  message.value = ''
  try {
    const jeton = jetonDepuisScan(valeur)
    if (jeton) {
      const r = await apiCommandes.resoudreQr(jeton)
      if (r.type === 'VETEMENT') return ouvrirVetement(r.vetementId)
      if (peut('commandes.voir')) {
        arreterCamera()
        return router.push({ name: 'commande', params: { id: r.commandeId } })
      }
      message.value = `QR de la commande ${r.numero} : scannez plutôt l'étiquette d'un vêtement.`
      return
    }
    if (/^https?:\/\//i.test(valeur)) {
      message.value = "Ce QR Code n'appartient pas à l'application."
      return
    }
    // Code imprimé sur l'étiquette
    const v = await apiProduction.parCode(valeur)
    return ouvrirVetement(v.id)
  } catch (e) {
    message.value = messageErreur(e)
  } finally {
    recherche.value = false
    saisie.value = ''
  }
}

function ouvrirVetement(id) {
  arreterCamera()
  router.push({ name: 'vetement', params: { id }, query: { scan: '1' } })
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Scanner un QR Code</h1>
      <p>Étiquette d'un vêtement ou ticket d'une commande.</p>
    </div>
  </div>

  <div class="scanner">
    <section class="carte zone-camera">
      <div v-if="cameraActive" class="cadre-video">
        <video ref="video" playsinline muted aria-label="Image de la caméra"></video>
        <div class="viseur" aria-hidden="true"></div>
        <p class="consigne">Placez le QR Code dans le cadre</p>
      </div>
      <div v-else class="camera-inactive">
        <Icone nom="qr" class="grande-icone" />
        <p>La caméra n'est utilisée que pendant le scan.</p>
        <button class="btn grand" type="button" @click="activerCamera"><Icone nom="oeil" /> Activer la caméra</button>
      </div>
      <p v-if="erreurCamera" class="erreur-formulaire" role="alert">{{ erreurCamera }}</p>
      <button v-if="cameraActive" class="btn secondaire bloc" type="button" @click="arreterCamera">Arrêter la caméra</button>
    </section>

    <section class="carte">
      <h2>Douchette ou saisie manuelle</h2>
      <form @submit.prevent="traiter(saisie)">
        <label for="code">Code de l'étiquette ou scan</label>
        <div class="ligne">
          <input id="code" ref="champ" v-model="saisie" class="mono" autocomplete="off" autocapitalize="characters"
                 placeholder="MAR26-000001-01" :disabled="recherche" />
          <button class="btn" type="submit" :disabled="!saisie.trim() || recherche">Ouvrir</button>
        </div>
        <p class="aide doux">Avec une douchette, cliquez dans le champ puis scannez : la fiche s'ouvre toute seule.</p>
      </form>
      <p v-if="recherche" class="doux">Recherche…</p>
      <div v-if="message" class="erreur-formulaire" role="alert">{{ message }}</div>
    </section>
  </div>
</template>

<style scoped>
.scanner { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem; align-items: start; }
.scanner .carte + .carte { margin-top: 0; }
.zone-camera { display: flex; flex-direction: column; gap: 0.75rem; }
.cadre-video { position: relative; border-radius: var(--rayon-l); overflow: hidden; background: #000; aspect-ratio: 4 / 3; }
.cadre-video video { width: 100%; height: 100%; object-fit: cover; display: block; }
.viseur {
  position: absolute; inset: 50% auto auto 50%; width: 60%; aspect-ratio: 1; transform: translate(-50%, -50%);
  border: 3px solid #fff; border-radius: 16px; box-shadow: 0 0 0 9999px rgb(0 0 0 / 0.35);
}
.consigne { position: absolute; bottom: 0.5rem; left: 0; right: 0; margin: 0; text-align: center; color: #fff; font-weight: 600; text-shadow: 0 1px 3px #000; }
.camera-inactive { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 0.5rem; padding: 2rem 1rem; border: 2px dashed var(--bordure); border-radius: var(--rayon-l); }
.camera-inactive p { margin: 0; color: var(--texte-doux); }
.grande-icone { width: 56px; height: 56px; color: var(--primaire); }
.btn.grand { min-height: 52px; margin-top: 0.5rem; }
.ligne { display: flex; gap: 0.5rem; }
.ligne input { font-size: 1.05rem; text-transform: uppercase; }
.aide { font-size: 0.85rem; margin: 0.4rem 0 1rem; }
@media (max-width: 860px) { .scanner { grid-template-columns: 1fr; } }
</style>
