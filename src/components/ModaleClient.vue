<!--
  =============================================================================
  FICHE CLIENT : création rapide ou modification (écrans E03 et E12)
  =============================================================================
  <ModaleClient :client="null" telephone-initial="0707..." @fermer="..." @enregistre="(client) => ..." />
  Doublon probable (même téléphone, cahier §5.3) : le serveur renvoie la fiche
  existante ; on propose de l'utiliser, ou de créer quand même.
  =============================================================================
-->
<script setup>
import { reactive, ref } from 'vue'
import { useStore } from 'vuex'
import { apiClients } from '@/api'
import { messageErreur } from '@/api/http'
import { telephone } from '@/utils/format'
import FenetreModale from './FenetreModale.vue'

const props = defineProps({
  client: { type: Object, default: null },
  telephoneInitial: { type: String, default: '' },
  nomInitial: { type: String, default: '' },
})
const emit = defineEmits(['fermer', 'enregistre'])
const store = useStore()

const f = reactive({
  nomComplet: props.client?.nomComplet || props.nomInitial,
  telephone: props.client ? telephone(props.client.telephone) : props.telephoneInitial,
  email: props.client?.email || '',
  adresse: props.client?.adresse || '',
  notes: props.client?.notes || '',
  /** Consentement : promotions envoyées sur WhatsApp */
  accepteOffresWhatsapp: !!props.client?.accepteOffresWhatsapp,
})
const erreur = ref('')
const doublon = ref(null)
const enCours = ref(false)
/** Client créé : la fenêtre reste ouverte (voir FenetreModale) ; il est transmis à la fermeture */
const cree = ref(null)
const succes = ref('')
const fermer = () => (cree.value ? emit('enregistre', cree.value) : emit('fermer'))

async function enregistrer(ignorerDoublon = false) {
  erreur.value = ''
  enCours.value = true
  try {
    const donnees = { ...f, email: f.email || undefined, ...(ignorerDoublon ? { ignorerDoublon: true } : {}) }
    const { data, message } = props.client
      ? await apiClients.modifier(props.client.id, donnees)
      : await apiClients.creer(donnees)
    if (props.client) {
      // Modification : fermeture automatique
      store.dispatch('notifications/succes', message)
      emit('enregistre', data)
    } else {
      doublon.value = null
      cree.value = data
      succes.value = `Client « ${data.nomComplet} » créé.`
    }
  } catch (e) {
    if (e.response?.status === 409 && e.response.data?.data?.doublon) {
      doublon.value = e.response.data.data.doublon
    } else {
      erreur.value = messageErreur(e)
    }
  } finally {
    enCours.value = false
  }
}
</script>

<template>
  <FenetreModale :titre="client ? 'Modifier le client' : 'Nouveau client'" :succes="succes" @fermer="fermer">
    <div v-if="doublon" class="doublon">
      <p><strong>Ce numéro est déjà enregistré</strong></p>
      <p>{{ doublon.nomComplet }} · {{ telephone(doublon.telephone) }}</p>
      <div class="boutons">
        <button v-if="!client" class="btn" type="button" @click="emit('enregistre', doublon)">Utiliser cette fiche</button>
        <button class="btn secondaire" type="button" :disabled="enCours" @click="enregistrer(true)">
          {{ client ? 'Enregistrer quand même' : 'Créer un autre client' }}
        </button>
        <button class="btn secondaire" type="button" @click="doublon = null">Corriger le numéro</button>
      </div>
    </div>

    <form v-else id="form-client" @submit.prevent="enregistrer()">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <div class="champ">
        <label for="cl-nom">Nom complet *</label>
        <input id="cl-nom" v-model="f.nomComplet" required maxlength="160" autocomplete="off" placeholder="Jean Kouadio" />
      </div>
      <div class="champ">
        <label for="cl-tel">Téléphone *</label>
        <input id="cl-tel" v-model="f.telephone" required maxlength="30" inputmode="tel" autocomplete="off" placeholder="07 07 12 34 56" />
      </div>
      <label class="case">
        <input v-model="f.accepteOffresWhatsapp" type="checkbox" />
        <span>Accepte de recevoir nos offres sur WhatsApp</span>
      </label>
      <details :open="!!(f.email || f.adresse || f.notes)">
        <summary>Informations facultatives</summary>
        <div class="champ"><label for="cl-mail">E-mail</label><input id="cl-mail" v-model="f.email" type="email" maxlength="180" /></div>
        <div class="champ"><label for="cl-adr">Adresse</label><input id="cl-adr" v-model="f.adresse" maxlength="300" placeholder="Quartier, repère…" /></div>
        <div class="champ"><label for="cl-notes">Notes</label><textarea id="cl-notes" v-model="f.notes" maxlength="500"></textarea></div>
      </details>
    </form>

    <template v-if="!doublon" #actions>
      <button class="btn secondaire" type="button" @click="emit('fermer')">Annuler</button>
      <button class="btn" type="submit" form="form-client" :disabled="enCours">{{ enCours ? 'Enregistrement…' : 'Enregistrer' }}</button>
    </template>
  </FenetreModale>
</template>

<style scoped>
details { margin-bottom: 0.5rem; }
summary { cursor: pointer; font-weight: 600; color: var(--primaire); margin-bottom: 0.75rem; }
.doublon { background: var(--alerte-clair); border-radius: var(--rayon); padding: 1rem; }
.doublon p { margin: 0 0 0.4rem; }
.boutons { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.75rem; }
</style>
