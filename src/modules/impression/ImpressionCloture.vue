<!--
  =============================================================================
  TICKET DE CLÔTURE DE CAISSE (80 mm) — route /impression/caisse/:id
  =============================================================================
  Même principe que les autres impressions : demande enregistrée (original ou
  DUPLICATA), fenêtre d'impression, puis confirmation « bien sorti ».
  Le ticket reprend le rapport figé de la clôture : totaux par moyen,
  espèces attendues, comptées et écart, avec deux zones de signature.
  =============================================================================
-->
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { apiCaisse, apiCommandes } from '@/api'
import { messageErreur } from '@/api/http'
import { dateHeure, LIBELLES_MOYEN, montant } from '@/utils/format'
import Icone from '@/components/Icone.vue'

const route = useRoute()
const router = useRouter()
const store = useStore()
const id = Number(route.params.id)

const etat = ref('chargement') // chargement | apercu | confirmation | termine | erreur
const erreur = ref('')
const impression = ref(null)
const s = ref(null)
const enCours = ref(false)

const stylePage = document.createElement('style')
stylePage.textContent = '@page { size: 80mm auto; margin: 0; }'
onMounted(() => document.head.appendChild(stylePage))
onBeforeUnmount(() => {
  stylePage.remove()
  window.removeEventListener('afterprint', apresImpression)
})

async function lancer() {
  etat.value = 'chargement'
  erreur.value = ''
  try {
    const r = await apiCaisse.imprimerCloture(id)
    impression.value = r.impression
    s.value = r.session
    etat.value = 'apercu'
    await nextTick()
    window.addEventListener('afterprint', apresImpression, { once: true })
    window.print()
  } catch (e) {
    erreur.value = messageErreur(e)
    etat.value = 'erreur'
  }
}
onMounted(lancer)

function apresImpression() {
  if (etat.value === 'apercu') etat.value = 'confirmation'
}

async function confirmer(sortie) {
  enCours.value = true
  try {
    await apiCommandes.resultatImpression(impression.value.id, sortie ? 'IMPRIME' : 'ECHEC')
    if (sortie) etat.value = 'termine'
    else await lancer()
  } catch (e) {
    store.dispatch('notifications/erreur', messageErreur(e))
  } finally {
    enCours.value = false
  }
}

const moyens = computed(() => Object.entries(s.value?.totaux.parMoyen || {}).filter(([code, l]) => l.nombre || code === 'ESPECES'))
const nom = (u) => [u.prenoms, u.nom].filter(Boolean).join(' ')
const signe = (n) => (n > 0 ? '+' : n < 0 ? '-' : '')
const retour = () => router.push({ name: 'caisse-session', params: { id } })
</script>

<template>
  <div class="page-impression">
    <div class="barre no-print">
      <button class="btn secondaire" type="button" @click="retour"><Icone nom="caisse" /> Voir la session</button>
      <strong>Ticket de clôture</strong>
      <span v-if="impression?.duplicata" class="badge orange">Duplicata n° {{ impression.numeroCopie }}</span>
      <button v-if="etat === 'apercu' || etat === 'termine'" class="btn secondaire" type="button" :disabled="enCours" @click="lancer">Réimprimer</button>
    </div>

    <div v-if="etat === 'chargement'" class="message no-print">Préparation de l'impression…</div>
    <div v-else-if="etat === 'erreur'" class="message no-print">
      <div class="erreur-formulaire">{{ erreur }}</div>
      <button class="btn" type="button" @click="lancer">Réessayer</button>
    </div>

    <div v-if="etat === 'confirmation'" class="carte confirmation no-print" role="dialog" aria-label="Confirmer l'impression">
      <h2>Le ticket de clôture est-il bien sorti ?</h2>
      <p class="doux">Vérifiez l'imprimante avant de confirmer.</p>
      <div class="boutons">
        <button class="btn succes" type="button" :disabled="enCours" @click="confirmer(true)"><Icone nom="coche" /> Oui, c'est imprimé</button>
        <button class="btn secondaire" type="button" :disabled="enCours" @click="confirmer(false)">Non, relancer</button>
      </div>
    </div>
    <div v-if="etat === 'termine'" class="carte confirmation no-print">
      <h2><Icone nom="coche" /> Ticket de clôture imprimé</h2>
      <div class="boutons"><button class="btn secondaire" type="button" @click="retour">Retour à la session</button></div>
    </div>

    <article v-if="s && etat !== 'chargement'" class="ticket">
      <header>
        <h1>{{ s.pressing.nom }}</h1>
        <p>Agence : {{ s.agence.nom }}</p>
      </header>
      <hr />
      <p class="titre">CLÔTURE DE CAISSE</p>
      <p v-if="impression?.duplicata" class="centre fort-txt">*** DUPLICATA n° {{ impression.numeroCopie }} ***</p>
      <p>Caissier : {{ nom(s.utilisateur) }} ({{ s.utilisateur.matricule }})</p>
      <p>Ouverture : {{ dateHeure(s.ouverteLe) }}</p>
      <p>Clôture : {{ dateHeure(s.clotureeLe) }}</p>
      <p>Opérations : {{ s.paiements.length }}</p>
      <hr />
      <table>
        <tbody>
          <template v-for="[code, l] in moyens" :key="code">
            <tr class="fort"><td>{{ LIBELLES_MOYEN[code] || code }}</td><td class="d">{{ montant(l.net) }}</td></tr>
            <tr v-if="l.rembourse"><td class="retrait-g">encaissé / remboursé</td><td class="d">{{ montant(l.encaisse) }} / -{{ montant(l.rembourse) }}</td></tr>
          </template>
          <tr class="fort total"><td>TOTAL NET</td><td class="d">{{ montant(s.totaux.totalNet) }}</td></tr>
        </tbody>
      </table>
      <hr />
      <p class="sous-titre">ESPÈCES</p>
      <table>
        <tbody>
          <tr><td>Fond de caisse</td><td class="d">{{ montant(s.fondDeCaisse) }}</td></tr>
          <tr><td>Espèces nettes</td><td class="d">{{ montant(s.totaux.parMoyen.ESPECES.net) }}</td></tr>
          <tr class="fort"><td>Attendu</td><td class="d">{{ montant(s.montantAttendu) }}</td></tr>
          <tr class="fort"><td>Compté</td><td class="d">{{ montant(s.montantCompte) }}</td></tr>
          <tr class="fort total"><td>ÉCART</td><td class="d">{{ s.ecart === 0 ? '0' : `${signe(s.ecart)}${montant(Math.abs(s.ecart))}` }}</td></tr>
        </tbody>
      </table>
      <p v-if="s.observations" class="pre">Obs. : {{ s.observations }}</p>
      <hr />
      <p class="signature">Signature caissier :</p>
      <p class="signature">Signature responsable :</p>
      <p class="centre petit">Session n° {{ s.id }} · imprimé le {{ dateHeure(impression?.creeLe) }}</p>
    </article>
  </div>
</template>

<style scoped>
.page-impression { min-height: 100vh; background: #e5e9ee; padding: 1rem; }
.barre { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; max-width: 760px; margin: 0 auto 1rem; }
.barre strong { flex: 1; }
.message { max-width: 420px; margin: 3rem auto; text-align: center; }
.confirmation { max-width: 460px; margin: 0 auto 1rem; text-align: center; }
.confirmation h2 { display: flex; align-items: center; justify-content: center; gap: 0.5rem; margin-bottom: 0.4rem; }
.boutons { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; margin-top: 1rem; }
.ticket {
  width: 72mm; margin: 0 auto; padding: 4mm 3mm; background: #fff; color: #000; box-shadow: 0 6px 24px rgb(0 0 0 / 0.15);
  font-family: 'Courier New', Consolas, monospace; font-size: 11.5px; line-height: 1.35;
}
.ticket header { text-align: center; }
.ticket h1 { font-size: 15px; margin: 0 0 1mm; text-transform: uppercase; }
.ticket p { margin: 0; }
.ticket hr { border: none; border-top: 1px dashed #000; margin: 2mm 0; }
.ticket .titre { text-align: center; font-weight: 700; font-size: 13px; margin-bottom: 1mm; }
.ticket .sous-titre { font-weight: 700; margin-bottom: 1mm; }
.ticket .centre { text-align: center; }
.ticket .fort-txt { font-weight: 700; }
.ticket table { width: 100%; border-collapse: collapse; }
.ticket td { padding: 0.3mm 0; border: none; font-size: 11.5px; }
.ticket td.d { text-align: right; white-space: nowrap; padding-left: 2mm; }
.ticket .fort td { font-weight: 700; }
.ticket .total td { font-size: 13px; border-top: 1px solid #000; padding-top: 1mm; }
.ticket .retrait-g { padding-left: 3mm; font-size: 10px; }
.ticket .pre { white-space: pre-line; margin-top: 1mm; }
.ticket .signature { margin-top: 3mm; padding-bottom: 7mm; border-bottom: 1px solid #000; }
.ticket .petit { font-size: 10px; margin-top: 2mm; }
@media print {
  .no-print { display: none !important; }
  .page-impression { background: none; padding: 0; min-height: 0; }
  .ticket { box-shadow: none; margin: 0; }
}
</style>
