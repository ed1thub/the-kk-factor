const mongoose = require('mongoose')

// Record of every role change made in the CMS (T2.28, US-16): who changed whose role, from
// what to what, and when. Records are only ever added. See docs/architecture/data-model.md.
const ROLES = ['admin', 'editor', 'reader']
const role = { type: String, enum: ROLES, required: true }
const user = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }

const roleChangeSchema = new mongoose.Schema(
  {
    changedBy: user,
    user,
    from: role,
    to: role,
    at: { type: Date, required: true },
  },
  { versionKey: false },
)

module.exports = mongoose.model('RoleChange', roleChangeSchema)
