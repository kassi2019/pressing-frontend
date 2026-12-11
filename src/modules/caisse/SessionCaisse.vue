<!--
  =============================================================================
  SESSION DE CAISSE : RAPPORT ET CLÔTURE (cahier §5.7, test T14)
  =============================================================================
  Totaux par moyen de paiement, fond de caisse, espèces attendues, liste des
  opérations. Clôture : on saisit les espèces comptées, l'écart s'affiche
  aussitôt ; un écart doit être expliqué. Après la clôture, le rapport est
  figé et le ticket de clôture (80 mm) peut être imprimé.
  =============================================================================
-->
<script setup>
import { computed, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { apiCaisse } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer } from '@/utils/alertes'
import { dateHeure, heure, LIBELLES_MOYEN, montant } from '@/utils/format'
import Icone from '@/components/Icone.vue'

const store = useStore()
const route = useRoute()
const router = useRouter()

const s = ref(null)
const erreur = ref('')
const compte = ref(null)
const observations = ref('')
const enCours = ref(false)

async function charger() {
  erreur.value = ''
  try {
    s.value = await apiCaisse.rapport(route.params.id)
  } catch (e) {
    erreur.value = messageErreur(e)
  }
}
watch(() => route.params.id, (id) => id && charger(), { immediate: true })

const arrondir = (n) => Math.round(n * 100) / 100
const nomUtilisateur = (u) => (u ? [u.prenoms, u.nom].filter(Boolean).join(' ') : '—')
const estMoi = computed(() => s.value?.utilisateurId === store.state.auth.utilisateur?.id)
const ouverte = computed(() => s.value?.statut === 'OUVERTE')
const moyensUtilises = computed(() => Object.entries(s.value?.totaux.parMoyen || {}).filter(([code, l]) => l.nombre || code === 'ESPECES'))
const saisi = computed(() => compte.value !== null && compte.value !== '' && !Number.isNaN(Number(compte.value)))
const ecartSaisi = computed(() => (saisi.value ? arrondir(Number(compte.value) - s.value.totaux.especesAttendues) : null))
const signe = (n) => (n > 0 ? '+ ' : n < 0 ? '− ' : '')

async function cloturer() {
  if (!saisi.value || enCours.value) return
  if (ecartSaisi.value !== 0 && !observations.value.trim()) return
  const texte = ecartSaisi.value === 0
    ? 'Aucun écart. La caisse ne pourra plus recevoir d’opérations.'
    : `Écart de ${signe(ecartSaisi.value)}${montant(Math.abs(ecartSaisi.value))}. La caisse ne pourra plus recevoir d’opérations.`
  if (!(await confirmer('Clôturer la caisse ?', texte, { bouton: 'Clôturer' }))) return
  enCours.value = true
  try {
    const { data, message } = await apiCaisse.cloturer(s.value.id, Number(compte.value), observations.value.trim() || undefined)
    s.value = data
    store.dispatch('notifications/afficher', { type: data.ecart ? 'avertissement' : 'succes', texte: message })
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    enCours.value = false
  }
}

const imprimer = () => router.push({ name: 'impression-cloture', params: { id: s.value.id } })
</script>

<template>
  <div v-if="erreur" class="carte">
    <div class="erreur-formulaire">{{ erreur }}</div>
    <router-link :to="{ name: 'caisse' }" class="btn secondaire">Retour à la caisse</router-link>
  </div>
  <p v-else-if="!s" class="doux">Chargement…</p>

  <template v-else>
    <div class="page-entete">
      <div>
        <p class="fil"><router-link :to="{ name: 'caisse-sessions' }">Sessions de caisse</router-link> /</p>
        <h1>{{ estMoi ? 'Ma caisse' : `Caisse de ${nomUtilisateur(s.utilisateur)}` }} · {{ s.agence.nom }}</h1>
        <div class="badges">
          <span class="badge" :class="ouverte ? 'vert' : ''">{{ ouverte ? 'Ouverte' : 'Clôturée' }}</span>
          <span class="doux">{{ s.utilisateur.matricule }} · ouverte le {{ dateHeure(s.ouverteLe) }}<template v-if="s.clotureeLe"> · clôturée le {{ dateHeure(s.clotureeLe) }}</template></span>
        </div>
      </div>
      <div class="actions-entete">
        <router-link v-if="ouverte && estMoi" :to="{ name: 'caisse' }" class="btn secondaire"><Icone nom="caisse" /> Encaisser</router-link>
        <button v-if="!ouverte" class="btn" type="button" @click="imprimer"><Icone nom="ticket" /> Ticket de clôture</button>
      </div>
    </div>

    <div class="grille-session">
      <!-- Totaux -->
      <section class="carte">
        <h2>Totaux</h2>
        <div class="tableau-conteneur">
          <table>
            <thead><tr><th>Moyen</th><th class="d">Opérations</th><th class="d">Encaissé</th><th class="d">Remboursé</th><th class="d">Net</th></tr></thead>
            <tbody>
              <tr v-for="[code, l] in moyensUtilises" :key="code">
                <td>{{ LIBELLES_MOYEN[code] || code }}</td>
                <td class="d">{{ l.nombre }}</td>
                <td class="d">{{ montant(l.encaisse) }}</td>
                <td class="d">{{ l.rembourse ? `− ${montant(l.rembourse)}` : '—' }}</td>
                <td class="d"><strong>{{ montant(l.net) }}</strong></td>
              </tr>
              <tr class="total">
                <td>Total</td><td class="d"></td>
                <td class="d">{{ montant(s.totaux.totalEncaisse) }}</td>
                <td class="d">{{ s.totaux.totalRembourse ? `− ${montant(s.totaux.totalRembourse)}` : '—' }}</td>
                <td class="d">{{ montant(s.totaux.totalNet) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <dl class="especes">
          <div><dt>Fond de caisse</dt><dd>{{ montant(s.fondDeCaisse) }}</dd></div>
          <div><dt>+ espèces nettes</dt><dd>{{ montant(s.totaux.parMoyen.ESPECES.net) }}</dd></div>
          <div class="fort"><dt>Espèces attendues dans le tiroir</dt><dd>{{ montant(s.montantAttendu) }}</dd></div>
        </dl>
      </section>

      <!-- Clôture -->
      <section class="carte cloture" :class="{ terminee: !ouverte }">
        <template v-if="ouverte && s.modifiable">
          <h2>Clôturer la caisse</h2>
          <form @submit.prevent="cloturer">
            <div class="champ">
              <label for="compte">Espèces comptées dans le tiroir</label>
              <input id="compte" v-model.number="compte" type="number" min="0" step="50" inputmode="numeric" required />
            </div>
            <p v-if="saisi" class="ecart" :class="{ juste: ecartSaisi === 0, manque: ecartSaisi < 0, surplus: ecartSaisi > 0 }" role="status">
              <template v-if="ecartSaisi === 0"><Icone nom="coche" /> Aucun écart</template>
              <template v-else>Écart : <strong>{{ signe(ecartSaisi) }}{{ montant(Math.abs(ecartSaisi)) }}</strong> ({{ ecartSaisi < 0 ? 'il manque de l’argent' : 'surplus' }})</template>
            </p>
            <div class="champ">
              <label for="observations">Observations <span v-if="saisi && ecartSaisi !== 0" class="obligatoire">(obligatoire : expliquez l'écart)</span></label>
              <textarea id="observations" v-model="observations" maxlength="500" :required="saisi && ecartSaisi !== 0"></textarea>
            </div>
            <button class="btn bloc" type="submit" :disabled="!saisi || enCours || (ecartSaisi !== 0 && !observations.trim())">
              {{ enCours ? 'Clôture…' : 'Clôturer la caisse' }}
            </button>
          </form>
        </template>
        <template v-else-if="ouverte">
          <h2>Caisse ouverte</h2>
          <p class="doux">Seul son titulaire ou un responsable peut la clôturer.</p>
        </template>
        <template v-else>
          <h2>Clôture</h2>
          <dl class="especes">
            <div><dt>Espèces attendues</dt><dd>{{ montant(s.montantAttendu) }}</dd></div>
            <div><dt>Espèces comptées</dt><dd>{{ montant(s.montantCompte) }}</dd></div>
            <div class="fort" :class="{ 'texte-danger': s.ecart < 0, 'texte-succes': s.ecart === 0 }">
              <dt>Écart</dt><dd>{{ s.ecart === 0 ? 'aucun' : `${signe(s.ecart)}${montant(Math.abs(s.ecart))}` }}</dd>
            </div>
          </dl>
          <p v-if="s.observations" class="observations"><strong>Observations :</strong> {{ s.observations }}</p>
        </template>
      </section>
    </div>

    <!-- Opérations -->
    <section class="carte">
      <h2>Opérations ({{ s.paiements.length }})</h2>
      <p v-if="!s.paiements.length" class="vide">Aucune opération dans cette session.</p>
      <div v-else class="tableau-conteneur">
        <table>
          <thead><tr><th>Heure</th><th>Commande</th><th>Client</th><th>Moyen</th><th class="d">Montant</th></tr></thead>
          <tbody>
            <tr v-for="p in s.paiements" :key="p.id">
              <td>{{ heure(p.payeLe) }}</td>
              <td><router-link :to="{ name: 'commande', params: { id: p.commande.id } }" class="mono">{{ p.commande.numero }}</router-link></td>
              <td>{{ p.commande.client.nomComplet }}</td>
              <td>{{ LIBELLES_MOYEN[p.moyen] || p.moyen }}<span v-if="p.reference" class="doux"> · {{ p.reference }}</span></td>
              <td class="d" :class="{ rembourse: p.type === 'REMBOURSEMENT' }">
                {{ p.type === 'REMBOURSEMENT' ? '− ' : '' }}{{ montant(p.montant) }}
                <span v-if="p.type === 'REMBOURSEMENT'" class="doux"><br />{{ p.motif }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </template>
</template>

<style scoped>
.fil { margin: 0 0 0.2rem !important; font-size: 0.88rem; }
.fil a { color: var(--texte-doux); }
.page-entete h1 { margin-bottom: 0.4rem; }
.badges { align-items: center; }
.actions-entete { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.grille-session { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 1rem; align-items: start; margin-bottom: 1rem; }
.grille-session .carte + .carte { margin-top: 0; }
th.d, td.d { text-align: right; white-space: nowrap; }
tr.total td { font-weight: 700; background: #f8fafc; }
td.rembourse { color: var(--danger); }
.especes { margin: 1rem 0 0; }
.especes div { display: flex; justify-content: space-between; gap: 1rem; padding: 0.3rem 0; }
.especes dt, .especes dd { margin: 0; }
.especes .fort { font-weight: 700; font-size: 1.1rem; border-top: 1px solid var(--bordure); margin-top: 0.3rem; padding-top: 0.55rem; }
.texte-danger { color: var(--danger); }
.texte-succes { color: var(--succes); }
.cloture { border-top: 4px solid var(--primaire); }
.cloture.terminee { border-top-color: var(--bordure); }
.ecart { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; margin: -0.25rem 0 1rem; padding: 0.6rem 0.8rem; border-radius: var(--rayon); font-size: 1.05rem; }
.ecart.juste { background: var(--succes-clair); color: var(--succes); font-weight: 600; }
.ecart.manque { background: var(--danger-clair); color: var(--danger); }
.ecart.surplus { background: var(--alerte-clair); color: var(--alerte); }
.obligatoire { color: var(--danger); font-weight: 600; font-size: 0.82rem; }
.observations { margin: 1rem 0 0; padding: 0.6rem 0.8rem; background: var(--fond); border-radius: var(--rayon); }
@media (max-width: 960px) { .grille-session { grid-template-columns: 1fr; } }
</style>
