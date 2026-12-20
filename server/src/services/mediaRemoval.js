const Media = require('../models/Media')
const storage = require('./blobStorage')
const deletion = require('./mediaDeletion')

function removalError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

// Behind DELETE /api/media/:id (T2.13). Every writer of Article.image and
// Track.audio must use mediaReferences.js, or a file in use could be deleted.
async function removeMedia(mediaId) {
  let prepared

  try {
    prepared = await deletion.prepareMediaDeletion(mediaId)
  } catch (error) {
    if ([400, 404, 409].includes(error.status)) {
      throw error
    }

    throw removalError(
      503,
      'Unable to prepare media deletion',
    )
  }

  // The MongoDB transaction has committed.
  // Storage operations must remain outside the transaction.
  try {
    // deleteBlob returns false when the blob is already absent.
    // Either outcome permits metadata cleanup.
    await storage.deleteBlob(prepared.blobName)
  } catch {
    // Preserve metadata and deleting state for a safe retry.
    throw removalError(
      503,
      'Unable to remove media file',
    )
  }

  try {
    const result = await Media.deleteOne({
      _id: prepared.id,
      blobName: prepared.blobName,
      deletionState: 'deleting',
    })

    if (result.deletedCount === 0) {
      // Another removal request may have completed cleanup.
      const existing = await Media.exists({
        _id: prepared.id,
      })

      if (existing) {
        throw removalError(
          503,
          'Unable to remove media metadata',
        )
      }
    }
  } catch {
    // If cleanup fails, retrying the operation can remove
    // the remaining metadata without recreating the blob.
    throw removalError(
      503,
      'Unable to remove media metadata',
    )
  }
}

module.exports = {
  removeMedia,
}
