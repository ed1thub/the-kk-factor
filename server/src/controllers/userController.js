const User = require('../models/User')
const accounts = require('../services/userAccounts')
const { buildPagination, escapeRegex } = require('../utils/listQuery')

const ROLES = User.schema.path('role').enumValues

// Admin user and role management (T2.28, US-16). Only these fields ever leave the API.
function toUserResponse(user) {
  const { _id, name, email, role } = user
  const suspended = User.isSuspended(user)
  return {
    id: String(_id), name, email, role, suspended, suspendedUntil: (suspended && user.suspendedUntil) || null,
  }
}

// GET /api/admin/users?role=&search=&page=&limit=
async function listUsers(req, res) {
  const { role, search, page, limit } = res.locals.userQuery
  const pattern = search && { $regex: escapeRegex(search), $options: 'i' }
  const found = search ? { $or: [{ name: pattern }, { email: pattern }] } : {}

  const [users, ...numbers] = await Promise.all([
    User.find({ ...(role && { role }), ...found })
      .select('name email role suspendedAt suspendedUntil')
      .collation({ locale: 'en' }) // "ben" before "Cleo", whatever the capitals
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    // One number for each role tab, with the same search (T3.29).
    ...ROLES.map((name) => User.countDocuments({ role: name, ...found })),
  ])
  const counts = Object.fromEntries(ROLES.map((name, index) => [name, numbers[index]]))
  const total = role ? counts[role] : numbers.reduce((sum, number) => sum + number, 0)

  res.set('Cache-Control', 'no-store')
  return res.json({ users: users.map(toUserResponse), counts, pagination: buildPagination(page, limit, total) })
}

// PATCH /api/admin/users/:id { role }
async function updateUserRole(req, res) {
  const user = await accounts.changeRole(req.user._id, req.params.id, req.body.role)
  res.set('Cache-Control', 'no-store')
  return res.json(toUserResponse(user))
}

// PUT /api/admin/users/:id/suspension { days }
async function suspendUser(req, res) {
  const user = await accounts.suspendUser(req.user._id, req.params.id, req.body.days)
  res.set('Cache-Control', 'no-store')
  return res.json(toUserResponse(user))
}

// DELETE /api/admin/users/:id/suspension
async function liftSuspension(req, res) {
  const user = await accounts.liftSuspension(req.user._id, req.params.id)
  res.set('Cache-Control', 'no-store')
  return res.json(toUserResponse(user))
}

// DELETE /api/admin/users/:id
async function deleteUser(req, res) {
  await accounts.deleteUser(req.user._id, req.params.id)
  return res.status(204).end()
}

module.exports = { listUsers, updateUserRole, suspendUser, liftSuspension, deleteUser }
