<!--
  =============================================================================
  RETRAITS DU JOUR — prévenir les clients sur WhatsApp
  =============================================================================
  Liste des commandes dont le retrait est prévu ce jour-là (et, en option,
  celles en retard), ni remises ni annulées.
  Toutes sont cochées, sauf celles déjà prévenues : le gérant décoche celles
  qui ne sont pas prêtes (en circuit simple, l'application ne le sait pas).

  Étape 1 (gratuite) : « Prévenir les clients cochés » enchaîne les clients.
  Pour chacun, WhatsApp s'ouvre avec le message prêt ; l'employé appuie sur
  « Envoyer », revient ici et passe au suivant. Chaque ouverture est
  enregistrée (date + utilisateur) : personne n'est prévenu deux fois.
  Étape 2 (plus tard, API payante) : le même bouton enverra tout d'un coup.
  =============================================================================
-->
<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { apiNotifications } from '@/api'
import { messageErreur } from '@/api/http'
import { date, dateHeure, dateVersSaisie, montant, telephone } from '@/utils/format'
import { messageRetrait, ouvrirWhatsapp } from '@/utils/whatsapp'
import Icone from '@/components/Icone.vue'

const store = useStore()
const agences = computed(() => store.getters['auth/agences'])
const circuitSimple = computed(() => store.getters['auth/circuitSimple'])

const jour = ref(dateVersSaisie(Date.now()))
const enRetard = ref(false)
const agenceId = ref(store.state.auth.agenceId || '')
const donnees = ref(null)
const chargement = ref(false)
const coches = ref(new Set())
/** Envoi en série : index du client affiché dans la liste à prévenir */
const serie = ref(null)

async function charger() {
  chargement.value = true
  serie.value = null
  try {
    donnees.value = await apiNotifications.retraits({ jour: jour.value, enRetard: enRetard.value ? 1 : undefined, agenceId: agenceId.value || undefined })
    // Cochées par défaut, sauf les commandes déjà prévenues et en circuit complet celles sans vêtement prêt
    coches.value = new Set(donnees.value.commandes.filter((c) => !c.clientPrevenuLe && (circuitSimple.value || c.vetementsPrets > 0)).map((c) => c.id))
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
onMounted(charger)
watch([jour, enRetard, agenceId], charger)

const commandes = computed(() => donnees.value?.commandes || [])
const aPrevenir = computed(() => commandes.value.filter((c) => coches.value.has(c.id)))
const toutCoche = computed(() => commandes.value.length > 0 && commandes.value.every((c) => coches.value.has(c.id)))

function basculer(id) {
  const s = new Set(coches.value)
  s.has(id) ? s.delete(id) : s.add(id)
  coches.value = s
}
function basculerTout() {
  coches.value = toutCoche.value ? new Set() : new Set(commandes.value.map((c) => c.id))
}

/** Ouvre WhatsApp pour une commande et note le client comme prévenu. */
async function prevenir(c) {
  if (!c.client.telephone) return
  ouvrirWhatsapp(c.client.telephone, messageRetrait(c, donnees.value.pressing))
  try {
    const { data } = await apiNotifications.prevenu(c.id)
    Object.assign(c, { clientPrevenuLe: data.clientPrevenuLe, clientPrevenuPar: data.clientPrevenuPar })
    const s = new Set(coches.value)
    s.delete(c.id)
    coches.value = s
    window.dispatchEvent(new Event('retraits-maj')) // badge du menu
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

// --- Envoi en série (un clic par client : WhatsApp exige l'envoi manuel) ---
const listeSerie = ref([])
function demarrerSerie() {
  listeSerie.value = aPrevenir.value.filter((c) => c.client.telephone)
  serie.value = listeSerie.value.length ? 0 : null
}
const clientSerie = computed(() => (serie.value == null ? null : listeSerie.value[serie.value]))
async function envoyerSuivant() {
  await prevenir(clientSerie.value)
  suivant()
}
function suivant() {
  serie.value = serie.value + 1 < listeSerie.value.length ? serie.value + 1 : null
  if (serie.value == null) store.dispatch('notifications/succes', 'Tous les clients cochés ont été traités.')
}

const nomUtilisateur = (u) => (u ? [u.prenoms, u.nom].filter(Boolean).join(' ') || u.matricule : '')
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Retraits du jour</h1>
      <p>Prévenez sur WhatsApp les clients dont le retrait est prévu. Décochez les commandes qui ne sont pas prêtes.</p>
    </div>
  </div>

  <div class="carte filtres">
    <div class="champ">
      <label for="jour">Retrait prévu le</label>
      <input id="jour" v-model="jour" type="date" />
    </div>
    <div v-if="agences.length > 1" class="champ">
      <label for="agence">Agence</label>
      <select id="agence" v-model="agenceId">
        <option value="">Toutes mes agences</option>
        <option v-for="a in agences" :key="a.id" :value="a.id">{{ a.nom }}</option>
      </select>
    </div>
    <label class="case">
      <input v-model="enRetard" type="checkbox" />
      <span>Ajouter les commandes en retard (client pas encore venu)</span>
    </label>
  </div>

  <!-- Envoi en série -->
  <div v-if="clientSerie" class="carte serie" role="status">
    <div>
      <p class="doux">Client {{ serie + 1 }} sur {{ listeSerie.length }}</p>
      <strong>{{ clientSerie.client.nomComplet }}</strong> · {{ telephone(clientSerie.client.telephone) }} · {{ clientSerie.numero }}
      <p class="aide">WhatsApp s'ouvre avec le message prêt : appuyez sur « Envoyer », puis revenez ici.</p>
    </div>
    <div class="actions-serie">
      <button class="btn whatsapp" type="button" @click="envoyerSuivant"><Icone nom="message" /> Ouvrir WhatsApp</button>
      <button class="btn secondaire" type="button" @click="suivant">Passer</button>
      <button class="btn secondaire" type="button" @click="serie = null">Arrêter</button>
    </div>
  </div>

  <div class="tableau-conteneur">
    <table>
      <thead>
        <tr>
          <th class="case-col"><input type="checkbox" :checked="toutCoche" aria-label="Tout cocher" @change="basculerTout" /></th>
          <th>Commande</th><th>Client</th><th>Téléphone</th><th>Retrait prévu</th>
          <th class="d">Vêtements</th><th class="d">Reste à payer</th><th>Client prévenu</th><th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="c in commandes" :key="c.id" :class="{ inactif: !coches.has(c.id) }">
          <td class="case-col"><input type="checkbox" :checked="coches.has(c.id)" :aria-label="`Prévenir ${c.client.nomComplet}`" @change="basculer(c.id)" /></td>
          <td><router-link :to="{ name: 'commande', params: { id: c.id } }" class="mono">{{ c.numero }}</router-link></td>
          <td>{{ c.client.nomComplet }}</td>
          <td class="mono">{{ c.client.telephone ? telephone(c.client.telephone) : '—' }}</td>
          <td>{{ date(c.retraitPrevuLe) }} <span v-if="c.enRetard" class="badge orange">En retard</span></td>
          <td class="d">
            <template v-if="circuitSimple">{{ c._count.vetements }}</template>
            <template v-else>{{ c.vetementsPrets }} / {{ c._count.vetements }} prêts</template>
          </td>
          <td class="d">{{ Number(c.solde) > 0 ? montant(c.solde) : 'Soldé' }}</td>
          <td>
            <template v-if="c.clientPrevenuLe">
              <span class="badge vert"><Icone nom="coche" /> {{ dateHeure(c.clientPrevenuLe) }}</span>
              <br /><span class="doux">par {{ nomUtilisateur(c.clientPrevenuPar) }}</span>
            </template>
            <span v-else class="doux">Non</span>
          </td>
          <td class="actions">
            <button v-if="c.client.telephone" class="btn secondaire petit" type="button" @click="prevenir(c)">
              <Icone nom="message" /> {{ c.clientPrevenuLe ? 'Renvoyer' : 'WhatsApp' }}
            </button>
            <span v-else class="badge orange">Sans numéro</span>
          </td>
        </tr>
        <tr v-if="!chargement && commandes.length === 0">
          <td colspan="9" class="vide">Aucun retrait prévu {{ jour === dateVersSaisie(Date.now()) ? "aujourd'hui" : `le ${date(jour)}` }}.</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div v-if="commandes.length" class="pied">
    <button class="btn bloc-auto" type="button" :disabled="!aPrevenir.length || !!clientSerie" @click="demarrerSerie">
      <Icone nom="message" /> Prévenir les clients cochés ({{ aPrevenir.length }})
    </button>
    <p class="aide">Envoi gratuit par votre WhatsApp : un clic sur « Envoyer » par client.</p>
  </div>
</template>

<style scoped>
.filtres { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.5rem 1.25rem; margin-bottom: 1rem; }
.filtres .champ { margin-bottom: 0; min-width: 180px; }
.filtres .case { margin-bottom: 0.6rem; }
.serie { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1rem; border-left: 4px solid #25d366; }
.serie p { margin: 0 0 0.2rem; }
.actions-serie { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.btn.whatsapp { background: #1e8e4e; }
.case-col { width: 2.5rem; text-align: center; }
th.d, td.d { text-align: right; white-space: nowrap; }
tr.inactif td { opacity: 0.6; }
.pied { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; margin-top: 1rem; }
.pied .aide { margin: 0; }
</style>
