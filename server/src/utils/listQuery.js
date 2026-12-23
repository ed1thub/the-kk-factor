// Helpers shared by the routes that read IDs, pages and search text.

function isObjectId(value) {
  return typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value)
}

// null when the value is not a positive whole number. A repeated parameter (?page=1&page=2)
// arrives as an array and is refused.
function readPositiveInteger(value, defaultValue) {
  if (value === undefined) return defaultValue
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value)) return null

  const number = Number(value)
  return Number.isSafeInteger(number) ? number : null
}

// Search text is matched as it is written, never as a pattern.
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function buildPagination(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) }
}

module.exports = { isObjectId, readPositiveInteger, escapeRegex, buildPagination }
