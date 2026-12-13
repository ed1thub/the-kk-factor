const mongoose = require('mongoose')
const env = require('../config/env')

// Featured radio station (T2.01). Fields follow docs/architecture/data-model.md, Section 3.7,
// with the fields the T1.16 radio spike recommended: favicon, codec, hls and lastCheckOk.
// Stored stations are the Admin's featured list (decision Q7) and the curated fallback
// when Radio Browser is down (risk R1). Directory search results are not stored.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The site is HTTPS, so it never requests an http stream (FR-03, no mixed content).
function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

const stationSchema = new mongoose.Schema(
  {
    // The station's stationuuid in the Radio Browser API.
    radioBrowserUuid: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: UUID_PATTERN,
    },

    name: { type: String, required: true, trim: true, maxlength: 200 },

    // Resolved stream address, always https. See streamUpgraded. Null when Radio Browser lists
    // an http address that cannot be rewritten (an IP address host or a non-standard port):
    // the station then plays only through the HTTPS stream proxy (T2.03).
    streamUrl: {
      type: String,
      default: null,
      validate: { validator: (value) => value === null || isHttpsUrl(value), message: 'streamUrl must be an https address' },
    },

    // True when Radio Browser listed the stream as http and it was rewritten to https.
    // If that address does not play, the player falls back to the HTTPS stream proxy (T2.03).
    streamUpgraded: { type: Boolean, default: false },

    homepage: { type: String, default: null },
    favicon: { type: String, default: null },
    countryCode: { type: String, default: null, uppercase: true, match: /^[A-Z]{2}$/ },
    tags: { type: [String], default: [] },
    codec: { type: String, default: null },
    bitrate: { type: Number, default: null, min: 0 },
    hls: { type: Boolean, default: false },
    lastCheckOk: { type: Boolean, default: true },

    // Position in the featured list (lowest first).
    featuredOrder: { type: Number, default: 0, min: 0 },

    // The Admin who added the station.
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: true,
  },
)

stationSchema.index({ featuredOrder: 1, name: 1 })

// Address of the HTTPS stream proxy for a station. Relative by default; on Azure the setting
// STREAM_PROXY_ORIGIN points it at the API's own address, because Static Web Apps ends every
// /api request after 45 seconds (docs/staging.md).
function proxyStreamUrl(uuid) {
  return `${env.streamProxyOrigin}/api/radio/stream/${uuid}`
}

// Shape returned by the API (Station schema in server/docs/openapi.yaml). Works on mapped
// directory stations, full documents and lean query results. addedBy is never returned.
function toStationResponse(station) {
  const streamUrl = station.streamUrl ?? null
  const streamUpgraded = Boolean(station.streamUpgraded)
  const response = {
    id: station.radioBrowserUuid,
    name: station.name,
    streamUrl,
    streamUpgraded,
    // Any station listed with an http address can fall back to the proxy (T2.03).
    proxyStreamUrl: streamUpgraded || !streamUrl ? proxyStreamUrl(station.radioBrowserUuid) : null,
    homepage: station.homepage ?? null,
    favicon: station.favicon ?? null,
    countryCode: station.countryCode ?? null,
    tags: Array.isArray(station.tags) ? [...station.tags] : [],
    codec: station.codec ?? null,
    bitrate: station.bitrate ?? null,
    hls: Boolean(station.hls),
    lastCheckOk: Boolean(station.lastCheckOk),
  }
  if (station.featuredOrder !== undefined) {
    response.featuredOrder = station.featuredOrder
  }
  return response
}

module.exports = mongoose.model('Station', stationSchema)
module.exports.UUID_PATTERN = UUID_PATTERN
module.exports.toStationResponse = toStationResponse
