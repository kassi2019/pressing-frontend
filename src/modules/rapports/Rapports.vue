<!--
  =============================================================================
  E13 — RAPPORTS (cahier §5.9)
  =============================================================================
  Filtres : période (raccourcis jour / 7 jours / mois), agence (sélecteur du
  bandeau), utilisateur. Le contenu dépend des droits :
    - rapport complet (« rapports.financiers ») : commandes par statut et
      délais, chiffre d'affaires par jour, agence, prestation et utilisateur,
      encaissements, remboursements, soldes clients, crédits, clôtures de
      caisse, réclamations ;
    - rapport de caisse (« rapports.caisse ») : encaissements, remboursements
      et clôtures de ses propres caisses.
  Export : Excel (fichier CSV, s'ouvre directement dans Excel) et PDF (fenêtre
  d'impression du navigateur → « Enregistrer au format PDF »).
  =============================================================================
-->
<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { apiRapports } from '@/api'
import { messageErreur } from '@/api/http'
import {
  aujourdhui, date, dateHeure, libelleStatut, LIBELLES_MOYEN, montant, nomPersonne, STATUTS_RECLAMATION, TYPES_RECLAMATION,
} from '@/utils/format'
import GraphiqueBarres from '@/components/GraphiqueBarres.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const agenceId = computed(() => store.state.auth.agenceId)
const agenceCourante = computed(() => store.getters['auth/agenceCourante'])
const pressing = computed(() => store.state.auth.utilisateur?.pressing)

// --- Période ---
const decaler = (jours) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + jours); return d.toISOString().slice(0, 10) }
const debutMois = (decalage = 0) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + decalage); return d.toISOString().slice(0, 10) }
const finMois = (decalage = 0) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + decalage + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10) }
const RACCOURCIS = [
  { libelle: "Aujourd'hui", du: () => aujourdhui(), au: () => aujourdhui() },
  { libelle: '7 jours', du: () => decaler(-6), au: () => aujourdhui() },
  { libelle: 'Ce mois', du: () => debutMois(), au: () => aujourdhui() },
  { libelle: 'Mois dernier', du: () => debutMois(-1), au: () => finMois(-1) },
]
const filtres = reactive({ du: debutMois(), au: aujourdhui(), utilisateurId: '' })
const raccourciActif = computed(() => RACCOURCIS.find((r) => r.du() === filtres.du && r.au() === filtres.au)?.libelle)
function appliquerRaccourci(r) {
  filtres.du = r.du()
  filtres.au = r.au()
}

const rapport = ref(null)
const chargement = ref(false)
const erreur = ref('')

async function charger() {
  if (!filtres.du || !filtres.au) return
  chargement.value = true
  erreur.value = ''
  try {
    rapport.value = await apiRapports.lire({
      du: filtres.du, au: filtres.au, agenceId: agenceId.value || undefined, utilisateurId: filtres.utilisateurId || undefined,
    })
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    chargement.value = false
  }
}
onMounted(charger)
watch(() => [filtres.du, filtres.au, filtres.utilisateurId, agenceId.value], charger)

const r = computed(() => rapport.value)
const complet = computed(() => r.value?.perimetre === 'COMPLET')
const utilisateurChoisi = computed(() => r.value?.utilisateurs.find((u) => u.id === Number(filtres.utilisateurId)))
const pct = (n) => (n == null ? '—' : `${String(n).replace('.', ',')} %`)
const duree = (h) => {
  if (h == null) return '—'
  if (h < 48) return `${String(h).replace('.', ',')} h`
  return `${String(Math.round((h / 24) * 10) / 10).replace('.', ',')} j`
}
const signe = (n) => (n > 0 ? '+ ' : n < 0 ? '− ' : '')

// --- Graphiques : par jour, ou par mois au-delà de 62 jours ---
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
function regrouper(lignes, valeur, detail) {
  const parMois = (r.value?.periode.jours || 0) > 62
  const groupes = new Map()
  for (const l of lignes) {
    const cle = parMois ? l.date.slice(0, 7) : l.date
    const g = groupes.get(cle) || { cle, valeur: 0, nombre: 0 }
    g.valeur += valeur(l)
    g.nombre += l.nombre || 0
    groupes.set(cle, g)
  }
  return [...groupes.values()].map((g) => {
    const [a, m, j] = g.cle.split('-')
    return { libelle: parMois ? `${MOIS[Number(m) - 1]} ${a.slice(2)}` : `${j}/${m}`, valeur: g.valeur, detail: detail(g) }
  })
}
const graphiqueVentes = computed(() => (complet.value ? regrouper(r.value.ventes.parJour, (l) => l.montant, (g) => `${g.nombre} commande(s)`) : []))
const graphiqueEncaissements = computed(() => {
  if (!r.value) return []
  // Tous les jours de la période, même sans encaissement
  const parDate = new Map(r.value.encaissements.parJour.map((l) => [l.date, l]))
  const jours = []
  for (let d = new Date(`${r.value.periode.du}T00:00:00Z`); d <= new Date(`${r.value.periode.au}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const cle = d.toISOString().slice(0, 10)
    jours.push({ date: cle, net: parDate.get(cle)?.net || 0 })
  }
  return regrouper(jours, (l) => Math.max(0, l.net), (g) => 'encaissé net')
})

// -----------------------------------------------------------------------------
// Export Excel (CSV ; séparateur « ; » et BOM UTF-8 pour Excel en français)
// -----------------------------------------------------------------------------
function exporterExcel() {
  const x = r.value
  const lignes = []
  const ajouter = (...cellules) => lignes.push(cellules)
  const nombre = (n) => (n == null ? '' : String(n).replace('.', ','))
  const titre = (t) => { ajouter(); ajouter(t.toUpperCase()) }

  ajouter(`Rapport ${complet.value ? 'd\'activité' : 'de caisse'} — ${pressing.value?.nom || ''}`)
  ajouter('Période', `du ${date(`${x.periode.du}T12:00:00Z`)} au ${date(`${x.periode.au}T12:00:00Z`)}`)
  ajouter('Agence', agenceCourante.value?.nom || 'Toutes mes agences')
  ajouter('Utilisateur', utilisateurChoisi.value ? nomPersonne(utilisateurChoisi.value) : (x.filtres.utilisateurImpose ? 'Mes opérations' : 'Tous'))
  ajouter('Édité le', dateHeure(x.genereLe))

  if (complet.value) {
    titre('Synthèse')
    ajouter('Commandes reçues', x.commandes.recues)
    ajouter('Dont annulées', x.commandes.annulees)
    ajouter("Chiffre d'affaires", nombre(x.ventes.chiffreAffaires))
    ajouter('Panier moyen', nombre(x.ventes.panierMoyen))
    ajouter('Remises accordées', nombre(x.ventes.remises))
    ajouter('Suppléments', nombre(x.ventes.supplements))
    ajouter('Temps moyen de traitement (heures)', nombre(x.commandes.tempsMoyenHeures))
    ajouter('Taux de commandes en retard (%)', nombre(x.commandes.tauxRetard))
    ajouter('Commandes en retard à ce jour', x.commandes.enRetardActuellement)

    titre('Commandes par statut')
    ajouter('Statut', 'Nombre')
    for (const [s, n] of Object.entries(x.commandes.parStatut)) ajouter(libelleStatut(s), n)

    titre("Chiffre d'affaires par jour")
    ajouter('Date', 'Commandes', 'Montant')
    for (const l of x.ventes.parJour) ajouter(l.date, l.nombre, nombre(l.montant))
    titre("Chiffre d'affaires par agence")
    ajouter('Agence', 'Commandes', 'Montant')
    for (const l of x.ventes.parAgence) ajouter(l.agence, l.nombre, nombre(l.montant))
    titre("Chiffre d'affaires par prestation (montant des vêtements)")
    ajouter('Prestation', 'Vêtements', 'Montant')
    for (const l of x.ventes.parPrestation) ajouter(l.prestation, l.vetements, nombre(l.montant))
    titre('Commandes enregistrées par utilisateur')
    ajouter('Utilisateur', 'Matricule', 'Commandes', 'Montant')
    for (const l of x.ventes.parUtilisateur) ajouter(l.utilisateur, l.matricule, l.nombre, nombre(l.montant))
  }

  titre('Encaissements')
  ajouter('Encaissé', nombre(x.encaissements.encaisse))
  ajouter('Remboursé', nombre(x.encaissements.rembourse))
  ajouter('Net', nombre(x.encaissements.net))
  ajouter('Dont avances', nombre(x.encaissements.avances))
  ajouter('Dont réglé au retrait', nombre(x.encaissements.reglesAuRetrait))
  ajouter()
  ajouter('Moyen', 'Opérations', 'Encaissé', 'Remboursé', 'Net')
  for (const l of x.encaissements.parMoyen) ajouter(LIBELLES_MOYEN[l.moyen] || l.moyen, l.nombre, nombre(l.encaisse), nombre(l.rembourse), nombre(l.net))
  if (x.encaissements.parUtilisateur.length) {
    ajouter()
    ajouter('Caissier', 'Matricule', 'Opérations', 'Encaissé', 'Remboursé', 'Net')
    for (const l of x.encaissements.parUtilisateur) ajouter(l.utilisateur, l.matricule, l.nombre, nombre(l.encaisse), nombre(l.rembourse), nombre(l.net))
  }
  titre('Remboursements')
  ajouter('Date', 'Commande', 'Client', 'Moyen', 'Montant', 'Motif', 'Par')
  for (const l of x.encaissements.remboursements) ajouter(dateHeure(l.payeLe), l.commande.numero, l.commande.client, LIBELLES_MOYEN[l.moyen] || l.moyen, nombre(l.montant), l.motif, l.par)

  titre('Clôtures de caisse')
  ajouter('Clôturée le', 'Caissier', 'Agence', 'Espèces attendues', 'Espèces comptées', 'Écart', 'Observations')
  for (const l of x.caisse.sessions) ajouter(dateHeure(l.clotureeLe), `${l.caissier} (${l.matricule})`, l.agence, nombre(l.attendu), nombre(l.compte), nombre(l.ecart), l.observations || '')

  if (complet.value) {
    titre('Soldes clients à ce jour')
    ajouter('Total dû', nombre(x.soldes.totalDu))
    ajouter('Commandes concernées', x.soldes.nbCommandes)
    ajouter()
    ajouter('Commande', 'Client', 'Dépôt', 'Statut', 'Reste dû')
    for (const c of x.soldes.plusGros) ajouter(c.numero, c.client.nomComplet, date(c.deposeLe), libelleStatut(c.statut), nombre(c.solde))
    titre('Remises à crédit (retraits sans solde réglé)')
    ajouter('Date', 'Commande', 'Client', 'Montant à crédit', 'Encore dû', 'Motif', 'Par')
    for (const c of x.soldes.credits.liste) ajouter(dateHeure(c.remisLe), c.commande.numero, c.commande.client, nombre(c.montant), nombre(c.commande.soldeActuel), c.motif, c.par)
    titre('Réclamations de la période')
    ajouter('Type', 'Nombre')
    for (const [t, n] of Object.entries(x.reclamations.parType)) ajouter(TYPES_RECLAMATION[t] || t, n)
  }

  const csv = lignes.map((l) => l.map((c) => {
    const t = String(c ?? '')
    return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }).join(';')).join('\r\n')
  const lien = document.createElement('a')
  lien.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
  lien.download = `rapport-${complet.value ? 'activite' : 'caisse'}_${x.periode.du}_${x.periode.au}.csv`
  lien.click()
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000)
}

const imprimer = () => window.print()
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>{{ complet || !r ? 'Rapports' : 'Rapport de caisse' }}</h1>
      <p>{{ complet ? "Activité, ventes, encaissements et suivi après-vente." : r ? 'Encaissements, remboursements et clôtures.' : '' }}</p>
    </div>
    <div v-if="r" class="actions no-print">
      <button class="btn secondaire" type="button" @click="exporterExcel"><Icone nom="telecharger" /> Excel</button>
      <button class="btn secondaire" type="button" @click="imprimer"><Icone nom="imprimante" /> PDF / Imprimer</button>
    </div>
  </div>

  <!-- Filtres -->
  <div class="carte filtres no-print">
    <div class="raccourcis">
      <button v-for="rc in RACCOURCIS" :key="rc.libelle" type="button" class="btn petit" :class="raccourciActif === rc.libelle ? '' : 'secondaire'"
              @click="appliquerRaccourci(rc)">{{ rc.libelle }}</button>
    </div>
    <div class="champs">
      <div><label for="rp-du">Du</label><input id="rp-du" v-model="filtres.du" type="date" :max="filtres.au" required /></div>
      <div><label for="rp-au">Au</label><input id="rp-au" v-model="filtres.au" type="date" :min="filtres.du" required /></div>
      <div v-if="r?.utilisateurs.length">
        <label for="rp-util">Utilisateur</label>
        <select id="rp-util" v-model="filtres.utilisateurId">
          <option value="">Tous</option>
          <option v-for="u in r.utilisateurs" :key="u.id" :value="u.id">{{ nomPersonne(u) }} ({{ u.matricule }}){{ u.actif ? '' : ' — inactif' }}</option>
        </select>
      </div>
    </div>
  </div>

  <!-- En-tête imprimé -->
  <div v-if="r" class="entete-impression">
    <strong>{{ pressing?.nom }}</strong> — {{ complet ? "Rapport d'activité" : 'Rapport de caisse' }}<br />
    Du {{ date(`${r.periode.du}T12:00:00Z`) }} au {{ date(`${r.periode.au}T12:00:00Z`) }} ·
    {{ agenceCourante?.nom || 'Toutes mes agences' }}
    <template v-if="utilisateurChoisi"> · {{ nomPersonne(utilisateurChoisi) }}</template>
    <br /><span class="doux">Édité le {{ dateHeure(r.genereLe) }}</span>
  </div>

  <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
  <p v-else-if="!r" class="doux">Chargement…</p>

  <div v-else :class="{ recharge: chargement }">
    <p v-if="r.filtres.utilisateurImpose" class="doux note">Rapport limité à vos propres opérations de caisse.</p>

    <!-- Tuiles -->
    <div class="tuiles">
      <template v-if="complet">
        <div class="carte tuile"><span>Chiffre d'affaires</span><strong>{{ montant(r.ventes.chiffreAffaires) }}</strong>
          <small>{{ r.ventes.nbCommandes }} commande(s) · panier moyen {{ montant(r.ventes.panierMoyen) }}</small></div>
        <div class="carte tuile"><span>Encaissé net</span><strong>{{ montant(r.encaissements.net) }}</strong>
          <small>{{ montant(r.encaissements.encaisse) }} encaissés · {{ montant(r.encaissements.rembourse) }} remboursés</small></div>
        <div class="carte tuile" :class="{ alerte: r.soldes.totalDu > 0 }"><span>Soldes clients à ce jour</span><strong>{{ montant(r.soldes.totalDu) }}</strong>
          <small>{{ r.soldes.nbCommandes }} commande(s) avec un reste dû</small></div>
        <div class="carte tuile"><span>Temps moyen de traitement</span><strong>{{ duree(r.commandes.tempsMoyenHeures) }}</strong>
          <small>du dépôt à « prêt » · {{ r.commandes.terminees }} commande(s)</small></div>
        <div class="carte tuile" :class="{ alerte: r.commandes.tauxRetard > 0 }"><span>Commandes en retard</span><strong>{{ pct(r.commandes.tauxRetard) }}</strong>
          <small>{{ r.commandes.retards }} sur {{ r.commandes.echeances }} échue(s) · {{ r.commandes.enRetardActuellement }} en retard à ce jour</small></div>
        <div class="carte tuile" :class="{ alerte: r.reclamations.activesAujourdhui > 0 }"><span>Réclamations</span><strong>{{ r.reclamations.total }}</strong>
          <small>sur la période · {{ r.reclamations.activesAujourdhui }} à traiter à ce jour</small></div>
      </template>
      <template v-else>
        <div class="carte tuile"><span>Encaissé</span><strong>{{ montant(r.encaissements.encaisse) }}</strong><small>{{ r.encaissements.nombre }} opération(s)</small></div>
        <div class="carte tuile"><span>Remboursé</span><strong>{{ montant(r.encaissements.rembourse) }}</strong><small>{{ r.encaissements.remboursements.length }} remboursement(s)</small></div>
        <div class="carte tuile"><span>Net</span><strong>{{ montant(r.encaissements.net) }}</strong><small>avances {{ montant(r.encaissements.avances) }} · au retrait {{ montant(r.encaissements.reglesAuRetrait) }}</small></div>
        <div class="carte tuile" :class="{ alerte: r.caisse.avecEcart > 0 }"><span>Clôtures</span><strong>{{ r.caisse.clotures }}</strong><small>{{ r.caisse.avecEcart }} avec écart · {{ r.caisse.caissesOuvertes }} caisse(s) ouverte(s)</small></div>
      </template>
    </div>

    <template v-if="complet">
      <section class="carte">
        <GraphiqueBarres :donnees="graphiqueVentes" :formater="montant" :titre="`Chiffre d'affaires par ${r.periode.jours > 62 ? 'mois' : 'jour'} (commandes déposées)`" />
      </section>

      <div class="grille">
        <section class="carte">
          <h2>Commandes de la période</h2>
          <table class="simple">
            <tbody>
              <tr><td>Reçues</td><td class="d">{{ r.commandes.recues }}</td></tr>
              <tr v-for="(n, s) in r.commandes.parStatut" :key="s" class="detail"><td>{{ libelleStatut(s) }}</td><td class="d">{{ n }}</td></tr>
              <tr><td>Express</td><td class="d">{{ r.commandes.express }}</td></tr>
              <tr><td>Vêtements traités</td><td class="d">{{ r.ventes.nbVetements }}</td></tr>
              <tr><td>Remises accordées</td><td class="d">{{ montant(r.ventes.remises) }}</td></tr>
              <tr><td>Suppléments facturés</td><td class="d">{{ montant(r.ventes.supplements) }}</td></tr>
              <tr><td>Reste à encaisser sur ces commandes</td><td class="d">{{ montant(r.ventes.resteADu) }}</td></tr>
            </tbody>
          </table>
        </section>

        <section class="carte">
          <h2>Chiffre d'affaires par agence</h2>
          <table v-if="r.ventes.parAgence.length" class="simple">
            <thead><tr><th>Agence</th><th class="d">Commandes</th><th class="d">Montant</th></tr></thead>
            <tbody><tr v-for="l in r.ventes.parAgence" :key="l.agence"><td>{{ l.agence }}</td><td class="d">{{ l.nombre }}</td><td class="d">{{ montant(l.montant) }}</td></tr></tbody>
          </table>
          <p v-else class="doux">Aucune vente.</p>
        </section>

        <section class="carte">
          <h2>Par prestation</h2>
          <p class="doux">Montant des vêtements, hors suppléments et remises.</p>
          <table v-if="r.ventes.parPrestation.length" class="simple">
            <thead><tr><th>Prestation</th><th class="d">Vêtements</th><th class="d">Montant</th></tr></thead>
            <tbody><tr v-for="l in r.ventes.parPrestation" :key="l.prestation"><td>{{ l.prestation }}</td><td class="d">{{ l.vetements }}</td><td class="d">{{ montant(l.montant) }}</td></tr></tbody>
          </table>
          <p v-else class="doux">Aucune vente.</p>
        </section>

        <section class="carte">
          <h2>Commandes enregistrées par utilisateur</h2>
          <table v-if="r.ventes.parUtilisateur.length" class="simple">
            <thead><tr><th>Utilisateur</th><th class="d">Commandes</th><th class="d">Montant</th></tr></thead>
            <tbody><tr v-for="l in r.ventes.parUtilisateur" :key="l.matricule"><td>{{ l.utilisateur }} <span class="doux">{{ l.matricule }}</span></td><td class="d">{{ l.nombre }}</td><td class="d">{{ montant(l.montant) }}</td></tr></tbody>
          </table>
          <p v-else class="doux">Aucune commande.</p>
        </section>
      </div>
    </template>

    <!-- Encaissements -->
    <section class="carte">
      <GraphiqueBarres :donnees="graphiqueEncaissements" :formater="montant" :titre="`Encaissements nets par ${r.periode.jours > 62 ? 'mois' : 'jour'}`" />
    </section>

    <div class="grille">
      <section class="carte">
        <h2>Encaissements par moyen</h2>
        <table v-if="r.encaissements.parMoyen.length" class="simple">
          <thead><tr><th>Moyen</th><th class="d">Encaissé</th><th class="d">Remboursé</th><th class="d">Net</th></tr></thead>
          <tbody>
            <tr v-for="l in r.encaissements.parMoyen" :key="l.moyen">
              <td>{{ LIBELLES_MOYEN[l.moyen] || l.moyen }} <span class="doux">({{ l.nombre }})</span></td>
              <td class="d">{{ montant(l.encaisse) }}</td><td class="d">{{ montant(l.rembourse) }}</td><td class="d"><strong>{{ montant(l.net) }}</strong></td>
            </tr>
          </tbody>
          <tfoot>
            <tr><td>Total</td><td class="d">{{ montant(r.encaissements.encaisse) }}</td><td class="d">{{ montant(r.encaissements.rembourse) }}</td><td class="d"><strong>{{ montant(r.encaissements.net) }}</strong></td></tr>
          </tfoot>
        </table>
        <p v-else class="doux">Aucun encaissement sur la période.</p>
        <p v-if="r.encaissements.encaisse" class="doux">Avances et acomptes : {{ montant(r.encaissements.avances) }} · réglé au retrait : {{ montant(r.encaissements.reglesAuRetrait) }}</p>
      </section>

      <section v-if="r.encaissements.parUtilisateur.length" class="carte">
        <h2>Encaissements par caissier</h2>
        <table class="simple">
          <thead><tr><th>Caissier</th><th class="d">Opérations</th><th class="d">Net</th></tr></thead>
          <tbody><tr v-for="l in r.encaissements.parUtilisateur" :key="l.matricule"><td>{{ l.utilisateur }} <span class="doux">{{ l.matricule }}</span></td><td class="d">{{ l.nombre }}</td><td class="d">{{ montant(l.net) }}</td></tr></tbody>
        </table>
      </section>
    </div>

    <section class="carte">
      <h2>Clôtures de caisse ({{ r.caisse.clotures }})</h2>
      <p v-if="r.caisse.clotures" class="doux">
        {{ r.caisse.avecEcart }} avec écart · manquants {{ montant(Math.abs(r.caisse.manquants)) }} · excédents {{ montant(r.caisse.excedents) }}
        <template v-if="r.caisse.caissesOuvertes"> · {{ r.caisse.caissesOuvertes }} caisse(s) encore ouverte(s)</template>
      </p>
      <div v-if="r.caisse.sessions.length" class="tableau-conteneur">
        <table>
          <thead><tr><th>Clôturée le</th><th>Caissier</th><th>Agence</th><th class="d">Attendu</th><th class="d">Compté</th><th class="d">Écart</th><th class="no-print"></th></tr></thead>
          <tbody>
            <tr v-for="l in r.caisse.sessions" :key="l.id">
              <td>{{ dateHeure(l.clotureeLe) }}</td>
              <td>{{ l.caissier }} <span class="doux">{{ l.matricule }}</span></td>
              <td>{{ l.agence }}</td>
              <td class="d">{{ montant(l.attendu) }}</td>
              <td class="d">{{ montant(l.compte) }}</td>
              <td class="d">
                <span v-if="l.ecart === 0" class="badge vert">0</span>
                <span v-else class="badge" :class="l.ecart < 0 ? 'rouge' : 'orange'">{{ signe(l.ecart) }}{{ montant(Math.abs(l.ecart)) }}</span>
                <br v-if="l.observations" /><span v-if="l.observations" class="doux">{{ l.observations }}</span>
              </td>
              <td class="no-print"><router-link :to="{ name: 'caisse-session', params: { id: l.id } }" class="btn secondaire petit">Rapport</router-link></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="doux">Aucune caisse clôturée sur la période.</p>
    </section>

    <section v-if="r.encaissements.remboursements.length" class="carte">
      <h2>Remboursements ({{ r.encaissements.remboursements.length }})</h2>
      <div class="tableau-conteneur">
        <table>
          <thead><tr><th>Date</th><th>Commande</th><th>Motif</th><th>Par</th><th class="d">Montant</th></tr></thead>
          <tbody>
            <tr v-for="l in r.encaissements.remboursements" :key="l.id">
              <td>{{ dateHeure(l.payeLe) }}</td>
              <td><router-link :to="{ name: 'commande', params: { id: l.commande.id } }" class="mono">{{ l.commande.numero }}</router-link><br /><span class="doux">{{ l.commande.client }}</span></td>
              <td>{{ l.motif }}</td>
              <td>{{ l.par }}</td>
              <td class="d">{{ montant(l.montant) }} <span class="doux">{{ LIBELLES_MOYEN[l.moyen] }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <template v-if="complet">
      <div class="grille">
        <section class="carte">
          <h2>Plus gros soldes clients à ce jour</h2>
          <table v-if="r.soldes.plusGros.length" class="simple">
            <thead><tr><th>Commande</th><th>Statut</th><th class="d">Reste dû</th></tr></thead>
            <tbody>
              <tr v-for="c in r.soldes.plusGros" :key="c.id">
                <td><router-link :to="{ name: 'commande', params: { id: c.id } }" class="mono">{{ c.numero }}</router-link><br /><span class="doux">{{ c.client.nomComplet }}</span></td>
                <td>{{ libelleStatut(c.statut) }}</td>
                <td class="d">{{ montant(c.solde) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-else class="doux">Aucun solde dû.</p>
        </section>

        <section class="carte">
          <h2>Remises à crédit ({{ r.soldes.credits.nombre }})</h2>
          <p class="doux">Vêtements remis sans solde réglé, sur la période : {{ montant(r.soldes.credits.montant) }}.</p>
          <table v-if="r.soldes.credits.liste.length" class="simple">
            <thead><tr><th>Commande</th><th>Motif</th><th class="d">Crédit / encore dû</th></tr></thead>
            <tbody>
              <tr v-for="c in r.soldes.credits.liste" :key="c.id">
                <td><router-link :to="{ name: 'commande', params: { id: c.commande.id } }" class="mono">{{ c.commande.numero }}</router-link><br /><span class="doux">{{ date(c.remisLe) }} · {{ c.par }}</span></td>
                <td>{{ c.motif }}</td>
                <td class="d">{{ montant(c.montant) }}<br /><span :class="c.commande.soldeActuel > 0 ? 'du' : 'doux'">{{ montant(c.commande.soldeActuel) }}</span></td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="carte">
          <h2>Réclamations de la période ({{ r.reclamations.total }})</h2>
          <table v-if="r.reclamations.total" class="simple">
            <tbody>
              <tr v-for="(n, t) in r.reclamations.parType" :key="t"><td>{{ TYPES_RECLAMATION[t] || t }}</td><td class="d">{{ n }}</td></tr>
            </tbody>
          </table>
          <p v-if="r.reclamations.total" class="doux">
            <template v-for="(n, s, i) in r.reclamations.parStatut" :key="s">{{ i ? ' · ' : '' }}{{ STATUTS_RECLAMATION[s] }} : {{ n }}</template>
          </p>
          <p v-else class="doux">Aucune réclamation sur la période.</p>
          <router-link :to="{ name: 'reclamations' }" class="no-print">Voir les réclamations à traiter</router-link>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.filtres { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 1rem; margin-bottom: 1rem; }
.raccourcis { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.champs { display: flex; flex-wrap: wrap; gap: 0.75rem; }
.champs > div { min-width: 150px; }
.note { margin: 0 0 0.75rem; }
.recharge { opacity: 0.55; transition: opacity 0.2s; }
.tuiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1rem; }
.tuile { display: flex; flex-direction: column; gap: 0.2rem; }
.carte.tuile + .carte.tuile { margin-top: 0; }
.tuile span { color: var(--texte-doux); font-size: 0.88rem; }
.tuile strong { font-size: 1.45rem; }
.tuile small { color: var(--texte-doux); font-size: 0.8rem; }
.tuile.alerte strong { color: var(--alerte); }
.grille { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; margin: 1rem 0; }
.grille .carte + .carte { margin-top: 0; }
section.carte { margin-bottom: 1rem; }
.grille section.carte { margin-bottom: 0; }
.simple { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
.simple th, .simple td { padding: 0.4rem 0.3rem; border-bottom: 1px solid var(--bordure); text-align: left; }
.simple tfoot td { font-weight: 700; border-bottom: none; }
.simple tr.detail td:first-child { padding-left: 1.2rem; color: var(--texte-doux); }
th.d, td.d { text-align: right !important; white-space: nowrap; }
.du { color: var(--alerte); font-weight: 600; }
.entete-impression { display: none; }
@media (max-width: 960px) { .tuiles { grid-template-columns: 1fr 1fr; } .grille { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .tuiles { grid-template-columns: 1fr; } }

/* Impression / PDF : seulement le rapport, sur fond blanc */
@media print {
  .no-print { display: none !important; }
  .entete-impression { display: block; margin-bottom: 1rem; font-size: 0.95rem; }
  .carte { box-shadow: none; break-inside: avoid; }
  .tuiles { grid-template-columns: repeat(3, 1fr); }
  .grille { grid-template-columns: 1fr 1fr; }
  .recharge { opacity: 1; }
}
</style>

<style>
/* Hors du composant : masque le menu et le bandeau à l'impression du rapport */
@media print {
  body:has(.entete-impression) .lateral,
  body:has(.entete-impression) .bandeau,
  body:has(.entete-impression) .bandeau-suspendu,
  body:has(.entete-impression) .graphique .btn { display: none !important; }
  body:has(.entete-impression) .principal { margin: 0 !important; padding: 0 !important; }
  body:has(.entete-impression) .contenu { padding: 0 !important; max-width: none !important; }
  body:has(.entete-impression) { background: #fff !important; }
}
</style>
