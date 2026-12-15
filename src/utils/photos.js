/**
 * =============================================================================
 * PHOTOS : compression dans le navigateur avant l'envoi (cahier §5.5)
 * =============================================================================
 * Une photo de téléphone pèse souvent 3 à 8 Mo. On la réduit à 1600 px au plus
 * grand côté, en JPEG qualité 0,8 (≈ 200 à 400 Ko), ce qui suffit pour un
 * constat et reste rapide sur un réseau mobile.
 * Le serveur enregistre la date et l'auteur de chaque photo (horodatage).
 * =============================================================================
 */
const COTE_MAX = 1600
const QUALITE = 0.8

/**
 * Renvoie un fichier JPEG compressé (ou le fichier d'origine si c'est impossible).
 * coteMax : plus grand côté en pixels (512 suffit pour une photo de profil).
 */
export async function compresserPhoto(fichier, coteMax = COTE_MAX) {
  if (!fichier.type.startsWith('image/')) throw new Error('Choisissez une image (photo).')
  let image
  try {
    image = await createImageBitmap(fichier, { imageOrientation: 'from-image' })
  } catch {
    // Format que le navigateur ne sait pas lire (ex. HEIC) : envoi tel quel, le serveur tranchera
    return fichier
  }
  const ratio = Math.min(1, coteMax / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * ratio)
  canvas.height = Math.round(image.height * ratio)
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close?.()
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', QUALITE))
  if (!blob) return fichier
  const nom = (fichier.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg'
  return new File([blob], nom, { type: 'image/jpeg', lastModified: Date.now() })
}
