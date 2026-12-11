<!--
  =============================================================================
  E05 — FICHE VÊTEMENT
  =============================================================================
  QR Code individuel et code ; type, couleur, marque, taille ; prestation et
  prix ; observations et défauts ; statut et emplacement ; circuit de
  production ; photos d'état (dépôt, défaut) ; réclamations liées ;
  historique des scans et changements de statut.
  Actions (permission production.modifier) : étape suivante, autre étape,
  bloquer / débloquer, emplacement.
  Ouverte depuis un scan (?scan=1) : le scan est enregistré dans l'historique
  et les changements faits ici sont marqués « scan ».
  =============================================================================
-->
<script setup>
import { computed, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { apiPhotos, apiProduction } from '@/api'
import { messageErreur } from '@/api/http'
import {
  couleurReclamation, couleurStatut, date, dateHeure, libelleStatut, montant, STATUTS_RECLAMATION, tempsEcoule, TYPES_RECLAMATION,
} from '@/utils/format'
import { changerStatut, libelleSuivante } from '@/utils/production'
import CodeQr from '@/components/CodeQr.vue'
import Icone from '@/components/Icone.vue'
import GaleriePhotos from '@/components/GaleriePhotos.vue'

const store = useStore()
const route = useRoute()
const router = useRouter()
const peut = (code) => store.getters['auth/aLaPermission'](code)
const peutModifier = computed(() => peut('production.modifier') && v.value?.modifiable && v.value?.commande.statut !== 'CANCELLED')

const v = ref(null)
const erreur = ref('')
const enCours = ref(false)
const autreEtape = ref('')
const emplacement = ref('')
const depuisScan = computed(() => route.query.scan === '1')
/** Photos d'état : réception, production (même droits que le serveur) */
const peutPhotographier = computed(() => v.value && v.value.statut !== 'CANCELLED'
  && ['commandes.creer', 'commandes.modifier', 'production.modifier'].some(peut))

async function charger() {
  erreur.value = ''
  try {
    v.value = await apiProduction.fiche(route.params.id)
    emplacement.value = v.value.emplacement || ''
    autreEtape.value = ''
  } catch (e) {
    erreur.value = messageErreur(e)
  }
}

watch(() => route.params.id, async (id) => {
  if (!id) return
  if (depuisScan.value) await apiProduction.scan(id).catch(() => {}) // trace du scan (doublons ignorés par le serveur)
  await charger()
}, { immediate: true })

/** Étapes proposées dans « autre étape » : tout le circuit sauf l'étape actuelle */
const etapesPossibles = computed(() => (v.value?.etapes || []).filter((e) => e !== v.value.statut))
const indexActuel = computed(() => v.value?.etapes.indexOf(v.value.statut === 'ON_HOLD' ? v.value.statutAvantBlocage : v.value.statut) ?? -1)

async function agir(nouveauStatut) {
  if (!nouveauStatut) return
  enCours.value = true
  try {
    const r = await changerStatut(v.value, nouveauStatut, { source: depuisScan.value ? 'SCAN' : 'MANUEL', etapes: v.value.etapes })
    if (r) {
      v.value = r.data.vetement
      emplacement.value = v.value.emplacement || ''
      autreEtape.value = ''
      store.dispatch('notifications/succes', `${v.value.code} → ${libelleStatut(nouveauStatut)}`)
    }
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
    await charger()
  } finally {
    enCours.value = false
  }
}

async function enregistrerEmplacement() {
  try {
    const { data, message } = await apiProduction.modifier(v.value.id, { emplacement: emplacement.value })
    v.value = data
    store.dispatch('notifications/succes', message)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  }
}

const nomUtilisateur = (u) => [u.prenoms, u.nom].filter(Boolean).join(' ')
const estScanSeul = (e) => e.ancienStatut === e.nouveauStatut
</script>

<template>
  <div v-if="erreur" class="carte">
    <div class="erreur-formulaire">{{ erreur }}</div>
    <button class="btn secondaire" type="button" @click="router.back()">Retour</button>
  </div>
  <p v-else-if="!v" class="doux">Chargement…</p>

  <template v-else>
    <div class="page-entete">
      <div>
        <p class="fil">
          <router-link v-if="peut('commandes.voir')" :to="{ name: 'commande', params: { id: v.commande.id } }">{{ v.commande.numero }}</router-link>
          <span v-else>{{ v.commande.numero }}</span> /
        </p>
        <h1 class="mono">{{ v.code }}</h1>
        <div class="badges">
          <span class="badge" :class="couleurStatut(v.statut)">{{ libelleStatut(v.statut) }}</span>
          <span v-if="v.commande.priorite === 'EXPRESS'" class="badge orange">Express</span>
          <span v-if="depuisScan" class="badge bleu"><Icone nom="qr" /> Scanné</span>
        </div>
      </div>
      <router-link v-if="peut('production.voir')" :to="{ name: 'scanner' }" class="btn secondaire"><Icone nom="qr" /> Scanner un autre</router-link>
    </div>

    <div v-if="v.statut === 'ON_HOLD'" class="bandeau-bloque">
      <Icone nom="alerte" /> Bloqué depuis {{ tempsEcoule(v.statutDepuis) }} : {{ v.motifBlocage }}
    </div>

    <div class="grille-fiche">
      <section class="carte infos">
        <div class="qr"><CodeQr :jeton="v.jeton" :taille="140" :libelle="`QR ${v.code}`" /></div>
        <dl>
          <div><dt>Article</dt><dd><strong>{{ v.libelle }}</strong></dd></div>
          <div><dt>Prix</dt><dd>{{ montant(v.montantLigne) }}</dd></div>
          <div v-if="v.couleur || v.marque || v.taille"><dt>Description</dt><dd>{{ [v.couleur, v.marque, v.taille && `taille ${v.taille}`].filter(Boolean).join(' · ') }}</dd></div>
          <div v-if="v.defauts"><dt>Défauts</dt><dd class="defaut">{{ v.defauts }}</dd></div>
          <div v-if="v.observations"><dt>Observations</dt><dd>{{ v.observations }}</dd></div>
          <div><dt>Client</dt><dd>{{ v.commande.client.nomComplet }} · {{ v.commande._count.vetements }} pièce(s)</dd></div>
          <div><dt>Agence</dt><dd>{{ v.commande.agence.nom }}</dd></div>
          <div><dt>Retrait prévu</dt><dd>{{ date(v.commande.retraitPrevuLe) }}</dd></div>
          <div><dt>À cette étape</dt><dd>depuis {{ tempsEcoule(v.statutDepuis) }}</dd></div>
        </dl>
      </section>

      <section class="carte">
        <h2>Circuit de production</h2>
        <ol class="circuit">
          <li v-for="(e, i) in v.etapes" :key="e"
              :class="{ fait: i < indexActuel || v.statut === 'DELIVERED', actuel: i === indexActuel && v.statut !== 'DELIVERED', bloque: i === indexActuel && v.statut === 'ON_HOLD' }">
            <span class="pastille"><Icone v-if="i < indexActuel || v.statut === 'DELIVERED'" nom="coche" /><template v-else>{{ i + 1 }}</template></span>
            <span>{{ libelleStatut(e) }}</span>
          </li>
        </ol>

        <template v-if="peutModifier">
          <div class="actions-principales">
            <button v-if="v.statut === 'ON_HOLD'" class="btn bloc" type="button" :disabled="enCours || !v.statutAvantBlocage" @click="agir(v.statutAvantBlocage)">
              Débloquer : reprendre à « {{ libelleStatut(v.statutAvantBlocage) }} »
            </button>
            <button v-else-if="v.etapeSuivante" class="btn bloc grand" type="button" :disabled="enCours" @click="agir(v.etapeSuivante)">
              <Icone nom="coche" /> {{ libelleSuivante(v.etapeSuivante) }}
            </button>
            <button v-if="v.statut !== 'ON_HOLD'" class="btn secondaire bloc" type="button" :disabled="enCours" @click="agir('ON_HOLD')">
              <Icone nom="pause" /> Bloquer (incident)
            </button>
          </div>
          <div class="autre-etape">
            <label for="autre">Autre étape</label>
            <div class="ligne">
              <select id="autre" v-model="autreEtape">
                <option value="">Choisir…</option>
                <option v-for="e in etapesPossibles" :key="e" :value="e">{{ libelleStatut(e) }}</option>
              </select>
              <button class="btn secondaire" type="button" :disabled="!autreEtape || enCours" @click="agir(autreEtape)">Appliquer</button>
            </div>
            <p class="aide doux">Revenir à une étape précédente demande une raison.</p>
          </div>
          <div class="autre-etape">
            <label for="empl">Emplacement</label>
            <div class="ligne">
              <input id="empl" v-model="emplacement" maxlength="60" placeholder="Rayon, casier…" @keydown.enter.prevent="enregistrerEmplacement" />
              <button class="btn secondaire" type="button" :disabled="emplacement === (v.emplacement || '')" @click="enregistrerEmplacement">Enregistrer</button>
            </div>
          </div>
        </template>
        <p v-else-if="v.emplacement" class="doux">Emplacement : {{ v.emplacement }}</p>
      </section>
    </div>

    <section class="carte">
      <h2>Photos d'état</h2>
      <GaleriePhotos :photos="v.photos" :peut-ajouter="peutPhotographier" :envoyer="(f) => apiPhotos.ajouterAuVetement(v.id, f)"
                     vide="Aucune photo. Photographiez les taches ou défauts visibles au dépôt : elles serviront de constat." @ajoutee="charger" />
    </section>

    <section v-if="v.reclamations?.length && peut('reclamations.voir')" class="carte">
      <h2>Réclamations</h2>
      <ul class="reclamations">
        <li v-for="r in v.reclamations" :key="r.id">
          <router-link :to="{ name: 'reclamation', params: { id: r.id } }">{{ TYPES_RECLAMATION[r.type] || r.type }}</router-link>
          <span class="doux">{{ date(r.creeLe) }}</span>
          <span class="badge" :class="couleurReclamation(r.statut)">{{ STATUTS_RECLAMATION[r.statut] }}</span>
        </li>
      </ul>
    </section>

    <section class="carte">
      <h2>Historique</h2>
      <ol class="historique">
        <li v-for="e in v.evenements" :key="e.id">
          <span class="quand">{{ dateHeure(e.survenuLe) }}</span>
          <span>
            <template v-if="estScanSeul(e)"><span class="badge">Scanné</span></template>
            <template v-else>
              <template v-if="e.ancienStatut">{{ libelleStatut(e.ancienStatut) }} → </template>
              <strong>{{ libelleStatut(e.nouveauStatut) }}</strong>
              <span v-if="e.source === 'SCAN'" class="badge bleu">scan</span>
            </template>
            <span class="doux"> · {{ nomUtilisateur(e.utilisateur) }} ({{ e.utilisateur.matricule }})<template v-if="e.agence"> · {{ e.agence.nom }}</template></span>
            <template v-if="e.commentaire && !estScanSeul(e)"><br /><span class="commentaire">{{ e.commentaire }}</span></template>
          </span>
        </li>
      </ol>
    </section>
  </template>
</template>

<style scoped>
.reclamations { list-style: none; margin: 0; padding: 0; }
.reclamations li { display: flex; align-items: center; gap: 0.75rem; padding: 0.35rem 0; flex-wrap: wrap; }
.fil { margin: 0 0 0.2rem !important; font-size: 0.88rem; }
.fil a { color: var(--texte-doux); }
.page-entete h1 { margin-bottom: 0.4rem; }
.bandeau-bloque { display: flex; align-items: center; gap: 0.5rem; background: var(--danger-clair); color: var(--danger); padding: 0.75rem 1rem; border-radius: var(--rayon); font-weight: 600; margin-bottom: 1rem; }
.grille-fiche { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 1rem; margin-bottom: 1rem; }
.grille-fiche .carte + .carte { margin-top: 0; }
.infos { display: flex; gap: 1.25rem; align-items: flex-start; }
.infos dl { margin: 0; flex: 1; display: grid; gap: 0.5rem; }
.infos dl div { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 0.5rem; }
.infos dt { color: var(--texte-doux); font-size: 0.88rem; }
.infos dd { margin: 0; }
.defaut { color: var(--danger); }
.circuit { list-style: none; margin: 0 0 1rem; padding: 0; display: grid; gap: 0.35rem; }
.circuit li { display: flex; align-items: center; gap: 0.6rem; color: var(--texte-doux); }
.pastille { width: 26px; height: 26px; border-radius: 50%; display: inline-grid; place-items: center; font-size: 0.8rem; font-weight: 700; background: var(--fond); border: 1px solid var(--bordure); flex-shrink: 0; }
.circuit li.fait { color: var(--texte); }
.circuit li.fait .pastille { background: var(--succes-clair); color: var(--succes); border-color: transparent; }
.circuit li.actuel { color: var(--primaire); font-weight: 700; }
.circuit li.actuel .pastille { background: var(--primaire); color: #fff; border-color: var(--primaire); }
.circuit li.bloque, .circuit li.bloque .pastille { color: var(--danger); }
.circuit li.bloque .pastille { background: var(--danger-clair); border-color: var(--danger); }
.actions-principales { display: grid; gap: 0.5rem; margin-bottom: 1rem; }
.btn.grand { min-height: 56px; font-size: 1.05rem; }
.autre-etape { margin-bottom: 0.75rem; }
.autre-etape .ligne { display: flex; gap: 0.5rem; }
.autre-etape .aide { margin: 0.25rem 0 0; font-size: 0.82rem; }
.historique { list-style: none; margin: 0; padding: 0; }
.historique li { display: grid; grid-template-columns: 130px minmax(0, 1fr); gap: 0.75rem; padding: 0.5rem 0; border-bottom: 1px solid var(--bordure); font-size: 0.92rem; }
.historique li:last-child { border-bottom: none; }
.quand { color: var(--texte-doux); }
.commentaire { font-style: italic; }
@media (max-width: 960px) { .grille-fiche { grid-template-columns: 1fr; } }
@media (max-width: 560px) {
  .infos { flex-direction: column; align-items: center; }
  .infos dl { width: 100%; }
  .infos dl div { grid-template-columns: 1fr; gap: 0; }
  .historique li { grid-template-columns: 1fr; gap: 0; }
}
</style>
