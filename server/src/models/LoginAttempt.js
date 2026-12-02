const mongoose = require('mongoose')

const loginAttemptSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
    },

    failures: {
      type: Number,
      default: 0,
      min: 0,
    },

    blockedUntil: {
      type: Date,
      default: null,
    },

    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  },
)

// Automatically remove expired login attempt records.
loginAttemptSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 },
)

module.exports = mongoose.model(
  'LoginAttempt',
  loginAttemptSchema,
)
