<!--
  =============================================================================
  E14 — AGENCES : liste, création, modification, activation / désactivation
  =============================================================================
  Le code de l'agence (ex. MAR) apparaît dans les numéros de commande :
  PSC-MAR-2026-000125.
  =============================================================================
-->
<script setup>
import { onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import { apiParametres } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer } from '@/utils/alertes'
import FenetreModale from '@/components/FenetreModale.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const agences = ref([])
const chargement = ref(true)
const modale = ref(null) // { id?, code, nom, adresse, telephone, horaires }
const erreur = ref('')
const enCours = ref(false)

async function charger() {
  chargement.value = true
  try {
    agences.value = await apiParametres.agences()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
onMounted(charger)

/** Création : la fenêtre reste ouverte sur le message de réussite (voir FenetreModale) */
const succes = ref('')
function fermer() {
  modale.value = null
  succes.value = ''
}

function ouvrir(agence = null) {
  erreur.value = ''
  succes.value = ''
  modale.value = agence
    ? { id: agence.id, code: agence.code, nom: agence.nom, adresse: agence.adresse || '', telephone: agence.telephone || '', horaires: agence.horaires || '' }
    : { code: '', nom: '', adresse: '', telephone: '', horaires: '' }
}

async function enregistrer() {
  erreur.value = ''
  enCours.value = true
  const { id, ...donnees } = modale.value
  try {
    const { message } = id ? await apiParametres.modifierAgence(id, donnees) : await apiParametres.creerAgence(donnees)
    if (id) {
      store.dispatch('notifications/succes', message)
      modale.value = null
    } else {
      succes.value = `Agence « ${donnees.nom} » créée.`
    }
    await charger()
    store.dispatch('auth/rafraichirProfil') // le sélecteur d'agence du bandeau
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}

async function basculer(agence) {
  const action = agence.actif ? 'Désactiver' : 'Réactiver'
  const ok = await confirmer(`${action} l'agence ${agence.nom} ?`,
    agence.actif ? 'Elle ne pourra plus recevoir de nouvelles commandes. Son historique est conservé.' : '',
    { danger: agence.actif, bouton: action })
  if (!ok) return
  try {
    const { message } = await apiParametres.modifierAgence(agence.id, { actif: !agence.actif })
    store.dispatch('notifications/succes', message)
    await charger()
    store.dispatch('auth/rafraichirProfil')
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Agences</h1>
      <p>Points de dépôt de votre pressing.</p>
    </div>
    <button class="btn" @click="ouvrir()"><Icone nom="plus" /> Nouvelle agence</button>
  </div>

  <div class="tableau-conteneur">
    <table>
      <thead><tr><th>Code</th><th>Nom</th><th>Adresse</th><th>Téléphone</th><th>Horaires</th><th>État</th><th></th></tr></thead>
      <tbody>
        <tr v-for="a in agences" :key="a.id" :class="{ inactif: !a.actif }">
          <td class="mono">{{ a.code }}</td>
          <td><strong>{{ a.nom }}</strong></td>
          <td>{{ a.adresse || '—' }}</td>
          <td>{{ a.telephone || '—' }}</td>
          <td class="doux">{{ a.horaires || '—' }}</td>
          <td><span class="badge" :class="a.actif ? 'vert' : ''">{{ a.actif ? 'Active' : 'Inactive' }}</span></td>
          <td class="actions">
            <button class="btn secondaire petit" @click="ouvrir(a)"><Icone nom="modifier" /> Modifier</button>
            <button class="btn secondaire petit" @click="basculer(a)">{{ a.actif ? 'Désactiver' : 'Réactiver' }}</button>
          </td>
        </tr>
        <tr v-if="!chargement && agences.length === 0"><td colspan="7" class="vide">Aucune agence.</td></tr>
      </tbody>
    </table>
  </div>

  <FenetreModale v-if="modale" :titre="modale.id ? `Modifier l'agence ${modale.nom}` : 'Nouvelle agence'"
    :succes="succes" autre="Ajouter une autre agence" @nouveau="ouvrir()" @fermer="fermer">
    <form id="form-agence" @submit.prevent="enregistrer">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <div class="grille-2">
        <div class="champ">
          <label>Code *</label>
          <input v-model="modale.code" class="mono" required maxlength="10" pattern="[A-Za-z0-9]{2,10}" placeholder="MAR" style="text-transform: uppercase" />
          <p class="aide">2 à 10 lettres ou chiffres, utilisé dans les numéros de commande.</p>
        </div>
        <div class="champ"><label>Nom *</label><input v-model="modale.nom" required maxlength="120" placeholder="Marcory" /></div>
      </div>
      <div class="champ"><label>Adresse</label><input v-model="modale.adresse" maxlength="300" /></div>
      <div class="grille-2">
        <div class="champ"><label>Téléphone</label><input v-model="modale.telephone" maxlength="30" /></div>
        <div class="champ"><label>Horaires</label><input v-model="modale.horaires" maxlength="1000" placeholder="Lun-Sam 7h30-19h30" /></div>
      </div>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="modale = null">Annuler</button>
      <button class="btn" type="submit" form="form-agence" :disabled="enCours">{{ enCours ? 'Enregistrement…' : 'Enregistrer' }}</button>
    </template>
  </FenetreModale>
</template>
