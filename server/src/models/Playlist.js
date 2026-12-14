const mongoose = require('mongoose')
const schema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  tracks: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Track' }],
    default: [],
    validate: values => values.length <= 100,
  },
}, { timestamps: true })
module.exports = mongoose.model('Playlist', schema)
