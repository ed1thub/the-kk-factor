const Article = require('../models/Article')
const LiveUpdate = require('../models/LiveUpdate')
const Playlist = require('../models/Playlist')
const RefreshSession = require('../models/RefreshSession')
const User = require('../models/User')
const UserChange = require('../models/UserChange')
const httpError = require('../utils/httpError')
const { TRANSACTION_OPTIONS } = require('./mediaReferences')

const DAY_MS = 24 * 60 * 60 * 1000

// Runs one change to an account and records it (T2.28, US-16), all or nothing.
// The route has already checked that the caller is an Admin.
async function changeAccount(adminId, userId, change) {
  return User.db.transaction(async (session) => {
    // Checked again here, because another Admin may have just changed the caller's account.
    if (!(await User.exists({ _id: adminId, role: 'admin', ...User.activeFilter() }).session(session))) {
      throw httpError(403, 'Insufficient role permissions')
    }

    const user = await User.findById(userId).session(session)
    if (!user) throw httpError(404, 'Not found')

    const record = (details) => UserChange.create(
      [{ changedBy: adminId, user: user._id, at: new Date(), ...details }],
      { session },
    )
    return change(user, session, record)
  }, TRANSACTION_OPTIONS)
}

// Called before an Admin loses access. Writing to every other active Admin makes two such changes
// at the same moment conflict, so MongoDB runs them one after the other. A plain count would let
// both pass and leave no Admin.
async function keepOneAdmin(user, session) {
  if (user.role !== 'admin') return
  const others = await User.updateMany(
    { role: 'admin', _id: { $ne: user._id }, ...User.activeFilter() },
    { $inc: { adminVersion: 1 } },
    { session, timestamps: false },
  )
  if (!others.matchedCount) throw httpError(409, 'There must be at least one Admin')
}

function changeRole(adminId, userId, role) {
  return changeAccount(adminId, userId, async (user, session, record) => {
    if (user.role === role) return user
    await keepOneAdmin(user, session)
    await record({ action: 'role', from: user.role, to: role })
    user.role = role
    return user.save({ session })
  })
}

// days: from now, or null for no end date. Also changes the length of a current suspension.
function suspendUser(adminId, userId, days) {
  return changeAccount(adminId, userId, async (user, session, record) => {
    await keepOneAdmin(user, session)
    const now = new Date()
    user.suspendedAt = now
    user.suspendedUntil = days === null ? null : new Date(now.getTime() + days * DAY_MS)
    await record({ action: 'suspend', until: user.suspendedUntil })
    await RefreshSession.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: now } }, { session })
    return user.save({ session })
  })
}

function liftSuspension(adminId, userId) {
  return changeAccount(adminId, userId, async (user, session, record) => {
    if (!User.isSuspended(user)) return user
    await record({ action: 'unsuspend' })
    user.suspendedAt = null
    user.suspendedUntil = null
    return user.save({ session })
  })
}

// Removes the account, its sessions and its playlists for good. Articles and live updates stay
// online, so their byline keeps the name. Uploads, tracks and stations stay too.
function deleteUser(adminId, userId) {
  return changeAccount(adminId, userId, async (user, session, record) => {
    await keepOneAdmin(user, session)
    await record({ action: 'delete', from: user.role })
    await Article.updateMany({ author: user._id }, { $set: { authorName: user.name } }, { session, timestamps: false })
    await LiveUpdate.updateMany({ author: user._id }, { $set: { authorName: user.name } }, { session })
    await RefreshSession.deleteMany({ userId: user._id }, { session })
    await Playlist.deleteMany({ owner: user._id }, { session })
    await user.deleteOne({ session })
  })
}

module.exports = { changeRole, suspendUser, liftSuspension, deleteUser }
