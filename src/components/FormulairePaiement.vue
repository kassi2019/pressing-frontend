<!--
  =============================================================================
  FORMULAIRE DE PAIEMENT (caisse E08, retrait E09)
  =============================================================================
  v-model : { montant, moyen, reference, montantRecu }
  - moyen en gros boutons (tactile) ;
  - espèces : montant reçu et monnaie à rendre, avec des billets « ronds »
    proposés en un clic ;
  - Mobile Money / carte : référence de la transaction (déclarée, sans
    rapprochement automatique en V1).
  =============================================================================
-->
<script setup>
import { computed } from 'vue'
import { LIBELLES_MOYEN, montant as formatMontant } from '@/utils/format'

const paiement = defineModel({ type: Object, required: true })
const props = defineProps({
  /** Reste à payer : montant maximum */
  solde: { type: Number, required: true },
  /** Préfixe des identifiants (plusieurs formulaires sur une page) */
  prefixe: { type: String, default: 'paiement' },
})

const arrondir = (n) => Math.round(n * 100) / 100
const montant = computed(() => Number(paiement.value.montant) || 0)
const recu = computed(() => Number(paiement.value.montantRecu) || 0)
const monnaie = computed(() => arrondir(recu.value - montant.value))
const depasse = computed(() => montant.value > props.solde)

/** Billets ronds au-dessus du montant : 1 000, 2 000, 5 000, 10 000… */
const suggestions = computed(() => {
  const m = montant.value
  if (!(m > 0)) return []
  const valeurs = new Set([m])
  for (const pas of [500, 1000, 2000, 5000, 10000]) {
    const v = Math.ceil(m / pas) * pas
    if (v > m) valeurs.add(v)
  }
  return [...valeurs].sort((a, b) => a - b).slice(0, 4)
})

function choisirMoyen(code) {
  paiement.value.moyen = code
  if (code !== 'ESPECES') paiement.value.montantRecu = null
}
</script>

<template>
  <div class="formulaire-paiement">
    <span class="etiquette" :id="`${prefixe}-moyen`">Moyen de paiement</span>
    <div class="moyens" role="radiogroup" :aria-labelledby="`${prefixe}-moyen`">
      <button v-for="(libelle, code) in LIBELLES_MOYEN" :key="code" type="button" role="radio" :aria-checked="paiement.moyen === code"
              :class="{ actif: paiement.moyen === code }" @click="choisirMoyen(code)">
        {{ libelle }}
      </button>
    </div>

    <div class="champ">
      <label :for="`${prefixe}-montant`">Montant à encaisser</label>
      <input :id="`${prefixe}-montant`" v-model.number="paiement.montant" type="number" min="0" step="50" inputmode="numeric"
             :aria-invalid="depasse" />
      <p v-if="depasse" class="aide erreur">Le montant dépasse le reste à payer ({{ formatMontant(solde) }}).</p>
      <button v-else-if="solde > 0 && montant !== solde" class="lien" type="button" @click="paiement.montant = solde">
        Tout le solde ({{ formatMontant(solde) }})
      </button>
    </div>

    <template v-if="paiement.moyen === 'ESPECES'">
      <div class="champ">
        <label :for="`${prefixe}-recu`">Montant reçu du client <span class="doux">(facultatif)</span></label>
        <input :id="`${prefixe}-recu`" v-model.number="paiement.montantRecu" type="number" min="0" step="50" inputmode="numeric" />
        <div v-if="suggestions.length" class="billets">
          <button v-for="b in suggestions" :key="b" type="button" class="btn secondaire petit" @click="paiement.montantRecu = b">{{ formatMontant(b) }}</button>
        </div>
      </div>
      <p v-if="recu > 0" class="monnaie" :class="{ manque: monnaie < 0 }" role="status">
        <template v-if="monnaie >= 0">Monnaie à rendre : <strong>{{ formatMontant(monnaie) }}</strong></template>
        <template v-else>Il manque <strong>{{ formatMontant(-monnaie) }}</strong></template>
      </p>
    </template>
    <div v-else class="champ">
      <label :for="`${prefixe}-reference`">Référence de la transaction <span class="doux">(conseillée)</span></label>
      <input :id="`${prefixe}-reference`" v-model="paiement.reference" maxlength="100" autocomplete="off"
             :placeholder="paiement.moyen === 'MOBILE_MONEY' ? 'Ex. identifiant reçu par SMS' : ''" />
    </div>
  </div>
</template>

<style scoped>
.etiquette { display: block; font-weight: 600; font-size: 0.9rem; margin-bottom: 0.35rem; }
.moyens { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.4rem; margin-bottom: 1rem; }
.moyens button {
  min-height: 48px; border: 1px solid var(--bordure); border-radius: var(--rayon); background: var(--surface);
  font: inherit; font-weight: 600; color: var(--texte); cursor: pointer; padding: 0.3rem;
}
.moyens button:hover { border-color: var(--primaire); }
.moyens button.actif { background: var(--primaire); border-color: var(--primaire); color: #fff; }
.lien { background: none; border: none; padding: 0; margin-top: 0.35rem; color: var(--primaire); font: inherit; font-size: 0.88rem; cursor: pointer; text-decoration: underline; }
.aide.erreur { color: var(--danger); font-weight: 600; }
.billets { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.45rem; }
.monnaie { margin: -0.25rem 0 1rem; padding: 0.65rem 0.85rem; border-radius: var(--rayon); background: var(--succes-clair); color: var(--succes); font-size: 1.05rem; }
.monnaie.manque { background: var(--danger-clair); color: var(--danger); }
@media (max-width: 420px) { .moyens { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
