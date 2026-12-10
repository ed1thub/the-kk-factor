const mongoose = require('mongoose')
const Media = require('../models/Media')

const TRANSACTION_OPTIONS = {
  readPreference: 'primary',
  readConcern: {
    level: 'snapshot',
  },
  writeConcern: {
    w: 'majority',
  },
}

function referenceError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

// Existing records created before the lifecycle field
// was introduced are treated as active.
function activeMediaFilter() {
  return {
    $or: [
      { deletionState: 'active' },
      { deletionState: { $exists: false } },
    ],
  }
}

// Acquire the shared Media write guard inside a transaction.
async function acquireMediaReference(
  mediaId,
  kind,
  session,
) {
  if (!session || !session.inTransaction()) {
    throw new Error('Active media transaction required')
  }

  if (
    !mongoose.isObjectIdOrHexString(mediaId) ||
    !Media.MEDIA_KINDS.includes(kind)
  ) {
    throw referenceError(
      400,
      'Invalid media reference',
    )
  }

  const result = await Media.updateOne(
    {
      _id: mediaId,
      kind,
      ...activeMediaFilter(),
    },
    {
      $inc: {
        referenceVersion: 1,
      },
    },
    {
      session,
      timestamps: false,
    },
  )

  if (result.matchedCount !== 1) {
    throw referenceError(
      400,
      'Invalid or unavailable media reference',
    )
  }
}

// The callback must contain database operations only.
// All operations must use the provided transaction session.
async function withMediaReference(
  mediaId,
  kind,
  operation,
) {
  return Media.db.transaction(
    async (session) => {
      await acquireMediaReference(
        mediaId,
        kind,
        session,
      )

      return operation(session)
    },
    TRANSACTION_OPTIONS,
  )
}

module.exports = {
  activeMediaFilter,
  acquireMediaReference,
  withMediaReference,
  TRANSACTION_OPTIONS,
}
