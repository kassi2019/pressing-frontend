<!--
  =============================================================================
  GRAPHIQUE EN BARRES (SVG, sans bibliothèque)
  =============================================================================
  <GraphiqueBarres :donnees="[{ libelle: 'lun.', valeur: 6000, detail: '3 commandes' }]"
                   :formater="montant" titre="Ventes des 7 derniers jours" />
  - une seule série : une couleur, pas de légende ;
  - barres fines (24 px max), extrémité arrondie, base carrée ;
  - infobulle au survol / toucher ; seule la plus haute valeur est écrite ;
  - bouton « Tableau » : mêmes données sous forme de tableau (accessibilité).
  =============================================================================
-->
<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  donnees: { type: Array, required: true },
  formater: { type: Function, default: (v) => String(v) },
  titre: { type: String, default: '' },
})

const LARGEUR = 640
const HAUTEUR = 220
const MARGE = { haut: 24, droite: 12, bas: 28, gauche: 12 }
const zoneL = LARGEUR - MARGE.gauche - MARGE.droite
const zoneH = HAUTEUR - MARGE.haut - MARGE.bas

const vueTableau = ref(false)
const survol = ref(null)

const max = computed(() => Math.max(0, ...props.donnees.map((d) => d.valeur)))
/** Échelle « ronde » pour 3 lignes de repère */
const echelle = computed(() => {
  if (max.value <= 0) return 1
  const pas = 10 ** Math.floor(Math.log10(max.value))
  return Math.ceil(max.value / pas) * pas
})
const reperes = computed(() => [0.5, 1].map((f) => ({ valeur: echelle.value * f, y: MARGE.haut + zoneH * (1 - f) })))

const barres = computed(() => {
  const bande = zoneL / Math.max(props.donnees.length, 1)
  const epaisseur = Math.min(24, bande * 0.6)
  const indexMax = props.donnees.findIndex((d) => d.valeur === max.value && d.valeur > 0)
  return props.donnees.map((d, i) => {
    const h = echelle.value ? (d.valeur / echelle.value) * zoneH : 0
    const x = MARGE.gauche + bande * i + (bande - epaisseur) / 2
    const yBase = MARGE.haut + zoneH
    return { ...d, i, x, y: yBase - h, h, l: epaisseur, centre: x + epaisseur / 2, bandeX: MARGE.gauche + bande * i, bande, chemin: chemin(x, yBase, epaisseur, h), etiquette: i === indexMax }
  })
})

/** Rectangle arrondi (4 px) en haut seulement, carré sur la ligne de base. */
function chemin(x, yBase, l, h) {
  if (h <= 0) return ''
  const r = Math.min(4, l / 2, h)
  const y = yBase - h
  return `M${x},${yBase} V${y + r} Q${x},${y} ${x + r},${y} H${x + l - r} Q${x + l},${y} ${x + l},${y + r} V${yBase} Z`
}
</script>

<template>
  <div class="graphique">
    <div class="entete">
      <h2>{{ titre }}</h2>
      <button class="btn secondaire petit" type="button" @click="vueTableau = !vueTableau">
        {{ vueTableau ? 'Graphique' : 'Tableau' }}
      </button>
    </div>

    <table v-if="vueTableau">
      <thead><tr><th>Jour</th><th>Montant</th><th>Détail</th></tr></thead>
      <tbody>
        <tr v-for="d in donnees" :key="d.libelle"><td>{{ d.libelle }}</td><td>{{ formater(d.valeur) }}</td><td>{{ d.detail }}</td></tr>
      </tbody>
    </table>

    <p v-else-if="max <= 0" class="aucune">Aucune vente sur la période.</p>

    <div v-else class="zone" @mouseleave="survol = null">
      <svg :viewBox="`0 0 ${LARGEUR} ${HAUTEUR}`" role="img" :aria-label="titre">
        <g class="reperes">
          <line v-for="r in reperes" :key="r.valeur" :x1="MARGE.gauche" :x2="LARGEUR - MARGE.droite" :y1="r.y" :y2="r.y" />
          <text v-for="r in reperes" :key="'t' + r.valeur" :x="LARGEUR - MARGE.droite" :y="r.y - 4" text-anchor="end">{{ formater(r.valeur) }}</text>
        </g>
        <line class="base" :x1="MARGE.gauche" :x2="LARGEUR - MARGE.droite" :y1="MARGE.haut + zoneH" :y2="MARGE.haut + zoneH" />
        <g v-for="b in barres" :key="b.libelle">
          <path v-if="b.chemin" :d="b.chemin" class="barre" :class="{ attenuee: survol !== null && survol !== b.i }" />
          <text v-if="b.etiquette" class="valeur" :x="b.centre" :y="b.y - 6" text-anchor="middle">{{ formater(b.valeur) }}</text>
          <text class="axe" :x="b.centre" :y="HAUTEUR - 8" text-anchor="middle">{{ b.libelle }}</text>
          <!-- Zone de survol plus large que la barre -->
          <rect :x="b.bandeX" :y="MARGE.haut" :width="b.bande" :height="zoneH" fill="transparent"
                @mouseenter="survol = b.i" @touchstart.passive="survol = b.i" />
        </g>
      </svg>
      <div v-if="survol !== null" class="infobulle"
           :style="{ left: `${(barres[survol].centre / LARGEUR) * 100}%`, top: `${(Math.max(barres[survol].y, MARGE.haut + 20) / HAUTEUR) * 100}%` }">
        <strong>{{ formater(barres[survol].valeur) }}</strong>
        <span>{{ barres[survol].libelle }} · {{ barres[survol].detail }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.entete { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.5rem; }
.entete h2 { margin: 0; font-size: 1.05rem; }
.zone { position: relative; }
svg { width: 100%; height: auto; display: block; overflow: visible; }
.reperes line { stroke: var(--bordure); stroke-dasharray: 2 4; }
.reperes text, .axe { fill: var(--texte-doux); font-size: 11px; }
.base { stroke: #cbd5e1; }
.barre { fill: var(--primaire); transition: opacity 0.15s; }
.barre.attenuee { opacity: 0.35; }
.valeur { fill: var(--texte); font-size: 12px; font-weight: 600; }
.infobulle {
  position: absolute; transform: translate(-50%, calc(-100% - 10px)); pointer-events: none;
  background: var(--texte); color: #fff; padding: 0.4rem 0.6rem; border-radius: 6px; font-size: 0.82rem;
  display: flex; flex-direction: column; white-space: nowrap; box-shadow: 0 6px 16px rgb(0 0 0 / 0.2);
}
.infobulle span { color: #cbd5e1; }
.aucune { text-align: center; color: var(--texte-doux); padding: 4rem 1rem; margin: 0; }
</style>
