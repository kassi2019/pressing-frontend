<!--
  =============================================================================
  E15 — FORMULES D'ABONNEMENT (forfaits de la plateforme)
  =============================================================================
  Prix mensuel et limites : agences actives, utilisateurs actifs, commandes
  par mois (case vide = illimité).
  Modifier une formule ne change pas les abonnements en cours : leurs
  conditions ont été copiées à la souscription. La nouvelle version vaut pour
  les prochaines souscriptions et les renouvellements.
  =============================================================================
-->
<script setup>
import { onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import { apiAdmin } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer } from '@/utils/alertes'
import { limite, montant } from '@/utils/format'
import FenetreModale from '@/components/FenetreModale.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const formules = ref([])
const chargement = ref(true)
const modale = ref(null)
const erreur = ref('')
const enCours = ref(false)

async function charger() {
  chargement.value = true
  try {
    formules.value = await apiAdmin.formules()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
onMounted(charger)

/** Champ vide → null (illimité) */
const entierOuIllimite = (v) => (v === '' || v === null || v === undefined ? null : Number(v))
const champ = (v) => (v == null ? '' : v)

/** Création : la fenêtre reste ouverte sur le message de réussite (voir FenetreModale) */
const succes = ref('')
function fermer() {
  modale.value = null
  succes.value = ''
}

function ouvrir(f = null) {
  erreur.value = ''
  succes.value = ''
  modale.value = {
    id: f?.id,
    nbAbonnes: f?.nbAbonnes ?? 0,
    code: f?.code || '',
    libelle: f?.libelle || '',
    prixMensuel: f ? Number(f.prixMensuel) : '',
    maxAgences: champ(f ? f.maxAgences : 1),
    maxUtilisateurs: champ(f ? f.maxUtilisateurs : 5),
    maxCommandesParMois: champ(f?.maxCommandesParMois),
  }
}

async function enregistrer() {
  erreur.value = ''
  enCours.value = true
  const { id, code, ...reste } = modale.value
  const donnees = {
    libelle: reste.libelle,
    prixMensuel: Number(reste.prixMensuel),
    maxAgences: entierOuIllimite(reste.maxAgences),
    maxUtilisateurs: entierOuIllimite(reste.maxUtilisateurs),
    maxCommandesParMois: entierOuIllimite(reste.maxCommandesParMois),
  }
  try {
    const { message } = id ? await apiAdmin.modifierFormule(id, donnees) : await apiAdmin.creerFormule({ code, ...donnees })
    if (id) {
      store.dispatch('notifications/succes', message)
      modale.value = null
    } else {
      succes.value = `Formule « ${donnees.libelle} » créée.`
    }
    await charger()
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}

async function basculer(f) {
  if (f.actif && !(await confirmer(`Désactiver la formule ${f.libelle} ?`,
    `Elle ne sera plus proposée. Les ${f.nbAbonnes} pressing(s) abonné(s) la gardent jusqu'à leur renouvellement.`, { bouton: 'Désactiver' }))) return
  try {
    const { message } = await apiAdmin.modifierFormule(f.id, { actif: !f.actif })
    store.dispatch('notifications/succes', message)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Formules d'abonnement</h1>
      <p>Prix et limites proposés aux pressings. Une modification ne touche pas les abonnements en cours.</p>
    </div>
    <button class="btn" type="button" @click="ouvrir()"><Icone nom="plus" /> Nouvelle formule</button>
  </div>

  <div class="tableau-conteneur">
    <table>
      <thead>
        <tr><th>Code</th><th>Formule</th><th class="d">Prix / mois</th><th class="d">Agences</th><th class="d">Utilisateurs</th><th class="d">Commandes / mois</th><th class="d">Abonnés</th><th>État</th><th></th></tr>
      </thead>
      <tbody>
        <tr v-for="f in formules" :key="f.id" :class="{ inactif: !f.actif }">
          <td class="mono">{{ f.code }}</td>
          <td><strong>{{ f.libelle }}</strong></td>
          <td class="d">{{ montant(f.prixMensuel) }}</td>
          <td class="d">{{ limite(f.maxAgences) }}</td>
          <td class="d">{{ limite(f.maxUtilisateurs) }}</td>
          <td class="d">{{ limite(f.maxCommandesParMois) }}</td>
          <td class="d">{{ f.nbAbonnes }}</td>
          <td><span class="badge" :class="f.actif ? 'vert' : ''">{{ f.actif ? 'Proposée' : 'Désactivée' }}</span></td>
          <td class="actions">
            <button class="btn secondaire petit" type="button" @click="ouvrir(f)"><Icone nom="modifier" /> Modifier</button>
            <button class="btn secondaire petit" type="button" @click="basculer(f)">{{ f.actif ? 'Désactiver' : 'Réactiver' }}</button>
          </td>
        </tr>
        <tr v-if="!chargement && formules.length === 0"><td colspan="9" class="vide">Aucune formule.</td></tr>
      </tbody>
    </table>
  </div>

  <FenetreModale v-if="modale" :titre="modale.id ? `Modifier la formule ${modale.libelle}` : 'Nouvelle formule'"
    :succes="succes" autre="Ajouter une autre formule" @nouveau="ouvrir()" @fermer="fermer">
    <form id="form-formule" @submit.prevent="enregistrer">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <p v-if="modale.id && modale.nbAbonnes" class="info">
        {{ modale.nbAbonnes }} pressing(s) abonné(s) gardent leurs conditions actuelles jusqu'à leur renouvellement.
      </p>
      <div class="grille-2">
        <div class="champ">
          <label for="f-code">Code *</label>
          <input id="f-code" v-model="modale.code" class="mono" required maxlength="30" pattern="[A-Za-z0-9_]{2,30}"
                 :disabled="!!modale.id" placeholder="ESSENTIEL" style="text-transform: uppercase" />
          <p class="aide">{{ modale.id ? 'Le code ne se modifie pas.' : 'Lettres, chiffres ou _.' }}</p>
        </div>
        <div class="champ"><label for="f-libelle">Libellé *</label><input id="f-libelle" v-model="modale.libelle" required maxlength="120" placeholder="Essentiel" /></div>
      </div>
      <div class="champ">
        <label for="f-prix">Prix mensuel (F CFA) *</label>
        <input id="f-prix" v-model.number="modale.prixMensuel" type="number" min="0" step="500" required />
      </div>
      <fieldset class="limites">
        <legend>Limites <span class="doux">(laisser vide = illimité)</span></legend>
        <div class="grille-3">
          <div class="champ"><label for="f-ag">Agences actives</label><input id="f-ag" v-model="modale.maxAgences" type="number" min="1" step="1" placeholder="Illimité" /></div>
          <div class="champ"><label for="f-ut">Utilisateurs actifs</label><input id="f-ut" v-model="modale.maxUtilisateurs" type="number" min="1" step="1" placeholder="Illimité" /></div>
          <div class="champ"><label for="f-cm">Commandes par mois</label><input id="f-cm" v-model="modale.maxCommandesParMois" type="number" min="1" step="1" placeholder="Illimité" /></div>
        </div>
      </fieldset>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="modale = null">Annuler</button>
      <button class="btn" type="submit" form="form-formule" :disabled="enCours">{{ enCours ? 'Enregistrement…' : 'Enregistrer' }}</button>
    </template>
  </FenetreModale>
</template>

<style scoped>
th.d, td.d { text-align: right; white-space: nowrap; }
.info { background: var(--primaire-clair); color: var(--primaire-fonce); padding: 0.7rem 0.9rem; border-radius: var(--rayon); margin: 0 0 1rem; }
.limites { border: 1px solid var(--bordure); border-radius: var(--rayon); padding: 0.75rem 1rem 0; margin: 0; }
.limites legend { font-weight: 600; font-size: 0.9rem; padding: 0 0.3rem; }
</style>
