const Media = require('../models/Media')
const storage = require('../services/blobStorage')

// Only return fields needed by the media library and players.
// Never return storage credentials or the internal blob name.
function toMediaResponse(media, url) {
  return {
    id: String(media._id),
    originalName: media.originalName,
    kind: media.kind,
    contentType: media.contentType,
    sizeBytes: media.sizeBytes,
    altText: media.altText,
    uploadedBy: String(media.uploadedBy),
    createdAt: media.createdAt,
    updatedAt: media.updatedAt,
    url,
  }
}

// Best-effort cleanup when an upload cannot be completed.
async function cleanupBlob(blobName) {
  try {
    await storage.deleteBlob(blobName)
  } catch {
    console.warn('[media] Blob cleanup failed:', blobName)
  }
}

// POST /api/media (T2.12).
// Authentication, authorisation, origin checks and file
// validation must complete before this controller runs.
async function createMedia(req, res) {
  const metadata = req.mediaUpload

  const blobName = await storage.uploadBlob(
    req.file.buffer,
    metadata.contentType,
  )

  let url

  try {
    url = await storage.generateReadUrl(blobName)
  } catch (error) {
    await cleanupBlob(blobName)
    throw error
  }

  let media

  try {
    media = await Media.create({
      ...metadata,
      blobName,
      uploadedBy: req.user._id,
    })
  } catch {
    // A database operation can fail after the write succeeds.
    // Check whether metadata exists before deleting the blob.
    try {
      const existing = await Media.exists({ blobName })

      if (!existing) {
        await cleanupBlob(blobName)
      }
    } catch {
      console.warn(
        '[media] Unable to confirm metadata persistence:',
        blobName,
      )
    }

    const error = new Error('Unable to save media metadata')
    error.status = 503
    throw error
  }

  // Prevent caching responses containing temporary SAS URLs.
  res.set('Cache-Control', 'no-store')

  return res.status(201).json(
    toMediaResponse(media, url),
  )
}

module.exports = {
  createMedia,
  toMediaResponse,
}
