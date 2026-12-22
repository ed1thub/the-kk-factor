const RoleChange = require('../models/RoleChange')
const User = require('../models/User')
const { articleError: httpError } = require('./articleService')
const { TRANSACTION_OPTIONS } = require('./mediaReferences')

// Gives a user a role and records the change (T2.28, US-16), all or nothing.
// The route has already checked that the caller is an Admin.
async function changeRole(adminId, userId, role) {
  return User.db.transaction(async (session) => {
    // Checked again here, because another Admin may have just changed the caller's role.
    if (!(await User.exists({ _id: adminId, role: 'admin' }).session(session))) {
      throw httpError(403, 'Insufficient role permissions')
    }

    const user = await User.findById(userId).session(session)
    if (!user) throw httpError(404, 'Not found')
    if (user.role === role) return user

    if (user.role === 'admin') {
      // Writing to every other Admin makes two demotions at the same moment conflict, so MongoDB
      // runs them one after the other. A plain count would let both pass and leave no Admin.
      const others = await User.updateMany(
        { role: 'admin', _id: { $ne: user._id } },
        { $inc: { adminVersion: 1 } },
        { session, timestamps: false },
      )
      if (!others.matchedCount) throw httpError(409, 'There must be at least one Admin')
    }

    await RoleChange.create(
      [{ changedBy: adminId, user: user._id, from: user.role, to: role, at: new Date() }],
      { session },
    )
    user.role = role
    return user.save({ session })
  }, TRANSACTION_OPTIONS)
}

module.exports = { changeRole }
