const User = require('../models/User')
const { changeRole } = require('../services/userRoles')
const { buildPagination, escapeRegex } = require('./cmsController')

// Admin user and role management (T2.28, US-16). Only these fields ever leave the API.
function toUserResponse({ _id, name, email, role }) {
  return { id: String(_id), name, email, role }
}

// GET /api/admin/users?search=&page=&limit=
async function listUsers(req, res) {
  const { search, page, limit } = res.locals.userQuery
  const pattern = search && { $regex: escapeRegex(search), $options: 'i' }
  const filter = search ? { $or: [{ name: pattern }, { email: pattern }] } : {}

  const [users, total] = await Promise.all([
    User.find(filter)
      .select('name email role')
      .collation({ locale: 'en' }) // "ben" before "Cleo", whatever the capitals
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ])

  res.set('Cache-Control', 'no-store')
  return res.json({ users: users.map(toUserResponse), pagination: buildPagination(page, limit, total) })
}

// PATCH /api/admin/users/:id { role }
async function updateUserRole(req, res) {
  const user = await changeRole(req.user._id, req.params.id, req.body.role)
  res.set('Cache-Control', 'no-store')
  return res.json(toUserResponse(user))
}

module.exports = { listUsers, updateUserRole }
