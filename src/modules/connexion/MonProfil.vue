<!--
  MON PROFIL : photo, nom et coordonnées, changement de mot de passe.
  Le matricule, les rôles, agences et menus restent gérés par le gérant.
  Si le mot de passe est provisoire (création du compte ou réinitialisation),
  l'utilisateur est redirigé ici et doit le changer avant de continuer.
-->
<script setup>
import { computed, ref } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { apiAuth, apiProfil } from '@/api'
import { messageErreur } from '@/api/http'
import { compresserPhoto } from '@/utils/photos'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'
import AvatarUtilisateur from '@/components/AvatarUtilisateur.vue'
import Icone from '@/components/Icone.vue'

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

/* ---------- Photo de profil ---------- */
const champPhoto = ref(null)
const envoiPhoto = ref(false)

async function choisirPhoto(evenement) {
  const fichier = evenement.target.files?.[0]
  evenement.target.value = ''
  if (!fichier) return
  envoiPhoto.value = true
  try {
    const { data, message } = await apiProfil.changerPhoto(await compresserPhoto(fichier, 512))
    store.commit('auth/majUtilisateur', data)
    store.dispatch('notifications/succes', message)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    envoiPhoto.value = false
  }
}

async function retirerPhoto() {
  envoiPhoto.value = true
  try {
    const { data, message } = await apiProfil.retirerPhoto()
    store.commit('auth/majUtilisateur', data)
    store.dispatch('notifications/succes', message)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    envoiPhoto.value = false
  }
}

/* ---------- Nom et coordonnées ---------- */
const edition = ref(null) // { nom, prenoms, telephone, email } pendant la modification
const erreurInfos = ref('')
const enCoursInfos = ref(false)

function modifierInfos() {
  const u = utilisateur.value
  erreurInfos.value = ''
  edition.value = { nom: u.nom || '', prenoms: u.prenoms || '', telephone: u.telephone || '', email: u.email || '' }
}

async function enregistrerInfos() {
  erreurInfos.value = ''
  if (!edition.value.nom.trim()) { erreurInfos.value = 'Le nom est obligatoire.'; return }
  enCoursInfos.value = true
  try {
    const { data, message } = await apiProfil.modifier({ ...edition.value })
    store.commit('auth/majUtilisateur', data)
    store.dispatch('notifications/succes', message)
    edition.value = null
  } catch (e) {
    erreurInfos.value = messageErreur(e)
  } finally {
    enCoursInfos.value = false
  }
}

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
      <div class="entete-carte">
        <h2>Mes informations</h2>
        <button v-if="!edition" class="btn secondaire petit" type="button" @click="modifierInfos"><Icone nom="modifier" /> Modifier</button>
      </div>

      <div class="photo-profil">
        <AvatarUtilisateur :utilisateur="utilisateur" taille="88" />
        <div class="photo-actions">
          <input ref="champPhoto" type="file" accept="image/*" hidden @change="choisirPhoto" />
          <button class="btn secondaire petit" type="button" :disabled="envoiPhoto" @click="champPhoto.click()">
            {{ envoiPhoto ? 'Envoi…' : utilisateur?.aPhoto ? 'Changer la photo' : 'Ajouter une photo' }}
          </button>
          <button v-if="utilisateur?.aPhoto" class="btn secondaire petit" type="button" :disabled="envoiPhoto" @click="retirerPhoto">Retirer</button>
          <p class="aide">JPEG, PNG ou WebP. La photo est réduite automatiquement.</p>
        </div>
      </div>

      <form v-if="edition" class="edition" @submit.prevent="enregistrerInfos">
        <div v-if="erreurInfos" class="erreur-formulaire" role="alert">{{ erreurInfos }}</div>
        <div class="grille-2">
          <div class="champ"><label for="nom">Nom *</label><input id="nom" v-model="edition.nom" required maxlength="80" /></div>
          <div class="champ"><label for="prenoms">Prénoms</label><input id="prenoms" v-model="edition.prenoms" maxlength="120" /></div>
          <div class="champ"><label for="telephone">Téléphone</label><input id="telephone" v-model="edition.telephone" maxlength="30" /></div>
          <div class="champ"><label for="email">E-mail</label><input id="email" v-model="edition.email" type="email" maxlength="180" /></div>
        </div>
        <div class="boutons">
          <button class="btn secondaire" type="button" @click="edition = null">Annuler</button>
          <button class="btn" type="submit" :disabled="enCoursInfos">{{ enCoursInfos ? 'Enregistrement…' : 'Enregistrer' }}</button>
        </div>
      </form>

      <dl v-else>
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
.entete-carte { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.entete-carte h2 { margin: 0; }
.photo-profil { display: flex; align-items: center; gap: 1rem; margin: 1rem 0 1.25rem; }
.photo-actions { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; }
.photo-actions .aide { flex-basis: 100%; margin: 0; }
.boutons { display: flex; justify-content: flex-end; gap: 0.5rem; }
.avertissement { background: var(--alerte-clair); color: var(--alerte); padding: 0.75rem 1rem; border-radius: var(--rayon); margin-bottom: 1rem; font-weight: 600; }
</style>
