<!--
  =============================================================================
  E15 — ADMINISTRATION SAAS : pressings abonnés
  =============================================================================
  Liste des pressings, état actif / suspendu, abonnement et échéance, limites.
  Création d'un pressing en une fois : pressing + circuit + 1re agence +
  gérant (+ abonnement si les abonnements sont actifs). Changement de circuit
  (SIMPLE / COMPLET), suspension (motif obligatoire), réactivation,
  renouvellement. Abonnements en veille (ABONNEMENTS_ACTIFS) : formules,
  échéances et limites masquées.
  Toutes les actions sont tracées dans le journal d'audit.
  =============================================================================
-->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import { apiAdmin } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer, demanderTexte, echapper, informer } from '@/utils/alertes'
import { date, libelleStatut, limite, limitesFormule, montant } from '@/utils/format'
import FenetreModale from '@/components/FenetreModale.vue'
import ChampMotDePasse from '@/components/ChampMotDePasse.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const pressings = ref([])
const formules = ref([])
const recherche = ref('')
const modale = ref(null)
const modaleAbonnement = ref(null)
const erreur = ref('')
const enCours = ref(false)
/** Gestion des abonnements activée sur la plateforme (sinon en veille) */
const abos = computed(() => !!store.state.auth.utilisateur?.abonnementsActifs)

const CIRCUITS = [
  { valeur: 'SIMPLE', libelle: 'Simple', etapes: 'Dépôt → Retrait' },
  { valeur: 'COMPLET', libelle: 'Complet', etapes: 'Dépôt → Atelier → Prêt → Retrait' },
]
const libelleCircuit = (v) => CIRCUITS.find((c) => c.valeur === v)?.libelle || v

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
  modale.value = {
    code: '', nom: '', raisonSociale: '', telephone: '', email: '', adresse: '', modeCircuit: 'SIMPLE',
    formuleId: formules.value.find((f) => f.actif)?.id || '', finAbonnementLe: '',
    agence: { code: '', nom: '', adresse: '', telephone: '' },
    gerant: { nom: '', prenoms: '', telephone: '', email: '', motDePasse: '' },
  }
}

/** Retire les champs texte vides (le backend les refuse s'ils sont mal formés). */
const nettoyer = (objet) => Object.fromEntries(Object.entries(objet).filter(([, v]) => v !== '' && v !== null))

async function creer() {
  erreur.value = ''
  enCours.value = true
  const m = modale.value
  const donnees = { ...nettoyer({ ...m, agence: undefined, gerant: undefined }), agence: nettoyer(m.agence), gerant: nettoyer(m.gerant) }
  if (!abos.value) {
    delete donnees.formuleId
    delete donnees.finAbonnementLe
  }
  if (donnees.finAbonnementLe) donnees.finAbonnementLe = new Date(`${donnees.finAbonnementLe}T23:59:59Z`).toISOString()
  try {
    const { data } = await apiAdmin.creerPressing(donnees)
    modale.value = null
    await charger()
    informer('Pressing créé',
      `<strong>${echapper(data.pressing.nom)}</strong> est prêt.<br><br>
       Matricule du gérant : <strong style="font-size:1.3em;font-family:monospace">${echapper(data.gerant.matricule)}</strong><br>
       Mot de passe : celui saisi (provisoire, à changer à la 1re connexion).`)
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

function ouvrirAbonnement(p) {
  erreur.value = ''
  modaleAbonnement.value = { pressing: p, formuleId: p.abonnement?.formuleId || formules.value[0]?.id, debutLe: aujourdhui(), finLe: '', notes: '' }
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
    store.dispatch('notifications/succes', message)
    modaleAbonnement.value = null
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
          <th>Code</th><th>Pressing</th><th>Circuit</th>
          <template v-if="abos"><th>Formule</th><th>Échéance</th></template>
          <th>Agences</th><th>Utilisateurs</th><th>Commandes du mois</th><th>État</th><th></th>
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
          <td class="actions">
            <button v-if="abos" class="btn secondaire petit" @click="ouvrirAbonnement(p)">Abonnement</button>
            <button v-if="p.statut === 'ACTIF'" class="btn secondaire petit" @click="suspendre(p)">Suspendre</button>
            <button v-else class="btn succes petit" @click="reactiver(p)">Réactiver</button>
          </td>
        </tr>
        <tr v-if="filtres.length === 0"><td :colspan="abos ? 10 : 8" class="vide">Aucun pressing.</td></tr>
      </tbody>
    </table>
  </div>

  <!-- Création d'un pressing -->
  <FenetreModale v-if="modale" large titre="Nouveau pressing" @fermer="modale = null">
    <form id="form-pressing" @submit.prevent="creer">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <h3>Pressing</h3>
      <div class="grille-3">
        <div class="champ">
          <label>Code *</label>
          <input v-model="modale.code" class="mono" required pattern="[A-Za-z]{2,6}" maxlength="6" placeholder="PSC" style="text-transform: uppercase" />
          <p class="aide">2 à 6 lettres. Préfixe des matricules (PSC-0001).</p>
        </div>
        <div class="champ"><label>Nom commercial *</label><input v-model="modale.nom" required maxlength="160" /></div>
        <div class="champ"><label>Raison sociale</label><input v-model="modale.raisonSociale" maxlength="200" /></div>
        <div class="champ"><label>Téléphone</label><input v-model="modale.telephone" maxlength="30" /></div>
        <div class="champ"><label>E-mail</label><input v-model="modale.email" type="email" /></div>
        <div class="champ"><label>Adresse</label><input v-model="modale.adresse" maxlength="300" /></div>
      </div>

      <h3>Circuit de traitement</h3>
      <div class="circuits" role="radiogroup" aria-label="Circuit de traitement">
        <label v-for="ci in CIRCUITS" :key="ci.valeur" class="circuit" :class="{ actif: modale.modeCircuit === ci.valeur }">
          <input v-model="modale.modeCircuit" type="radio" name="modeCircuit" :value="ci.valeur" />
          <span><strong>{{ ci.libelle }}</strong> <span class="doux">{{ ci.etapes }}</span></span>
        </label>
      </div>
      <p class="aide">Modifiable plus tard depuis cette liste. Le gérant du pressing ne peut pas le changer.</p>

      <template v-if="abos">
      <h3>Abonnement</h3>
      <div class="grille-2">
        <div class="champ">
          <label>Formule *</label>
          <select v-model="modale.formuleId" required>
            <option v-for="f in formules.filter((x) => x.actif)" :key="f.id" :value="f.id">{{ f.libelle }} — {{ montant(f.prixMensuel) }}/mois ({{ limites(f) }})</option>
          </select>
        </div>
        <div class="champ"><label>Fin de l'abonnement</label><input v-model="modale.finAbonnementLe" type="date" :min="aujourdhui()" /><p class="aide">Vide = sans échéance.</p></div>
      </div>
      </template>

      <h3>Première agence</h3>
      <div class="grille-2">
        <div class="champ"><label>Code agence *</label><input v-model="modale.agence.code" class="mono" required pattern="[A-Za-z0-9]{2,10}" maxlength="10" placeholder="MAR" style="text-transform: uppercase" /></div>
        <div class="champ"><label>Nom de l'agence *</label><input v-model="modale.agence.nom" required maxlength="120" placeholder="Marcory" /></div>
        <div class="champ"><label>Adresse</label><input v-model="modale.agence.adresse" maxlength="300" /></div>
        <div class="champ"><label>Téléphone</label><input v-model="modale.agence.telephone" maxlength="30" /></div>
      </div>

      <h3>Gérant (propriétaire)</h3>
      <div class="grille-2">
        <div class="champ"><label>Nom *</label><input v-model="modale.gerant.nom" required maxlength="80" /></div>
        <div class="champ"><label>Prénoms</label><input v-model="modale.gerant.prenoms" maxlength="120" /></div>
        <div class="champ"><label>Téléphone</label><input v-model="modale.gerant.telephone" maxlength="30" /></div>
        <div class="champ"><label>E-mail</label><input v-model="modale.gerant.email" type="email" /></div>
      </div>
      <div class="champ">
        <label>Mot de passe provisoire du gérant *</label>
        <ChampMotDePasse v-model="modale.gerant.motDePasse" autocomplete="new-password" />
        <p class="aide">8 caractères minimum, dont une lettre et un chiffre.</p>
      </div>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="modale = null">Annuler</button>
      <button class="btn" type="submit" form="form-pressing" :disabled="enCours">{{ enCours ? 'Création…' : 'Créer le pressing' }}</button>
    </template>
  </FenetreModale>

  <!-- Nouvel abonnement -->
  <FenetreModale v-if="modaleAbonnement" :titre="`Abonnement — ${modaleAbonnement.pressing.nom}`" @fermer="modaleAbonnement = null">
    <form id="form-abonnement" @submit.prevent="enregistrerAbonnement">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <p class="doux">L'abonnement actif en cours sera clôturé et remplacé par celui-ci.</p>
      <div class="champ">
        <label>Formule *</label>
        <select v-model="modaleAbonnement.formuleId" required>
          <option v-for="f in formules" :key="f.id" :value="f.id">{{ f.libelle }} — {{ montant(f.prixMensuel) }}/mois</option>
        </select>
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
.lien { background: none; border: none; padding: 0; margin-left: 0.4rem; color: var(--primaire); font: inherit; font-size: 0.85rem; cursor: pointer; text-decoration: underline; }
@media (max-width: 720px) { .circuits { grid-template-columns: 1fr; } }
</style>
