<!--
  =============================================================================
  E09 — RETRAIT / REMISE AU CLIENT (cahier §4.4, maquette E09, test T12)
  =============================================================================
  1. Rechercher la commande : numéro, téléphone, nom, ou scan du QR (ticket
     ou étiquette d'un vêtement). Par défaut : les commandes avec des
     vêtements prêts.
  2. Vêtements prêts (cochés) et non prêts (grisés) ; remise partielle si le
     pressing l'autorise : les autres restent disponibles.
  3. Contrôle du solde : encaisser au comptoir, ou remise exceptionnelle à
     crédit (responsable, avec motif).
  4. Personne qui récupère si ce n'est pas le client ; confirmation. Seul
     le ticket de dépôt est imprimé d'office ; le reçu de retrait reste
     disponible sur demande (bouton après la remise, lien « Reçu »).
  Circuit SIMPLE (pas d'atelier) : tout vêtement non remis peut être remis,
  la liste par défaut montre toutes les commandes en cours.
  =============================================================================
-->
<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { apiCommandes, apiRetraits } from '@/api'
import { messageRemerciement, ouvrirWhatsapp } from '@/utils/whatsapp'
import { messageErreur } from '@/api/http'
import { confirmer } from '@/utils/alertes'
import {
  couleurStatut, date, dateHeure, jetonDepuisScan, libelleStatut, montant, nouvelleCle, telephone,
} from '@/utils/format'
import FormulairePaiement from '@/components/FormulairePaiement.vue'
import Icone from '@/components/Icone.vue'

const store = useStore()
const route = useRoute()
const router = useRouter()
const peut = (code) => store.getters['auth/aLaPermission'](code)
const agenceId = computed(() => store.state.auth.agenceId)
/** Circuit simple : remise possible dès le dépôt ; complet : vêtements prêts uniquement */
const simple = computed(() => store.getters['auth/circuitSimple'])
const remettable = (v) => (simple.value ? !['DELIVERED', 'CANCELLED'].includes(v.statut) : v.statut === 'READY')

// --- Recherche ---
const recherche = ref('')
const resultats = ref([])
const chargement = ref(false)

async function chercher() {
  chargement.value = true
  try {
    const texte = recherche.value.trim()
    const filtres = { agenceId: agenceId.value || undefined }
    if (texte) filtres.recherche = texte
    else filtres.statut = simple.value ? 'EN_COURS' : 'A_RETIRER'
    resultats.value = (await apiCommandes.rechercher(filtres)).elements
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    chargement.value = false
  }
}
let attente = null
watch(recherche, () => { clearTimeout(attente); attente = setTimeout(chercher, 350) })
watch(agenceId, chercher)

async function valider() {
  const jeton = jetonDepuisScan(recherche.value.trim())
  try {
    if (jeton) {
      const r = await apiCommandes.resoudreQr(jeton)
      recherche.value = ''
      return ouvrir(r.commandeId)
    }
    if (resultats.value.length === 1) ouvrir(resultats.value[0].id)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

const ouvrir = (id) => router.push({ name: 'retrait', params: { id } })

// --- Commande choisie ---
const commande = ref(null)
const erreur = ref('')
const choisis = ref([])
const retireePar = ref('')
const encaisserMaintenant = ref(true)
const credit = ref(false)
const motifCredit = ref('')
const paiement = reactive({ montant: 0, moyen: 'ESPECES', reference: '', montantRecu: null })
const enCours = ref(false)
const termine = ref(null) // { retraitId, nb }
let cle = nouvelleCle()

async function chargerCommande(id) {
  erreur.value = ''
  termine.value = null
  commande.value = null
  if (!id) return
  try {
    const c = await apiCommandes.detail(id)
    commande.value = c
    choisis.value = c.vetements.filter(remettable).map((v) => v.id)
    retireePar.value = ''
    credit.value = false
    motifCredit.value = ''
    encaisserMaintenant.value = peut('caisse.encaisser')
    Object.assign(paiement, { montant: Number(c.solde), moyen: 'ESPECES', reference: '', montantRecu: null })
    cle = nouvelleCle()
  } catch (e) {
    erreur.value = messageErreur(e)
  }
}
watch(() => route.params.id, (id) => chargerCommande(id ? Number(id) : null), { immediate: true })

const c = computed(() => commande.value)
const prets = computed(() => c.value?.vetements.filter(remettable) || [])
const restants = computed(() => (c.value?.vetements || []).filter((v) => !choisis.value.includes(v.id) && !['DELIVERED', 'CANCELLED'].includes(v.statut)))
const partiel = computed(() => choisis.value.length > 0 && restants.value.length > 0)
const partielInterdit = computed(() => partiel.value && c.value?.pressing.retraitPartielAutorise === false)
const solde = computed(() => Number(c.value?.solde || 0))
const montantEncaisse = computed(() => (solde.value > 0 && encaisserMaintenant.value && !credit.value ? Number(paiement.montant) || 0 : 0))
const soldeApres = computed(() => Math.round((solde.value - montantEncaisse.value) * 100) / 100)
const toutCoche = computed(() => prets.value.length > 0 && prets.value.every((v) => choisis.value.includes(v.id)))

function toutCocher() {
  choisis.value = toutCoche.value ? [] : prets.value.map((v) => v.id)
}

const blocage = computed(() => {
  if (!choisis.value.length) return 'Cochez les vêtements remis au client'
  if (partielInterdit.value) return 'Le retrait partiel est désactivé : tous les vêtements doivent être prêts et remis ensemble.'
  if (montantEncaisse.value > solde.value) return 'Le montant dépasse le reste à payer'
  if (paiement.moyen === 'ESPECES' && montantEncaisse.value > 0 && paiement.montantRecu && Number(paiement.montantRecu) < montantEncaisse.value) {
    return 'Le montant reçu ne couvre pas le paiement'
  }
  if (soldeApres.value > 0) {
    if (!peut('retraits.credit')) return `Il reste ${montant(soldeApres.value)} à payer : encaissez le solde avant la remise.`
    if (!credit.value) return `Il reste ${montant(soldeApres.value)} à payer : encaissez le solde ou autorisez une remise à crédit.`
    if (!motifCredit.value.trim()) return "Indiquez le motif de l'autorisation"
  }
  return ''
})

async function confirmerRetrait() {
  if (blocage.value || enCours.value) return
  const qui = retireePar.value.trim() || c.value.client.nomComplet
  const lignes = [`${choisis.value.length} vêtement(s) remis à ${qui}.`]
  if (montantEncaisse.value > 0) lignes.push(`Encaissement : ${montant(montantEncaisse.value)}.`)
  if (soldeApres.value > 0) lignes.push(`Reste dû : ${montant(soldeApres.value)} (crédit autorisé).`)
  if (!(await confirmer('Confirmer la remise ?', lignes.join(' '), { bouton: 'Confirmer la remise' }))) return
  enCours.value = true
  try {
    const donnees = {
      vetementIds: choisis.value,
      retireePar: retireePar.value.trim() || undefined,
      paiement: montantEncaisse.value > 0 ? {
        montant: montantEncaisse.value,
        moyen: paiement.moyen,
        reference: paiement.moyen !== 'ESPECES' ? paiement.reference.trim() || undefined : undefined,
        montantRecu: paiement.moyen === 'ESPECES' && Number(paiement.montantRecu) > 0 ? Number(paiement.montantRecu) : undefined,
      } : undefined,
      motifCredit: soldeApres.value > 0 ? motifCredit.value.trim() : undefined,
    }
    const { data, message } = await apiRetraits.confirmer(c.value.id, donnees, cle)
    cle = nouvelleCle()
    commande.value = data.commande
    const monnaie = donnees.paiement?.montantRecu ? donnees.paiement.montantRecu - donnees.paiement.montant : 0
    termine.value = { retraitId: data.retraitId, nb: donnees.vetementIds.length, monnaie }
    choisis.value = data.commande.vetements.filter(remettable).map((v) => v.id)
    store.dispatch('notifications/succes', message)
    chercher()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
    if (e.response?.status === 409) chargerCommande(c.value.id)
  } finally {
    enCours.value = false
  }
}

/** Remerciement WhatsApp (forfait avec notifications) */
const peutPrevenir = computed(() => store.getters['auth/aLaPermission']('notifications.envoyer'))
const remercier = () => ouvrirWhatsapp(commande.value.client.telephone, messageRemerciement(commande.value))

const imprimerRecu = () => router.push({ name: 'impression', params: { id: c.value.id, document: 'retrait', ref: termine.value.retraitId } })

onMounted(chercher)
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Retraits</h1>
      <p>{{ simple ? 'Remettre les vêtements au client.' : 'Remettre les vêtements prêts au client.' }}</p>
    </div>
  </div>

  <div class="grille-retrait">
    <!-- Recherche -->
    <section class="carte recherche">
      <label for="recherche-retrait">Rechercher une commande</label>
      <input id="recherche-retrait" v-model="recherche" type="search" autocomplete="off"
             placeholder="N° de commande, téléphone, nom ou scan du QR" @keydown.enter.prevent="valider" />
      <h2 class="titre-liste">{{ recherche.trim() ? 'Résultats de la recherche' : simple ? 'Commandes en attente de retrait' : 'Commandes avec des vêtements prêts' }}</h2>
      <p v-if="chargement && !resultats.length" class="doux">Recherche…</p>
      <p v-else-if="!resultats.length" class="vide">{{ recherche.trim() ? 'Aucune commande trouvée.' : simple ? 'Aucune commande en attente.' : 'Aucun vêtement prêt pour le moment.' }}</p>
      <ul v-else class="liste-commandes">
        <li v-for="r in resultats" :key="r.id">
          <button type="button" :class="{ choisie: c?.id === r.id }" @click="ouvrir(r.id)">
            <span class="ligne1">
              <strong class="mono">{{ r.numero }}</strong>
              <span class="badge" :class="couleurStatut(r.statut)">{{ libelleStatut(r.statut) }}</span>
            </span>
            <span>{{ r.client.nomComplet }} <span class="doux">· {{ telephone(r.client.telephone) }}</span></span>
            <span class="ligne3">
              <span v-if="simple" class="doux">{{ r._count.vetements }} vêtement(s)</span>
              <span v-else class="doux">{{ r.vetementsPrets }} / {{ r._count.vetements }} prêt(s)</span>
              <strong v-if="Number(r.solde) > 0" class="du">Reste {{ montant(r.solde) }}</strong>
              <strong v-else class="regle">Réglée</strong>
            </span>
          </button>
        </li>
      </ul>
    </section>

    <!-- Remise -->
    <section class="carte remise" :class="{ active: !!route.params.id }">
      <div v-if="erreur" class="erreur-formulaire">{{ erreur }}</div>
      <div v-else-if="!route.params.id" class="vide">
        <Icone nom="retrait" class="grande-icone" />
        <p>Choisissez une commande dans la liste,<br />ou scannez le QR du ticket ou d'une étiquette.</p>
      </div>
      <p v-else-if="!c" class="doux">Chargement…</p>

      <template v-else>
        <div class="entete-commande">
          <div>
            <router-link :to="{ name: 'commande', params: { id: c.id } }" class="mono numero">{{ c.numero }}</router-link>
            <p><strong>{{ c.client.nomComplet }}</strong> <span class="doux">· {{ telephone(c.client.telephone) }}</span></p>
            <p class="doux">Déposée le {{ date(c.deposeLe) }} · {{ c.agence.nom }}</p>
          </div>
          <span class="badge" :class="couleurStatut(c.statut)">{{ libelleStatut(c.statut) }}</span>
        </div>

        <div v-if="termine" class="succes-retrait" role="status">
          <p><Icone nom="coche" /> <strong>{{ termine.nb }} vêtement(s) remis.</strong><template v-if="termine.monnaie > 0"> Monnaie à rendre : <strong>{{ montant(termine.monnaie) }}</strong>.</template></p>
          <div class="boutons">
            <button class="btn" type="button" @click="imprimerRecu"><Icone nom="ticket" /> Imprimer le reçu de retrait</button>
            <button v-if="peutPrevenir && commande?.client?.telephone" class="btn secondaire" type="button" @click="remercier"><Icone nom="message" /> Remercier sur WhatsApp</button>
            <router-link :to="{ name: 'retraits' }" class="btn secondaire">Retrait suivant</router-link>
          </div>
        </div>

        <p v-if="c.statut === 'CANCELLED'" class="erreur-formulaire">Commande annulée.</p>
        <p v-else-if="c.statut === 'DELIVERED' && !termine" class="info-remise"><Icone nom="coche" /> Tous les vêtements ont déjà été remis.</p>

        <template v-if="prets.length">
          <!-- Vêtements -->
          <div class="titre-vetements">
            <h2>Vêtements</h2>
            <button class="lien" type="button" @click="toutCocher">{{ toutCoche ? 'Tout décocher' : 'Tout cocher' }}</button>
          </div>
          <ul class="vetements">
            <li v-for="v in c.vetements" :key="v.id" :class="{ inactif: !remettable(v) }">
              <label class="ligne-vetement">
                <input v-model="choisis" type="checkbox" :value="v.id" :disabled="!remettable(v)" />
                <span class="mono">{{ v.code }}</span>
                <span class="libelle">{{ v.libelle }}<template v-if="v.couleur"> · {{ v.couleur }}</template></span>
                <span class="badge" :class="couleurStatut(v.statut)">{{ libelleStatut(v.statut) }}</span>
              </label>
              <span v-if="v.emplacement && v.statut === 'READY'" class="emplacement doux">Emplacement : {{ v.emplacement }}</span>
              <span v-if="v.statut === 'DELIVERED'" class="emplacement doux">Remis le {{ dateHeure(v.remisLe) }}</span>
            </li>
          </ul>
          <p v-if="partiel && !partielInterdit" class="info-partiel">
            Retrait partiel : {{ restants.length }} vêtement(s) resteront disponibles pour un prochain retrait.
          </p>
          <p v-if="partielInterdit" class="erreur-formulaire">Le retrait partiel est désactivé pour ce pressing : attendez que tous les vêtements soient prêts.</p>

          <!-- Solde -->
          <dl class="montants">
            <div><dt>Total</dt><dd>{{ montant(c.montantTotal) }}</dd></div>
            <div><dt>Déjà payé</dt><dd>{{ montant(c.montantPaye) }}</dd></div>
            <div class="reste" :class="{ regle: solde <= 0 }"><dt>Reste à payer</dt><dd>{{ montant(solde) }}</dd></div>
          </dl>

          <template v-if="solde > 0">
            <template v-if="peut('caisse.encaisser')">
              <label class="case"><input v-model="encaisserMaintenant" type="checkbox" :disabled="credit" /> Encaisser maintenant</label>
              <FormulairePaiement v-if="encaisserMaintenant && !credit" v-model="paiement" :solde="solde" prefixe="retrait" />
            </template>
            <p v-else class="info-partiel">
              Le solde doit être réglé en caisse avant la remise.
              <router-link v-if="peut('caisse.encaisser')" :to="{ name: 'caisse', query: { commande: c.id } }">Aller à la caisse</router-link>
            </p>
            <div v-if="peut('retraits.credit')" class="credit">
              <label class="case"><input v-model="credit" type="checkbox" /> Remettre sans paiement complet (autorisation exceptionnelle)</label>
              <div v-if="credit" class="champ">
                <label for="motif-credit">Motif de l'autorisation</label>
                <input id="motif-credit" v-model="motifCredit" maxlength="300" placeholder="Ex. client fidèle, paiera vendredi" />
                <p class="aide">Reste dû après la remise : <strong>{{ montant(solde) }}</strong>. Il restera encaissable en caisse.</p>
              </div>
            </div>
          </template>

          <div class="champ">
            <label for="retiree-par">Personne qui récupère <span class="doux">(si ce n'est pas le client)</span></label>
            <input id="retiree-par" v-model="retireePar" maxlength="160" :placeholder="c.client.nomComplet" />
          </div>

          <button class="btn succes bloc grand" type="button" :disabled="!!blocage || enCours" @click="confirmerRetrait">
            <Icone nom="coche" /> {{ enCours ? 'Enregistrement…' : `Remettre ${choisis.length} vêtement(s)` }}
          </button>
          <p v-if="blocage && choisis.length" class="aide-erreur">{{ blocage }}</p>
        </template>
        <p v-else-if="!['CANCELLED', 'DELIVERED'].includes(c.statut)" class="info-partiel">
          Aucun vêtement prêt pour l'instant. Statuts :
          <span v-for="v in c.vetements" :key="v.id" class="badge" :class="couleurStatut(v.statut)">{{ v.code }} · {{ libelleStatut(v.statut) }}</span>
        </p>

        <!-- Retraits précédents -->
        <div v-if="c.retraits.length" class="historique">
          <h3>Retraits enregistrés</h3>
          <ul>
            <li v-for="r in c.retraits" :key="r.id">
              {{ dateHeure(r.remisLe) }} · {{ r.vetements.length }} vêtement(s)<template v-if="r.retireePar"> · à {{ r.retireePar }}</template>
              <span v-if="Number(r.soldeRestant) > 0" class="badge orange" :title="r.motifCredit">Crédit {{ montant(r.soldeRestant) }}</span>
              <router-link :to="{ name: 'impression', params: { id: c.id, document: 'retrait', ref: r.id } }" class="lien-recu">Reçu</router-link>
            </li>
          </ul>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.grille-retrait { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: 1rem; align-items: start; }
.grille-retrait .carte + .carte { margin-top: 0; }
.titre-liste { font-size: 0.95rem !important; margin: 1rem 0 0.5rem !important; color: var(--texte-doux); }
.liste-commandes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; max-height: 640px; overflow-y: auto; }
.liste-commandes button {
  width: 100%; display: flex; flex-direction: column; gap: 0.2rem; text-align: left; padding: 0.65rem 0.8rem;
  border: 1px solid var(--bordure); border-radius: var(--rayon); background: var(--surface); font: inherit; color: inherit; cursor: pointer;
}
.liste-commandes button:hover { border-color: var(--primaire); }
.liste-commandes button.choisie { border-color: var(--primaire); background: var(--primaire-clair); }
.ligne1, .ligne3 { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
.du { color: var(--alerte); }
.regle { color: var(--succes); }

.remise .vide { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; }
.grande-icone { width: 48px; height: 48px; color: var(--primaire); }
.entete-commande { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; margin-bottom: 1rem; }
.entete-commande p { margin: 0.2rem 0 0; }
.numero { font-size: 1.15rem; }
.titre-vetements { display: flex; justify-content: space-between; align-items: baseline; }
.titre-vetements h2 { margin-bottom: 0.5rem !important; }
.lien { background: none; border: none; padding: 0; color: var(--primaire); font: inherit; font-size: 0.9rem; cursor: pointer; text-decoration: underline; }
.vetements { list-style: none; margin: 0 0 0.75rem; padding: 0; border: 1px solid var(--bordure); border-radius: var(--rayon); }
.vetements li { padding: 0.15rem 0.75rem; border-bottom: 1px solid var(--bordure); }
.vetements li:last-child { border-bottom: none; }
.vetements li.inactif { background: #f8fafc; }
.vetements li.inactif .libelle, .vetements li.inactif .mono { color: var(--texte-doux); }
.ligne-vetement { display: flex; align-items: center; gap: 0.65rem; min-height: 48px; margin: 0; font-weight: 400; cursor: pointer; }
.ligne-vetement .libelle { flex: 1; min-width: 0; }
.emplacement { display: block; margin: -0.35rem 0 0.4rem 2.15rem; font-size: 0.82rem; }
.info-partiel { padding: 0.6rem 0.8rem; border-radius: var(--rayon); background: var(--primaire-clair); color: var(--primaire-fonce); font-size: 0.92rem; display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
.info-remise { display: flex; align-items: center; gap: 0.4rem; color: var(--succes); font-weight: 600; }
.montants { margin: 1rem 0; }
.montants div { display: flex; justify-content: space-between; padding: 0.25rem 0; }
.montants dt, .montants dd { margin: 0; }
.montants .reste { font-weight: 700; font-size: 1.15rem; color: var(--alerte); background: var(--alerte-clair); border-radius: var(--rayon); padding: 0.55rem 0.75rem; margin-top: 0.3rem; }
.montants .reste.regle { color: var(--succes); background: var(--succes-clair); }
.case { display: flex; align-items: center; gap: 0.5rem; font-weight: 600; margin-bottom: 0.85rem; cursor: pointer; }
.credit { border-top: 1px dashed var(--bordure); padding-top: 0.85rem; margin-bottom: 0.5rem; }
.succes-retrait { padding: 0.85rem 1rem; margin-bottom: 1rem; border-radius: var(--rayon); background: var(--succes-clair); color: var(--succes); }
.succes-retrait p { margin: 0 0 0.65rem; display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
.boutons { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.btn.grand { min-height: 52px; font-size: 1.05rem; }
.aide-erreur { color: var(--danger); font-size: 0.88rem; margin: 0.4rem 0 0; }
.historique { margin-top: 1.25rem; border-top: 1px solid var(--bordure); padding-top: 0.75rem; }
.historique h3 { font-size: 0.95rem; margin: 0 0 0.5rem; }
.historique ul { list-style: none; margin: 0; padding: 0; font-size: 0.9rem; }
.historique li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; padding: 0.3rem 0; }
.lien-recu { margin-left: auto; }
@media (max-width: 900px) {
  .grille-retrait { grid-template-columns: 1fr; }
  .remise.active { order: -1; }
}
</style>
