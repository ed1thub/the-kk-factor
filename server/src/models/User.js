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

    // Changed whenever another Admin is demoted, so that two demotions cannot run at once
    // (services/userRoles.js, T2.28). Never returned.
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
