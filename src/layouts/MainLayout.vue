<!--
  =============================================================================
  MISE EN PAGE PRINCIPALE (après connexion)
  =============================================================================
  - Menu latéral : seules les entrées autorisées par les permissions sont
    affichées (config/menu.js). Sur tablette / smartphone, il s'ouvre avec ☰.
  - Bandeau : titre de la page, sélecteur d'agence (si plusieurs, cahier E02),
    utilisateur connecté et déconnexion.
  - Bandeau orange si le pressing est suspendu (consultation seule).
  - Bandeau orange pendant les 7 derniers jours de la période d'essai.
  =============================================================================
-->
<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { libelleEntree, MENU } from '@/config/menu'
import Icone from '@/components/Icone.vue'
import { date } from '@/utils/format'
import { joursRestantsEssai } from '@/utils/essai'

const store = useStore()
const route = useRoute()
const router = useRouter()

const menuOuvert = ref(false)
watch(() => route.fullPath, () => { menuOuvert.value = false })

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
const initiales = computed(() => nomComplet.value.split(' ').map((m) => m[0]).slice(0, 2).join('').toUpperCase())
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

async function deconnexion() {
  await store.dispatch('auth/deconnexion')
  router.push({ name: 'connexion' })
}

// Au chargement : on relit le profil (droits ou agences modifiés entre-temps)
onMounted(() => store.dispatch('auth/rafraichirProfil').catch(() => {}))
</script>

<template>
  <div class="application" :class="{ 'menu-ouvert': menuOuvert }">
    <aside class="lateral">
      <div class="marque">
        <img src="/marque/icone-192.png" alt="" width="40" height="40" />
        <div>
          <strong>PRESSING SMART CI</strong>
          <span>{{ pressing ? pressing.nom : 'Administration' }}</span>
        </div>
      </div>
      <nav>
        <div v-for="s in sections" :key="s.section" class="section">
          <p class="titre-section">{{ s.section }}</p>
          <template v-for="e in s.entrees" :key="e.nom">
            <button v-if="provisoire" type="button" class="lien verrouille" title="Changez d'abord votre mot de passe" @click="menuVerrouille">
              <Icone :nom="e.icone" />
              <span>{{ e.libelle }}</span>
              <Icone nom="cle" class="cadenas" />
            </button>
            <router-link v-else :to="{ name: e.nom }" class="lien">
              <Icone :nom="e.icone" />
              <span>{{ e.libelle }}</span>
              <small v-if="e.aVenir" class="bientot">bientôt</small>
            </router-link>
          </template>
        </div>
      </nav>
    </aside>
    <div class="voile" @click="menuOuvert = false"></div>

    <div class="principal">
      <header class="bandeau">
        <button class="btn-icone burger" type="button" title="Menu" @click="menuOuvert = !menuOuvert"><Icone nom="menu" /></button>
        <h1 class="titre-page">{{ route.meta.titre }}</h1>

        <select v-if="agences.length > 1" v-model="agenceId" class="selecteur-agence" title="Agence">
          <option value="">Toutes mes agences</option>
          <option v-for="a in agences" :key="a.id" :value="a.id">{{ a.nom }}</option>
        </select>
        <span v-else-if="agences.length === 1" class="badge bleu">{{ agences[0].nom }}</span>

        <router-link :to="{ name: 'profil' }" class="utilisateur" title="Mon profil">
          <span class="avatar">{{ initiales }}</span>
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
.bientot { margin-left: auto; font-size: 0.68rem; padding: 0.05rem 0.4rem; border-radius: 999px; background: rgb(255 255 255 / 0.1); color: #94a3b8; }

.principal { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.bandeau {
  display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 1.25rem; min-height: 64px;
  background: var(--surface); border-bottom: 1px solid var(--bordure); position: sticky; top: 0; z-index: 20;
}
.burger { display: none; }
.titre-page { margin: 0; font-size: 1.1rem; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.selecteur-agence { width: auto; max-width: 220px; }
.utilisateur { display: flex; align-items: center; gap: 0.6rem; text-decoration: none; color: inherit; padding: 0.25rem 0.5rem; border-radius: var(--rayon); }
.utilisateur:hover { background: var(--fond); }
.avatar { width: 38px; height: 38px; border-radius: 50%; background: var(--primaire-clair); color: var(--primaire); display: grid; place-items: center; font-weight: 700; font-size: 0.9rem; }
.infos { display: flex; flex-direction: column; line-height: 1.2; }
.infos small { color: var(--texte-doux); font-size: 0.78rem; }
.bandeau-suspendu { background: var(--alerte-clair); color: var(--alerte); padding: 0.75rem 1.25rem; font-weight: 600; border-bottom: 1px solid #fcd34d; }
.contenu { padding: 1.5rem; max-width: 1400px; width: 100%; }
.voile { display: none; }

/* Tablette et smartphone : menu escamotable */
@media (max-width: 960px) {
  .lateral { position: fixed; left: 0; top: 0; z-index: 40; transform: translateX(-100%); transition: transform 0.2s; }
  .menu-ouvert .lateral { transform: none; }
  .menu-ouvert .voile { display: block; position: fixed; inset: 0; z-index: 30; background: rgb(15 23 42 / 0.4); }
  .burger { display: inline-flex; }
  .infos { display: none; }
  .contenu { padding: 1rem; }
}
@media (max-width: 560px) {
  .selecteur-agence { max-width: 140px; }
  .bandeau { padding: 0.5rem 0.75rem; gap: 0.4rem; }
}
</style>
