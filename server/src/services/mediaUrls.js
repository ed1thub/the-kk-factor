const Media = require('../models/Media')
const storage = require('./blobStorage')
const { activeMediaFilter } = require('./mediaReferences')

const BATCH_SIZE = 5

// Short-lived links for the given image IDs (T2.12), as a Map from ID to URL. An image that is
// missing, being deleted or cannot be signed is left out, so a storage fault never hides the articles.
async function getImageUrls(ids) {
  const urls = new Map()
  const unique = [...new Set(ids.filter(Boolean).map(String))]
  if (!unique.length) return urls

  const images = await Media.find({
    _id: { $in: unique },
    kind: 'image',
    ...activeMediaFilter(),
  })
    .select('_id blobName')
    .lean()

  let signingFailed = false

  // Limit simultaneous storage operations.
  for (let index = 0; index < images.length; index += BATCH_SIZE) {
    await Promise.all(images.slice(index, index + BATCH_SIZE).map(async (image) => {
      try {
        urls.set(String(image._id), await storage.generateReadUrl(image.blobName))
      } catch {
        signingFailed = true
      }
    }))
  }

  if (signingFailed) console.warn('[news] One or more article images unavailable')
  return urls
}

module.exports = { getImageUrls }
