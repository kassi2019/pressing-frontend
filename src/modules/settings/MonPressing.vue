<!--
  =============================================================================
  E14 — MON PRESSING : circuit de traitement, coordonnées, délais,
  retrait partiel, ticket 80 mm
  =============================================================================
-->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import { apiParametres } from '@/api'
import { messageErreur } from '@/api/http'
import { date, libelleStatut, limite, prixAbonnement } from '@/utils/format'
import { FONCTIONNALITES, FONCTIONNALITES_DE_BASE } from '@/utils/fonctionnalites'

const store = useStore()
const pressing = ref(null)

/** Utilisation comparée aux limites de l'abonnement (null = illimité) */
const utilisation = computed(() => {
  const u = pressing.value?.utilisation
  const f = pressing.value?.formule
  if (!u) return []
  return [
    { libelle: 'Agences actives', valeur: u.agences, max: f?.maxAgences ?? null },
    { libelle: 'Utilisateurs actifs', valeur: u.utilisateurs, max: f?.maxUtilisateurs ?? null },
    { libelle: 'Commandes ce mois-ci', valeur: u.commandesDuMois, max: f?.maxCommandesParMois ?? null },
  ]
})
/** Fonctionnalités optionnelles : incluses dans le forfait ou non */
const optionnelles = computed(() => {
  const incluses = pressing.value?.formule?.fonctionnalites
  if (!incluses) return []
  return FONCTIONNALITES.map((f) => ({ ...f, incluse: incluses.includes(f.code) }))
})
const form = ref({})
const erreur = ref('')
const enCours = ref(false)

const CHAMPS = ['nom', 'raisonSociale', 'telephone', 'email', 'adresse', 'delaiNormalHeures', 'delaiExpressHeures',
  'retraitPartielAutorise', 'enteteTicket', 'piedTicket', 'conditionsTicket']

/** Circuit de traitement : choisi par l'administrateur de la plateforme (lecture seule ici) */
const CIRCUITS = [
  { valeur: 'SIMPLE', libelle: 'Simple', etapes: 'Dépôt → Retrait',
    detail: 'Une seule personne saisit tout. Pas d’atelier : les vêtements peuvent être remis dès le dépôt.' },
  { valeur: 'COMPLET', libelle: 'Complet', etapes: 'Dépôt → Atelier → Prêt → Retrait',
    detail: 'Suivi de chaque vêtement à l’atelier (tri, lavage, repassage…), caisse, réclamations. Seuls les vêtements prêts sont remis.' },
]

const circuit = computed(() => CIRCUITS.find((c) => c.valeur === pressing.value?.modeCircuit))

async function charger() {
  try {
    pressing.value = await apiParametres.monPressing()
    // Circuit changé par l'administrateur depuis la dernière connexion : menu mis à jour
    if (pressing.value.modeCircuit !== store.getters['auth/modeCircuit'] || pressing.value.typeImprimante !== store.getters['auth/typeImprimante']) store.dispatch('auth/rafraichirProfil')
    form.value = Object.fromEntries(CHAMPS.map((c) => [c, pressing.value[c] ?? (typeof pressing.value[c] === 'boolean' ? false : '')]))
  } catch (e) {
    erreur.value = messageErreur(e)
  }
}
onMounted(charger)

async function enregistrer() {
  erreur.value = ''
  enCours.value = true
  try {
    // Champs texte vides envoyés comme absents ; nombres convertis
    const donnees = { ...form.value, delaiNormalHeures: Number(form.value.delaiNormalHeures), delaiExpressHeures: Number(form.value.delaiExpressHeures) }
    for (const c of ['raisonSociale', 'telephone', 'email', 'adresse', 'enteteTicket', 'piedTicket']) {
      if (!donnees[c]) donnees[c] = undefined
    }
    // Conditions vidées : effacées pour de bon (null), pas seulement ignorées
    donnees.conditionsTicket = donnees.conditionsTicket?.trim() || null
    const { message } = await apiParametres.modifierMonPressing(donnees)
    store.dispatch('notifications/succes', message)
    await charger()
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
      <h1>Mon pressing</h1>
      <p v-if="pressing">Code <span class="mono">{{ pressing.code }}</span> · utilisé dans les matricules et numéros de commande</p>
    </div>
    <div v-if="pressing?.abonnementsActifs" class="abonnement">
      <span class="badge" :class="pressing.statut === 'ACTIF' ? 'vert' : 'orange'">{{ libelleStatut(pressing.statut) }}</span>
      <span class="doux">
        Formule <strong>{{ pressing.formule?.libelle || pressing.dernierAbonnement?.formule?.libelle || '—' }}</strong>
        <template v-if="pressing.formule"> · {{ prixAbonnement(pressing.formule) }}</template>
        <template v-if="pressing.dernierAbonnement?.finLe"> · jusqu'au {{ date(pressing.dernierAbonnement.finLe) }}</template>
      </span>
    </div>
  </div>

  <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>

  <!-- Utilisation de l'abonnement (limites de la formule) -->
  <section v-if="pressing?.abonnementsActifs && pressing?.utilisation" class="carte utilisation" aria-label="Utilisation de l'abonnement">
    <div v-for="u in utilisation" :key="u.libelle" class="jauge">
      <div class="jauge-entete">
        <span>{{ u.libelle }}</span>
        <strong>{{ u.valeur }} <span class="doux">/ {{ limite(u.max) }}</span></strong>
      </div>
      <div v-if="u.max != null" class="barre" role="meter" :aria-valuenow="u.valeur" aria-valuemin="0" :aria-valuemax="u.max" :aria-label="u.libelle">
        <span :class="{ presque: u.valeur / u.max >= 0.9 }" :style="{ width: `${Math.min(100, (u.valeur / u.max) * 100)}%` }"></span>
      </div>
      <p v-if="u.max != null && u.valeur >= u.max" class="alerte-limite">Limite atteinte</p>
      <p v-else-if="u.max != null && u.valeur / u.max >= 0.9" class="alerte-limite">Limite presque atteinte</p>
    </div>
  </section>

  <!-- Fonctionnalités du forfait (offre commerciale) -->
  <section v-if="pressing?.abonnementsActifs && optionnelles.length" class="carte forfait" aria-label="Fonctionnalités du forfait">
    <h2>Fonctionnalités de votre forfait</h2>
    <ul>
      <li v-for="f in FONCTIONNALITES_DE_BASE" :key="f" class="incluse">{{ f }}</li>
      <li v-for="f in optionnelles" :key="f.code" :class="f.incluse ? 'incluse' : 'exclue'">
        {{ f.libelle }}<span v-if="!f.incluse" class="doux"> — forfait supérieur</span>
      </li>
      <li :class="pressing.formule.maxAgences == null ? 'incluse' : 'exclue'">
        Gestion de plusieurs agences<span v-if="pressing.formule.maxAgences != null" class="doux"> — forfait Premium</span>
      </li>
    </ul>
    <p class="doux">Pour changer de forfait, contactez le support.</p>
  </section>

  <form v-if="pressing" @submit.prevent="enregistrer">
    <section class="carte">
      <h2>Circuit de traitement</h2>
      <div v-if="circuit" class="circuit actif">
        <span>
          <strong>{{ circuit.libelle }}</strong> <span class="etapes">{{ circuit.etapes }}</span>
          <span class="doux detail">{{ circuit.detail }}</span>
        </span>
      </div>
      <p class="aide">S'applique à tout le pressing (agences, utilisateurs, web et mobile). Pour changer de circuit, contactez l'administrateur de la plateforme.</p>
    </section>

    <section class="carte">
      <h2>Imprimante des reçus</h2>
      <div class="circuit actif">
        <span v-if="pressing.typeImprimante === 'A4'">
          <strong>Imprimante A4</strong>
          <span class="doux detail">Un reçu par demi-feuille A4, 8 articles au plus. Coupez sur la ligne ✂ et gardez la moitié du bas pour le client suivant : l'application proposera de l'utiliser.</span>
        </span>
        <span v-else>
          <strong>Imprimante thermique</strong>
          <span class="doux detail">Ticket sur rouleau 80 / 58 mm.</span>
        </span>
      </div>
      <p class="aide">Pour changer d'imprimante, contactez l'administrateur de la plateforme.</p>
    </section>

    <section class="carte">
      <h2>Coordonnées</h2>
      <div class="grille-2">
        <div class="champ"><label>Nom commercial *</label><input v-model="form.nom" required maxlength="160" /></div>
        <div class="champ"><label>Raison sociale</label><input v-model="form.raisonSociale" maxlength="200" /></div>
        <div class="champ"><label>Téléphone</label><input v-model="form.telephone" maxlength="30" /></div>
        <div class="champ"><label>E-mail</label><input v-model="form.email" type="email" maxlength="180" /></div>
      </div>
      <div class="champ"><label>Adresse</label><input v-model="form.adresse" maxlength="300" /></div>
    </section>

    <section class="carte">
      <h2>Délais et retrait</h2>
      <div class="grille-3">
        <div class="champ">
          <label>Délai normal (heures)</label><input v-model="form.delaiNormalHeures" type="number" min="1" max="720" required />
          <p class="aide">Date de retrait proposée à la réception.</p>
        </div>
        <div class="champ"><label>Délai express (heures)</label><input v-model="form.delaiExpressHeures" type="number" min="1" max="720" required /></div>
      </div>
      <label class="case"><input v-model="form.retraitPartielAutorise" type="checkbox" /> Autoriser le retrait partiel des vêtements (RG-010)</label>
    </section>

    <section class="carte">
      <h2>Ticket 80 mm</h2>
      <div class="grille-2">
        <div class="champ"><label>En-tête du ticket</label><textarea v-model="form.enteteTicket" maxlength="500" placeholder="Ex. RCCM, horaires…"></textarea></div>
        <div class="champ"><label>Pied du ticket</label><textarea v-model="form.piedTicket" maxlength="500" placeholder="Ex. Conservez ce ticket pour le retrait. MERCI !"></textarea></div>
      </div>
      <div class="champ">
        <label>Conditions générales</label>
        <textarea v-model="form.conditionsTicket" maxlength="1000" rows="9" class="conditions"
                  placeholder="NB :&#10;1. Après 20 jours, le pressing n'est pas responsable.&#10;2. …"></textarea>
        <p class="aide">Imprimées en bas du ticket de dépôt, alignées à gauche, une ligne par retour à la ligne. {{ (form.conditionsTicket || '').length }} / 1000 caractères.</p>
      </div>
    </section>

    <div class="pied">
      <button class="btn" type="submit" :disabled="enCours">{{ enCours ? 'Enregistrement…' : 'Enregistrer' }}</button>
    </div>
  </form>
</template>

<style scoped>
.utilisation { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.5rem; margin-bottom: 1rem; }
.jauge-entete { display: flex; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.4rem; font-size: 0.92rem; }
.barre { height: 8px; border-radius: 4px; background: var(--fond); overflow: hidden; }
.barre span { display: block; height: 100%; border-radius: 4px; background: var(--primaire); }
.barre span.presque { background: var(--alerte); }
.alerte-limite { margin: 0.35rem 0 0; font-size: 0.82rem; font-weight: 600; color: var(--alerte); }
@media (max-width: 720px) { .utilisation { grid-template-columns: 1fr; gap: 1rem; } }
.forfait h2 { font-size: 1rem; margin: 0 0 0.75rem; }
.forfait ul { list-style: none; padding: 0; margin: 0 0 0.75rem; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.35rem 1.5rem; }
.forfait li::before { display: inline-block; width: 1.2rem; font-weight: 700; }
.forfait li.incluse::before { content: '✓'; color: var(--succes, #15803d); }
.forfait li.exclue { color: var(--texte-doux, #6b7280); }
.forfait li.exclue::before { content: '–'; }
@media (max-width: 720px) { .forfait ul { grid-template-columns: 1fr; } }
.abonnement { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
.pied { display: flex; justify-content: flex-end; margin-top: 1rem; }
.conditions { font-family: inherit; line-height: 1.45; }
.circuit { display: flex; gap: 0.6rem; align-items: flex-start; padding: 0.8rem 0.9rem; border: 1px solid var(--bordure); border-radius: var(--rayon); }
.circuit.actif { border-color: var(--primaire); background: var(--primaire-clair); }
.circuit .etapes { font-size: 0.85rem; color: var(--primaire); font-weight: 600; margin-left: 0.35rem; }
.circuit .detail { display: block; margin-top: 0.25rem; font-size: 0.85rem; }

</style>
