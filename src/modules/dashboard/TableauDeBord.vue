<!--
  =============================================================================
  E02 — TABLEAU DE BORD
  =============================================================================
  Cartes : commandes du jour, en production, prêtes, en retard ; encaissements
  du jour ; ventes des 7 derniers jours ; commandes urgentes ou en retard ;
  vêtements bloqués ; raccourcis Nouvelle commande / Scanner / Encaisser.
  Les chiffres suivent l'agence choisie dans le bandeau (toutes par défaut).
  =============================================================================
-->
<script setup>
import { computed, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { apiTableauDeBord } from '@/api'
import { messageErreur } from '@/api/http'
import { dateHeure, libelleStatut, LIBELLES_MOYEN, montant } from '@/utils/format'
import Icone from '@/components/Icone.vue'
import GraphiqueBarres from '@/components/GraphiqueBarres.vue'

const store = useStore()
const donnees = ref(null)
const chargement = ref(true)
const erreur = ref('')

const agenceId = computed(() => store.state.auth.agenceId)
const peut = (p) => store.getters['auth/aLaPermission'](p)
/** Circuit simple (dépôt → retrait) : pas d'atelier ni de vêtements bloqués */
const simple = computed(() => store.getters['auth/circuitSimple'])

async function charger() {
  chargement.value = true
  erreur.value = ''
  try {
    donnees.value = await apiTableauDeBord.indicateurs(agenceId.value)
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    chargement.value = false
  }
}
watch(agenceId, charger, { immediate: true })

const cartes = computed(() => {
  const c = donnees.value?.cartes || {}
  if (simple.value) {
    return [
      { libelle: 'Dépôts du jour', valeur: c.commandesDuJour, icone: 'ticket' },
      { libelle: 'En attente de retrait', valeur: c.commandesEnAttente, icone: 'retrait' },
      { libelle: 'Retrait prévu dépassé', valeur: c.commandesEnRetard, icone: 'horloge', alerte: c.commandesEnRetard > 0 },
      { libelle: 'Encaissé aujourd’hui', valeur: montant(c.totalEncaisse || 0), icone: 'argent' },
    ]
  }
  return [
    { libelle: 'Commandes du jour', valeur: c.commandesDuJour, icone: 'ticket' },
    { libelle: 'Vêtements en production', valeur: c.vetementsEnProduction, icone: 'atelier' },
    { libelle: 'Commandes prêtes', valeur: c.commandesPretes, icone: 'coche' },
    { libelle: 'Commandes en retard', valeur: c.commandesEnRetard, icone: 'horloge', alerte: c.commandesEnRetard > 0 },
  ]
})

const ventes = computed(() =>
  (donnees.value?.ventes7Jours || []).map((j) => ({
    libelle: new Date(`${j.date}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }),
    valeur: j.montant,
    detail: `${j.nombre} commande${j.nombre > 1 ? 's' : ''}`,
  })),
)

const raccourcis = computed(() => (simple.value
  ? [
      { nom: 'reception', libelle: 'Dépôt', icone: 'plus', permission: 'commandes.creer' },
      { nom: 'retraits', libelle: 'Retrait', icone: 'retrait', permission: 'retraits.confirmer' },
    ]
  : [
      { nom: 'reception', libelle: 'Nouvelle commande', icone: 'plus', permission: 'commandes.creer' },
      { nom: 'scanner', libelle: 'Scanner', icone: 'qr', permission: 'production.voir' },
      { nom: 'caisse', libelle: 'Encaisser', icone: 'caisse', permission: 'caisse.encaisser' },
    ]
).filter((r) => peut(r.permission)))
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Bonjour {{ store.state.auth.utilisateur?.prenoms || store.state.auth.utilisateur?.nom }}</h1>
      <p>{{ store.getters['auth/agenceCourante']?.nom || 'Toutes vos agences' }} · {{ new Date().toLocaleDateString('fr-FR', { dateStyle: 'full' }) }}</p>
    </div>
    <div class="raccourcis">
      <router-link v-for="r in raccourcis" :key="r.nom" :to="{ name: r.nom }" class="btn" :class="{ secondaire: r.nom !== 'reception' }">
        <Icone :nom="r.icone" /> {{ r.libelle }}
      </router-link>
    </div>
  </div>

  <div v-if="erreur" class="erreur-formulaire">{{ erreur }} <button class="btn petit secondaire" @click="charger">Réessayer</button></div>

  <div class="tuiles" :class="{ chargement }">
    <div v-for="c in cartes" :key="c.libelle" class="carte tuile" :class="{ alerte: c.alerte }">
      <span class="libelle"><Icone :nom="c.icone" /> {{ c.libelle }}</span>
      <strong>{{ c.valeur ?? '—' }}</strong>
    </div>
  </div>

  <div class="grille">
    <section class="carte">
      <GraphiqueBarres :donnees="ventes" :formater="(v) => montant(v)" titre="Ventes des 7 derniers jours" />
    </section>

    <section class="carte encaissements">
      <h2>Encaissements du jour</h2>
      <p class="total">{{ montant(donnees?.cartes?.totalEncaisse) }}</p>
      <ul v-if="Object.keys(donnees?.encaissementsParMoyen || {}).length">
        <li v-for="(m, moyen) in donnees.encaissementsParMoyen" :key="moyen">
          <span>{{ LIBELLES_MOYEN[moyen] || moyen }}</span><strong>{{ montant(m) }}</strong>
        </li>
      </ul>
      <p v-else class="doux">Aucun encaissement aujourd'hui.</p>
    </section>
  </div>

  <div class="grille">
    <section class="carte">
      <h2>Commandes urgentes ou en retard</h2>
      <div v-if="donnees?.commandesUrgentes?.length" class="tableau-conteneur">
        <table>
          <thead><tr><th>Commande</th><th>Client</th><th>Retrait prévu</th><th>Statut</th><th>Reste</th></tr></thead>
          <tbody>
            <tr v-for="c in donnees.commandesUrgentes" :key="c.id">
              <td><router-link :to="{ name: 'commande', params: { id: c.id } }" class="mono">{{ c.numero }}</router-link> <span v-if="c.priorite === 'EXPRESS'" class="badge orange">Express</span></td>
              <td>{{ c.client.nomComplet }}<br /><span class="doux">{{ c.agence.nom }}</span></td>
              <td :class="{ retard: c.retraitPrevuLe && new Date(c.retraitPrevuLe) < new Date() }">{{ dateHeure(c.retraitPrevuLe) }}</td>
              <td><span class="badge bleu">{{ libelleStatut(c.statut) }}</span></td>
              <td>{{ montant(c.solde) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="vide">Aucune commande urgente ni en retard.</p>
    </section>

    <section v-if="!simple" class="carte">
      <h2>Vêtements bloqués</h2>
      <ul v-if="donnees?.vetementsBloques?.length" class="bloques">
        <li v-for="v in donnees.vetementsBloques" :key="v.id">
          <span class="badge rouge"><Icone nom="pause" /> Bloqué</span>
          <div><router-link :to="{ name: 'commande', params: { id: v.commande.id } }" class="mono">{{ v.code }}</router-link> {{ v.libelle }}<br /><span class="doux">{{ v.motifBlocage }}</span></div>
        </li>
      </ul>
      <p v-else class="vide">Aucun vêtement bloqué.</p>
    </section>
  </div>
</template>

<style scoped>
.raccourcis { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.tuiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1rem; }
.tuiles.chargement { opacity: 0.6; }
.tuile { display: flex; flex-direction: column; gap: 0.5rem; }
.tuile + .tuile { margin-top: 0; }
.tuile .libelle { display: flex; align-items: center; gap: 0.4rem; color: var(--texte-doux); font-size: 0.9rem; font-weight: 500; }
.tuile strong { font-size: 2rem; line-height: 1; }
.tuile.alerte { border-color: #fdba74; }
.tuile.alerte .libelle { color: var(--danger); }
.grille { display: grid; grid-template-columns: 2fr 1fr; gap: 1rem; margin-bottom: 1rem; }
.grille .carte + .carte { margin-top: 0; }
.total { font-size: 2rem; font-weight: 700; margin: 0 0 1rem; }
.encaissements ul, .bloques { list-style: none; padding: 0; margin: 0; }
.encaissements li { display: flex; justify-content: space-between; padding: 0.5rem 0; border-top: 1px solid var(--bordure); }
.bloques li { display: flex; gap: 0.75rem; align-items: flex-start; padding: 0.6rem 0; border-top: 1px solid var(--bordure); }
.bloques .badge { display: inline-flex; align-items: center; gap: 0.25rem; }
td.retard { color: var(--danger); font-weight: 600; }
@media (max-width: 1100px) {
  .tuiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .grille { grid-template-columns: 1fr; }
}
</style>
