<!--
  =============================================================================
  MISE EN PAGE PRINCIPALE (après connexion)
  =============================================================================
  - Menu latéral : seules les entrées autorisées par les permissions sont
    affichées (config/menu.js). Sur ordinateur, ☰ le réduit aux icônes (choix
    mémorisé sur le poste) ; sur tablette / smartphone, ☰ l'ouvre par-dessus.
  - Bandeau : titre de la page, sélecteur d'agence (si plusieurs, cahier E02),
    utilisateur connecté et déconnexion.
  - Bandeau orange si le pressing est suspendu (consultation seule).
  - Bandeau orange pendant les 7 derniers jours de la période d'essai.
  =============================================================================
-->
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { libelleEntree, MENU } from '@/config/menu'
import Icone from '@/components/Icone.vue'
import { apiNotifications } from '@/api'
import AvatarUtilisateur from '@/components/AvatarUtilisateur.vue'
import { date } from '@/utils/format'
import { joursRestantsEssai } from '@/utils/essai'

const store = useStore()
const route = useRoute()
const router = useRouter()

const menuOuvert = ref(false)
watch(() => route.fullPath, () => { menuOuvert.value = false })

// Menu réduit aux icônes (ordinateur seulement), mémorisé sur le poste
const CLE_MENU_REDUIT = 'pressing_menu_reduit'
const menuReduit = ref(localStorage.getItem(CLE_MENU_REDUIT) === '1')
watch(menuReduit, (v) => localStorage.setItem(CLE_MENU_REDUIT, v ? '1' : '0'))
const ecranEtroit = window.matchMedia('(max-width: 960px)')
function basculerMenu() {
  if (ecranEtroit.matches) menuOuvert.value = !menuOuvert.value
  else menuReduit.value = !menuReduit.value
}
const titreBouton = computed(() => (menuReduit.value ? 'Agrandir le menu' : 'Réduire le menu'))

const utilisateur = computed(() => store.state.auth.utilisateur)
const pressing = computed(() => utilisateur.value?.pressing)
const agences = computed(() => store.getters['auth/agences'])

/** Fin d'essai proche (7 jours ou moins) : texte du bandeau, sinon vide */
const avertissementEssai = computed(() => {
  const j = joursRestantsEssai(pressing.value?.finEssaiLe)
  if (j === null || j < 0 || j > 7) return ''
  const quand = j === 0 ? 'aujourd’hui à 23 h 59' : `dans ${j} jour${j > 1 ? 's' : ''} (le ${date(pressing.value.finEssaiLe)})`
  return `Votre période d’essai se termine ${quand}. Passé ce délai, l’application ne sera plus accessible : contactez le support pour continuer.`
})
const nomComplet = computed(() => store.getters['auth/nomComplet'])
const libelleRole = computed(() => utilisateur.value?.estAdminPlateforme
  ? 'Administrateur plateforme'
  : (utilisateur.value?.roles || []).map((r) => r.libelle).join(', '))

/** Mot de passe provisoire : le menu reste visible mais verrouillé jusqu'au changement */
const provisoire = computed(() => !!utilisateur.value?.doitChangerMdp)
function menuVerrouille() {
  store.dispatch('notifications/afficher', {
    type: 'avertissement',
    texte: 'Choisissez d’abord votre nouveau mot de passe (formulaire « Changer mon mot de passe ») : le menu se débloque ensuite.',
  })
  if (route.name !== 'profil') router.push({ name: 'profil', query: { obligatoire: '1' } })
}

const sections = computed(() =>
  MENU.map((s) => ({
    ...s,
    entrees: s.entrees
      .filter((e) => store.getters['auth/pageAccessible'](e))
      .map((e) => ({ ...e, libelle: libelleEntree(e, store.getters['auth/circuitSimple']) })),
  }))
    .filter((s) => s.entrees.length > 0),
)

const agenceId = computed({
  get: () => store.state.auth.agenceId || '',
  set: (v) => store.commit('auth/choisirAgence', v || null),
})

// Badge « Retraits du jour » : clients à prévenir aujourd'hui (agence choisie).
// Relu au changement de page ou d'agence, toutes les 2 minutes, et dès que
// l'écran Retraits du jour note un client prévenu (événement « retraits-maj »).
const badges = ref({})
const retraitsVisible = computed(() => sections.value.some((s) => s.entrees.some((e) => e.nom === 'retraits-du-jour')))
async function chargerBadges() {
  if (!retraitsVisible.value || provisoire.value) { badges.value = {}; return }
  try {
    const { aPrevenir } = await apiNotifications.compteur(store.state.auth.agenceId)
    badges.value = { 'retraits-du-jour': aPrevenir }
  } catch {
    // Badge indicatif : une erreur ne doit pas gêner la navigation
  }
}
watch([() => route.name, () => store.state.auth.agenceId, retraitsVisible], chargerBadges)
let minuterie = null
onMounted(() => {
  chargerBadges()
  minuterie = setInterval(chargerBadges, 2 * 60 * 1000)
  window.addEventListener('retraits-maj', chargerBadges)
})
onUnmounted(() => {
  clearInterval(minuterie)
  window.removeEventListener('retraits-maj', chargerBadges)
})

async function deconnexion() {
  await store.dispatch('auth/deconnexion')
  router.push({ name: 'connexion' })
}

// Au chargement : on relit le profil (droits ou agences modifiés entre-temps)
onMounted(() => store.dispatch('auth/rafraichirProfil').catch(() => {}))
</script>

<template>
  <div class="application" :class="{ 'menu-ouvert': menuOuvert, 'menu-reduit': menuReduit }">
    <aside class="lateral">
      <div class="marque">
        <img src="/marque/icone-192.png" alt="" width="40" height="40" />
        <div class="texte-marque">
          <strong>PRESSING SMART CI</strong>
          <span>{{ pressing ? pressing.nom : 'Administration' }}</span>
        </div>
      </div>
      <nav>
        <div v-for="s in sections" :key="s.section" class="section">
          <p class="titre-section">{{ s.section }}</p>
          <template v-for="e in s.entrees" :key="e.nom">
            <button v-if="provisoire" type="button" class="lien verrouille" :title="`${e.libelle} — changez d'abord votre mot de passe`" @click="menuVerrouille">
              <Icone :nom="e.icone" />
              <span class="libelle">{{ e.libelle }}</span>
              <Icone nom="cle" class="cadenas" />
            </button>
            <router-link v-else :to="{ name: e.nom }" class="lien" :title="menuReduit ? e.libelle : null">
              <Icone :nom="e.icone" />
              <span class="libelle">{{ e.libelle }}</span>
              <small v-if="e.aVenir" class="bientot">bientôt</small>
              <span v-else-if="badges[e.nom] != null" class="pastille" :class="{ vide: badges[e.nom] === 0 }"
                :title="badges[e.nom] === 0 ? 'Aucun client à prévenir aujourd’hui' : `${badges[e.nom]} client(s) à prévenir aujourd’hui`">{{ badges[e.nom] > 99 ? '99+' : badges[e.nom] }}</span>
            </router-link>
          </template>
        </div>
      </nav>
    </aside>
    <div class="voile" @click="menuOuvert = false"></div>

    <div class="principal">
      <header class="bandeau">
        <button class="btn-icone burger" type="button" :title="titreBouton" :aria-expanded="String(!menuReduit)" @click="basculerMenu"><Icone nom="menu" /></button>
        <h1 class="titre-page">{{ route.meta.titre }}</h1>

        <select v-if="agences.length > 1" v-model="agenceId" class="selecteur-agence" title="Agence">
          <option value="">Toutes mes agences</option>
          <option v-for="a in agences" :key="a.id" :value="a.id">{{ a.nom }}</option>
        </select>
        <span v-else-if="agences.length === 1" class="badge bleu">{{ agences[0].nom }}</span>

        <router-link :to="{ name: 'profil' }" class="utilisateur" title="Mon profil">
          <AvatarUtilisateur :utilisateur="utilisateur" taille="38" />
          <span class="infos">
            <strong>{{ nomComplet }}</strong>
            <small>{{ utilisateur?.matricule }} · {{ libelleRole }}</small>
          </span>
        </router-link>
        <button class="btn-icone" type="button" title="Se déconnecter" @click="deconnexion"><Icone nom="deconnexion" /></button>
      </header>

      <div v-if="pressing && pressing.statut !== 'ACTIF'" class="bandeau-suspendu">
        Votre pressing est suspendu : vous pouvez consulter vos données mais plus créer d'opérations.
        Contactez le support pour réactiver votre abonnement.
      </div>

      <div v-if="avertissementEssai" class="bandeau-suspendu" role="status">{{ avertissementEssai }}</div>

      <main class="contenu">
        <router-view />
      </main>
    </div>
  </div>
</template>

<style scoped>
.application { display: flex; min-height: 100vh; }
.lateral {
  width: 264px; flex-shrink: 0; background: #0f2a3d; color: #cbd5e1;
  position: sticky; top: 0; height: 100vh; overflow-y: auto; display: flex; flex-direction: column;
}
.marque { display: flex; align-items: center; gap: 0.75rem; padding: 1.1rem 1rem; border-bottom: 1px solid rgb(255 255 255 / 0.08); }
.marque img { border-radius: 10px; flex-shrink: 0; }
.marque strong { display: block; color: #fff; font-size: 0.92rem; letter-spacing: 0.02em; }
.marque span { display: block; font-size: 0.8rem; color: #94a3b8; }
nav { padding: 0.5rem 0.6rem 1.5rem; }
.titre-section { margin: 1rem 0.6rem 0.35rem; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
.lien {
  display: flex; align-items: center; gap: 0.7rem; padding: 0.65rem 0.75rem; min-height: 44px;
  border-radius: var(--rayon); color: #cbd5e1; text-decoration: none; font-weight: 500;
}
.lien:hover { background: rgb(255 255 255 / 0.06); color: #fff; }
.lien.router-link-active { background: var(--primaire); color: #fff; }
.lien.verrouille { width: 100%; border: 0; background: none; font: inherit; text-align: left; cursor: pointer; opacity: 0.55; }
.lien.verrouille .cadenas { margin-left: auto; width: 15px; height: 15px; }
.lien { position: relative; }
.pastille {
  margin-left: auto; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px;
  background: #dc2626; color: #fff; font-size: 0.72rem; font-weight: 700; line-height: 20px; text-align: center;
}
.pastille.vide { background: #475569; color: #e2e8f0; }
.bientot { margin-left: auto; font-size: 0.68rem; padding: 0.05rem 0.4rem; border-radius: 999px; background: rgb(255 255 255 / 0.1); color: #94a3b8; }

.principal { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.bandeau {
  display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 1.25rem; min-height: 64px;
  background: var(--surface); border-bottom: 1px solid var(--bordure); position: sticky; top: 0; z-index: 20;
}
.titre-page { margin: 0; font-size: 1.1rem; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.selecteur-agence { width: auto; max-width: 220px; }
.utilisateur { display: flex; align-items: center; gap: 0.6rem; text-decoration: none; color: inherit; padding: 0.25rem 0.5rem; border-radius: var(--rayon); }
.utilisateur:hover { background: var(--fond); }
.infos { display: flex; flex-direction: column; line-height: 1.2; }
.infos small { color: var(--texte-doux); font-size: 0.78rem; }
.bandeau-suspendu { background: var(--alerte-clair); color: var(--alerte); padding: 0.75rem 1.25rem; font-weight: 600; border-bottom: 1px solid #fcd34d; }
.contenu { padding: 1.5rem; max-width: 1400px; width: 100%; }
.voile { display: none; }

/* Menu réduit aux icônes (ordinateur) */
.lateral { transition: width 0.2s; overflow-x: hidden; }
@media (min-width: 961px) {
  .menu-reduit .lateral { width: 72px; }
  .menu-reduit .marque { justify-content: center; padding: 1.1rem 0; }
  .menu-reduit .texte-marque,
  .menu-reduit .libelle,
  .menu-reduit .bientot,
  .menu-reduit .cadenas { display: none; }
  .menu-reduit nav { padding: 0.5rem 0.6rem 1.5rem; }
  .menu-reduit .titre-section { height: 1px; margin: 0.6rem 0.4rem; overflow: hidden; color: transparent; background: rgb(255 255 255 / 0.1); }
  .menu-reduit .lien { justify-content: center; padding: 0.65rem 0; gap: 0; }
  /* Menu réduit : la pastille se pose sur le coin de l'icône */
  .menu-reduit .pastille { position: absolute; top: 3px; right: 6px; min-width: 17px; height: 17px; line-height: 17px; padding: 0 4px; font-size: 0.65rem; }
}
.texte-marque, .libelle { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }

/* Tablette et smartphone : menu escamotable */
@media (max-width: 960px) {
  .lateral { position: fixed; left: 0; top: 0; z-index: 40; transform: translateX(-100%); transition: transform 0.2s; }
  .menu-ouvert .lateral { transform: none; }
  .menu-ouvert .voile { display: block; position: fixed; inset: 0; z-index: 30; background: rgb(15 23 42 / 0.4); }
  .infos { display: none; }
  .contenu { padding: 1rem; }
}
@media (max-width: 560px) {
  .selecteur-agence { max-width: 140px; }
  .bandeau { padding: 0.5rem 0.75rem; gap: 0.4rem; }
}
</style>
