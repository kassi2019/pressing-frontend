<!--
  =============================================================================
  E14 — MON PRESSING : coordonnées, délais, retrait partiel, ticket 80 mm
  =============================================================================
-->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import { apiParametres } from '@/api'
import { messageErreur } from '@/api/http'
import { date, libelleStatut, limite } from '@/utils/format'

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
const form = ref({})
const erreur = ref('')
const enCours = ref(false)

const CHAMPS = ['nom', 'raisonSociale', 'telephone', 'email', 'adresse', 'delaiNormalHeures', 'delaiExpressHeures',
  'retraitPartielAutorise', 'enteteTicket', 'piedTicket']

async function charger() {
  try {
    pressing.value = await apiParametres.monPressing()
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
    <div v-if="pressing" class="abonnement">
      <span class="badge" :class="pressing.statut === 'ACTIF' ? 'vert' : 'orange'">{{ libelleStatut(pressing.statut) }}</span>
      <span class="doux">
        Formule <strong>{{ pressing.formule?.libelle || pressing.dernierAbonnement?.formule?.libelle || '—' }}</strong>
        <template v-if="pressing.dernierAbonnement?.finLe"> · jusqu'au {{ date(pressing.dernierAbonnement.finLe) }}</template>
      </span>
    </div>
  </div>

  <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>

  <!-- Utilisation de l'abonnement (limites de la formule) -->
  <section v-if="pressing?.utilisation" class="carte utilisation" aria-label="Utilisation de l'abonnement">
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

  <form v-if="pressing" @submit.prevent="enregistrer">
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
.abonnement { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
.pied { display: flex; justify-content: flex-end; margin-top: 1rem; }
</style>
