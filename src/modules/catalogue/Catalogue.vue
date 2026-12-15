<!--
  =============================================================================
  E11 — CATALOGUE ET TARIFS (cahier §5.4)
  =============================================================================
  Onglets :
   - Grille des prix : vêtements × prestations. Le gérant saisit le prix dans
     la case ; vider une case retire la combinaison. Chaque changement est
     historisé (l'ancien tarif est clôturé, RG-006) ;
   - Vêtements, Prestations (durée et étapes de production), Suppléments ;
   - Historique des prix.
  Sans la permission « catalogue.gerer », l'écran est en lecture seule.
  =============================================================================
-->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import { apiCatalogue } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer } from '@/utils/alertes'
import { dateHeure, libelleStatut, montant } from '@/utils/format'
import FenetreModale from '@/components/FenetreModale.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const peutGerer = computed(() => store.getters['auth/aLaPermission']('catalogue.gerer'))

const ETAPES = ['SORTING', 'QUEUED', 'CLEANING', 'DRYING', 'IRONING', 'QUALITY_CHECK', 'PACKAGING']
const CATEGORIES = { VETEMENT: 'Vêtement', LINGE_MAISON: 'Linge de maison', AMEUBLEMENT: 'Ameublement', AUTRE: 'Autre' }
const ONGLETS = [
  { cle: 'grille', libelle: 'Grille des prix' },
  { cle: 'types', libelle: 'Vêtements' },
  { cle: 'prestations', libelle: 'Prestations' },
  { cle: 'supplements', libelle: 'Suppléments' },
  { cle: 'historique', libelle: 'Historique des prix' },
]
const onglet = ref('grille')
const catalogue = ref(null)

async function charger() {
  try {
    catalogue.value = await apiCatalogue.lire(true)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
onMounted(charger)

// --- Grille des prix (variante « standard » uniquement) ---
const typesActifs = computed(() => (catalogue.value?.types || []).filter((t) => t.actif))
const prestationsActives = computed(() => (catalogue.value?.prestations || []).filter((p) => p.actif))
const tarif = (typeId, prestationId) =>
  catalogue.value.tarifs.find((t) => t.typeVetementId === typeId && t.prestationId === prestationId && !t.variante)
const enregistrement = ref('') // case en cours d'enregistrement

async function changerPrix(type, prestation, evenement) {
  const saisie = evenement.target.value.trim()
  const actuel = tarif(type.id, prestation.id)
  const prix = saisie === '' ? null : Number(saisie)
  if (prix !== null && (Number.isNaN(prix) || prix < 0)) {
    evenement.target.value = actuel ? Number(actuel.prix) : ''
    return store.dispatch('notifications/erreur', 'Prix invalide')
  }
  if ((actuel ? Number(actuel.prix) : null) === prix) return
  if (prix === null && !(await confirmer(`Retirer « ${type.nom} — ${prestation.nom} » ?`, 'Cette combinaison ne sera plus proposée à la réception.', { bouton: 'Retirer' }))) {
    evenement.target.value = Number(actuel.prix)
    return
  }
  enregistrement.value = `${type.id}-${prestation.id}`
  try {
    const { message } = await apiCatalogue.fixerTarif({ typeVetementId: type.id, prestationId: prestation.id, prix })
    store.dispatch('notifications/succes', `${message} : ${type.nom} — ${prestation.nom}${prix !== null ? ` à ${montant(prix)}` : ''}`)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
    evenement.target.value = actuel ? Number(actuel.prix) : ''
  } finally {
    enregistrement.value = ''
  }
}

// --- Fenêtre de création / modification ---
const modale = ref(null) // { genre, id?, ...champs }
const erreur = ref('')
const enCours = ref(false)

/** Création : la fenêtre reste ouverte sur le message de réussite (voir FenetreModale) */
const succes = ref('')
function fermer() {
  modale.value = null
  succes.value = ''
}
const AUTRES = { type: 'Ajouter un autre vêtement', prestation: 'Ajouter une autre prestation', supplement: 'Ajouter un autre supplément' }
const CREES = { type: 'Vêtement', prestation: 'Prestation', supplement: 'Supplément' }

function ouvrir(genre, element = null) {
  erreur.value = ''
  succes.value = ''
  if (genre === 'type') modale.value = { genre, id: element?.id, nom: element?.nom || '', categorie: element?.categorie || 'VETEMENT', ordre: element?.ordre ?? typesActifs.value.length }
  if (genre === 'prestation') {
    modale.value = { genre, id: element?.id, nom: element?.nom || '', description: element?.description || '',
      dureeDefautHeures: element?.dureeDefautHeures ?? 48, etapes: element ? [...element.etapes] : [...ETAPES] }
  }
  if (genre === 'supplement') modale.value = { genre, id: element?.id, nom: element?.nom || '', type: element?.type || 'MONTANT', valeur: element ? Number(element.valeur) : '' }
}

const TITRES = {
  type: ['Nouveau vêtement', 'Modifier le vêtement'],
  prestation: ['Nouvelle prestation', 'Modifier la prestation'],
  supplement: ['Nouveau supplément', 'Modifier le supplément'],
}
async function enregistrer() {
  erreur.value = ''
  enCours.value = true
  const { genre, id, ...donnees } = modale.value
  const appels = {
    type: [apiCatalogue.creerType, apiCatalogue.modifierType],
    prestation: [apiCatalogue.creerPrestation, apiCatalogue.modifierPrestation],
    supplement: [apiCatalogue.creerSupplement, apiCatalogue.modifierSupplement],
  }[genre]
  if (genre === 'prestation') donnees.description = donnees.description || undefined
  try {
    const { message } = id ? await appels[1](id, donnees) : await appels[0](donnees)
    if (id) {
      store.dispatch('notifications/succes', message)
      modale.value = null
    } else {
      succes.value = `${CREES[genre]} « ${donnees.nom} » ${genre === 'prestation' ? 'créée' : 'créé'}.`
    }
    await charger()
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}

async function basculer(genre, element) {
  const modifier = { type: apiCatalogue.modifierType, prestation: apiCatalogue.modifierPrestation, supplement: apiCatalogue.modifierSupplement }[genre]
  if (element.actif && !(await confirmer(`Désactiver « ${element.nom} » ?`, "Il ne sera plus proposé à la réception. L'historique est conservé.", { bouton: 'Désactiver' }))) return
  try {
    const { message } = await modifier(element.id, { actif: !element.actif })
    store.dispatch('notifications/succes', message)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

// --- Historique ---
const historique = ref([])
const filtreHistorique = ref({ typeVetementId: '', prestationId: '' })
async function chargerHistorique() {
  const params = {}
  if (filtreHistorique.value.typeVetementId) params.typeVetementId = filtreHistorique.value.typeVetementId
  if (filtreHistorique.value.prestationId) params.prestationId = filtreHistorique.value.prestationId
  try {
    historique.value = await apiCatalogue.historiqueTarifs(params)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
function choisirOnglet(cle) {
  onglet.value = cle
  if (cle === 'historique') chargerHistorique()
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Catalogue et tarifs</h1>
      <p>{{ peutGerer ? 'Les prix modifiés s’appliquent aux nouvelles commandes ; les anciennes gardent leur prix.' : 'Consultation du catalogue.' }}</p>
    </div>
  </div>

  <div class="onglets" role="tablist">
    <button v-for="o in ONGLETS" :key="o.cle" type="button" role="tab" :aria-selected="onglet === o.cle" :class="{ actif: onglet === o.cle }" @click="choisirOnglet(o.cle)">
      {{ o.libelle }}
    </button>
  </div>

  <p v-if="!catalogue" class="doux">Chargement…</p>

  <template v-else>
    <!-- Grille des prix -->
    <section v-if="onglet === 'grille'">
      <p class="doux aide-grille">{{ peutGerer ? 'Saisissez un prix puis Entrée (ou quittez la case). Videz la case pour retirer la combinaison.' : 'Prix en vigueur.' }}</p>
      <div class="tableau-conteneur">
        <table class="grille-prix">
          <thead>
            <tr><th>Vêtement</th><th v-for="p in prestationsActives" :key="p.id">{{ p.nom }}</th></tr>
          </thead>
          <tbody>
            <tr v-for="t in typesActifs" :key="t.id">
              <th scope="row">{{ t.nom }}</th>
              <td v-for="p in prestationsActives" :key="p.id" :class="{ vide: !tarif(t.id, p.id) }">
                <input v-if="peutGerer" type="number" min="0" step="50" inputmode="numeric"
                       :value="tarif(t.id, p.id) ? Number(tarif(t.id, p.id).prix) : ''" placeholder="—"
                       :disabled="enregistrement === `${t.id}-${p.id}`" :aria-label="`Prix ${t.nom} — ${p.nom}`"
                       @change="changerPrix(t, p, $event)" @keydown.enter="$event.target.blur()" />
                <span v-else>{{ tarif(t.id, p.id) ? montant(tarif(t.id, p.id).prix) : '—' }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Vêtements -->
    <section v-if="onglet === 'types'">
      <div class="barre-onglet"><button v-if="peutGerer" class="btn" type="button" @click="ouvrir('type')"><Icone nom="plus" /> Nouveau vêtement</button></div>
      <div class="tableau-conteneur">
        <table>
          <thead><tr><th>Ordre</th><th>Nom</th><th>Catégorie</th><th>État</th><th v-if="peutGerer"></th></tr></thead>
          <tbody>
            <tr v-for="t in catalogue.types" :key="t.id" :class="{ inactif: !t.actif }">
              <td>{{ t.ordre }}</td>
              <td><strong>{{ t.nom }}</strong></td>
              <td>{{ CATEGORIES[t.categorie] || '—' }}</td>
              <td><span class="badge" :class="t.actif ? 'vert' : ''">{{ t.actif ? 'Actif' : 'Désactivé' }}</span></td>
              <td v-if="peutGerer" class="actions">
                <button class="btn secondaire petit" type="button" @click="ouvrir('type', t)"><Icone nom="modifier" /> Modifier</button>
                <button class="btn secondaire petit" type="button" @click="basculer('type', t)">{{ t.actif ? 'Désactiver' : 'Réactiver' }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Prestations -->
    <section v-if="onglet === 'prestations'">
      <div class="barre-onglet"><button v-if="peutGerer" class="btn" type="button" @click="ouvrir('prestation')"><Icone nom="plus" /> Nouvelle prestation</button></div>
      <div class="tableau-conteneur">
        <table>
          <thead><tr><th>Nom</th><th>Délai</th><th>Étapes de production</th><th>État</th><th v-if="peutGerer"></th></tr></thead>
          <tbody>
            <tr v-for="p in catalogue.prestations" :key="p.id" :class="{ inactif: !p.actif }">
              <td><strong>{{ p.nom }}</strong><br v-if="p.description" /><span class="doux">{{ p.description }}</span></td>
              <td>{{ p.dureeDefautHeures }} h</td>
              <td><div class="badges"><span v-for="e in p.etapes" :key="e" class="badge bleu">{{ libelleStatut(e) }}</span><span v-if="!p.etapes.length" class="doux">—</span></div></td>
              <td><span class="badge" :class="p.actif ? 'vert' : ''">{{ p.actif ? 'Active' : 'Désactivée' }}</span></td>
              <td v-if="peutGerer" class="actions">
                <button class="btn secondaire petit" type="button" @click="ouvrir('prestation', p)"><Icone nom="modifier" /> Modifier</button>
                <button class="btn secondaire petit" type="button" @click="basculer('prestation', p)">{{ p.actif ? 'Désactiver' : 'Réactiver' }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Suppléments -->
    <section v-if="onglet === 'supplements'">
      <div class="barre-onglet"><button v-if="peutGerer" class="btn" type="button" @click="ouvrir('supplement')"><Icone nom="plus" /> Nouveau supplément</button></div>
      <div class="tableau-conteneur">
        <table>
          <thead><tr><th>Nom</th><th>Montant</th><th>État</th><th v-if="peutGerer"></th></tr></thead>
          <tbody>
            <tr v-for="s in catalogue.supplements" :key="s.id" :class="{ inactif: !s.actif }">
              <td><strong>{{ s.nom }}</strong></td>
              <td>{{ s.type === 'POURCENTAGE' ? `${Number(s.valeur)} % du montant des vêtements` : montant(s.valeur) }}</td>
              <td><span class="badge" :class="s.actif ? 'vert' : ''">{{ s.actif ? 'Actif' : 'Désactivé' }}</span></td>
              <td v-if="peutGerer" class="actions">
                <button class="btn secondaire petit" type="button" @click="ouvrir('supplement', s)"><Icone nom="modifier" /> Modifier</button>
                <button class="btn secondaire petit" type="button" @click="basculer('supplement', s)">{{ s.actif ? 'Désactiver' : 'Réactiver' }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Historique -->
    <section v-if="onglet === 'historique'">
      <div class="filtres-historique">
        <select v-model="filtreHistorique.typeVetementId" aria-label="Vêtement" @change="chargerHistorique">
          <option value="">Tous les vêtements</option>
          <option v-for="t in catalogue.types" :key="t.id" :value="t.id">{{ t.nom }}</option>
        </select>
        <select v-model="filtreHistorique.prestationId" aria-label="Prestation" @change="chargerHistorique">
          <option value="">Toutes les prestations</option>
          <option v-for="p in catalogue.prestations" :key="p.id" :value="p.id">{{ p.nom }}</option>
        </select>
      </div>
      <div class="tableau-conteneur">
        <table>
          <thead><tr><th>Vêtement</th><th>Prestation</th><th class="d">Prix</th><th>Du</th><th>Au</th></tr></thead>
          <tbody>
            <tr v-for="h in historique" :key="h.id" :class="{ inactif: h.valideJusquAu }">
              <td>{{ h.typeVetement.nom }}<template v-if="h.variante"> ({{ h.variante }})</template></td>
              <td>{{ h.prestation.nom }}</td>
              <td class="d"><strong>{{ montant(h.prix) }}</strong></td>
              <td>{{ dateHeure(h.valideDu) }}</td>
              <td>{{ h.valideJusquAu ? dateHeure(h.valideJusquAu) : 'En vigueur' }}</td>
            </tr>
            <tr v-if="historique.length === 0"><td colspan="5" class="vide">Aucun tarif.</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  </template>

  <FenetreModale v-if="modale" :titre="TITRES[modale.genre][modale.id ? 1 : 0]"
    :succes="succes" :autre="AUTRES[modale.genre]" @nouveau="ouvrir(modale.genre)" @fermer="fermer">
    <form id="form-catalogue" @submit.prevent="enregistrer">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <div class="champ"><label for="cat-nom">Nom *</label><input id="cat-nom" v-model="modale.nom" required maxlength="120" /></div>

      <div v-if="modale.genre === 'type'" class="grille-2">
        <div class="champ">
          <label for="cat-categorie">Catégorie</label>
          <select id="cat-categorie" v-model="modale.categorie"><option v-for="(l, c) in CATEGORIES" :key="c" :value="c">{{ l }}</option></select>
        </div>
        <div class="champ"><label for="cat-ordre">Ordre d'affichage</label><input id="cat-ordre" v-model.number="modale.ordre" type="number" min="0" /></div>
      </div>

      <template v-if="modale.genre === 'prestation'">
        <div class="champ"><label for="cat-desc">Description</label><input id="cat-desc" v-model="modale.description" maxlength="300" /></div>
        <div class="champ">
          <label for="cat-duree">Délai standard (heures)</label>
          <input id="cat-duree" v-model.number="modale.dureeDefautHeures" type="number" min="1" max="720" required />
          <p class="aide">Sert à proposer la date de retrait à la réception.</p>
        </div>
        <fieldset class="etapes">
          <legend>Étapes de production</legend>
          <label v-for="e in ETAPES" :key="e" class="case"><input v-model="modale.etapes" type="checkbox" :value="e" /> {{ libelleStatut(e) }}</label>
        </fieldset>
      </template>

      <div v-if="modale.genre === 'supplement'" class="grille-2">
        <div class="champ">
          <label for="cat-type">Calcul</label>
          <select id="cat-type" v-model="modale.type"><option value="MONTANT">Montant fixe</option><option value="POURCENTAGE">Pourcentage des vêtements</option></select>
        </div>
        <div class="champ">
          <label for="cat-valeur">{{ modale.type === 'POURCENTAGE' ? 'Pourcentage (%)' : 'Montant' }} *</label>
          <input id="cat-valeur" v-model.number="modale.valeur" type="number" min="0" :max="modale.type === 'POURCENTAGE' ? 100 : undefined" step="any" required />
        </div>
      </div>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="modale = null">Annuler</button>
      <button class="btn" type="submit" form="form-catalogue" :disabled="enCours">{{ enCours ? 'Enregistrement…' : 'Enregistrer' }}</button>
    </template>
  </FenetreModale>
</template>

<style scoped>
.onglets { display: flex; gap: 0.25rem; border-bottom: 1px solid var(--bordure); margin-bottom: 1rem; overflow-x: auto; }
.onglets button {
  border: none; background: none; font: inherit; font-weight: 600; color: var(--texte-doux); padding: 0.7rem 1rem; min-height: 44px;
  border-bottom: 3px solid transparent; cursor: pointer; white-space: nowrap;
}
.onglets button.actif { color: var(--primaire); border-bottom-color: var(--primaire); }
.barre-onglet { display: flex; justify-content: flex-end; margin-bottom: 0.75rem; }
.barre-onglet:empty { display: none; }
.aide-grille { margin: 0 0 0.75rem; }
.grille-prix th[scope='row'] { background: var(--surface); text-transform: none; font-size: 0.95rem; color: var(--texte); letter-spacing: 0; }
.grille-prix td { padding: 0.4rem 0.5rem; min-width: 120px; }
.grille-prix td.vide { background: #fafbfc; }
.grille-prix input { min-height: 38px; text-align: right; }
.grille-prix td.vide input { background: transparent; }
.filtres-historique { display: flex; gap: 0.5rem; margin-bottom: 0.75rem; flex-wrap: wrap; }
.filtres-historique select { width: auto; min-width: 200px; }
th.d, td.d { text-align: right; }
.etapes { border: 1px solid var(--bordure); border-radius: var(--rayon); padding: 0.75rem 1rem 0.25rem; display: grid; grid-template-columns: 1fr 1fr; }
.etapes legend { font-weight: 600; font-size: 0.9rem; padding: 0 0.3rem; }
</style>
