const mongoose = require('mongoose')

// Record of every account change made in the CMS (T2.28, US-16): who changed whose account, what
// changed, and when. Records are only ever added. See docs/architecture/data-model.md.
const role = { type: String, enum: ['admin', 'editor', 'reader'] }
const user = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }

const userChangeSchema = new mongoose.Schema(
  {
    changedBy: user,
    user,
    action: { type: String, enum: ['role', 'suspend', 'unsuspend', 'delete'], required: true },
    from: role, // the role before a role change or a deletion
    to: role, // the new role
    until: Date, // end of a suspension; null means no end date
    at: { type: Date, required: true },
  },
  { versionKey: false },
)

module.exports = mongoose.model('UserChange', userChangeSchema)
