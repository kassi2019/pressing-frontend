<!--
  =============================================================================
  E10 — FICHE RÉCLAMATION
  =============================================================================
  Constat : description, vêtement concerné et ses photos de dépôt, photos
  jointes à la réclamation. Traitement : responsable, commentaire, décision.
  Circuit : Ouverte → En cours → Résolue / Rejetée → Clôturée (définitive).
  Chaque étape est conservée dans l'historique.
  =============================================================================
-->
<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useStore } from 'vuex'
import { useRoute } from 'vue-router'
import { apiReclamations } from '@/api'
import { messageErreur } from '@/api/http'
import { confirmer } from '@/utils/alertes'
import {
  couleurReclamation, couleurStatut, date, dateHeure, libelleStatut, montant, nomPersonne, STATUTS_RECLAMATION, telephone, TYPES_RECLAMATION,
} from '@/utils/format'
import GaleriePhotos from '@/components/GaleriePhotos.vue'

const store = useStore()
const route = useRoute()
const peutGerer = computed(() => store.getters['auth/aLaPermission']('reclamations.gerer'))

const r = ref(null)
const erreur = ref('')
const responsables = ref([])
const form = reactive({ commentaire: '', decision: '', responsableId: '' })
const enCours = ref(false)

async function charger() {
  erreur.value = ''
  try {
    appliquer(await apiReclamations.fiche(route.params.id))
  } catch (e) {
    erreur.value = messageErreur(e)
  }
}
function appliquer(donnees) {
  r.value = donnees
  Object.assign(form, { commentaire: '', decision: donnees.decision || '', responsableId: donnees.responsableId || '' })
}
watch(() => route.params.id, (id) => id && charger(), { immediate: true })
watch(peutGerer, async (oui) => {
  if (oui && !responsables.value.length) {
    try { responsables.value = await apiReclamations.responsables() } catch { /* liste facultative */ }
  }
}, { immediate: true })

const active = computed(() => r.value && ['OUVERTE', 'EN_COURS'].includes(r.value.statut))
const modifiable = computed(() => peutGerer.value && r.value && r.value.statut !== 'CLOTUREE')
const peut = (statut) => modifiable.value && r.value.transitions.includes(statut)
const reprise = computed(() => ['RESOLUE', 'REJETEE'].includes(r.value?.statut))
const decisionSaisie = computed(() => form.decision.trim())
const responsableChange = computed(() => (form.responsableId || null) !== (r.value?.responsableId || null) && form.responsableId)

/** Envoie l'action ; statut absent = commentaire / décision / responsable seulement. */
async function agir(statut) {
  if (enCours.value) return
  if (statut === 'CLOTUREE' && !(await confirmer('Clôturer cette réclamation ?', 'Elle ne pourra plus être modifiée.', { bouton: 'Clôturer' }))) return
  const donnees = {
    statut: statut || undefined,
    commentaire: form.commentaire.trim() || undefined,
    // La décision ne s'envoie que tant que la réclamation est active
    // (toujours jointe pour résoudre ou rejeter : le serveur l'exige à ce moment-là)
    decision: active.value && decisionSaisie.value
      && (['RESOLUE', 'REJETEE'].includes(statut) || decisionSaisie.value !== (r.value.decision || '')) ? decisionSaisie.value : undefined,
    responsableId: responsableChange.value ? Number(form.responsableId) : undefined,
  }
  enCours.value = true
  try {
    const { data, message } = await apiReclamations.suivre(r.value.id, donnees)
    appliquer(data)
    store.dispatch('notifications/succes', message)
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    enCours.value = false
  }
}
const rienASauver = computed(() => !form.commentaire.trim() && !responsableChange.value
  && !(active.value && decisionSaisie.value && decisionSaisie.value !== (r.value.decision || '')))

function libelleSuivi(s) {
  if (!s.nouveauStatut) return 'Commentaire'
  if (!s.ancienStatut) return 'Réclamation enregistrée'
  return `${STATUTS_RECLAMATION[s.ancienStatut]} → ${STATUTS_RECLAMATION[s.nouveauStatut]}`
}
</script>

<template>
  <div v-if="erreur" class="carte">
    <div class="erreur-formulaire">{{ erreur }}</div>
    <router-link :to="{ name: 'reclamations' }" class="btn secondaire">Retour aux réclamations</router-link>
  </div>
  <p v-else-if="!r" class="doux">Chargement…</p>

  <template v-else>
    <div class="page-entete">
      <div>
        <p class="fil"><router-link :to="{ name: 'reclamations' }">Réclamations</router-link> /</p>
        <h1>{{ TYPES_RECLAMATION[r.type] || r.type }}</h1>
        <div class="badges">
          <span class="badge" :class="couleurReclamation(r.statut)">{{ STATUTS_RECLAMATION[r.statut] }}</span>
          <span class="doux">Signalée le {{ dateHeure(r.creeLe) }} par {{ nomPersonne(r.creePar) }} · {{ r.agence?.nom }}</span>
        </div>
      </div>
    </div>

    <div class="grille-fiche">
      <div class="colonne">
        <!-- Constat -->
        <section class="carte">
          <h2>Ce que signale le client</h2>
          <p class="description">{{ r.description }}</p>
          <h3>Photos jointes</h3>
          <GaleriePhotos :photos="r.photos" :peut-ajouter="modifiable" :envoyer="(f) => apiReclamations.ajouterPhoto(r.id, f)"
                         vide="Aucune photo jointe." @ajoutee="charger" />
        </section>

        <section v-if="r.vetement" class="carte">
          <h2>Vêtement concerné</h2>
          <p>
            <router-link :to="{ name: 'vetement', params: { id: r.vetement.id } }" class="mono">{{ r.vetement.code }}</router-link>
            — {{ r.vetement.libelle }}
            <span class="badge" :class="couleurStatut(r.vetement.statut)">{{ libelleStatut(r.vetement.statut) }}</span>
          </p>
          <p v-if="r.vetement.couleur || r.vetement.marque" class="doux">{{ [r.vetement.couleur, r.vetement.marque].filter(Boolean).join(' · ') }}</p>
          <p v-if="r.vetement.defauts" class="defaut">Défaut noté au dépôt : {{ r.vetement.defauts }}</p>
          <p v-if="r.vetement.observations" class="doux">Observations au dépôt : {{ r.vetement.observations }}</p>
          <h3>Photos prises au dépôt</h3>
          <GaleriePhotos :photos="r.vetement.photos" vide="Aucune photo prise au dépôt." />
        </section>

        <!-- Historique -->
        <section class="carte">
          <h2>Historique</h2>
          <ol class="historique">
            <li v-for="s in r.suivis" :key="s.id">
              <span class="quand">{{ dateHeure(s.creeLe) }}</span>
              <div>
                <strong>{{ libelleSuivi(s) }}</strong> <span class="doux">· {{ nomPersonne(s.utilisateur) }} ({{ s.utilisateur.matricule }})</span>
                <p v-if="s.commentaire" class="commentaire">{{ s.commentaire }}</p>
              </div>
            </li>
          </ol>
        </section>
      </div>

      <div class="colonne">
        <!-- Commande -->
        <section class="carte">
          <h2>Commande</h2>
          <dl class="infos">
            <div><dt>Numéro</dt><dd><router-link :to="{ name: 'commande', params: { id: r.commande.id } }" class="mono">{{ r.commande.numero }}</router-link></dd></div>
            <div><dt>Client</dt><dd><router-link :to="{ name: 'client', params: { id: r.commande.client.id } }">{{ r.commande.client.nomComplet }}</router-link><br /><span class="doux">{{ telephone(r.commande.client.telephone) }}</span></dd></div>
            <div><dt>Statut</dt><dd><span class="badge" :class="couleurStatut(r.commande.statut)">{{ libelleStatut(r.commande.statut) }}</span></dd></div>
            <div><dt>Dépôt</dt><dd>{{ date(r.commande.deposeLe) }}</dd></div>
            <div><dt>Retrait prévu</dt><dd>{{ date(r.commande.retraitPrevuLe) }}</dd></div>
            <div v-if="r.commande.remiseLe"><dt>Remise</dt><dd>{{ date(r.commande.remiseLe) }}</dd></div>
            <div><dt>Total / payé</dt><dd>{{ montant(r.commande.montantTotal) }} / {{ montant(r.commande.montantPaye) }}</dd></div>
          </dl>
        </section>

        <!-- Traitement -->
        <section class="carte">
          <h2>Traitement</h2>
          <p v-if="!modifiable" class="lecture">
            <strong>Responsable :</strong> {{ r.responsable ? nomPersonne(r.responsable) : '—' }}<br />
            <strong>Décision :</strong> {{ r.decision || '—' }}
            <template v-if="r.clotureeLe"><br /><strong>Clôturée le :</strong> {{ dateHeure(r.clotureeLe) }}</template>
          </p>
          <form v-else @submit.prevent="agir()">
            <div class="champ">
              <label for="fr-resp">Responsable</label>
              <select id="fr-resp" v-model="form.responsableId">
                <option value="" disabled>À désigner</option>
                <option v-for="p in responsables" :key="p.id" :value="p.id">{{ nomPersonne(p) }} ({{ p.matricule }})</option>
              </select>
            </div>
            <div class="champ">
              <label for="fr-decision">Décision</label>
              <textarea id="fr-decision" v-model="form.decision" rows="3" maxlength="1000" :disabled="!active"
                        placeholder="Ex. détachage refait gratuitement, geste commercial de 2 000 F, remboursement, refus motivé…" />
              <p v-if="!active" class="aide">Pour changer la décision, reprenez la réclamation.</p>
            </div>
            <div class="champ">
              <label for="fr-commentaire">Commentaire{{ reprise ? ' (obligatoire pour reprendre)' : '' }}</label>
              <textarea id="fr-commentaire" v-model="form.commentaire" rows="2" maxlength="1000" placeholder="Ce qui a été fait, échange avec le client…" />
            </div>

            <div class="boutons">
              <button v-if="peut('EN_COURS') && !reprise" class="btn secondaire" type="button" :disabled="enCours" @click="agir('EN_COURS')">Prendre en charge</button>
              <button v-if="peut('RESOLUE')" class="btn succes" type="button" :disabled="enCours || !decisionSaisie" @click="agir('RESOLUE')">Résolue</button>
              <button v-if="peut('REJETEE')" class="btn danger" type="button" :disabled="enCours || !decisionSaisie" @click="agir('REJETEE')">Rejeter</button>
              <button v-if="peut('CLOTUREE')" class="btn" type="button" :disabled="enCours" @click="agir('CLOTUREE')">Clôturer</button>
              <button v-if="peut('EN_COURS') && reprise" class="btn secondaire" type="button" :disabled="enCours || !form.commentaire.trim()" @click="agir('EN_COURS')">Reprendre</button>
              <button class="btn secondaire" type="submit" :disabled="enCours || rienASauver">Enregistrer</button>
            </div>
            <p v-if="(peut('RESOLUE') || peut('REJETEE')) && !decisionSaisie" class="aide">Saisissez la décision pour résoudre ou rejeter.</p>
          </form>
        </section>
      </div>
    </div>
  </template>
</template>

<style scoped>
.fil { margin: 0 0 0.2rem !important; font-size: 0.88rem; }
.fil a { color: var(--texte-doux); }
.page-entete h1 { margin-bottom: 0.4rem; }
.badges { align-items: center; }
.grille-fiche { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 1rem; align-items: start; }
.colonne { display: flex; flex-direction: column; gap: 1rem; }
.colonne .carte + .carte { margin-top: 0; }
h3 { font-size: 0.95rem; margin: 1rem 0 0.5rem; }
.description { white-space: pre-line; margin: 0; }
.defaut { color: var(--danger); }
.carte p { margin: 0.3rem 0; }
.infos { margin: 0; display: grid; gap: 0.5rem; }
.infos div { display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 0.5rem; }
.infos dt { color: var(--texte-doux); font-size: 0.88rem; }
.infos dd { margin: 0; }
.lecture { line-height: 1.7; white-space: pre-line; }
.boutons { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.aide { font-size: 0.82rem; color: var(--texte-doux); margin-top: 0.4rem; }
.historique { list-style: none; margin: 0; padding: 0; }
.historique li { display: grid; grid-template-columns: 130px minmax(0, 1fr); gap: 0.75rem; padding: 0.5rem 0; border-bottom: 1px solid var(--bordure); font-size: 0.92rem; }
.historique li:last-child { border-bottom: none; }
.quand { color: var(--texte-doux); }
.commentaire { white-space: pre-line; margin: 0.2rem 0 0 !important; }
@media (max-width: 960px) { .grille-fiche { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .historique li, .infos div { grid-template-columns: 1fr; gap: 0; } }
</style>
