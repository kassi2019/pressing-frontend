<!--
  =============================================================================
  E14 — UTILISATEURS : personnel, rôles, agences autorisées
  =============================================================================
  - Le matricule (identifiant de connexion) est généré automatiquement à la
    création (ex. PSC-0006) et affiché pour être communiqué à l'employé.
  - Le mot de passe saisi est provisoire : l'employé le change à sa 1re connexion.
  - Un gérant a accès à toutes les agences ; les autres rôles seulement aux
    agences cochées.
  =============================================================================
-->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import { apiParametres } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer } from '@/utils/alertes'
import { dateHeure } from '@/utils/format'
import FenetreModale from '@/components/FenetreModale.vue'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const utilisateurs = ref([])
const roles = ref([])
const agences = ref([])
const recherche = ref('')
const modale = ref(null)
const modaleMdp = ref(null) // { utilisateur, motDePasse }
const erreur = ref('')
const enCours = ref(false)

const moi = computed(() => store.state.auth.utilisateur)
const filtres = computed(() => {
  const r = recherche.value.trim().toLowerCase()
  if (!r) return utilisateurs.value
  return utilisateurs.value.filter((u) =>
    [u.matricule, u.nom, u.prenoms, u.telephone, ...u.roles.map((x) => x.libelle)].some((v) => v?.toLowerCase().includes(r)))
})
const roleGerantChoisi = computed(() => roles.value.some((r) => r.code === 'GERANT' && modale.value?.roleIds.includes(r.id)))

async function charger() {
  try {
    ;[utilisateurs.value, roles.value, agences.value] = await Promise.all([
      apiParametres.utilisateurs(), apiParametres.roles(), apiParametres.agences(),
    ])
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
onMounted(charger)

/** Création : la fenêtre reste ouverte sur le message de réussite (voir FenetreModale) */
const succes = ref('')
/** Utilisateur créé : matricule à communiquer */
const cree = ref(null)
function fermer() {
  modale.value = null
  succes.value = ''
}

function ouvrir(u = null) {
  erreur.value = ''
  succes.value = ''
  modale.value = u
    ? { id: u.id, matricule: u.matricule, nom: u.nom, prenoms: u.prenoms || '', telephone: u.telephone || '', email: u.email || '',
        remiseMaxPct: Number(u.remiseMaxPct), roleIds: u.roles.map((r) => r.id), agenceIds: u.agences.map((a) => a.id) }
    : { nom: '', prenoms: '', telephone: '', email: '', remiseMaxPct: 0, roleIds: [], agenceIds: agences.value.length === 1 ? [agences.value[0].id] : [], motDePasse: '' }
}

async function enregistrer() {
  erreur.value = ''
  if (modale.value.roleIds.length === 0) { erreur.value = 'Choisissez au moins un rôle.'; return }
  if (!roleGerantChoisi.value && modale.value.agenceIds.length === 0) { erreur.value = 'Choisissez au moins une agence.'; return }
  enCours.value = true
  const { id, matricule, ...donnees } = modale.value
  for (const c of ['prenoms', 'telephone', 'email']) if (!donnees[c]) donnees[c] = undefined
  donnees.remiseMaxPct = Number(donnees.remiseMaxPct || 0)
  try {
    if (id) {
      const { message } = await apiParametres.modifierUtilisateur(id, donnees)
      store.dispatch('notifications/succes', message)
      modale.value = null
    } else {
      cree.value = await apiParametres.creerUtilisateur(donnees).then((r) => r.data)
      succes.value = `Utilisateur ${[cree.value.prenoms, cree.value.nom].filter(Boolean).join(' ')} créé.`
    }
    await charger()
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}

async function basculer(u) {
  const action = u.actif ? 'Désactiver' : 'Réactiver'
  const ok = await confirmer(`${action} le compte ${u.matricule} ?`,
    u.actif ? "L'utilisateur sera déconnecté et ne pourra plus se connecter. Son historique est conservé." : '',
    { danger: u.actif, bouton: action })
  if (!ok) return
  try {
    const { message } = await apiParametres.modifierUtilisateur(u.id, { actif: !u.actif })
    store.dispatch('notifications/succes', message)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

async function reinitialiser() {
  enCours.value = true
  erreur.value = ''
  try {
    const { message } = await apiParametres.reinitialiserMotDePasse(modaleMdp.value.utilisateur.id, modaleMdp.value.motDePasse)
    store.dispatch('notifications/succes', message)
    modaleMdp.value = null
    await charger()
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}

function basculerDansListe(liste, id) {
  const i = liste.indexOf(id)
  i >= 0 ? liste.splice(i, 1) : liste.push(id)
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Utilisateurs</h1>
      <p>Personnel du pressing, rôles et agences autorisées.</p>
    </div>
    <div class="actions-entete">
      <input v-model="recherche" type="search" placeholder="Rechercher (matricule, nom, rôle…)" />
      <button class="btn" @click="ouvrir()"><Icone nom="plus" /> Nouvel utilisateur</button>
    </div>
  </div>

  <div class="tableau-conteneur">
    <table>
      <thead><tr><th>Matricule</th><th>Nom</th><th>Rôle(s)</th><th>Agence(s)</th><th>Dernière connexion</th><th>État</th><th></th></tr></thead>
      <tbody>
        <tr v-for="u in filtres" :key="u.id" :class="{ inactif: !u.actif }">
          <td class="mono">{{ u.matricule }}</td>
          <td><strong>{{ [u.prenoms, u.nom].filter(Boolean).join(' ') }}</strong><br /><span class="doux">{{ u.telephone || u.email || '' }}</span></td>
          <td><div class="badges"><span v-for="r in u.roles" :key="r.id" class="badge bleu">{{ r.libelle }}</span></div></td>
          <td class="doux">{{ u.roles.some((r) => r.code === 'GERANT') ? 'Toutes' : u.agences.map((a) => a.nom).join(', ') || '—' }}</td>
          <td class="doux">{{ dateHeure(u.derniereConnexion) }}</td>
          <td>
            <span v-if="!u.actif" class="badge">Inactif</span>
            <span v-else-if="u.bloqueJusquA && new Date(u.bloqueJusquA) > new Date()" class="badge rouge">Bloqué</span>
            <span v-else-if="u.doitChangerMdp" class="badge orange">Mot de passe provisoire</span>
            <span v-else class="badge vert">Actif</span>
          </td>
          <td class="actions">
            <button class="btn secondaire petit" @click="ouvrir(u)"><Icone nom="modifier" /> Modifier</button>
            <button class="btn secondaire petit" title="Réinitialiser le mot de passe" @click="erreur = ''; modaleMdp = { utilisateur: u, motDePasse: '' }"><Icone nom="cle" /></button>
            <button v-if="u.id !== moi?.id" class="btn secondaire petit" @click="basculer(u)">{{ u.actif ? 'Désactiver' : 'Réactiver' }}</button>
          </td>
        </tr>
        <tr v-if="filtres.length === 0"><td colspan="7" class="vide">Aucun utilisateur.</td></tr>
      </tbody>
    </table>
  </div>

  <!-- Création / modification -->
  <FenetreModale v-if="modale" large :titre="modale.id ? `Modifier ${modale.matricule}` : 'Nouvel utilisateur'"
    :succes="succes" autre="Ajouter un autre utilisateur" @nouveau="ouvrir()" @fermer="fermer">
    <template #succes>
      <div v-if="cree" class="a-communiquer">
        <p>Communiquez ces informations à la personne :</p>
        <p>Matricule : <strong class="mono matricule">{{ cree.matricule }}</strong></p>
        <p class="doux">Mot de passe : celui que vous venez de saisir (provisoire, à changer à la 1re connexion).</p>
      </div>
    </template>
    <form id="form-utilisateur" @submit.prevent="enregistrer">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <p v-if="!modale.id" class="doux info">Le matricule de connexion sera généré automatiquement.</p>
      <div class="grille-2">
        <div class="champ"><label>Nom *</label><input v-model="modale.nom" required maxlength="80" /></div>
        <div class="champ"><label>Prénoms</label><input v-model="modale.prenoms" maxlength="120" /></div>
        <div class="champ"><label>Téléphone</label><input v-model="modale.telephone" maxlength="30" /></div>
        <div class="champ"><label>E-mail</label><input v-model="modale.email" type="email" maxlength="180" /></div>
      </div>

      <div class="grille-2">
        <fieldset>
          <legend>Rôle(s) *</legend>
          <label v-for="r in roles" :key="r.id" class="case choix">
            <input type="checkbox" :checked="modale.roleIds.includes(r.id)" @change="basculerDansListe(modale.roleIds, r.id)" />
            <span><strong>{{ r.libelle }}</strong><br /><small class="doux">{{ r.description }}</small></span>
          </label>
        </fieldset>
        <fieldset>
          <legend>Agence(s) autorisée(s)</legend>
          <p v-if="roleGerantChoisi" class="doux">Un gérant a accès à toutes les agences.</p>
          <template v-else>
            <label v-for="a in agences.filter((x) => x.actif)" :key="a.id" class="case">
              <input type="checkbox" :checked="modale.agenceIds.includes(a.id)" @change="basculerDansListe(modale.agenceIds, a.id)" />
              {{ a.nom }} <span class="mono doux">{{ a.code }}</span>
            </label>
          </template>
          <div class="champ remise">
            <label>Remise maximale autorisée (%)</label>
            <input v-model="modale.remiseMaxPct" type="number" min="0" max="100" step="0.5" />
            <p class="aide">Au-delà, la remise exige la permission « remise exceptionnelle ».</p>
          </div>
        </fieldset>
      </div>

      <div v-if="!modale.id" class="champ">
        <label>Mot de passe provisoire *</label>
        <ChampMotDePasse v-model="modale.motDePasse" autocomplete="new-password" />
        <p class="aide">8 caractères minimum, dont une lettre et un chiffre. À changer par l'employé à sa 1re connexion.</p>
      </div>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="modale = null">Annuler</button>
      <button class="btn" type="submit" form="form-utilisateur" :disabled="enCours">{{ enCours ? 'Enregistrement…' : 'Enregistrer' }}</button>
    </template>
  </FenetreModale>

  <!-- Réinitialisation du mot de passe -->
  <FenetreModale v-if="modaleMdp" :titre="`Mot de passe de ${modaleMdp.utilisateur.matricule}`" @fermer="modaleMdp = null">
    <form id="form-mdp" @submit.prevent="reinitialiser">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <p class="doux">Le nouveau mot de passe est provisoire : l'utilisateur devra le changer à sa prochaine connexion. Ses sessions en cours sont fermées et son compte est débloqué.</p>
      <div class="champ">
        <label>Nouveau mot de passe *</label>
        <ChampMotDePasse v-model="modaleMdp.motDePasse" autocomplete="new-password" />
      </div>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="modaleMdp = null">Annuler</button>
      <button class="btn" type="submit" form="form-mdp" :disabled="enCours">Réinitialiser</button>
    </template>
  </FenetreModale>
</template>

<style scoped>
.actions-entete { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.actions-entete input { width: 280px; }
fieldset { border: 1px solid var(--bordure); border-radius: var(--rayon); padding: 0.75rem 1rem; margin: 0 0 1rem; }
legend { font-weight: 600; font-size: 0.9rem; padding: 0 0.35rem; }
.choix { align-items: flex-start; }
.choix input { margin-top: 0.15rem; }
.remise { margin: 1rem 0 0; }
.info { background: var(--primaire-clair); color: var(--primaire); padding: 0.6rem 0.9rem; border-radius: var(--rayon); margin-top: 0; }
@media (max-width: 720px) { .actions-entete input { width: 100%; } }
</style>
