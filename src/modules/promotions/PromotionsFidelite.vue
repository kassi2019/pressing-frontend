<!--
  =============================================================================
  PROMOTIONS ET FIDÉLITÉ (forfait PREMIUM, permission promotions.gerer)
  =============================================================================
  Onglet Promotions : réduction en % ou en montant, sur une période, avec des
  conditions facultatives (jours, montant minimum, agence, vêtement,
  prestation, code promo, utilisations par client). Une promotion applicable
  est proposée automatiquement à la réception. « Partager » envoie l'offre sur
  WhatsApp, client par client, à ceux qui l'acceptent (case sur la fiche client).
  Onglet Fidélité : règles du programme de points (backend common/fidelite.ts).
  =============================================================================
-->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useStore } from 'vuex'
import { apiCatalogue, apiFidelite, apiPromotions } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer } from '@/utils/alertes'
import { date, dateVersSaisie, montant, telephone } from '@/utils/format'
import { libelleReduction, messagePromotion, ouvrirWhatsapp } from '@/utils/whatsapp'
import FenetreModale from '@/components/FenetreModale.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const agences = computed(() => store.getters['auth/agences'])
const nomPressing = computed(() => store.state.auth.utilisateur?.pressing?.nom)

const onglet = ref('promotions')
const promotions = ref([])
const catalogue = ref({ types: [], prestations: [] })
const chargement = ref(true)

async function charger() {
  chargement.value = true
  try {
    promotions.value = await apiPromotions.lister()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
onMounted(async () => {
  charger()
  chargerRegles()
  try { catalogue.value = await apiCatalogue.lire() } catch { /* listes de ciblage vides */ }
})

const JOURS = [
  { n: 1, court: 'Lun' }, { n: 2, court: 'Mar' }, { n: 3, court: 'Mer' }, { n: 4, court: 'Jeu' },
  { n: 5, court: 'Ven' }, { n: 6, court: 'Sam' }, { n: 7, court: 'Dim' },
]

/** État : à venir, en cours, terminée, désactivée */
function etat(p) {
  const maintenant = Date.now()
  if (!p.actif) return { libelle: 'Désactivée', classe: '' }
  if (new Date(p.debutLe).getTime() > maintenant) return { libelle: 'À venir', classe: 'orange' }
  if (new Date(p.finLe).getTime() < maintenant) return { libelle: 'Terminée', classe: '' }
  return { libelle: 'En cours', classe: 'vert' }
}
function conditions(p) {
  return [
    p.typeVetement?.nom, p.prestation?.nom,
    p.joursSemaine.length ? p.joursSemaine.map((j) => JOURS[j - 1].court).join(' ') : '',
    p.montantMinimum ? `dès ${montant(p.montantMinimum)}` : '',
    p.agence ? p.agence.nom : '',
    p.maxParClient ? `${p.maxParClient}× par client` : '',
  ].filter(Boolean).join(' · ') || 'Aucune'
}

// --- Création / modification ---
const modale = ref(null)
const erreur = ref('')
const succes = ref('')
const enCours = ref(false)

function ouvrir(p = null) {
  erreur.value = ''
  succes.value = ''
  modale.value = {
    id: p?.id,
    nom: p?.nom || '',
    description: p?.description || '',
    type: p?.type || 'POURCENTAGE',
    valeur: p ? Number(p.valeur) : '',
    debutLe: p ? dateVersSaisie(p.debutLe) : dateVersSaisie(Date.now()),
    finLe: p ? dateVersSaisie(p.finLe) : dateVersSaisie(Date.now() + 30 * 86400000),
    montantMinimum: p?.montantMinimum != null ? Number(p.montantMinimum) : '',
    joursSemaine: p ? [...p.joursSemaine] : [],
    agenceId: p?.agenceId || '',
    typeVetementId: p?.typeVetementId || '',
    prestationId: p?.prestationId || '',
    code: p?.code || '',
    maxParClient: p?.maxParClient ?? '',
  }
}
const fermer = () => { modale.value = null; succes.value = '' }
const ouNull = (v) => (v === '' || v == null ? null : Number(v))

async function enregistrer() {
  erreur.value = ''
  enCours.value = true
  const m = modale.value
  const donnees = {
    nom: m.nom.trim(),
    description: m.description.trim(),
    type: m.type,
    valeur: Number(m.valeur),
    debutLe: new Date(`${m.debutLe}T00:00:00Z`).toISOString(),
    finLe: new Date(`${m.finLe}T23:59:59Z`).toISOString(),
    montantMinimum: ouNull(m.montantMinimum),
    joursSemaine: m.joursSemaine,
    agenceId: ouNull(m.agenceId),
    typeVetementId: ouNull(m.typeVetementId),
    prestationId: ouNull(m.prestationId),
    code: m.code.trim() || null,
    maxParClient: ouNull(m.maxParClient),
  }
  try {
    if (m.id) {
      const { message } = await apiPromotions.modifier(m.id, donnees)
      store.dispatch('notifications/succes', message)
      modale.value = null
    } else {
      await apiPromotions.creer(donnees)
      succes.value = `Promotion « ${donnees.nom} » créée. Elle sera proposée à la réception pendant sa période.`
    }
    await charger()
  } catch (e) {
    erreur.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}

async function basculer(p) {
  if (p.actif && !(await confirmer(`Désactiver « ${p.nom} » ?`, 'Elle ne sera plus proposée à la réception. Les commandes déjà faites gardent leur réduction.', { bouton: 'Désactiver' }))) return
  try {
    const { message } = await apiPromotions.modifier(p.id, { actif: !p.actif })
    store.dispatch('notifications/succes', message)
    await charger()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

// --- Partage WhatsApp (client par client) ---
const partage = ref(null) // { promotion, clients, envoyes: Set }
async function ouvrirPartage(p) {
  try {
    const { clients } = await apiPromotions.destinataires(p.id)
    partage.value = { promotion: p, clients, envoyes: new Set() }
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}
function partager(client) {
  ouvrirWhatsapp(client.telephone, messagePromotion(partage.value.promotion, client, nomPressing.value))
  partage.value.envoyes = new Set(partage.value.envoyes).add(client.id)
}

// --- Fidélité ---
const regles = ref(null)
const formRegles = ref(null)
const erreurRegles = ref('')
async function chargerRegles() {
  try {
    regles.value = await apiFidelite.regles()
    formRegles.value = {
      fideliteActive: regles.value.fideliteActive,
      fideliteMontantParPoint: Number(regles.value.fideliteMontantParPoint),
      fideliteValeurPoint: Number(regles.value.fideliteValeurPoint),
      fideliteSeuilPoints: regles.value.fideliteSeuilPoints,
    }
  } catch (e) {
    erreurRegles.value = messageErreur(e)
  }
}
async function enregistrerRegles() {
  erreurRegles.value = ''
  enCours.value = true
  try {
    const { message } = await apiFidelite.modifierRegles({ ...formRegles.value })
    store.dispatch('notifications/succes', message)
    await chargerRegles()
  } catch (e) {
    erreurRegles.value = messageErreur(e)
  } finally {
    enCours.value = false
  }
}
/** Exemple chiffré pour le gérant */
const exemple = computed(() => {
  const r = formRegles.value
  if (!r || !(r.fideliteMontantParPoint > 0)) return null
  const commande = 10000
  const points = Math.floor(commande / r.fideliteMontantParPoint)
  const seuil = r.fideliteSeuilPoints || 0
  const commandesPourSeuil = points > 0 ? Math.ceil(seuil / points) : null
  return { commande, points, valeur: points * r.fideliteValeurPoint, seuil, reductionSeuil: seuil * r.fideliteValeurPoint, commandesPourSeuil,
    taux: ((r.fideliteValeurPoint / r.fideliteMontantParPoint) * 100).toFixed(1) }
})
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Promotions et fidélité</h1>
      <p>Réductions proposées automatiquement à la réception et points de fidélité de vos clients.</p>
    </div>
    <button v-if="onglet === 'promotions'" class="btn" type="button" @click="ouvrir()"><Icone nom="plus" /> Nouvelle promotion</button>
  </div>

  <div class="onglets" role="tablist">
    <button type="button" role="tab" :aria-selected="onglet === 'promotions'" :class="{ actif: onglet === 'promotions' }" @click="onglet = 'promotions'">Promotions</button>
    <button type="button" role="tab" :aria-selected="onglet === 'fidelite'" :class="{ actif: onglet === 'fidelite' }" @click="onglet = 'fidelite'">Programme de fidélité</button>
  </div>

  <!-- ============ Promotions ============ -->
  <section v-if="onglet === 'promotions'">
    <div class="tableau-conteneur">
      <table>
        <thead>
          <tr><th>Promotion</th><th>Réduction</th><th>Période</th><th>Conditions</th><th>Code</th><th class="d">Utilisations</th><th>État</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="p in promotions" :key="p.id" :class="{ inactif: !p.actif }">
            <td><strong>{{ p.nom }}</strong><br v-if="p.description" /><span v-if="p.description" class="doux">{{ p.description }}</span></td>
            <td class="mono">{{ libelleReduction(p) }}</td>
            <td>{{ date(p.debutLe) }} → {{ date(p.finLe) }}</td>
            <td class="doux">{{ conditions(p) }}</td>
            <td class="mono">{{ p.code || '—' }}</td>
            <td class="d">{{ p.nbUtilisations }}<br /><span class="doux">− {{ montant(p.totalReductions) }}</span></td>
            <td><span class="badge" :class="etat(p).classe">{{ etat(p).libelle }}</span></td>
            <td class="actions">
              <button class="btn secondaire petit" type="button" @click="ouvrirPartage(p)"><Icone nom="message" /> Partager</button>
              <button class="btn secondaire petit" type="button" @click="ouvrir(p)"><Icone nom="modifier" /> Modifier</button>
              <button class="btn secondaire petit" type="button" @click="basculer(p)">{{ p.actif ? 'Désactiver' : 'Réactiver' }}</button>
            </td>
          </tr>
          <tr v-if="!chargement && promotions.length === 0"><td colspan="8" class="vide">Aucune promotion. Créez-en une : elle sera proposée automatiquement à la réception.</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <!-- ============ Fidélité ============ -->
  <section v-else class="carte fidelite">
    <div v-if="erreurRegles" class="erreur-formulaire">{{ erreurRegles }}</div>
    <form v-if="formRegles" @submit.prevent="enregistrerRegles">
      <label class="case">
        <input v-model="formRegles.fideliteActive" type="checkbox" />
        <span><strong>Programme de fidélité actif</strong> : les clients gagnent des points et peuvent les utiliser à la réception.</span>
      </label>
      <div class="grille-3">
        <div class="champ">
          <label for="mpp">1 point gagné tous les (F payés) *</label>
          <input id="mpp" v-model.number="formRegles.fideliteMontantParPoint" type="number" min="1" step="100" required />
        </div>
        <div class="champ">
          <label for="vp">Valeur d'un point (F de réduction) *</label>
          <input id="vp" v-model.number="formRegles.fideliteValeurPoint" type="number" min="0" step="1" required />
        </div>
        <div class="champ">
          <label for="seuil">Utilisables à partir de (points) *</label>
          <input id="seuil" v-model.number="formRegles.fideliteSeuilPoints" type="number" min="0" step="1" required />
        </div>
      </div>
      <p v-if="exemple" class="info">
        Exemple : une commande de {{ montant(exemple.commande) }} payée rapporte <strong>{{ exemple.points }} points</strong>
        (soit {{ montant(exemple.valeur) }} de réduction, {{ exemple.taux }} % reversés au client).
        <template v-if="exemple.seuil && exemple.commandesPourSeuil">
          Le client atteint {{ exemple.seuil }} points ({{ montant(exemple.reductionSeuil) }}) après environ {{ exemple.commandesPourSeuil }} commandes de ce montant.
        </template>
      </p>
      <ul class="regles doux">
        <li>Les points sont gagnés quand la commande est <strong>entièrement payée</strong>, sur le montant payé.</li>
        <li>Annulation : les points utilisés sont rendus au client. Remboursement : les points gagnés sont retirés.</li>
        <li>Points et promotion peuvent s'appliquer à la même commande.</li>
        <li>Le solde et l'historique de chaque client sont sur sa fiche (menu Clients).</li>
      </ul>
      <p v-if="regles && regles.fideliteActive && !regles.disponible" class="erreur-formulaire">
        Le programme est activé, mais votre forfait n'inclut pas la fidélité : contactez le support.
      </p>
      <button class="btn" type="submit" :disabled="enCours">Enregistrer</button>
    </form>
  </section>

  <!-- Création / modification d'une promotion -->
  <FenetreModale v-if="modale" :titre="modale.id ? `Modifier « ${modale.nom} »` : 'Nouvelle promotion'" large
    :succes="succes" autre="Créer une autre promotion" @nouveau="ouvrir()" @fermer="fermer">
    <form id="form-promotion" @submit.prevent="enregistrer">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <div class="grille-2">
        <div class="champ"><label for="p-nom">Nom *</label><input id="p-nom" v-model="modale.nom" required maxlength="120" placeholder="Mardi des costumes" /></div>
        <div class="champ"><label for="p-desc">Description</label><input id="p-desc" v-model="modale.description" maxlength="500" placeholder="Texte repris dans le message WhatsApp" /></div>
      </div>
      <div class="grille-3">
        <div class="champ">
          <label for="p-type">Réduction *</label>
          <select id="p-type" v-model="modale.type">
            <option value="POURCENTAGE">Pourcentage (%)</option>
            <option value="MONTANT">Montant (F)</option>
          </select>
        </div>
        <div class="champ">
          <label for="p-valeur">{{ modale.type === 'POURCENTAGE' ? 'Pourcentage *' : 'Montant (F) *' }}</label>
          <input id="p-valeur" v-model.number="modale.valeur" type="number" min="0.01" :max="modale.type === 'POURCENTAGE' ? 100 : undefined"
                 :step="modale.type === 'POURCENTAGE' ? 1 : 50" required />
        </div>
        <div class="champ">
          <label for="p-min">Commande minimum (F)</label>
          <input id="p-min" v-model="modale.montantMinimum" type="number" min="0" step="500" placeholder="Aucun" />
        </div>
      </div>
      <div class="grille-2">
        <div class="champ"><label for="p-debut">Début *</label><input id="p-debut" v-model="modale.debutLe" type="date" required /></div>
        <div class="champ"><label for="p-fin">Fin *</label><input id="p-fin" v-model="modale.finLe" type="date" :min="modale.debutLe" required /></div>
      </div>
      <fieldset class="bloc">
        <legend>Jours <span class="doux">(aucun coché = tous les jours)</span></legend>
        <div class="jours">
          <label v-for="j in JOURS" :key="j.n" class="jour" :class="{ actif: modale.joursSemaine.includes(j.n) }">
            <input v-model="modale.joursSemaine" type="checkbox" :value="j.n" /> {{ j.court }}
          </label>
        </div>
      </fieldset>
      <fieldset class="bloc">
        <legend>Sur quoi ? <span class="doux">(vide = toute la commande)</span></legend>
        <div class="grille-3">
          <div class="champ">
            <label for="p-type-v">Vêtement</label>
            <select id="p-type-v" v-model="modale.typeVetementId">
              <option value="">Tous</option>
              <option v-for="t in catalogue.types" :key="t.id" :value="t.id">{{ t.nom }}</option>
            </select>
          </div>
          <div class="champ">
            <label for="p-presta">Prestation</label>
            <select id="p-presta" v-model="modale.prestationId">
              <option value="">Toutes</option>
              <option v-for="pr in catalogue.prestations" :key="pr.id" :value="pr.id">{{ pr.nom }}</option>
            </select>
          </div>
          <div class="champ">
            <label for="p-agence">Agence</label>
            <select id="p-agence" v-model="modale.agenceId">
              <option value="">Toutes</option>
              <option v-for="a in agences" :key="a.id" :value="a.id">{{ a.nom }}</option>
            </select>
          </div>
        </div>
      </fieldset>
      <div class="grille-2">
        <div class="champ">
          <label for="p-code">Code promo</label>
          <input id="p-code" v-model="modale.code" maxlength="30" pattern="[A-Za-z0-9_\-]{3,30}" placeholder="Aucun (appliquée automatiquement)" style="text-transform: uppercase" />
          <p class="aide">Avec un code, la promotion ne s'applique que si le client le donne.</p>
        </div>
        <div class="champ">
          <label for="p-max">Utilisations par client</label>
          <input id="p-max" v-model="modale.maxParClient" type="number" min="1" step="1" placeholder="Illimité" />
        </div>
      </div>
    </form>
    <template #actions>
      <button class="btn secondaire" type="button" @click="fermer">Annuler</button>
      <button class="btn" type="submit" form="form-promotion" :disabled="enCours">{{ enCours ? 'Enregistrement…' : 'Enregistrer' }}</button>
    </template>
  </FenetreModale>

  <!-- Partage d'une promotion sur WhatsApp -->
  <FenetreModale v-if="partage" :titre="`Partager « ${partage.promotion.nom} »`" large @fermer="partage = null">
    <p class="doux">
      Clients qui acceptent les offres WhatsApp ({{ partage.clients.length }}). Un clic ouvre WhatsApp avec le message prêt : appuyez sur « Envoyer ».
      Envoi gratuit, un client à la fois.
    </p>
    <p v-if="partage.clients.length === 0" class="info">
      Aucun client n'a encore accepté. Cochez « Accepte les offres WhatsApp » sur la fiche des clients d'accord pour les recevoir.
    </p>
    <ul v-else class="destinataires">
      <li v-for="c in partage.clients" :key="c.id">
        <span><strong>{{ c.nomComplet }}</strong> <span class="doux mono">{{ telephone(c.telephone) }}</span></span>
        <button class="btn petit" :class="partage.envoyes.has(c.id) ? 'secondaire' : ''" type="button" @click="partager(c)">
          <Icone :nom="partage.envoyes.has(c.id) ? 'coche' : 'message'" /> {{ partage.envoyes.has(c.id) ? 'Ouvert' : 'WhatsApp' }}
        </button>
      </li>
    </ul>
  </FenetreModale>
</template>

<style scoped>
.onglets { display: flex; gap: 0.25rem; border-bottom: 1px solid var(--bordure); margin-bottom: 1rem; overflow-x: auto; }
.onglets button {
  border: none; background: none; font: inherit; font-weight: 600; color: var(--texte-doux); padding: 0.7rem 1rem; min-height: 44px;
  border-bottom: 3px solid transparent; cursor: pointer; white-space: nowrap;
}
.onglets button.actif { color: var(--primaire); border-bottom-color: var(--primaire); }
th.d, td.d { text-align: right; white-space: nowrap; }
.fidelite { max-width: 900px; }
.info { background: var(--primaire-clair); color: var(--primaire-fonce); padding: 0.7rem 0.9rem; border-radius: var(--rayon); margin: 0 0 1rem; }
.regles { margin: 0 0 1rem; padding-left: 1.2rem; }
.regles li { margin-bottom: 0.3rem; }
.bloc { border: 1px solid var(--bordure); border-radius: var(--rayon); padding: 0.6rem 1rem 0.2rem; margin: 0 0 1rem; }
.bloc legend { font-weight: 600; font-size: 0.9rem; padding: 0 0.3rem; }
.jours { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.6rem; }
.jour { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.35rem 0.7rem; border: 1px solid var(--bordure); border-radius: 999px; cursor: pointer; font-weight: 600; }
.jour.actif { background: var(--primaire-clair); border-color: var(--primaire); color: var(--primaire); }
.destinataires { list-style: none; margin: 0; padding: 0; border: 1px solid var(--bordure); border-radius: var(--rayon); max-height: 50vh; overflow-y: auto; }
.destinataires li { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 0.55rem 0.8rem; }
.destinataires li + li { border-top: 1px solid var(--bordure); }
</style>
