<!--
  =============================================================================
  E15 — ADMINISTRATION SAAS : pressings abonnés
  =============================================================================
  Liste des pressings, état actif / suspendu, abonnement et échéance, limites.
  Création d'un pressing en 3 étapes (1. pressing, 2. agence et gérant,
  3. circuit, imprimante, essai, abonnement si actifs + récapitulatif), enregistrée en une fois. Changement de circuit
  (SIMPLE / COMPLET) et d'imprimante des reçus (THERMIQUE / A4), suspension (motif obligatoire), réactivation,
  renouvellement. Abonnements en veille (ABONNEMENTS_ACTIFS) : formules,
  échéances et limites masquées.
  Période d'essai (facultative) : saisie à la création ; à son terme plus aucun
  utilisateur du pressing ne peut se connecter. Actions : prolonger, passer en client.
  Toutes les actions sont tracées dans le journal d'audit.
  =============================================================================
-->
<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { apiAdmin } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer, demanderTexte } from '@/utils/alertes'
import { date, finDePeriode, libelleStatut, limite, limitesFormule, montant, prixAbonnement } from '@/utils/format'
import { DUREE_ESSAI_DEFAUT, DUREES_ESSAI, dansJours, finDeJournee, joursRestantsEssai, libelleEssai } from '@/utils/essai'
import FenetreModale from '@/components/FenetreModale.vue'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const pressings = ref([])
const formules = ref([])
const recherche = ref('')
const modale = ref(null)
const modaleAbonnement = ref(null)
/** Prolongation de l'essai : { pressing, finEssaiLe (AAAA-MM-JJ) } */
const modaleEssai = ref(null)
const erreur = ref('')
const enCours = ref(false)
/** Assistant de création : étape affichée (1 à 3) et champs facultatifs dépliés */
const ETAPES = ['Pressing', 'Agence et gérant', 'Options']
const etape = ref(1)
const plusInfos = ref(false)
/** Création réussie : la fenêtre reste ouverte (voir FenetreModale) ; résultat affiché */
const succes = ref('')
const cree = ref(null)
function fermer() {
  modale.value = null
  modaleAbonnement.value = null
  succes.value = ''
  cree.value = null
}
/** Gestion des abonnements activée sur la plateforme (sinon en veille) */
const abos = computed(() => !!store.state.auth.utilisateur?.abonnementsActifs)

const CIRCUITS = [
  { valeur: 'SIMPLE', libelle: 'Simple', etapes: 'Dépôt → Retrait' },
  { valeur: 'COMPLET', libelle: 'Complet', etapes: 'Dépôt → Atelier → Prêt → Retrait' },
]
const libelleCircuit = (v) => CIRCUITS.find((c) => c.valeur === v)?.libelle || v

/** Imprimante des reçus du pressing (réservé à l'administrateur de la plateforme) */
const IMPRIMANTES = [
  { valeur: 'THERMIQUE', libelle: 'Thermique', detail: 'Ticket sur rouleau 80 / 58 mm' },
  { valeur: 'A4', libelle: 'A4', detail: 'Un reçu par demi-feuille A4, à découper' },
]
const libelleImprimante = (v) => IMPRIMANTES.find((i) => i.valeur === v)?.libelle || v

const filtres = computed(() => {
  const r = recherche.value.trim().toLowerCase()
  return r ? pressings.value.filter((p) => [p.code, p.nom, p.telephone].some((v) => v?.toLowerCase().includes(r))) : pressings.value
})
const aujourdhui = () => new Date().toISOString().slice(0, 10)

async function charger() {
  try {
    ;[pressings.value, formules.value] = await Promise.all([apiAdmin.pressings(), abos.value ? apiAdmin.formules() : []])
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
onMounted(charger)

function nouveauPressing() {
  erreur.value = ''
  etape.value = 1
  plusInfos.value = false
  succes.value = ''
  cree.value = null
  modale.value = {
    code: '', nom: '', raisonSociale: '', telephone: '', email: '', adresse: '', modeCircuit: 'SIMPLE', typeImprimante: 'THERMIQUE',
    formuleId: '', finAbonnementLe: '', fraisAcquisition: '',
    essai: false, finEssaiLe: dansJours(DUREE_ESSAI_DEFAUT),
    agence: { code: '', nom: '' },
    gerant: { nom: '', prenoms: '', telephone: '', email: '', motDePasse: '' },
  }
  modale.value.formuleId = formules.value.find((f) => f.actif)?.id || ''
}

const formule = (id) => formules.value.find((f) => f.id === id)

// Formule choisie à la création : frais d'acquisition et fin de la 1re période proposés
watch(() => modale.value?.formuleId, (id) => {
  const f = formule(id)
  if (!f || !modale.value) return
  modale.value.fraisAcquisition = Number(f.fraisAcquisition)
  modale.value.finAbonnementLe = finDePeriode(aujourdhui(), f.dureeMois)
})

// Renouvellement : la fin suit la formule et la date de début (modifiable ensuite)
watch(() => [modaleAbonnement.value?.formuleId, modaleAbonnement.value?.debutLe], ([id, debut]) => {
  const f = formule(id)
  if (f && modaleAbonnement.value) modaleAbonnement.value.finLe = finDePeriode(debut, f.dureeMois)
})

/** Retire les champs texte vides (le backend les refuse s'ils sont mal formés). */
const nettoyer = (objet) => Object.fromEntries(Object.entries(objet).filter(([, v]) => v !== '' && v !== null))

/** « Suivant » valide les champs de l'étape affichée (validation du navigateur), la dernière crée. */
function etapeSuivante() {
  erreur.value = ''
  if (etape.value < ETAPES.length) etape.value++
  else creer()
}

async function creer() {
  erreur.value = ''
  enCours.value = true
  const m = modale.value
  // La 1re agence reprend l'adresse et le téléphone du pressing (modifiables ensuite dans Agences)
  const agence = { ...m.agence, adresse: m.adresse, telephone: m.telephone }
  const donnees = { ...nettoyer({ ...m, agence: undefined, gerant: undefined, essai: undefined }), agence: nettoyer(agence), gerant: nettoyer(m.gerant) }
  if (m.essai) donnees.finEssaiLe = finDeJournee(m.finEssaiLe)
  else delete donnees.finEssaiLe
  if (!abos.value) {
    delete donnees.formuleId
    delete donnees.finAbonnementLe
    delete donnees.fraisAcquisition
  }
  if (donnees.finAbonnementLe) donnees.finAbonnementLe = new Date(`${donnees.finAbonnementLe}T23:59:59Z`).toISOString()
  try {
    const { data } = await apiAdmin.creerPressing(donnees)
    cree.value = data
    succes.value = `Pressing « ${data.pressing.nom} » créé.`
    await charger()
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}

/** Changement de circuit (réservé à l'administrateur de la plateforme). */
async function changerCircuit(p) {
  const nouveau = p.modeCircuit === 'SIMPLE' ? 'COMPLET' : 'SIMPLE'
  const detail = nouveau === 'SIMPLE'
    ? "Plus d'atelier : les vêtements en cours pourront être remis directement au client."
    : "Les commandes déposées rejoindront la file de l'atelier ; seuls les vêtements prêts pourront être remis."
  if (!(await confirmer(`Passer ${p.nom} en circuit ${libelleCircuit(nouveau)} ?`, detail, { bouton: `Passer en ${libelleCircuit(nouveau)}` }))) return
  try {
    await apiAdmin.modifierPressing(p.id, { modeCircuit: nouveau })
    store.dispatch('notifications/succes', `${p.nom} : circuit ${libelleCircuit(nouveau)}`)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

/** Changement d'imprimante des reçus (réservé à l'administrateur de la plateforme). */
async function changerImprimante(p) {
  const nouveau = p.typeImprimante === 'A4' ? 'THERMIQUE' : 'A4'
  const detail = nouveau === 'A4'
    ? "Ticket de dépôt et reçus sur une demi-feuille A4 (8 articles au plus par reçu), avec une ligne de découpe. La moitié du bas sert au client suivant."
    : 'Ticket de dépôt et reçus sur rouleau thermique 80 / 58 mm (agent d\'impression ou fenêtre du navigateur).'
  if (!(await confirmer(`Imprimante ${libelleImprimante(nouveau)} pour ${p.nom} ?`, detail, { bouton: `Passer en ${libelleImprimante(nouveau)}` }))) return
  try {
    await apiAdmin.modifierPressing(p.id, { typeImprimante: nouveau })
    store.dispatch('notifications/succes', `${p.nom} : imprimante ${libelleImprimante(nouveau)}`)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

async function suspendre(p) {
  const motif = await demanderTexte(`Suspendre ${p.nom} ?`, { placeholder: 'Motif (ex. abonnement impayé)', bouton: 'Suspendre' })
  if (!motif) return
  try {
    const { message } = await apiAdmin.suspendre(p.id, motif)
    store.dispatch('notifications/succes', message)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

async function reactiver(p) {
  if (!(await confirmer(`Réactiver ${p.nom} ?`, 'Le pressing pourra de nouveau créer des opérations.'))) return
  try {
    const { message } = await apiAdmin.reactiver(p.id)
    store.dispatch('notifications/succes', message)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

/** Badge de la colonne « Essai » : orange si 7 jours ou moins, rouge si expiré. */
function classeEssai(p) {
  const j = joursRestantsEssai(p.finEssaiLe)
  return j < 0 ? 'rouge' : j <= 7 ? 'orange' : 'bleu'
}

function ouvrirEssai(p) {
  erreur.value = ''
  // Proposé : 14 jours après la fin actuelle, ou après aujourd'hui si elle est passée
  const depart = Math.max(Date.now(), new Date(p.finEssaiLe).getTime())
  const jours = Math.ceil((depart - Date.now()) / 86400000) + DUREE_ESSAI_DEFAUT
  modaleEssai.value = { pressing: p, finEssaiLe: dansJours(jours) }
}

async function prolongerEssai() {
  erreur.value = ''
  enCours.value = true
  const { pressing, finEssaiLe } = modaleEssai.value
  try {
    const { message } = await apiAdmin.prolongerEssai(pressing.id, finDeJournee(finEssaiLe))
    store.dispatch('notifications/succes', `${pressing.nom} : ${message.toLowerCase()} jusqu'au ${date(finDeJournee(finEssaiLe))}`)
    modaleEssai.value = null
    await charger()
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}

async function terminerEssai(p) {
  if (!(await confirmer(`Passer ${p.nom} en client ?`, "La période d'essai prend fin : le pressing n'aura plus de date limite d'accès.", { bouton: 'Passer en client' }))) return
  try {
    const { message } = await apiAdmin.terminerEssai(p.id)
    store.dispatch('notifications/succes', `${p.nom} : ${message.toLowerCase()}`)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

function ouvrirAbonnement(p) {
  erreur.value = ''
  succes.value = ''
  const formuleId = formule(p.abonnement?.formuleId)?.actif ? p.abonnement.formuleId : formules.value.find((f) => f.actif)?.id
  // Frais d'acquisition : 1er abonnement seulement (modifiable : offre de lancement, changement de forfait)
  const fraisAcquisition = p.abonnement ? 0 : Number(formule(formuleId)?.fraisAcquisition ?? 0)
  modaleAbonnement.value = { pressing: p, formuleId, fraisAcquisition, debutLe: aujourdhui(), finLe: '', notes: '' }
}

async function enregistrerAbonnement() {
  erreur.value = ''
  enCours.value = true
  const { pressing, debutLe, finLe, ...reste } = modaleAbonnement.value
  try {
    const { message } = await apiAdmin.nouvelAbonnement(pressing.id, nettoyer({
      ...reste,
      debutLe: new Date(`${debutLe}T00:00:00Z`).toISOString(),
      finLe: finLe ? new Date(`${finLe}T23:59:59Z`).toISOString() : '',
    }))
    succes.value = `${message} pour ${pressing.nom}.`
    await charger()
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}

const limites = limitesFormule
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>{{ abos ? 'Pressings abonnés' : 'Pressings' }}</h1>
      <p>{{ pressings.length }} pressing(s) sur la plateforme.</p>
    </div>
    <div class="actions-entete">
      <input v-model="recherche" type="search" placeholder="Rechercher un pressing…" />
      <button class="btn" @click="nouveauPressing"><Icone nom="plus" /> Nouveau pressing</button>
    </div>
  </div>

  <div class="tableau-conteneur">
    <table>
      <thead>
        <tr>
          <th>Code</th><th>Pressing</th><th>Circuit</th><th>Imprimante</th>
          <template v-if="abos"><th>Formule</th><th>Échéance</th></template>
          <th>Agences</th><th>Utilisateurs</th><th>Commandes du mois</th><th>État</th><th>Essai</th><th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in filtres" :key="p.id">
          <td class="mono">{{ p.code }}</td>
          <td><strong>{{ p.nom }}</strong><br /><span class="doux">{{ p.telephone || p.email || '' }}</span></td>
          <td>
            <span class="badge" :class="p.modeCircuit === 'SIMPLE' ? 'bleu' : 'vert'">{{ libelleCircuit(p.modeCircuit) }}</span>
            <button class="lien" type="button" @click="changerCircuit(p)">Changer</button>
          </td>
          <td>
            <span class="badge" :class="p.typeImprimante === 'A4' ? 'orange' : 'bleu'">{{ libelleImprimante(p.typeImprimante) }}</span>
            <button class="lien" type="button" @click="changerImprimante(p)">Changer</button>
          </td>
          <template v-if="abos">
            <td>{{ p.abonnement?.formule?.libelle || '—' }}</td>
            <td>
              {{ p.abonnement ? (p.abonnement.finLe ? date(p.abonnement.finLe) : 'Sans échéance') : '—' }}
              <br v-if="!p.abonnementValide" /><span v-if="!p.abonnementValide" class="badge rouge">Abonnement non valide</span>
            </td>
          </template>
          <td>{{ p.nombres.agences }}<span v-if="abos" class="doux"> / {{ limite(p.abonnement?.maxAgences) }}</span></td>
          <td>{{ p.nombres.utilisateurs }}<span v-if="abos" class="doux"> / {{ limite(p.abonnement?.maxUtilisateurs) }}</span></td>
          <td>{{ p.nombres.commandesDuMois }}<span v-if="abos" class="doux"> / {{ limite(p.abonnement?.maxCommandesParMois) }}</span></td>
          <td><span class="badge" :class="p.statut === 'ACTIF' ? 'vert' : 'orange'">{{ libelleStatut(p.statut) }}</span></td>
          <td>
            <template v-if="p.finEssaiLe">
              <span class="badge" :class="classeEssai(p)" :title="`Fin de l'essai : ${date(p.finEssaiLe)}`">{{ libelleEssai(p.finEssaiLe) }}</span>
              <br /><span class="doux">jusqu'au {{ date(p.finEssaiLe) }}</span>
            </template>
            <span v-else class="doux">Client</span>
          </td>
          <td class="actions">
            <template v-if="p.finEssaiLe">
              <button class="btn secondaire petit" @click="ouvrirEssai(p)">Prolonger l'essai</button>
              <button class="btn succes petit" @click="terminerEssai(p)">Passer en client</button>
            </template>
            <button v-if="abos" class="btn secondaire petit" @click="ouvrirAbonnement(p)">Abonnement</button>
            <button v-if="p.statut === 'ACTIF'" class="btn secondaire petit" @click="suspendre(p)">Suspendre</button>
            <button v-else class="btn succes petit" @click="reactiver(p)">Réactiver</button>
          </td>
        </tr>
        <tr v-if="filtres.length === 0"><td :colspan="abos ? 12 : 10" class="vide">Aucun pressing.</td></tr>
      </tbody>
    </table>
  </div>

  <!-- Création d'un pressing (assistant en 3 étapes) -->
  <FenetreModale v-if="modale" titre="Nouveau pressing" :succes="succes" autre="Créer un autre pressing" @nouveau="nouveauPressing" @fermer="fermer">
    <template #succes>
      <div v-if="cree" class="a-communiquer">
        <p>Informations à communiquer au gérant :</p>
        <p>Matricule : <strong class="mono matricule">{{ cree.gerant.matricule }}</strong></p>
        <p class="doux">Mot de passe : celui saisi (provisoire, à changer à la 1re connexion).</p>
        <p v-if="cree.pressing.finEssaiLe">Période d'essai jusqu'au <strong>{{ date(cree.pressing.finEssaiLe) }}</strong>.</p>
      </div>
    </template>
    <ol class="etapes" aria-label="Étapes">
      <li v-for="(libelle, i) in ETAPES" :key="libelle" :class="{ faite: i + 1 < etape, courante: i + 1 === etape }"
        :aria-current="i + 1 === etape ? 'step' : undefined">
        <span class="pastille">{{ i + 1 < etape ? '✓' : i + 1 }}</span><span class="libelle-etape">{{ libelle }}</span>
      </li>
    </ol>

    <form id="form-pressing" @submit.prevent="etapeSuivante">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>

      <!-- 1. Pressing -->
      <template v-if="etape === 1">
        <div class="grille-2">
          <div class="champ">
            <label>Code *</label>
            <input v-model="modale.code" class="mono" required pattern="[A-Za-z]{2,6}" maxlength="6" placeholder="PSC" style="text-transform: uppercase" />
            <p class="aide">2 à 6 lettres, préfixe des matricules (PSC-0001).</p>
          </div>
          <div class="champ"><label>Nom commercial *</label><input v-model="modale.nom" required maxlength="160" /></div>
          <div class="champ"><label>Téléphone</label><input v-model="modale.telephone" maxlength="30" /></div>
          <div class="champ"><label>E-mail</label><input v-model="modale.email" type="email" /></div>
        </div>
        <button v-if="!plusInfos" class="lien sans-marge" type="button" @click="plusInfos = true">+ Raison sociale et adresse</button>
        <div v-else class="grille-2">
          <div class="champ"><label>Raison sociale</label><input v-model="modale.raisonSociale" maxlength="200" /></div>
          <div class="champ"><label>Adresse</label><input v-model="modale.adresse" maxlength="300" /></div>
        </div>
      </template>

      <!-- 2. Agence et gérant -->
      <template v-else-if="etape === 2">
        <h3>Première agence</h3>
        <div class="grille-2">
          <div class="champ"><label>Code agence *</label><input v-model="modale.agence.code" class="mono" required pattern="[A-Za-z0-9]{2,10}" maxlength="10" placeholder="MAR" style="text-transform: uppercase" /></div>
          <div class="champ"><label>Nom de l'agence *</label><input v-model="modale.agence.nom" required maxlength="120" placeholder="Marcory" /></div>
        </div>
        <h3>Gérant (propriétaire)</h3>
        <div class="grille-2">
          <div class="champ"><label>Nom *</label><input v-model="modale.gerant.nom" required maxlength="80" /></div>
          <div class="champ"><label>Prénoms</label><input v-model="modale.gerant.prenoms" maxlength="120" /></div>
          <div class="champ"><label>Téléphone</label><input v-model="modale.gerant.telephone" maxlength="30" /></div>
          <div class="champ"><label>E-mail</label><input v-model="modale.gerant.email" type="email" /></div>
        </div>
        <div class="champ">
          <label>Mot de passe provisoire *</label>
          <ChampMotDePasse v-model="modale.gerant.motDePasse" autocomplete="new-password" />
          <p class="aide">8 caractères minimum, dont une lettre et un chiffre. À changer à la 1re connexion.</p>
        </div>
      </template>

      <!-- 3. Options -->
      <template v-else>
        <h3>Circuit de traitement</h3>
        <div class="circuits" role="radiogroup" aria-label="Circuit de traitement">
          <label v-for="ci in CIRCUITS" :key="ci.valeur" class="circuit" :class="{ actif: modale.modeCircuit === ci.valeur }">
            <input v-model="modale.modeCircuit" type="radio" name="modeCircuit" :value="ci.valeur" />
            <span><strong>{{ ci.libelle }}</strong> <span class="doux">{{ ci.etapes }}</span></span>
          </label>
        </div>

        <h3>Imprimante des reçus</h3>
        <div class="circuits" role="radiogroup" aria-label="Imprimante des reçus">
          <label v-for="im in IMPRIMANTES" :key="im.valeur" class="circuit" :class="{ actif: modale.typeImprimante === im.valeur }">
            <input v-model="modale.typeImprimante" type="radio" name="typeImprimante" :value="im.valeur" />
            <span><strong>{{ im.libelle }}</strong> <span class="doux">{{ im.detail }}</span></span>
          </label>
        </div>

        <h3>Période d'essai</h3>
        <label class="case">
          <input v-model="modale.essai" type="checkbox" />
          <span>Accorder une période d'essai</span>
        </label>
        <div v-if="modale.essai" class="essai">
          <div class="durees" role="group" aria-label="Durée de l'essai">
            <button v-for="j in DUREES_ESSAI" :key="j" type="button" class="btn petit"
              :class="modale.finEssaiLe === dansJours(j) ? '' : 'secondaire'" @click="modale.finEssaiLe = dansJours(j)">{{ j }} jours</button>
          </div>
          <div class="champ">
            <label>Fin de l'essai *</label>
            <input v-model="modale.finEssaiLe" type="date" :min="aujourdhui()" required />
            <p class="aide">Ensuite, plus aucun utilisateur du pressing ne pourra se connecter (données conservées).</p>
          </div>
        </div>

        <template v-if="abos">
          <h3>Abonnement</h3>
          <div class="grille-2">
            <div class="champ">
              <label>Formule *</label>
              <select v-model="modale.formuleId" required>
                <option v-for="f in formules.filter((x) => x.actif)" :key="f.id" :value="f.id">{{ f.libelle }} — {{ montant(f.fraisAcquisition) }} + {{ prixAbonnement(f) }}</option>
              </select>
              <p v-if="formule(modale.formuleId)" class="aide">{{ limites(formule(modale.formuleId)) }}</p>
            </div>
            <div class="champ">
              <label>Frais d'acquisition (F CFA) *</label>
              <input v-model.number="modale.fraisAcquisition" type="number" min="0" step="500" required />
            </div>
          </div>
          <div class="champ"><label>Fin de la 1re période</label><input v-model="modale.finAbonnementLe" type="date" :min="aujourdhui()" /><p class="aide">Proposée selon la durée de la formule. Vide = sans échéance.</p></div>
        </template>

        <div class="recap">
          <strong>{{ modale.nom }}</strong> <span class="mono doux">({{ modale.code.toUpperCase() }})</span> ·
          agence {{ modale.agence.nom }} · gérant {{ modale.gerant.nom }} {{ modale.gerant.prenoms }}
          <br /><button class="lien sans-marge" type="button" @click="etape = 1">Modifier</button>
        </div>
      </template>
    </form>
    <template #actions>
      <button v-if="etape > 1" class="btn secondaire" type="button" @click="etape--; erreur = ''">Précédent</button>
      <button v-else class="btn secondaire" type="button" @click="modale = null">Annuler</button>
      <button class="btn" type="submit" form="form-pressing" :disabled="enCours">
        {{ etape < ETAPES.length ? 'Suivant' : enCours ? 'Création…' : 'Créer le pressing' }}
      </button>
    </template>
  </FenetreModale>

  <!-- Prolongation de la période d'essai -->
  <FenetreModale v-if="modaleEssai" :titre="`Période d'essai — ${modaleEssai.pressing.nom}`" @fermer="modaleEssai = null">
    <form id="form-essai" @submit.prevent="prolongerEssai">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <p class="doux">Fin actuelle : <strong>{{ date(modaleEssai.pressing.finEssaiLe) }}</strong> ({{ libelleEssai(modaleEssai.pressing.finEssaiLe).toLowerCase() }}). Si l'essai a expiré, l'accès est rouvert immédiatement.</p>
      <div class="champ">
        <label>Nouvelle fin de l'essai *</label>
        <input v-model="modaleEssai.finEssaiLe" type="date" :min="aujourdhui()" required />
      </div>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="modaleEssai = null">Annuler</button>
      <button class="btn" type="submit" form="form-essai" :disabled="enCours">Prolonger</button>
    </template>
  </FenetreModale>

  <!-- Nouvel abonnement -->
  <FenetreModale v-if="modaleAbonnement" :titre="`Abonnement — ${modaleAbonnement.pressing.nom}`" :succes="succes" @fermer="fermer">
    <form id="form-abonnement" @submit.prevent="enregistrerAbonnement">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <p class="doux">L'abonnement actif en cours sera clôturé et remplacé par celui-ci.</p>
      <div class="champ">
        <label>Formule *</label>
        <select v-model="modaleAbonnement.formuleId" required>
          <option v-for="f in formules.filter((x) => x.actif || x.id === modaleAbonnement.formuleId)" :key="f.id" :value="f.id">{{ f.libelle }} — {{ prixAbonnement(f) }}</option>
        </select>
      </div>
      <div class="champ">
        <label>Frais d'acquisition (F CFA) *</label>
        <input v-model.number="modaleAbonnement.fraisAcquisition" type="number" min="0" step="500" required />
        <p class="aide">{{ modaleAbonnement.pressing.abonnement ? 'Renouvellement : 0, sauf frais de changement de forfait.' : '1er abonnement : frais de la formule.' }}</p>
      </div>
      <div class="grille-2">
        <div class="champ"><label>Début *</label><input v-model="modaleAbonnement.debutLe" type="date" required /></div>
        <div class="champ"><label>Fin</label><input v-model="modaleAbonnement.finLe" type="date" :min="modaleAbonnement.debutLe" /></div>
      </div>
      <div class="champ"><label>Notes</label><textarea v-model="modaleAbonnement.notes" maxlength="500" placeholder="Ex. paiement reçu le…"></textarea></div>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="modaleAbonnement = null">Annuler</button>
      <button class="btn" type="submit" form="form-abonnement" :disabled="enCours">Enregistrer</button>
    </template>
  </FenetreModale>
</template>

<style scoped>
.actions-entete { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.actions-entete input { width: 260px; }
h3 { font-size: 0.95rem; margin: 0.5rem 0 0.75rem; color: var(--primaire); border-bottom: 1px solid var(--bordure); padding-bottom: 0.35rem; }
@media (max-width: 720px) { .actions-entete input { width: 100%; } }
.circuits { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
.circuit { display: flex; gap: 0.5rem; align-items: center; padding: 0.7rem 0.85rem; border: 1px solid var(--bordure); border-radius: var(--rayon); cursor: pointer; }
.circuit.actif { border-color: var(--primaire); box-shadow: 0 0 0 1px var(--primaire); }
.case { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; margin-bottom: 0.75rem; }
.case input { width: auto; }
.essai { padding-left: 1.6rem; }
.durees { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0.75rem; }
.etapes { display: flex; gap: 0.5rem; list-style: none; margin: 0 0 1.25rem; padding: 0; }
.etapes li { flex: 1; display: flex; align-items: center; gap: 0.45rem; font-size: 0.85rem; color: var(--texte-doux, #6b7280); border-bottom: 3px solid var(--bordure); padding-bottom: 0.45rem; }
.etapes li.courante { color: var(--primaire); font-weight: 600; border-color: var(--primaire); }
.etapes li.faite { border-color: var(--primaire); }
.pastille { display: inline-grid; place-items: center; width: 1.5rem; height: 1.5rem; border-radius: 50%; background: var(--bordure); font-size: 0.8rem; flex: none; }
.courante .pastille, .faite .pastille { background: var(--primaire); color: #fff; }
.recap { margin-top: 1rem; padding: 0.75rem 0.9rem; border-radius: var(--rayon); background: var(--primaire-clair); font-size: 0.9rem; }
.sans-marge { margin-left: 0; }
@media (max-width: 520px) { .libelle-etape { display: none; } .etapes li.courante .libelle-etape { display: inline; } }
.lien { background: none; border: none; padding: 0; margin-left: 0.4rem; color: var(--primaire); font: inherit; font-size: 0.85rem; cursor: pointer; text-decoration: underline; }
@media (max-width: 720px) { .circuits { grid-template-columns: 1fr; } }
</style>
