<!--
  =============================================================================
  REÇU SUR UNE DEMI-FEUILLE A4 (210 × 148,5 mm = A5 paysage)
  =============================================================================
  Utilisé quand l'imprimante du pressing est « A4 » (voir utils/recuA4.js).
  Trois documents : ticket de dépôt, reçu de paiement / remboursement, reçu de
  retrait. Au plus 8 lignes d'articles ; si la commande en a plus, elle est
  répartie sur plusieurs reçus (page 1/2, 2/2) et seul le dernier porte les
  totaux, le QR et les conditions.
  Mise en page en noir et blanc (lisible sur toute imprimante laser / jet d'encre).
  Marges intérieures de 9 à 11 mm : les imprimantes n'impriment pas au bord.
  =============================================================================
-->
<script setup>
import { computed } from 'vue'
import { date, dateHeure, LIBELLES_MOYEN, montant } from '@/utils/format'

const props = defineProps({
  /** ticket | recu | retrait */
  document: { type: String, required: true },
  commande: { type: Object, required: true },
  impression: { type: Object, default: null },
  paiement: { type: Object, default: null },
  retrait: { type: Object, default: null },
  /** Lignes de CE reçu (8 au plus) */
  lignes: { type: Array, default: () => [] },
  page: { type: Number, default: 1 },
  pages: { type: Number, default: 1 },
  /** Image du QR de la commande (ticket de dépôt) */
  qr: { type: String, default: '' },
  /** Reçu de paiement : { paye, reste } au moment du paiement */
  situation: { type: Object, default: null },
  nonRetires: { type: Number, default: 0 },
})

const c = computed(() => props.commande)
const dernier = computed(() => props.page === props.pages)
const numeroRecu = (n) => String(n).padStart(6, '0')

/** « Jean Kouadio » → « Jean K. » (nom abrégé sur les reçus, cahier §12.4) */
const nomAbrege = computed(() => {
  const mots = (c.value.client.nomComplet || '').trim().split(/\s+/)
  return mots.length > 1 ? `${mots[0]} ${mots.slice(1).map((x) => `${x[0].toUpperCase()}.`).join(' ')}` : mots[0]
})

const titre = computed(() => {
  if (props.document === 'ticket') return 'REÇU DE DÉPÔT'
  if (props.document === 'retrait') return 'REÇU DE RETRAIT'
  return props.paiement?.type === 'REMBOURSEMENT' ? 'REÇU DE REMBOURSEMENT' : 'REÇU DE PAIEMENT'
})

/** Numéro et date du document, sous le titre */
const reference = computed(() => {
  if (props.document === 'recu') return { numero: `P${numeroRecu(props.paiement.id)}`, le: dateHeure(props.paiement.payeLe) }
  if (props.document === 'retrait') return { numero: `R${numeroRecu(props.retrait.id)}`, le: dateHeure(props.retrait.remisLe) }
  return null
})

const telephone = computed(() => c.value.agence.telephone || c.value.pressing.telephone)
const coordonnees = computed(() => [`Agence ${c.value.agence.nom}`, telephone.value && `Tél. ${telephone.value}`, c.value.agence.adresse].filter(Boolean).join('  ·  '))
const piecesActives = computed(() => (c.value.vetements || []).filter((v) => v.statut !== 'CANCELLED').length)
const moyens = computed(() => [...new Set((c.value.paiements || []).filter((p) => p.statut === 'CONFIRME').map((p) => LIBELLES_MOYEN[p.moyen] || p.moyen))].join(', '))
const conditions = computed(() => c.value.pressing.conditionsTicket?.trim() || '')
const rendu = computed(() => (props.paiement?.montantRecu ? Number(props.paiement.montantRecu) - Number(props.paiement.montant) : 0))

/** Signature en bas : qui a fait l'opération (+ réimpression) */
const auteur = computed(() => {
  const qui = props.document === 'ticket' ? `Reçu par ${c.value.creePar.matricule}`
    : props.document === 'recu' ? `Encaissé par ${props.paiement.recuPar.matricule}`
    : `Remis par ${props.retrait.remisPar.matricule}`
  return props.impression?.duplicata ? `${qui} · réimprimé le ${dateHeure(props.impression.creeLe)}` : qui
})
const libelleCourt = (l) => l.split(' — ')[0]
const prestation = (l) => l.split(' — ').slice(1).join(' — ')
</script>

<template>
  <article class="recu">
    <!-- En-tête : pressing à gauche, cartouche du document à droite -->
    <header class="entete">
      <div class="marque">
        <img v-if="c.pressing.logoUrl" :src="c.pressing.logoUrl" alt="" class="logo" />
        <div class="identite">
          <div class="nom">{{ c.pressing.nom }}</div>
          <div v-if="c.pressing.enteteTicket" class="slogan">{{ c.pressing.enteteTicket }}</div>
          <div class="coord">{{ coordonnees }}</div>
        </div>
      </div>
      <div class="cartouche">
        <div class="titre">{{ titre }}</div>
        <div class="numero">{{ c.numero }}</div>
        <div v-if="reference" class="ref">N° {{ reference.numero }} · {{ reference.le }}</div>
        <div v-if="impression?.duplicata" class="duplicata">DUPLICATA n° {{ impression.numeroCopie }}</div>
        <div v-if="pages > 1" class="page">Page {{ page }}/{{ pages }}</div>
      </div>
    </header>

    <!-- Bandeau d'informations -->
    <section class="infos">
      <div class="info">
        <span class="etiquette">Client</span>
        <span class="valeur">{{ nomAbrege }}</span>
        <span class="sous">{{ c.client.telephoneMasque }}</span>
      </div>
      <template v-if="document === 'ticket'">
        <div class="info"><span class="etiquette">Déposé le</span><span class="valeur">{{ dateHeure(c.deposeLe) }}</span></div>
        <div class="info fort">
          <span class="etiquette">Retrait prévu</span><span class="valeur">{{ date(c.retraitPrevuLe) }}</span>
        </div>
        <div class="info">
          <span class="etiquette">Pièces</span><span class="valeur">{{ piecesActives }}</span>
          <span v-if="c.priorite === 'EXPRESS'" class="express">EXPRESS</span>
        </div>
      </template>
      <template v-else-if="document === 'recu'">
        <div class="info"><span class="etiquette">Moyen</span><span class="valeur">{{ LIBELLES_MOYEN[paiement.moyen] || paiement.moyen }}</span></div>
        <div class="info"><span class="etiquette">Déposé le</span><span class="valeur">{{ date(c.deposeLe) }}</span></div>
        <div class="info"><span class="etiquette">Pièces</span><span class="valeur">{{ piecesActives }}</span></div>
      </template>
      <template v-else>
        <div class="info"><span class="etiquette">Remis à</span><span class="valeur">{{ retrait.retireePar || nomAbrege }}</span></div>
        <div class="info"><span class="etiquette">Pièces remises</span><span class="valeur">{{ retrait.vetements.length }}</span></div>
        <div class="info"><span class="etiquette">Restent au pressing</span><span class="valeur">{{ nonRetires }}</span></div>
      </template>
    </section>

    <!-- ===== Corps : ticket de dépôt ===== -->
    <table v-if="document === 'ticket'" class="articles">
      <thead>
        <tr><th class="qte">Qté</th><th>Désignation</th><th class="d pu">P.U.</th><th class="d mt">Montant</th></tr>
      </thead>
      <tbody>
        <tr v-for="l in lignes" :key="l.cle">
          <td class="qte">{{ l.quantite ?? '' }}</td>
          <td class="designation">
            <template v-if="l.supplement"><em>Supplément :</em> {{ l.libelle }}</template>
            <template v-else><strong>{{ libelleCourt(l.libelle) }}</strong><span v-if="prestation(l.libelle)" class="prestation"> — {{ prestation(l.libelle) }}</span></template>
          </td>
          <td class="d pu">{{ l.prixUnitaire != null ? montant(l.prixUnitaire) : '' }}</td>
          <td class="d mt">{{ montant(l.montant) }}</td>
        </tr>
      </tbody>
    </table>

    <!-- ===== Corps : reçu de retrait ===== -->
    <table v-else-if="document === 'retrait'" class="articles">
      <thead><tr><th class="code">Code</th><th>Vêtement remis</th></tr></thead>
      <tbody>
        <tr v-for="l in lignes" :key="l.cle">
          <td class="code mono">{{ l.code }}</td>
          <td class="designation"><strong>{{ libelleCourt(l.libelle) }}</strong><span v-if="prestation(l.libelle)" class="prestation"> — {{ prestation(l.libelle) }}</span></td>
        </tr>
      </tbody>
    </table>

    <!-- ===== Corps : reçu de paiement ===== -->
    <section v-else class="paiement">
      <div class="montant-paye">
        <span class="etiquette">{{ paiement.type === 'REMBOURSEMENT' ? 'Montant remboursé' : 'Montant payé' }}</span>
        <span class="somme">{{ montant(paiement.montant) }}</span>
      </div>
      <dl class="details">
        <template v-if="paiement.reference"><dt>Référence</dt><dd>{{ paiement.reference }}</dd></template>
        <template v-if="paiement.montantRecu"><dt>Montant reçu</dt><dd>{{ montant(paiement.montantRecu) }}</dd></template>
        <template v-if="paiement.montantRecu"><dt>Monnaie rendue</dt><dd>{{ montant(rendu) }}</dd></template>
        <template v-if="paiement.motif"><dt>Motif</dt><dd>{{ paiement.motif }}</dd></template>
      </dl>
    </section>

    <!-- ===== Bas du reçu ===== -->
    <section v-if="!dernier" class="suite">
      Suite des articles sur le reçu suivant (page {{ page + 1 }}/{{ pages }}) →
    </section>

    <section v-else class="bas">
      <!-- Gauche : QR (dépôt) ou signature (retrait) -->
      <div v-if="document === 'ticket'" class="bloc-qr">
        <img v-if="qr" :src="qr" alt="QR Code de la commande" class="qr" />
        <div class="texte-qr">
          <strong>Conservez ce reçu</strong>
          <span>Présentez-le (ou ce QR code) pour retirer vos vêtements.</span>
          <span v-if="moyens" class="moyens">Payé par : {{ moyens }}</span>
        </div>
      </div>
      <div v-else-if="document === 'retrait'" class="signature">
        <span class="etiquette">Signature du client</span>
        <p v-if="Number(retrait.soldeRestant) > 0" class="credit">Crédit autorisé : {{ retrait.motifCredit }}</p>
      </div>
      <div v-else class="bloc-qr">
        <div class="texte-qr">
          <strong>Merci pour votre paiement</strong>
          <span>Conservez ce reçu comme justificatif.</span>
        </div>
      </div>

      <!-- Droite : totaux -->
      <table class="totaux">
        <tbody>
          <template v-if="document === 'ticket'">
            <tr v-if="Number(c.montantRemise) > 0"><td>Remise</td><td class="d">− {{ montant(c.montantRemise) }}</td></tr>
            <tr v-if="Number(c.montantPromotion) > 0"><td>{{ c.promotion?.nom || 'Promotion' }}</td><td class="d">− {{ montant(c.montantPromotion) }}</td></tr>
            <tr v-if="Number(c.montantPoints) > 0"><td>Points fidélité ({{ c.pointsUtilises }})</td><td class="d">− {{ montant(c.montantPoints) }}</td></tr>
            <tr class="total"><td>TOTAL</td><td class="d">{{ montant(c.montantTotal) }}</td></tr>
            <tr><td>{{ Number(c.solde) > 0 ? 'Avance' : 'Payé' }}</td><td class="d">{{ montant(c.montantPaye) }}</td></tr>
            <tr class="reste"><td>RESTE À PAYER</td><td class="d">{{ montant(c.solde) }}</td></tr>
          </template>
          <template v-else-if="document === 'recu'">
            <tr><td>Total commande</td><td class="d">{{ montant(c.montantTotal) }}</td></tr>
            <tr><td>Total payé</td><td class="d">{{ montant(situation.paye) }}</td></tr>
            <tr class="reste"><td>RESTE À PAYER</td><td class="d">{{ montant(situation.reste) }}</td></tr>
          </template>
          <template v-else>
            <tr><td>Total commande</td><td class="d">{{ montant(c.montantTotal) }}</td></tr>
            <tr v-if="retrait.paiement"><td>Payé au retrait</td><td class="d">{{ montant(retrait.paiement.montant) }}</td></tr>
            <tr class="reste"><td>RESTE DÛ</td><td class="d">{{ montant(retrait.soldeRestant) }}</td></tr>
          </template>
        </tbody>
      </table>
    </section>

    <p v-if="dernier && document === 'ticket' && conditions" class="conditions" :class="{ longues: conditions.length > 420 }">{{ conditions }}</p>

    <footer class="pied">
      <span>{{ auteur }}</span>
      <span class="merci">{{ document === 'ticket' ? (c.pressing.piedTicket || 'Merci de votre confiance !') : 'Merci de votre confiance !' }}</span>
    </footer>
  </article>
</template>

<style scoped>
.recu {
  box-sizing: border-box; width: 210mm; height: 100%; padding: 8.5mm 11mm 7mm; overflow: hidden;
  display: flex; flex-direction: column; gap: 2.2mm;
  background: #fff; color: #111; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; font-size: 9pt; line-height: 1.3;
}
.mono { font-family: Consolas, 'Courier New', monospace; }

/* En-tête */
.entete { display: flex; justify-content: space-between; align-items: stretch; gap: 6mm; padding-bottom: 2.2mm; border-bottom: 0.5mm solid #111; }
.marque { display: flex; align-items: center; gap: 3.5mm; min-width: 0; }
.logo { max-height: 17mm; max-width: 30mm; object-fit: contain; }
.identite { min-width: 0; }
.nom { font-size: 16pt; font-weight: 800; letter-spacing: 0.02em; text-transform: uppercase; line-height: 1.1; }
.slogan { font-size: 8.5pt; font-style: italic; color: #333; white-space: pre-line; margin-top: 0.5mm; }
.coord { font-size: 8.5pt; color: #333; margin-top: 1mm; }
.cartouche {
  flex: none; min-width: 58mm; text-align: center; border: 0.4mm solid #111; border-radius: 2mm; padding: 1.8mm 3mm;
  display: flex; flex-direction: column; justify-content: center; gap: 0.4mm;
}
.cartouche .titre { font-size: 10.5pt; font-weight: 800; letter-spacing: 0.06em; }
.cartouche .numero { font-family: Consolas, 'Courier New', monospace; font-size: 13pt; font-weight: 700; }
.cartouche .ref, .cartouche .page { font-size: 8pt; color: #333; }
.cartouche .duplicata { font-size: 8.5pt; font-weight: 800; border-top: 0.2mm solid #111; margin-top: 0.6mm; padding-top: 0.6mm; }

/* Bandeau d'informations */
.infos { display: grid; grid-template-columns: 1.4fr 1fr 1fr 1fr; border: 0.25mm solid #999; border-radius: 1.5mm; }
.info { display: flex; flex-direction: column; padding: 1.3mm 2.5mm; border-left: 0.25mm solid #999; min-width: 0; position: relative; }
.info:first-child { border-left: none; }
.etiquette { font-size: 7pt; text-transform: uppercase; letter-spacing: 0.07em; color: #555; }
.valeur { font-size: 9.5pt; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sous { font-size: 8pt; color: #444; }
.info.fort .valeur { font-size: 11pt; font-weight: 800; }
.express {
  position: absolute; right: 2mm; top: 50%; transform: translateY(-50%) rotate(-6deg);
  border: 0.45mm solid #111; padding: 0.3mm 1.6mm; font-weight: 800; font-size: 9pt; letter-spacing: 0.08em;
}

/* Articles */
.articles { width: 100%; border-collapse: collapse; }
.articles th {
  font-size: 7pt; text-transform: uppercase; letter-spacing: 0.07em; color: #444; font-weight: 700; text-align: left;
  padding: 0 1.5mm 1mm; border-bottom: 0.35mm solid #111;
}
.articles td { padding: 0.75mm 1.5mm; border-bottom: 0.2mm dotted #999; vertical-align: top; font-size: 9pt; }
.articles .d { text-align: right; white-space: nowrap; }
.articles .qte { width: 11mm; text-align: center; font-weight: 700; }
.articles .pu { width: 24mm; }
.articles .mt { width: 27mm; font-weight: 600; }
.articles .code { width: 36mm; }
.designation { overflow: hidden; }
.prestation { color: #444; }

/* Reçu de paiement */
.paiement { display: flex; gap: 6mm; align-items: center; padding: 2mm 0; }
.montant-paye { display: flex; flex-direction: column; border: 0.45mm solid #111; border-radius: 2mm; padding: 2.5mm 6mm; min-width: 70mm; }
.montant-paye .somme { font-size: 20pt; font-weight: 800; }
.details { display: grid; grid-template-columns: auto 1fr; gap: 1mm 4mm; margin: 0; font-size: 9pt; }
.details dt { color: #555; }
.details dd { margin: 0; font-weight: 600; }

/* Bas */
.suite { margin-top: auto; text-align: right; font-weight: 700; font-style: italic; padding: 2mm 0; border-top: 0.35mm solid #111; }
.bas { margin-top: auto; display: flex; justify-content: space-between; align-items: flex-end; gap: 6mm; }
.bloc-qr { display: flex; align-items: center; gap: 3mm; min-width: 0; }
.qr { width: 21mm; height: 21mm; image-rendering: pixelated; flex: none; }
.texte-qr { display: flex; flex-direction: column; gap: 0.6mm; font-size: 8.5pt; max-width: 70mm; }
.texte-qr strong { font-size: 9.5pt; }
.moyens { color: #444; }
.signature { flex: 1; max-width: 85mm; height: 21mm; border: 0.3mm solid #777; border-radius: 1.5mm; padding: 1.2mm 2.5mm; display: flex; flex-direction: column; justify-content: space-between; }
.credit { margin: 0; font-size: 8pt; }
.totaux { width: 76mm; border-collapse: collapse; flex: none; }
.totaux td { padding: 0.7mm 2mm; font-size: 9.5pt; }
.totaux .d { text-align: right; white-space: nowrap; }
.totaux .total td { font-weight: 800; font-size: 11pt; border-top: 0.35mm solid #111; padding-top: 1.2mm; }
.totaux .reste td { font-weight: 800; font-size: 12pt; border: 0.45mm solid #111; padding: 1.3mm 2mm; }
.totaux .reste td:first-child { border-right: none; }
.totaux .reste td:last-child { border-left: none; }

.conditions { margin: 0; font-size: 6.8pt; line-height: 1.25; color: #333; white-space: pre-line; border-top: 0.2mm solid #bbb; padding-top: 1.2mm; max-height: 12mm; overflow: hidden; }
.conditions.longues { font-size: 6pt; max-height: 15mm; }
.pied { display: flex; justify-content: space-between; gap: 4mm; font-size: 7.5pt; color: #444; border-top: 0.2mm solid #bbb; padding-top: 1.2mm; }
.pied .merci { font-weight: 700; color: #111; text-align: right; white-space: pre-line; }
</style>
