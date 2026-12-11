<!--
  =============================================================================
  OUVERTURE D'UN QR CODE SCANNÉ — /q/:jeton
  =============================================================================
  Le QR contient l'adresse /q/<jeton>. Scanné avec un téléphone ou une
  douchette, il arrive ici (après connexion si besoin) : le serveur vérifie
  le pressing et les droits, puis on ouvre la fiche du vêtement (le scan est
  enregistré dans son historique) ou le dossier de la commande.
  =============================================================================
-->
<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { apiCommandes } from '@/api'
import { messageErreur } from '@/api/http'

const route = useRoute()
const router = useRouter()
const store = useStore()
const erreur = ref('')

onMounted(async () => {
  try {
    const r = await apiCommandes.resoudreQr(route.params.jeton)
    const peut = (code) => store.getters['auth/aLaPermission'](code)
    if (r.type === 'VETEMENT') {
      router.replace({ name: 'vetement', params: { id: r.vetementId }, query: { scan: '1' } })
    } else if (peut('commandes.voir')) {
      router.replace({ name: 'commande', params: { id: r.commandeId } })
    } else {
      erreur.value = `QR de la commande ${r.numero} : scannez plutôt l'étiquette d'un vêtement.`
    }
  } catch (e) {
    erreur.value = messageErreur(e)
  }
})
</script>

<template>
  <div class="carte bloc">
    <template v-if="erreur">
      <div class="erreur-formulaire">{{ erreur }}</div>
      <router-link :to="{ name: 'accueil' }" class="btn secondaire">Retour à l'accueil</router-link>
    </template>
    <p v-else class="doux">Recherche du QR Code…</p>
  </div>
</template>

<style scoped>
.bloc { max-width: 480px; margin: 2rem auto; text-align: center; }
</style>
