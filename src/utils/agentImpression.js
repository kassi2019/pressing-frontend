/**
 * =============================================================================
 * DIALOGUE AVEC L'AGENT D'IMPRESSION (programme installé sur le PC du comptoir)
 * =============================================================================
 * L'application est en ligne : elle ne voit pas l'imprimante branchée sur le PC.
 * La page parle donc à l'agent, sur le PC lui-même (http://127.0.0.1:17346),
 * qui transmet le ticket ESC/POS à l'imprimante (USB, réseau, Bluetooth, série).
 * Même principe que l'application de la pharmacie (port 17345) : les deux
 * agents peuvent tourner sur le même PC.
 * Source et installateur : dossier agent-impression à la racine du projet.
 *
 * Chrome / Edge peuvent demander UNE fois « Autoriser ce site à accéder aux
 * appareils de votre réseau local / aux applications de cet appareil » :
 * répondre « Autoriser ».
 * =============================================================================
 */
import { enBase64 } from './escpos.js'

export const ADRESSE_AGENT = 'http://127.0.0.1:17346'
export const LIEN_INSTALLATEUR = '/agent-impression/Installer-Agent-Impression-Pressing.exe'

export const AGENT_ABSENT =
  "Agent d'impression non détecté sur ce poste : installez-le (Paramètres > Imprimante de ce poste) ou vérifiez qu'il est démarré (icône près de l'horloge)."

async function appel(chemin, { methode = 'GET', corps, delai = 5000 } = {}) {
  const controle = new AbortController()
  const minuterie = setTimeout(() => controle.abort(), delai)
  let reponse
  try {
    reponse = await fetch(ADRESSE_AGENT + chemin, {
      method: methode,
      headers: corps ? { 'Content-Type': 'application/json' } : undefined,
      body: corps ? JSON.stringify(corps) : undefined,
      signal: controle.signal,
      cache: 'no-store',
      targetAddressSpace: 'loopback', // Chrome : accès au programme local
    })
  } catch {
    throw new Error(AGENT_ABSENT)
  } finally {
    clearTimeout(minuterie)
  }
  const donnees = await reponse.json().catch(() => ({}))
  if (!reponse.ok) throw new Error(donnees.message || `Agent d'impression : erreur ${reponse.status}.`)
  return donnees
}

/** État de l'agent ({ version, poste, configuration }) ou null s'il ne répond pas. */
export async function etatAgent() {
  try {
    return await appel('/etat', { delai: 2500 })
  } catch {
    return null
  }
}

/** Imprimantes Windows et ports COM du poste. */
export const listerPeripheriques = () => appel('/imprimantes', { delai: 15000 })

/** Enregistre la configuration de l'imprimante de CE poste (gardée par l'agent). */
export const configurerAgent = (configuration) => appel('/configuration', { methode: 'POST', corps: configuration })

/**
 * Envoie des octets ESC/POS à l'imprimante.
 * « configuration » : essai d'un réglage pas encore enregistré (ticket de test).
 */
export const imprimerOctets = (octets, configuration) =>
  appel('/imprimer', { methode: 'POST', corps: { donnees: enBase64(octets), configuration }, delai: 45000 })

/** Vrai si la configuration GARDÉE par l'agent désigne une imprimante. */
export function imprimanteEnregistree(c) {
  if (!c) return false
  if (c.mode === 'reseau') return !!c.adresseIp
  if (c.mode === 'serie') return !!c.portCom
  return !!c.imprimante
}

export const IMPRIMANTE_NON_ENREGISTREE =
  "L'imprimante de ce poste n'est pas enregistrée : Paramètres > Imprimante de ce poste, choisissez l'imprimante puis cliquez « Enregistrer pour ce poste »."
