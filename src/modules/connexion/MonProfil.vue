<!--
  MON PROFIL : informations du compte et changement de mot de passe.
  Si le mot de passe est provisoire (création du compte ou réinitialisation),
  l'utilisateur est redirigé ici et doit le changer avant de continuer.
-->
<script setup>
import { computed, ref } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { apiAuth } from '@/api'
import { messageErreur } from '@/api/http'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'

const store = useStore()
const route = useRoute()
const router = useRouter()

const utilisateur = computed(() => store.state.auth.utilisateur)
const obligatoire = computed(() => utilisateur.value?.doitChangerMdp)

const ancien = ref('')
const nouveau = ref('')
const confirmation = ref('')
const erreur = ref('')
const enCours = ref(false)

async function changer() {
  erreur.value = ''
  if (nouveau.value !== confirmation.value) {
    erreur.value = 'La confirmation ne correspond pas au nouveau mot de passe.'
    return
  }
  enCours.value = true
  try {
    const { message } = await apiAuth.changerMotDePasse(ancien.value, nouveau.value)
    await store.dispatch('auth/rafraichirProfil')
    store.dispatch('notifications/succes', message)
    ancien.value = nouveau.value = confirmation.value = ''
    if (route.query.obligatoire) router.replace({ name: 'accueil' })
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Mon profil</h1>
      <p>Votre matricule de connexion : <span class="mono">{{ utilisateur?.matricule }}</span></p>
    </div>
  </div>

  <div class="grille-2 colonnes">
    <section class="carte">
      <h2>Mes informations</h2>
      <dl>
        <dt>Nom</dt><dd>{{ store.getters['auth/nomComplet'] }}</dd>
        <dt>Pressing</dt><dd>{{ utilisateur?.pressing?.nom || 'Administration de la plateforme' }}</dd>
        <dt>Rôle(s)</dt>
        <dd>
          <span v-if="utilisateur?.estAdminPlateforme" class="badge bleu">Administrateur plateforme</span>
          <span v-for="r in utilisateur?.roles" :key="r.code" class="badge bleu">{{ r.libelle }}</span>
        </dd>
        <dt>Agence(s)</dt><dd>{{ (utilisateur?.agences || []).map((a) => a.nom).join(', ') || '—' }}</dd>
        <dt>Téléphone</dt><dd>{{ utilisateur?.telephone || '—' }}</dd>
        <dt>E-mail</dt><dd>{{ utilisateur?.email || '—' }}</dd>
      </dl>
    </section>

    <form class="carte" @submit.prevent="changer">
      <h2>Changer mon mot de passe</h2>
      <div v-if="obligatoire" class="avertissement">
        Votre mot de passe est provisoire. Saisissez-le dans « Mot de passe actuel » (celui avec lequel
        vous venez de vous connecter), puis choisissez le vôtre : le menu se débloque ensuite.
      </div>
      <div v-if="erreur" class="erreur-formulaire" role="alert">{{ erreur }}</div>
      <div class="champ">
        <label for="ancien">Mot de passe actuel</label>
        <ChampMotDePasse id="ancien" v-model="ancien" />
      </div>
      <div class="champ">
        <label for="nouveau">Nouveau mot de passe</label>
        <ChampMotDePasse id="nouveau" v-model="nouveau" autocomplete="new-password" />
        <p class="aide">8 caractères minimum, dont au moins une lettre et un chiffre.</p>
      </div>
      <div class="champ">
        <label for="confirmation">Confirmer le nouveau mot de passe</label>
        <ChampMotDePasse id="confirmation" v-model="confirmation" autocomplete="new-password" />
      </div>
      <button class="btn" type="submit" :disabled="enCours">{{ enCours ? 'Enregistrement…' : 'Enregistrer' }}</button>
    </form>
  </div>
</template>

<style scoped>
.colonnes { gap: 1rem; align-items: start; }
.colonnes .carte + .carte { margin-top: 0; }
dl { display: grid; grid-template-columns: 110px 1fr; gap: 0.6rem 1rem; margin: 0; }
dt { color: var(--texte-doux); font-size: 0.9rem; }
dd { margin: 0; display: flex; flex-wrap: wrap; gap: 0.3rem; }
.avertissement { background: var(--alerte-clair); color: var(--alerte); padding: 0.75rem 1rem; border-radius: var(--rayon); margin-bottom: 1rem; font-weight: 600; }
</style>
