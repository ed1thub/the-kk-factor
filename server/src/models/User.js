const mongoose = require('mongoose')
const bcrypt = require('bcrypt')

const SALT_ROUNDS = 12

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    role: {
      type: String,
      enum: ['admin', 'editor', 'reader'],
      default: 'reader',
      required: true,
    },

    // A suspended account cannot log in (T2.28). No end date means until an Admin lifts it.
    suspendedAt: {
      type: Date,
      default: null,
    },

    suspendedUntil: {
      type: Date,
      default: null,
    },

    // Changed whenever another Admin loses access, so that two such changes cannot run at once
    // (services/userAccounts.js, T2.28). Never returned.
    adminVersion: {
      type: Number,
      select: false,
    },
  },
  {
    timestamps: true,
  },
)

// Hash a password before storing it in MongoDB.
userSchema.statics.hashPassword = async function (password) {
  if (
    typeof password !== 'string' ||
    Array.from(password).length < 8 ||
    Buffer.byteLength(password, 'utf8') > 72
  ) {
    throw new Error('Invalid password length')
  }

  return bcrypt.hash(password, SALT_ROUNDS)
}

// Compare a login password with the stored bcrypt hash.
userSchema.methods.comparePassword = async function (password) {
  return bcrypt.compare(password, this.passwordHash)
}

// A suspension with an end date stops by itself; nothing has to clear it.
userSchema.statics.isSuspended = function ({ suspendedAt, suspendedUntil }) {
  return Boolean(suspendedAt) && (!suspendedUntil || suspendedUntil > new Date())
}

// The same rule as a filter: accounts that are not suspended now.
userSchema.statics.activeFilter = function () {
  return { $or: [{ suspendedAt: null }, { suspendedUntil: { $ne: null, $lte: new Date() } }] }
}

// Return only the public user information defined in OpenAPI.
userSchema.methods.toPublicJSON = function () {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
  }
}

module.exports = mongoose.model('User', userSchema)
module.exports.SALT_ROUNDS = SALT_ROUNDS
