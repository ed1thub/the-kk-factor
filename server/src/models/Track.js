const mongoose = require('mongoose')
const licence = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  sourceUrl: { type: String, required: true, maxlength: 2048, match: /^https:\/\// },
  attribution: { type: String, default: '', maxlength: 1000 },
}, { _id: false })
const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  artist: { type: String, required: true, trim: true, maxlength: 200 },
  durationSeconds: { type: Number, min: 0, default: null },
  audio: { type: mongoose.Schema.Types.ObjectId, ref: 'Media', required: true },
  licence: { type: licence, required: true },
  referenceVersion: { type: Number, default: 0, select: false },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true })
module.exports = mongoose.model('Track', schema)
