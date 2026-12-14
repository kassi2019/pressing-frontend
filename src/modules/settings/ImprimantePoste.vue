<!--
  =============================================================================
  IMPRIMANTE DE CE POSTE (Paramètres > Imprimante de ce poste)
  =============================================================================
  Même fonctionnement que l'application de la pharmacie : l'imprimante de tickets
  est réglée dans l'AGENT D'IMPRESSION installé sur le PC (utils/agentImpression.js).
  Branchements : imprimante Windows (USB…), réseau (Ethernet / Wi-Fi, port 9100),
  port COM (Bluetooth appairé, série). Ticket de test avant d'enregistrer.
  Le réglage est propre à CE PC : chaque poste de comptoir a le sien.
  Le contenu du ticket (en-tête, pied) reste dans « Mon pressing ».
  =============================================================================
-->
<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useStore } from 'vuex'
import Icone from '@/components/Icone.vue'
import {
  configurerAgent, etatAgent, imprimanteEnregistree, imprimerOctets, LIEN_INSTALLATEUR, listerPeripheriques,
} from '@/utils/agentImpression'
import { versEscPos } from '@/utils/escpos'
import { CLE_COLONNES_80, colonnes80Poste, colonnesPapier, lignesTicketTest, versHtml } from '@/utils/ticketsPressing'

const store = useStore()
const erreur = (e) => store.dispatch('notifications/erreur', e?.message ?? String(e))

const BRANCHEMENTS = [
  { id: 'windows', titre: 'USB (imprimante Windows)', aide: 'Câble USB avec pilote installé (ex. POS-80C), ou toute imprimante visible dans Windows' },
  { id: 'reseau', titre: 'Réseau (Ethernet / Wi-Fi)', aide: 'Imprimante branchée sur la box ou le switch, avec une adresse IP' },
  { id: 'serie', titre: 'Bluetooth / port série', aide: 'Bluetooth appairé dans Windows, câble série RS-232 ou USB-série (port COM)' },
]
const VITESSES = [9600, 19200, 38400, 57600, 115200]
const PAGES_CODE = [
  { id: 'PC850', libelle: 'PC850 (recommandé, YDH / Xprinter)' },
  { id: 'WPC1252', libelle: 'Windows 1252 (Epson, Star…)' },
  { id: 'SANS_ACCENTS', libelle: 'Sans accents' },
]
const CHAMPS_POSTE = ['mode', 'imprimante', 'adresseIp', 'portReseau', 'portCom', 'vitesse', 'largeur', 'pageCode', 'couper', 'lignesAvantCoupe']

const agent = ref(null)
const verification = ref(true)
const cfg = reactive({})
const peripheriques = reactive({ windows: [], ports: [] })
const chargementListes = ref(false)
const enregistrement = ref(false)
const test = ref(false)

// Format papier : largeur (enregistrée dans l'agent) + caractères par ligne en 80 mm (enregistrés sur ce poste)
const colonnes80 = ref(colonnes80Poste())
const colonnes80Enregistre = ref(colonnes80.value)
const formatPapier = computed({
  get: () => (Number(cfg.largeur) === 58 ? '58' : `80-${colonnes80.value}`),
  set: (v) => {
    if (v === '58') cfg.largeur = 58
    else {
      cfg.largeur = 80
      colonnes80.value = Number(v.split('-')[1])
    }
  },
})
const modifie = computed(
  () => !!agent.value && (CHAMPS_POSTE.some((c) => cfg[c] !== agent.value.configuration[c]) || colonnes80.value !== colonnes80Enregistre.value),
)
const colonnes = computed(() => colonnesPapier(cfg.largeur ?? 80, colonnes80.value))
const apercu = computed(() => versHtml(lignesTicketTest(colonnes.value, agent.value?.poste)))

async function verifier() {
  verification.value = true
  agent.value = await etatAgent()
  verification.value = false
  if (agent.value) {
    Object.assign(cfg, agent.value.configuration)
    chargerListes()
  }
}
onMounted(verifier)

async function chargerListes() {
  chargementListes.value = true
  try {
    const l = await listerPeripheriques()
    peripheriques.windows = l.windows
    peripheriques.ports = l.ports
    // Première configuration : imprimante de tickets probable présélectionnée
    if (cfg.mode === 'windows' && !cfg.imprimante) {
      cfg.imprimante = l.windows.find((n) => /pos|ydh|xp-|thermal|receipt|80/i.test(n)) ?? ''
    }
  } catch (e) {
    erreur(e)
  } finally {
    chargementListes.value = false
  }
}

const reglage = () => Object.fromEntries(CHAMPS_POSTE.map((c) => [c, cfg[c]]))

async function imprimerTest() {
  test.value = true
  try {
    const octets = versEscPos(lignesTicketTest(colonnes.value, agent.value.poste), cfg)
    await imprimerOctets(octets, reglage())
    store.dispatch('notifications/succes', modifie.value ? 'Ticket de test envoyé. Si tout est correct, enregistrez les réglages.' : 'Ticket de test envoyé.')
  } catch (e) {
    erreur(e)
  } finally {
    test.value = false
  }
}

async function enregistrer() {
  enregistrement.value = true
  try {
    const c = await configurerAgent(reglage())
    agent.value = { ...agent.value, configuration: c }
    Object.assign(cfg, c)
    localStorage.setItem(CLE_COLONNES_80, String(colonnes80.value))
    colonnes80Enregistre.value = colonnes80.value
    store.dispatch('notifications/succes', `Imprimante enregistrée pour le poste ${agent.value.poste}.`)
  } catch (e) {
    erreur(e)
  } finally {
    enregistrement.value = false
  }
}
</script>

<template>
  <div class="page-entete">
    <div>
      <h1>Imprimante de ce poste</h1>
      <p>Imprimante thermique de tickets (80 ou 58 mm) reliée à <strong>cet ordinateur</strong> : USB, réseau, Bluetooth ou port série.</p>
    </div>
    <span v-if="!verification" class="badge" :class="agent ? 'vert' : 'rouge'">
      {{ agent ? `Agent connecté — poste ${agent.poste}` : 'Agent non détecté' }}
    </span>
  </div>

  <p v-if="verification" class="carte vide">Recherche de l'agent d'impression sur ce poste…</p>

  <!-- Agent absent : installation -->
  <section v-else-if="!agent" class="carte">
    <h2>Installer l'agent d'impression sur ce PC</h2>
    <p>
      L'application est en ligne : pour imprimer directement sur l'imprimante branchée à ce PC (rapide, sans fenêtre
      d'impression), un petit programme doit y être installé. C'est le même principe que l'application de la pharmacie.
    </p>
    <ol>
      <li>Téléchargez puis lancez l'installateur (Windows 10 / 11, aucun droit administrateur demandé).</li>
      <li>Une <strong>icône d'imprimante bleu marine</strong> apparaît près de l'horloge : l'agent démarre ensuite tout seul avec Windows.</li>
      <li>
        Revenez ici et cliquez « Vérifier à nouveau ». Si le navigateur demande l'accès
        <em>aux applications de cet appareil</em> ou <em>au réseau local</em>, répondez <strong>Autoriser</strong>.
      </li>
    </ol>
    <div class="actions">
      <a class="btn" :href="LIEN_INSTALLATEUR" download><Icone nom="telecharger" /> Télécharger l'agent d'impression</a>
      <button type="button" class="btn secondaire" @click="verifier">Vérifier à nouveau</button>
    </div>
    <p class="doux">Sans agent (tablette, autre poste…), les tickets s'impriment par la fenêtre d'impression du navigateur.</p>
  </section>

  <!-- Agent présent : réglage de l'imprimante de ce poste -->
  <div v-else class="colonnes">
    <form @submit.prevent="enregistrer">
      <section class="carte">
        <h2>Branchement de l'imprimante</h2>
        <div class="choix">
          <label v-for="b in BRANCHEMENTS" :key="b.id" class="carte-choix" :class="{ actif: cfg.mode === b.id }">
            <input v-model="cfg.mode" type="radio" name="mode" :value="b.id" />
            <strong>{{ b.titre }}</strong>
            <small>{{ b.aide }}</small>
          </label>
        </div>

        <!-- Imprimante Windows -->
        <template v-if="cfg.mode === 'windows'">
          <div class="champ">
            <label>Imprimante *</label>
            <div class="ligne">
              <select v-model="cfg.imprimante" required>
                <option value="" disabled>— Choisir l'imprimante de tickets —</option>
                <option v-for="n in peripheriques.windows" :key="n" :value="n">{{ n }}</option>
              </select>
              <button type="button" class="btn secondaire" :disabled="chargementListes" @click="chargerListes">
                {{ chargementListes ? 'Recherche…' : 'Actualiser' }}
              </button>
            </div>
            <p class="aide">
              USB : installez d'abord le <strong>pilote</strong> de l'imprimante (YDH : souvent « POS-80C » ou « POS-80 Series ») ;
              elle apparaît alors dans cette liste. Le ticket est envoyé en texte (ESC/POS), sans passer par le dessin du pilote.
            </p>
          </div>
        </template>

        <!-- Réseau -->
        <template v-else-if="cfg.mode === 'reseau'">
          <div class="grille-2">
            <div class="champ"><label>Adresse IP *</label><input v-model.trim="cfg.adresseIp" placeholder="ex. 192.168.1.100" required pattern="[0-9a-zA-Z.\-]+" /></div>
            <div class="champ"><label>Port</label><input v-model.number="cfg.portReseau" type="number" min="1" max="65535" /></div>
          </div>
          <p class="aide">
            L'adresse IP est imprimée sur la <strong>page d'auto-test</strong> (imprimante éteinte : maintenir le bouton FEED en l'allumant).
            Le poste et l'imprimante doivent être sur le même réseau. Port habituel : 9100.
          </p>
        </template>

        <!-- Port COM : Bluetooth / série -->
        <template v-else>
          <div class="grille-2">
            <div class="champ">
              <label>Port *</label>
              <select v-model="cfg.portCom" required>
                <option value="" disabled>— Choisir le port COM —</option>
                <option v-for="p in peripheriques.ports" :key="p.port" :value="p.port">{{ p.nom }}</option>
              </select>
            </div>
            <div class="champ">
              <label>Vitesse (bauds)</label>
              <select v-model.number="cfg.vitesse"><option v-for="v in VITESSES" :key="v" :value="v">{{ v }}</option></select>
            </div>
          </div>
          <p class="aide">
            <strong>Bluetooth</strong> : appairez l'imprimante dans Windows (Paramètres > Bluetooth > Ajouter un appareil, code 0000 ou 1234).
            Windows crée des ports « Lien série sur Bluetooth » : en cas de doute, essayez-les un par un avec le ticket de test.
            <button type="button" class="lien" :disabled="chargementListes" @click="chargerListes">Actualiser la liste</button>
          </p>
        </template>
      </section>

      <section class="carte">
        <h2>Papier et caractères</h2>
        <div class="grille-2">
          <div class="champ">
            <label>Largeur du papier</label>
            <select v-model="formatPapier">
              <option value="80-48">80 mm / 48 caractères (recommandé)</option>
              <option value="80-42">80 mm / 42 caractères (marge à droite)</option>
              <option value="58">58 mm / 32 caractères</option>
            </select>
          </div>
          <div class="champ">
            <label>Accents (page de code)</label>
            <select v-model="cfg.pageCode"><option v-for="p in PAGES_CODE" :key="p.id" :value="p.id">{{ p.libelle }}</option></select>
          </div>
          <div class="champ">
            <label>Couper le papier</label>
            <select v-model="cfg.couper"><option :value="true">Oui</option><option :value="false">Non</option></select>
          </div>
          <div class="champ">
            <label>Avance avant la coupe (lignes)</label>
            <input v-model.number="cfg.lignesAvantCoupe" type="number" min="0" max="15" />
          </div>
        </div>
        <p class="aide">Accents mal imprimés (é → Ú…) ? Essayez l'autre page de code, puis « Sans accents » en dernier recours.</p>

        <div v-if="!imprimanteEnregistree(agent.configuration)" class="encadre">
          <strong>Aucune imprimante n'est encore enregistrée pour ce poste.</strong>
          Le ticket de test utilise les réglages affichés, mais les tickets des commandes utilisent les réglages
          <strong>enregistrés</strong> : cliquez « Enregistrer pour ce poste ».
        </div>

        <div class="actions fin">
          <span v-if="modifie" class="doux">Réglages non enregistrés</span>
          <button type="button" class="btn secondaire" :disabled="test" @click="imprimerTest">
            <Icone nom="imprimante" /> {{ test ? 'Impression…' : 'Imprimer un ticket de test' }}
          </button>
          <button type="submit" class="btn" :disabled="!modifie || enregistrement">
            {{ enregistrement ? 'Enregistrement…' : 'Enregistrer pour ce poste' }}
          </button>
        </div>
      </section>
    </form>

    <section class="carte">
      <h2>Aperçu ({{ colonnes }} caractères par ligne)</h2>
      <div class="apercu-ticket" :style="{ width: `${colonnes * 0.62 + 2}em` }" v-html="apercu"></div>
      <p class="doux">L'en-tête et le pied du ticket se règlent dans Paramètres > Mon pressing.</p>
    </section>
  </div>
</template>

<style scoped>
.colonnes { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1rem; align-items: start; }
.colonnes .carte + .carte { margin-top: 0; }
form .carte + .carte { margin-top: 1rem; }
@media (max-width: 980px) { .colonnes { grid-template-columns: 1fr; } }
.choix { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.75rem; margin-bottom: 1rem; }
@media (max-width: 720px) { .choix { grid-template-columns: 1fr; } }
.carte-choix {
  display: flex; flex-direction: column; gap: 0.25rem; padding: 0.75rem; margin: 0; cursor: pointer;
  border: 1px solid var(--bordure); border-radius: var(--rayon); font-weight: 400;
}
.carte-choix input { position: absolute; opacity: 0; pointer-events: none; }
.carte-choix small { color: var(--texte-doux); font-size: 0.8rem; }
.carte-choix.actif { border-color: var(--primaire); background: var(--primaire-clair); box-shadow: 0 0 0 1px var(--primaire); }
.ligne { display: flex; gap: 0.5rem; }
.ligne select { flex: 1; }
.aide { font-size: 0.85rem; color: var(--texte-doux); margin: 0 0 1rem; }
.lien { background: none; border: none; padding: 0; color: var(--primaire); font: inherit; text-decoration: underline; cursor: pointer; }
.encadre { background: var(--alerte-clair); color: var(--texte); border-radius: var(--rayon); padding: 0.75rem 1rem; margin-bottom: 1rem; font-size: 0.9rem; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin: 1rem 0; }
.actions.fin { justify-content: flex-end; margin-bottom: 0; }
.apercu-ticket {
  max-width: 100%; overflow-x: auto; background: #fff; color: #000; border: 1px dashed var(--bordure); padding: 0.75rem 1em;
  font: 12px/1.35 Consolas, 'Courier New', monospace;
}
.apercu-ticket :deep(.l) { white-space: pre; }
.apercu-ticket :deep(.a-c) { text-align: center; }
.apercu-ticket :deep(.a-d) { text-align: right; }
.apercu-ticket :deep(.gras) { font-weight: 700; }
.apercu-ticket :deep(.grand) { font-size: 1.35em; }
.apercu-ticket :deep(.qr) { margin: 0.5em 0; color: #666; }
</style>
