const mongoose = require('mongoose')

// News category (T1.13). Fields and indexes follow docs/architecture/data-model.md, Section 3.4.
// The six categories agreed with the client (Q2) are created by the seed script (T1.14).
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    // Used in URLs and in GET /api/articles?category=<slug>.
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: SLUG_PATTERN,
    },

    // Position in the site navigation (lowest first).
    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
)

// Shape returned by the API (Category schema in server/docs/openapi.yaml).
// Works on full documents and on lean query results.
function toCategoryResponse(category) {
  return {
    id: String(category._id),
    name: category.name,
    slug: category.slug,
  }
}

module.exports = mongoose.model('Category', categorySchema)
module.exports.SLUG_PATTERN = SLUG_PATTERN
module.exports.toCategoryResponse = toCategoryResponse
