/**
 * =============================================================================
 * ESC/POS : langage des imprimantes thermiques de caisse (YDH, Xprinter, Epson…)
 * =============================================================================
 * Transforme un ticket décrit en lignes (voir utils/ticketsPressing.js) en
 * octets prêts pour l'imprimante. L'agent d'impression les envoie tels quels :
 * l'imprimante écrit avec sa propre police, sans image à transmettre
 * (quelques Ko au lieu de plusieurs Mo par le pilote Windows).
 * Repris de l'application de la pharmacie, avec en plus le QR Code.
 *
 * Accents : les imprimantes ne comprennent pas l'UTF-8. Le texte est converti
 * dans la « page de code » choisie pour le poste :
 *   - PC850   (recommandé : la plupart des imprimantes chinoises, dont YDH) ;
 *   - WPC1252 (Windows Latin-1 : certaines Epson / Star) ;
 *   - SANS_ACCENTS (dernier recours : é -> e).
 * =============================================================================
 */

// Moitié haute de la page de code 850 (octets 0x80 à 0xFF)
const PC850 =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ '
const TABLE_850 = new Map([...PC850].map((c, i) => [c, 0x80 + i]))

// Windows-1252 : 0xA0-0xFF = Latin-1 ; quelques signes en 0x80-0x9F
const TABLE_1252 = new Map([
  ['€', 0x80], ['‚', 0x82], ['„', 0x84], ['…', 0x85], ['‘', 0x91], ['’', 0x92], ['“', 0x93], ['”', 0x94],
  ['•', 0x95], ['–', 0x96], ['—', 0x97], ['Œ', 0x8c], ['œ', 0x9c], ['Š', 0x8a], ['š', 0x9a], ['Ÿ', 0x9f],
])

/** Signes typographiques remplacés avant l'encodage (espaces fines des montants, guillemets…). */
const REMPLACEMENTS = {
  '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ', '’': "'", '‘': "'", '“': '"', '”': '"',
  '–': '-', '—': '-', '−': '-', '…': '...', '€': 'EUR', 'œ': 'oe', 'Œ': 'OE', '•': '*', '→': '->', '×': 'x', '·': '-',
}

const sansAccent = (c) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Code ESC t n de chaque page de code. */
const NUMERO_PAGE = { PC850: 2, WPC1252: 16, SANS_ACCENTS: 0 }

export function encoder(texte, pageCode = 'PC850') {
  const octets = []
  for (let c of String(texte ?? '')) {
    if (pageCode === 'WPC1252' && TABLE_1252.has(c)) {
      octets.push(TABLE_1252.get(c))
      continue
    }
    c = REMPLACEMENTS[c] ?? c
    for (const ch of c) {
      const code = ch.codePointAt(0)
      if (code < 0x80) octets.push(code)
      else if (pageCode === 'PC850' && TABLE_850.has(ch)) octets.push(TABLE_850.get(ch))
      else if (pageCode === 'WPC1252' && code >= 0xa0 && code <= 0xff) octets.push(code)
      else {
        const simple = sansAccent(ch)
        octets.push(...[...simple].map((x) => (x.codePointAt(0) < 0x80 ? x.codePointAt(0) : 0x3f)))
      }
    }
  }
  return octets
}

const ESC = 0x1b
const GS = 0x1d
const FS = 0x1c

/** QR Code dessiné par l'imprimante (modèle 2, correction M). taille : 1 à 16 points par module. */
function qr(contenu, taille = 6) {
  const donnees = encoder(contenu, 'SANS_ACCENTS')
  const n = donnees.length + 3
  return [
    GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00, // modèle 2
    GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, Math.max(1, Math.min(16, taille)), // taille des modules
    GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31, // correction d'erreur M
    GS, 0x28, 0x6b, n & 0xff, (n >> 8) & 0xff, 0x31, 0x50, 0x30, ...donnees, // mémorisation
    GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30, // impression
    0x0a,
  ]
}

/**
 * Lignes du ticket -> octets ESC/POS.
 * Chaque ligne : { texte, align: 'g'|'c'|'d', gras, grand } ou { vide: true }
 * ou { qr: 'https://…', taille } (QR centré) ou { coupe: true } (coupe au milieu du ticket).
 */
export function versEscPos(lignes, { pageCode = 'PC850', couper = true, lignesAvantCoupe = 4 } = {}) {
  const avance = Math.max(0, Math.min(15, Number(lignesAvantCoupe) || 0))
  const o = [
    ESC, 0x40, // initialisation
    FS, 0x2e, // sortie du mode chinois (imprimantes chinoises)
    ESC, 0x74, NUMERO_PAGE[pageCode] ?? 2, // page de code
  ]
  for (const l of lignes) {
    if (l.vide) {
      o.push(0x0a)
      continue
    }
    if (l.qr) {
      o.push(ESC, 0x61, 1, ...qr(l.qr, l.taille), ESC, 0x61, 0)
      continue
    }
    if (l.coupe) {
      o.push(ESC, 0x61, 0, ESC, 0x64, avance)
      if (couper) o.push(GS, 0x56, 0x42, 0x00)
      continue
    }
    const align = { g: 0, c: 1, d: 2 }[l.align ?? 'g']
    o.push(ESC, 0x61, align)
    if (l.gras) o.push(ESC, 0x45, 1)
    if (l.grand) o.push(GS, 0x21, 0x01) // double hauteur (même largeur : pas de coupure de ligne)
    o.push(...encoder(l.texte, pageCode), 0x0a)
    if (l.grand) o.push(GS, 0x21, 0x00)
    if (l.gras) o.push(ESC, 0x45, 0)
  }
  o.push(ESC, 0x61, 0, ESC, 0x64, avance)
  if (couper) o.push(GS, 0x56, 0x42, 0x00) // avance + coupe partielle
  return new Uint8Array(o)
}

/** Uint8Array -> base64 (envoi à l'agent). */
export function enBase64(octets) {
  let binaire = ''
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000))
  return btoa(binaire)
}
