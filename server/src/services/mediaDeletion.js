const mongoose = require('mongoose')
const Media = require('../models/Media')
const Article = require('../models/Article')

const {
  TRANSACTION_OPTIONS,
} = require('./mediaReferences')

function deletionError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

// Prepare media for deletion using the same transactional
// write guard used by article and track reference creation.
//
// This function does not delete blobs or expose an API endpoint.
async function prepareMediaDeletion(mediaId) {
  if (!mongoose.isObjectIdOrHexString(mediaId)) {
    throw deletionError(400, 'Invalid media ID')
  }

  return Media.db.transaction(
    async (session) => {
      // Acquire a write lock before checking references.
      const media = await Media.findOneAndUpdate(
        { _id: mediaId },
        {
          $inc: {
            referenceVersion: 1,
          },
        },
        {
          session,
          returnDocument: 'after',
          timestamps: false,
        },
      )
        .select('+deletionState')
        .lean()

      if (!media) {
        throw deletionError(404, 'Not found')
      }

      // Protect media referenced by any article,
      // including drafts and unpublished articles.
      const articleReference = await Article.exists({
        image: media._id,
      }).session(session)

      if (articleReference) {
        throw deletionError(
          409,
          'Media is referenced by an article',
        )
      }

      // Check the existing Track collection without requiring
      // Anas's Track model to be merged into this branch yet.
      const trackReference = await Media.db
        .collection('tracks')
        .findOne(
          { audio: media._id },
          {
            session,
            projection: { _id: 1 },
          },
        )

      if (trackReference) {
        throw deletionError(
          409,
          'Media is referenced by a music track',
        )
      }

      // Once committed, the shared reference guard will
      // reject new references to this Media document.
      await Media.updateOne(
        { _id: media._id },
        {
          $set: {
            deletionState: 'deleting',
          },
        },
        { session },
      )

      return {
        id: String(media._id),
        blobName: media.blobName,
      }
    },
    TRANSACTION_OPTIONS,
  )
}

module.exports = {
  prepareMediaDeletion,
}
