const mongoose = require('mongoose')

// Media metadata for private Azure Blob Storage (T2.12).
// Fields follow docs/architecture/data-model.md, Section 3.6.
// Referenced by Track.audio and Article.image.

const MEDIA_KINDS = ['image', 'audio']

const mediaSchema = new mongoose.Schema(
  {
    blobName: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    originalName: {
      type: String,
      required: true,
      trim: true,
    },

    kind: {
      type: String,
      enum: MEDIA_KINDS,
      required: true,
    },

    contentType: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },

    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: 'File size must be a positive integer',
      },
    },

    altText: {
      type: String,
      trim: true,
      default: '',
    },

    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
        // Internal lifecycle state for safe media deletion.
    deletionState: {
      type: String,
      enum: ['active', 'deleting'],
      default: 'active',
      select: false,
    },

    // Shared write guard for concurrent reference operations.
    referenceVersion: {
      type: Number,
      default: 0,
      min: 0,
      select: false,
    },
  },
  {
    timestamps: true,
  },
)

module.exports = mongoose.model('Media', mediaSchema)
module.exports.MEDIA_KINDS = MEDIA_KINDS
