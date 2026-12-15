<!--
  =============================================================================
  E03 — RÉCEPTION / NOUVELLE COMMANDE (cahier §4.1 et maquette §7.1)
  =============================================================================
  1. Client : recherche par téléphone (ou nom), création rapide si inconnu.
  2. Agence, priorité normale / express, date prévue de retrait.
  3. Catalogue visuel : un clic sur le vêtement, un clic sur la prestation.
     Le prix vient du tarif en vigueur ; le serveur recalcule tout.
  4. Récapitulatif : suppléments, remise (avec motif), avance, reste à payer.
  5. « Valider et imprimer le ticket » → impression du ticket 80 mm ; une fois
     l'impression confirmée, retour direct à ce formulaire (client suivant).
     Pas d'étiquettes par vêtement.
  La clé d'idempotence empêche un double enregistrement (double clic, réseau).
  =============================================================================
-->
<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRouter } from 'vue-router'
import { apiCatalogue, apiClients, apiCommandes } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer } from '@/utils/alertes'
import { dateSaisieVersIso, dateVersSaisie, LIBELLES_MOYEN, montant, telephone } from '@/utils/format'
import Icone from '@/components/Icone.vue'
import ModaleClient from '@/components/ModaleClient.vue'

const store = useStore()
const router = useRouter()
const peut = (code) => store.getters['auth/aLaPermission'](code)
const peutEncaisser = computed(() => peut('caisse.encaisser'))
const peutArticleLibre = computed(() => peut('commandes.article_libre'))

const nouvelleCle = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

// --- Données de référence ---
const catalogue = ref(null)
const erreurChargement = ref('')
const agences = computed(() => store.getters['auth/agences'])

onMounted(async () => {
  try {
    catalogue.value = await apiCatalogue.lire()
  } catch (e) {
    erreurChargement.value = messageErreur(e)
  }
})

const typesVendus = computed(() => {
  if (!catalogue.value) return []
  const avecTarif = new Set(catalogue.value.tarifs.map((t) => t.typeVetementId))
  return catalogue.value.types.filter((t) => avecTarif.has(t.id))
})
const prestationParId = computed(() => new Map((catalogue.value?.prestations || []).map((p) => [p.id, p])))

// --- Formulaire ---
const f = reactive({
  agenceId: store.state.auth.agenceId || agences.value[0]?.id || null,
  client: null,
  priorite: 'NORMAL',
  dateRetrait: '',
  dateModifiee: false,
  lignes: [],
  supplementIds: [],
  remise: 0,
  motifRemise: '',
  avance: 0,
  moyen: 'ESPECES',
  reference: '',
  observations: '',
})
let cleIdempotence = nouvelleCle()
const enCours = ref(false)
const erreur = ref('')
let compteurLignes = 0

// --- 1. Client ---
const recherche = ref('')
const resultats = ref([])
const rechercheFaite = ref(false)
const modaleClient = ref(null) // { telephoneInitial, nomInitial }
let minuterie = null

watch(recherche, (texte) => {
  clearTimeout(minuterie)
  rechercheFaite.value = false
  if (texte.trim().length < 3) { resultats.value = []; return }
  minuterie = setTimeout(rechercherClients, 300)
})

async function rechercherClients() {
  const texte = recherche.value.trim()
  if (texte.length < 3) return
  try {
    resultats.value = await apiClients.rechercher(texte)
    rechercheFaite.value = true
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

function choisirClient(client) {
  f.client = client
  recherche.value = ''
  resultats.value = []
  modaleClient.value = null
}

function nouveauClient() {
  const texte = recherche.value.trim()
  const estTelephone = /^[\d\s+().-]+$/.test(texte)
  modaleClient.value = { telephoneInitial: estTelephone ? texte : '', nomInitial: estTelephone ? '' : texte }
}

// --- 2. Articles ---
const typeChoisi = ref(null)
const offresDuType = computed(() => {
  if (!catalogue.value || !typeChoisi.value) return []
  return catalogue.value.tarifs
    .filter((t) => t.typeVetementId === typeChoisi.value.id && prestationParId.value.has(t.prestationId))
    .map((t) => ({ ...t, prestation: prestationParId.value.get(t.prestationId) }))
})

function ajouter(offre) {
  const type = typeChoisi.value
  const existante = f.lignes.find((l) => !l.libre && l.typeVetementId === type.id && l.prestationId === offre.prestationId
    && (l.variante || null) === (offre.variante || null) && !l.ouvert && !aDesDetails(l))
  if (existante) {
    existante.quantite = Math.min(50, existante.quantite + 1)
    return
  }
  f.lignes.push({
    cle: ++compteurLignes,
    libre: false,
    typeVetementId: type.id,
    prestationId: offre.prestationId,
    variante: offre.variante || null,
    libelle: `${type.nom} — ${offre.prestation.nom}${offre.variante ? ` (${offre.variante})` : ''}`,
    prixUnitaire: Number(offre.prix),
    dureeHeures: offre.prestation.dureeDefautHeures,
    quantite: 1,
    couleur: '', marque: '', taille: '', defauts: '', observations: '',
    ouvert: false,
  })
}

function ajouterArticleLibre() {
  f.lignes.push({
    cle: ++compteurLignes, libre: true, typeVetementId: null, prestationId: null, variante: null,
    libelle: '', prixUnitaire: null, dureeHeures: null, quantite: 1,
    couleur: '', marque: '', taille: '', defauts: '', observations: '', ouvert: false,
  })
}

const aDesDetails = (l) => !!(l.couleur || l.marque || l.taille || l.defauts || l.observations)
const nbPieces = computed(() => f.lignes.reduce((s, l) => s + (Number(l.quantite) || 0), 0))

// --- 3. Montants (même calcul que le serveur, qui fait foi) ---
const arrondir = (n) => Math.round(n * 100) / 100
const sousTotal = computed(() => arrondir(f.lignes.reduce((s, l) => s + (Number(l.prixUnitaire) || 0) * (Number(l.quantite) || 0), 0)))
const supplementsChoisis = computed(() => (catalogue.value?.supplements || [])
  .filter((s) => f.supplementIds.includes(s.id))
  .map((s) => ({ ...s, montant: s.type === 'POURCENTAGE' ? arrondir((sousTotal.value * Number(s.valeur)) / 100) : Number(s.valeur) })))
const totalSupplements = computed(() => arrondir(supplementsChoisis.value.reduce((s, x) => s + x.montant, 0)))
const total = computed(() => Math.max(0, arrondir(sousTotal.value + totalSupplements.value - (Number(f.remise) || 0))))
const reste = computed(() => arrondir(total.value - (Number(f.avance) || 0)))

function payerTout() { f.avance = total.value }

// Express : le supplément « urgence » est coché automatiquement (modifiable)
const supplementUrgence = computed(() => catalogue.value?.supplements.find((s) => /urgen|express/i.test(s.nom)))
watch(() => f.priorite, (priorite) => {
  const s = supplementUrgence.value
  if (!s) return
  const coche = f.supplementIds.includes(s.id)
  if (priorite === 'EXPRESS' && !coche) f.supplementIds.push(s.id)
  if (priorite === 'NORMAL' && coche) f.supplementIds = f.supplementIds.filter((id) => id !== s.id)
})

// Date de retrait proposée : délai du pressing (et des prestations choisies)
const dateProposee = computed(() => {
  if (!catalogue.value) return ''
  const { normalHeures, expressHeures } = catalogue.value.delais
  const heures = f.priorite === 'EXPRESS'
    ? expressHeures
    : Math.max(normalHeures, ...f.lignes.map((l) => l.dureeHeures || 0))
  return dateVersSaisie(Date.now() + heures * 3_600_000)
})
watch(dateProposee, (d) => { if (!f.dateModifiee) f.dateRetrait = d }, { immediate: true })
const aujourdHui = dateVersSaisie(Date.now())

// --- 4. Validation ---
const manque = computed(() => {
  if (!f.agenceId) return "Choisissez l'agence"
  if (!f.client) return 'Choisissez ou créez le client'
  if (f.lignes.length === 0) return 'Ajoutez au moins un vêtement'
  if (f.lignes.some((l) => l.libre && (!l.libelle.trim() || l.prixUnitaire === null || l.prixUnitaire === ''))) return "Complétez le nom et le prix de l'article hors catalogue"
  if (Number(f.remise) > 0 && !f.motifRemise.trim()) return 'Indiquez le motif de la remise'
  if (Number(f.avance) > total.value) return "L'avance dépasse le total"
  return ''
})

async function valider() {
  erreur.value = ''
  if (manque.value) { erreur.value = manque.value; return }
  enCours.value = true
  const donnees = {
    agenceId: f.agenceId,
    clientId: f.client.id,
    priorite: f.priorite,
    retraitPrevuLe: f.dateModifiee ? dateSaisieVersIso(f.dateRetrait) : undefined,
    observations: f.observations.trim() || undefined,
    articles: f.lignes.map((l) => ({
      ...(l.libre
        ? { libelle: l.libelle.trim(), prixUnitaire: Number(l.prixUnitaire) }
        : { typeVetementId: l.typeVetementId, prestationId: l.prestationId, variante: l.variante || undefined }),
      quantite: Number(l.quantite),
      couleur: l.couleur.trim() || undefined,
      marque: l.marque.trim() || undefined,
      taille: l.taille.trim() || undefined,
      defauts: l.defauts.trim() || undefined,
      observations: l.observations.trim() || undefined,
    })),
    supplementIds: f.supplementIds,
    remise: Number(f.remise) || 0,
    motifRemise: f.motifRemise.trim() || undefined,
    avance: Number(f.avance) > 0 ? { montant: Number(f.avance), moyen: f.moyen, reference: f.reference.trim() || undefined } : undefined,
  }
  try {
    const { data, message } = await apiCommandes.creer(donnees, cleIdempotence)
    store.dispatch('notifications/succes', message)
    cleIdempotence = nouvelleCle()
    router.push({ name: 'impression', params: { id: data.id, document: 'ticket' }, query: { suite: 'reception' } })
  } catch (e) {
    erreur.value = messageErreur(e)
    // Sans réponse du serveur, la commande a peut-être été créée : on garde la
    // même clé, un nouvel essai ne créera pas de doublon.
  } finally {
    enCours.value = false
  }
}

async function toutEffacer() {
  if (f.lignes.length && !(await confirmer('Abandonner cette commande ?', 'Les vêtements saisis seront effacés.', { danger: true, bouton: 'Abandonner' }))) return
  Object.assign(f, {
    client: null, priorite: 'NORMAL', dateModifiee: false, lignes: [], supplementIds: [],
    remise: 0, motifRemise: '', avance: 0, moyen: 'ESPECES', reference: '', observations: '',
  })
  f.dateRetrait = dateProposee.value
  typeChoisi.value = null
  erreur.value = ''
  cleIdempotence = nouvelleCle()
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Nouvelle commande</h1>
      <p>Réception des vêtements d'un client.</p>
    </div>
  </div>

  <div v-if="erreurChargement" class="erreur-formulaire">{{ erreurChargement }}</div>

  <div v-else class="reception">
    <div class="colonne-principale">
      <!-- 1. Client et dépôt -->
      <section class="carte">
        <h2><span class="etape">1</span> Client</h2>

        <div v-if="f.client" class="client-choisi">
          <span class="avatar">{{ f.client.nomComplet.slice(0, 1).toUpperCase() }}</span>
          <div class="infos">
            <strong>{{ f.client.nomComplet }}</strong>
            <span class="doux">{{ telephone(f.client.telephone) }}
              <template v-if="f.client.soldeDu > 0"> · <span class="badge orange">Reste dû {{ montant(f.client.soldeDu) }}</span></template>
            </span>
          </div>
          <button class="btn secondaire petit" type="button" @click="f.client = null">Changer</button>
        </div>

        <div v-else class="recherche-client">
          <div class="ligne-recherche">
            <input v-model="recherche" type="search" inputmode="tel" placeholder="Téléphone ou nom du client" autocomplete="off"
                   aria-label="Rechercher un client" @keydown.enter.prevent="resultats[0] ? choisirClient(resultats[0]) : rechercherClients()" />
            <button class="btn" type="button" @click="nouveauClient"><Icone nom="plus" /> Nouveau client</button>
          </div>
          <ul v-if="resultats.length" class="resultats">
            <li v-for="c in resultats" :key="c.id">
              <button type="button" @click="choisirClient(c)">
                <strong>{{ c.nomComplet }}</strong>
                <span>{{ telephone(c.telephone) }}</span>
                <span class="doux">{{ c.nbCommandes }} commande(s)</span>
                <span v-if="c.soldeDu > 0" class="badge orange">Reste dû {{ montant(c.soldeDu) }}</span>
              </button>
            </li>
          </ul>
          <p v-else-if="rechercheFaite" class="doux aucun">
            Aucun client trouvé. <button class="lien" type="button" @click="nouveauClient">Créer la fiche</button>
          </p>
        </div>

        <div class="grille-3 depot">
          <div class="champ">
            <label for="agence">Agence</label>
            <select v-if="agences.length > 1" id="agence" v-model="f.agenceId">
              <option v-for="a in agences" :key="a.id" :value="a.id">{{ a.nom }}</option>
            </select>
            <input v-else id="agence" :value="agences[0]?.nom" disabled />
          </div>
          <div class="champ">
            <span class="etiquette-champ">Priorité</span>
            <div class="choix-priorite" role="radiogroup" aria-label="Priorité">
              <button type="button" role="radio" :aria-checked="f.priorite === 'NORMAL'" :class="{ actif: f.priorite === 'NORMAL' }" @click="f.priorite = 'NORMAL'">Normale</button>
              <button type="button" role="radio" :aria-checked="f.priorite === 'EXPRESS'" :class="{ actif: f.priorite === 'EXPRESS', express: f.priorite === 'EXPRESS' }" @click="f.priorite = 'EXPRESS'">Express</button>
            </div>
          </div>
          <div class="champ">
            <label for="retrait">Retrait prévu</label>
            <input id="retrait" v-model="f.dateRetrait" type="date" :min="aujourdHui" @change="f.dateModifiee = true" />
          </div>
        </div>
      </section>

      <!-- 2. Vêtements -->
      <section class="carte">
        <h2><span class="etape">2</span> Vêtements</h2>
        <p v-if="!catalogue" class="doux">Chargement du catalogue…</p>
        <template v-else>
          <div class="tuiles-types">
            <button v-for="t in typesVendus" :key="t.id" type="button" class="tuile" :class="{ actif: typeChoisi?.id === t.id }"
                    @click="typeChoisi = typeChoisi?.id === t.id ? null : t">{{ t.nom }}</button>
            <button v-if="peutArticleLibre" type="button" class="tuile libre" @click="ajouterArticleLibre">+ Hors catalogue</button>
          </div>
          <p v-if="typesVendus.length === 0" class="doux">Aucun tarif n'est défini : complétez le catalogue (menu Catalogue et tarifs).</p>

          <div v-if="typeChoisi" class="offres">
            <p class="doux">{{ typeChoisi.nom }} : choisissez la prestation (un clic = une pièce)</p>
            <div class="liste-offres">
              <button v-for="o in offresDuType" :key="o.id" type="button" class="offre" @click="ajouter(o)">
                <span>{{ o.prestation.nom }}<template v-if="o.variante"> ({{ o.variante }})</template></span>
                <strong>{{ montant(o.prix) }}</strong>
              </button>
            </div>
          </div>
        </template>

        <div v-if="f.lignes.length" class="lignes">
          <div v-for="(l, i) in f.lignes" :key="l.cle" class="ligne">
            <div class="ligne-principale">
              <div class="libelle">
                <input v-if="l.libre" v-model="l.libelle" maxlength="150" placeholder="Nom de l'article (ex. Tapis 2 m)" aria-label="Nom de l'article" />
                <strong v-else>{{ l.libelle }}</strong>
                <span v-if="aDesDetails(l) && !l.ouvert" class="doux resume">
                  {{ [l.couleur, l.marque, l.taille, l.defauts && `défaut : ${l.defauts}`].filter(Boolean).join(' · ') }}
                </span>
              </div>
              <div class="quantite" role="group" :aria-label="`Quantité ligne ${i + 1}`">
                <button type="button" class="btn-icone" title="Moins" :disabled="l.quantite <= 1" @click="l.quantite--">−</button>
                <input v-model.number="l.quantite" type="number" min="1" max="50" aria-label="Quantité" />
                <button type="button" class="btn-icone" title="Plus" :disabled="l.quantite >= 50" @click="l.quantite++">+</button>
              </div>
              <div class="prix">
                <input v-if="l.libre" v-model.number="l.prixUnitaire" type="number" min="0" step="50" placeholder="Prix" aria-label="Prix unitaire" />
                <span v-else class="doux">{{ montant(l.prixUnitaire) }}</span>
                <strong>{{ montant((Number(l.prixUnitaire) || 0) * (Number(l.quantite) || 0)) }}</strong>
              </div>
              <div class="actions-ligne">
                <button type="button" class="btn-icone" :title="l.ouvert ? 'Masquer les détails' : 'Détails : couleur, marque, défauts'" @click="l.ouvert = !l.ouvert"><Icone nom="modifier" /></button>
                <button type="button" class="btn-icone" title="Retirer" @click="f.lignes.splice(i, 1)"><Icone nom="fermer" /></button>
              </div>
            </div>
            <div v-if="l.ouvert" class="details">
              <div class="grille-3">
                <div class="champ"><label>Couleur</label><input v-model="l.couleur" maxlength="60" /></div>
                <div class="champ"><label>Marque</label><input v-model="l.marque" maxlength="80" /></div>
                <div class="champ"><label>Taille</label><input v-model="l.taille" maxlength="30" /></div>
              </div>
              <div class="grille-2">
                <div class="champ"><label>Défauts visibles</label><input v-model="l.defauts" maxlength="500" placeholder="Tache, bouton manquant…" /></div>
                <div class="champ"><label>Observations</label><input v-model="l.observations" maxlength="500" /></div>
              </div>
              <p v-if="l.quantite > 1" class="aide doux">Ces informations s'appliquent aux {{ l.quantite }} pièces de la ligne.</p>
            </div>
          </div>
        </div>
        <p v-else-if="catalogue" class="vide">Aucun vêtement ajouté.</p>

        <div class="champ observations">
          <label for="obs">Observations sur la commande</label>
          <input id="obs" v-model="f.observations" maxlength="500" placeholder="Ex. : client pressé, appeler avant livraison" />
        </div>
      </section>
    </div>

    <!-- 3. Récapitulatif -->
    <aside class="carte recap">
      <h2><span class="etape">3</span> Récapitulatif</h2>
      <dl class="montants">
        <div><dt>{{ nbPieces }} pièce(s)</dt><dd>{{ montant(sousTotal) }}</dd></div>
      </dl>

      <fieldset v-if="catalogue?.supplements.length" class="supplements">
        <legend>Suppléments</legend>
        <label v-for="s in catalogue.supplements" :key="s.id" class="case">
          <input v-model="f.supplementIds" type="checkbox" :value="s.id" />
          <span>{{ s.nom }} <span class="doux">({{ s.type === 'POURCENTAGE' ? `${Number(s.valeur)} %` : montant(s.valeur) }})</span></span>
        </label>
      </fieldset>

      <div class="grille-remise">
        <div class="champ">
          <label for="remise">Remise</label>
          <input id="remise" v-model.number="f.remise" type="number" min="0" step="50" />
        </div>
        <div v-if="Number(f.remise) > 0" class="champ">
          <label for="motif">Motif *</label>
          <input id="motif" v-model="f.motifRemise" maxlength="300" placeholder="Client fidèle…" />
        </div>
      </div>

      <dl class="montants">
        <div v-for="s in supplementsChoisis" :key="s.id" class="doux"><dt>{{ s.nom }}</dt><dd>+ {{ montant(s.montant) }}</dd></div>
        <div v-if="Number(f.remise) > 0" class="doux"><dt>Remise</dt><dd>− {{ montant(f.remise) }}</dd></div>
        <div class="total"><dt>Total</dt><dd>{{ montant(total) }}</dd></div>
      </dl>

      <template v-if="peutEncaisser">
        <div class="grille-avance">
          <div class="champ">
            <label for="avance">Avance reçue</label>
            <input id="avance" v-model.number="f.avance" type="number" min="0" step="50" />
          </div>
          <div class="champ">
            <label for="moyen">Moyen</label>
            <select id="moyen" v-model="f.moyen" :disabled="!(Number(f.avance) > 0)">
              <option v-for="(libelle, code) in LIBELLES_MOYEN" :key="code" :value="code">{{ libelle }}</option>
            </select>
          </div>
        </div>
        <div v-if="Number(f.avance) > 0 && f.moyen !== 'ESPECES'" class="champ">
          <label for="ref">Référence de la transaction</label>
          <input id="ref" v-model="f.reference" maxlength="100" />
        </div>
        <button v-if="total > 0 && Number(f.avance) !== total" class="lien" type="button" @click="payerTout">Le client paie tout ({{ montant(total) }})</button>
      </template>
      <p v-else class="doux">L'encaissement se fera à la caisse.</p>

      <dl class="montants">
        <div class="reste" :class="{ solde: reste <= 0 }"><dt>Reste à payer</dt><dd>{{ montant(Math.max(0, reste)) }}</dd></div>
      </dl>

      <div v-if="erreur" class="erreur-formulaire" role="alert">{{ erreur }}</div>
      <button class="btn bloc valider" type="button" :disabled="enCours || !catalogue" @click="valider">
        <Icone nom="ticket" /> {{ enCours ? 'Enregistrement…' : 'Valider et imprimer le ticket' }}
      </button>
      <p v-if="manque && !erreur" class="doux manque">{{ manque }}</p>
      <button class="btn secondaire bloc" type="button" @click="toutEffacer">Annuler</button>
    </aside>
  </div>

  <ModaleClient v-if="modaleClient" :telephone-initial="modaleClient.telephoneInitial" :nom-initial="modaleClient.nomInitial"
                @fermer="modaleClient = null" @enregistre="choisirClient" />
</template>

<style scoped>
.reception { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 1rem; align-items: start; }
.colonne-principale .carte + .carte { margin-top: 1rem; }
.carte h2 { display: flex; align-items: center; gap: 0.6rem; }
.etape { display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--primaire-clair); color: var(--primaire); font-size: 0.85rem; }
.etiquette-champ { display: block; font-weight: 600; font-size: 0.9rem; margin-bottom: 0.35rem; }

/* Client */
.ligne-recherche { display: flex; gap: 0.5rem; }
.resultats { list-style: none; margin: 0.5rem 0 0; padding: 0; border: 1px solid var(--bordure); border-radius: var(--rayon); max-height: 260px; overflow-y: auto; }
.resultats li + li { border-top: 1px solid var(--bordure); }
.resultats button {
  width: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 1rem; padding: 0.7rem 0.9rem; min-height: 48px;
  background: none; border: none; font: inherit; text-align: left; cursor: pointer; color: inherit;
}
.resultats button:hover, .resultats button:focus-visible { background: var(--primaire-clair); }
.aucun { margin: 0.6rem 0 0; }
.lien { background: none; border: none; padding: 0; font: inherit; color: var(--primaire); font-weight: 600; cursor: pointer; text-decoration: underline; }
.client-choisi { display: flex; align-items: center; gap: 0.8rem; padding: 0.75rem; border-radius: var(--rayon); background: var(--primaire-clair); }
.client-choisi .infos { flex: 1; display: flex; flex-direction: column; }
.avatar { width: 40px; height: 40px; border-radius: 50%; background: var(--primaire); color: #fff; display: grid; place-items: center; font-weight: 700; }
.depot { margin-top: 1rem; }
.depot .champ { margin-bottom: 0; }
.choix-priorite { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--bordure); border-radius: var(--rayon); overflow: hidden; }
.choix-priorite button { min-height: 44px; border: none; background: var(--surface); font: inherit; font-weight: 600; cursor: pointer; color: var(--texte-doux); }
.choix-priorite button + button { border-left: 1px solid var(--bordure); }
.choix-priorite button.actif { background: var(--primaire); color: #fff; }
.choix-priorite button.express { background: var(--alerte); }

/* Catalogue visuel */
.tuiles-types { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 0.5rem; }
.tuile {
  min-height: 56px; padding: 0.5rem; border: 1px solid var(--bordure); border-radius: var(--rayon-l); background: var(--surface);
  font: inherit; font-weight: 600; cursor: pointer; color: var(--texte); box-shadow: var(--ombre);
}
.tuile:hover { border-color: var(--primaire); }
.tuile.actif { background: var(--primaire); border-color: var(--primaire); color: #fff; }
.tuile.libre { border-style: dashed; color: var(--primaire); box-shadow: none; }
.offres { margin-top: 0.9rem; padding: 0.9rem; border-radius: var(--rayon-l); background: var(--fond); }
.offres p { margin: 0 0 0.6rem; }
.liste-offres { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.offre {
  display: flex; flex-direction: column; align-items: flex-start; gap: 0.15rem; min-height: 56px; padding: 0.5rem 0.9rem;
  border: 1px solid var(--bordure); border-radius: var(--rayon); background: var(--surface); font: inherit; cursor: pointer; color: var(--texte);
}
.offre:hover { border-color: var(--primaire); background: var(--primaire-clair); }
.offre strong { color: var(--primaire); }

/* Lignes */
.lignes { margin-top: 1rem; border: 1px solid var(--bordure); border-radius: var(--rayon-l); }
.ligne + .ligne { border-top: 1px solid var(--bordure); }
.ligne-principale { display: grid; grid-template-columns: minmax(0, 1fr) auto 130px auto; gap: 0.75rem; align-items: center; padding: 0.6rem 0.75rem; }
.libelle { display: flex; flex-direction: column; min-width: 0; }
.resume { font-size: 0.82rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quantite { display: flex; align-items: center; gap: 0.15rem; }
.quantite input { width: 56px; text-align: center; padding: 0.4rem; }
.quantite .btn-icone { font-size: 1.2rem; font-weight: 700; }
.prix { display: flex; flex-direction: column; align-items: flex-end; font-size: 0.92rem; }
.prix input { width: 110px; text-align: right; }
.actions-ligne { display: flex; }
.details { padding: 0.25rem 0.75rem 0.5rem; background: var(--fond); }
.details .champ { margin-bottom: 0.6rem; }
.observations { margin: 1rem 0 0; }

/* Récapitulatif */
.recap { position: sticky; top: 80px; }
.montants { margin: 0 0 0.75rem; }
.montants div { display: flex; justify-content: space-between; gap: 1rem; padding: 0.2rem 0; }
.montants dt, .montants dd { margin: 0; }
.montants .total { font-size: 1.25rem; font-weight: 700; border-top: 1px solid var(--bordure); padding-top: 0.5rem; margin-top: 0.3rem; }
.montants .reste { font-size: 1.15rem; font-weight: 700; color: var(--alerte); background: var(--alerte-clair); border-radius: var(--rayon); padding: 0.6rem 0.75rem; }
.montants .reste.solde { color: var(--succes); background: var(--succes-clair); }
.supplements { border: none; padding: 0; margin: 0 0 0.75rem; }
.supplements legend { font-weight: 600; font-size: 0.9rem; margin-bottom: 0.4rem; padding: 0; }
.grille-remise, .grille-avance { display: grid; grid-template-columns: 1fr 1fr; gap: 0 0.75rem; }
.grille-avance { margin-top: 0.25rem; }
.recap > .lien { display: block; margin: -0.4rem 0 0.9rem; font-size: 0.9rem; }
.valider { min-height: 52px; font-size: 1.02rem; margin-bottom: 0.5rem; }
.manque { margin: 0 0 0.6rem; text-align: center; font-size: 0.88rem; }

@media (max-width: 1100px) {
  .reception { grid-template-columns: 1fr; }
  .recap { position: static; }
}
@media (max-width: 640px) {
  .ligne-recherche { flex-direction: column; }
  .ligne-principale { grid-template-columns: minmax(0, 1fr) auto; }
  .prix { align-items: flex-start; flex-direction: row; gap: 0.75rem; }
  .actions-ligne { justify-content: flex-end; }
}
</style>
