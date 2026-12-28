const Media = require('../models/Media')
const storage = require('../services/blobStorage')
const removal = require('../services/mediaRemoval')

const {
  activeMediaFilter,
} = require('../services/mediaReferences')
const { buildPagination, escapeRegex } = require('../utils/listQuery')

// Only return fields needed by the media library and players.
// Do not expose storage credentials or a separate blobName field.
function toMediaResponse(media, url) {
  return {
    id: String(media._id),
    originalName: media.originalName,
    kind: media.kind,
    contentType: media.contentType,
    sizeBytes: media.sizeBytes,
    altText: media.altText,
    deleting: media.deletionState === 'deleting',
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

// Generate a fresh signed URL for a stored media record.
async function buildSignedMediaResponse(media) {
  const url = await storage.generateReadUrl(
    media.blobName,
  )

  return toMediaResponse(media, url)
}

// GET /api/media (T2.12).
async function listMedia(req, res) {
  const {
    kind,
    search,
    page,
    limit,
  } = res.locals.mediaQuery

  // Files whose deletion did not finish are listed too (deleting: true), so that Delete can
  // be pressed again. Hidden, they would stay in storage for good.
  const filter = {}

  if (search) {
    filter.originalName = {
      $regex: escapeRegex(search),
      $options: 'i',
    }
  }

  const [items, ...numbers] = await Promise.all([
    Media.find(kind ? { ...filter, kind: { $eq: kind } } : filter)
      .select('+deletionState')
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    // One number for each kind, with the same search (T3.24).
    ...Media.MEDIA_KINDS.map(name => Media.countDocuments({ ...filter, kind: { $eq: name } })),
  ])

  const counts = Object.fromEntries(Media.MEDIA_KINDS.map((name, index) => [name, numbers[index]]))
  const total = kind ? counts[kind] : numbers.reduce((sum, number) => sum + number, 0)

  // Generate URLs in small batches to limit simultaneous
  // requests to the storage service.
  const media = []
  const batchSize = 5

  for (let index = 0; index < items.length; index += batchSize) {
    const batch = items.slice(index, index + batchSize)

    const responses = await Promise.all(
      batch.map(buildSignedMediaResponse),
    )

    media.push(...responses)
  }

  res.set('Cache-Control', 'no-store')

  return res.json({
    media,
    counts,
    pagination: buildPagination(
      page,
      limit,
      total,
    ),
  })
}

// GET /api/media/:id (T2.12).
async function getMedia(req, res) {
  // Do not return media that is undergoing deletion.
  const media = await Media.findOne({
   _id: { $eq: req.params.id },
   ...activeMediaFilter(),
   }).lean()

  if (!media) {
    return res.status(404).json({
      error: 'Not found',
    })
  }

  const response = await buildSignedMediaResponse(media)

  res.set('Cache-Control', 'no-store')

  return res.json(response)
}

// DELETE /api/media/:id (T2.13).
async function deleteMedia(req, res) {
  res.set('Cache-Control', 'no-store')

  await removal.removeMedia(req.params.id)

  // Same audit trail as article deletion. Never log file names or signed URLs.
  console.info(JSON.stringify({
    event: 'cms.media.deleted',
    userId: String(req.user._id),
    mediaId: req.params.id,
    at: new Date().toISOString(),
  }))

  return res.status(204).end()
}

module.exports = {
  createMedia,
  listMedia,
  getMedia,
  deleteMedia,
  toMediaResponse,
}
