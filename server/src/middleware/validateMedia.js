const path = require('node:path')

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_AUDIO_BYTES = 20 * 1024 * 1024

const ALLOWED_TYPES = {
  'image/jpeg': {
    kind: 'image',
    extensions: ['.jpg', '.jpeg'],
    maxBytes: MAX_IMAGE_BYTES,
  },
  'image/png': {
    kind: 'image',
    extensions: ['.png'],
    maxBytes: MAX_IMAGE_BYTES,
  },
  'image/webp': {
    kind: 'image',
    extensions: ['.webp'],
    maxBytes: MAX_IMAGE_BYTES,
  },
  'audio/mpeg': {
    kind: 'audio',
    extensions: ['.mp3'],
    maxBytes: MAX_AUDIO_BYTES,
  },
}

function validationError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

async function detectFileType(buffer) {
  const { fileTypeFromBuffer } = await import('file-type')

  try {
    return await fileTypeFromBuffer(buffer)
  } catch {
    return undefined
  }
}

function hasControlCharacters(value) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0)

    return code < 32 || code === 127
  })
}

async function validateMediaFile(
  file,
  body = {},
  detect = detectFileType,
) {
  // Require a non-empty uploaded file.
  if (
    !file ||
    !Buffer.isBuffer(file.buffer) ||
    file.buffer.length === 0
  ) {
    throw validationError(400, 'A non-empty file is required')
  }

  const sizeBytes = file.buffer.length

  if (sizeBytes > MAX_AUDIO_BYTES) {
    throw validationError(413, 'File exceeds the maximum upload size')
  }

  // Only these optional metadata fields are accepted.
  const allowedFields = ['kind', 'altText']

  if (Object.keys(body).some((key) => !allowedFields.includes(key))) {
    throw validationError(400, 'Unsupported media metadata field')
  }

  // Validate the original filename for display purposes.
  if (typeof file.originalname !== 'string') {
    throw validationError(400, 'Invalid original filename')
  }

  const originalName = file.originalname.trim()

  if (
    !originalName ||
    originalName.length > 255 ||
    originalName.includes('/') ||
    originalName.includes('\\') ||
    hasControlCharacters(originalName)
  ) {
    throw validationError(400, 'Invalid original filename')
  }

  // Reject unsupported declared MIME types.
  const declaredType = typeof file.mimetype === 'string'
    ? file.mimetype.toLowerCase()
    : ''

  if (!Object.hasOwn(ALLOWED_TYPES, declaredType)) {
    throw validationError(415, 'Unsupported media type')
  }

  // Check the actual binary format rather than trusting the filename.
  const detected = await detect(file.buffer)

  if (
    !detected ||
    !Object.hasOwn(ALLOWED_TYPES, detected.mime)
  ) {
    throw validationError(415, 'Unsupported or invalid file content')
  }

  const contentType = detected.mime
  const policy = ALLOWED_TYPES[contentType]

  if (declaredType !== contentType) {
    throw validationError(415, 'Declared file type does not match its content')
  }

  const extension = path.extname(originalName).toLowerCase()

  if (!policy.extensions.includes(extension)) {
    throw validationError(415, 'File extension does not match its content')
  }

  if (sizeBytes > policy.maxBytes) {
    throw validationError(
      413,
      `${policy.kind === 'image' ? 'Image' : 'Audio'} exceeds the permitted file size`,
    )
  }

  // Derive the media kind from the detected content.
  const kind = policy.kind

  if (body.kind !== undefined && body.kind !== kind) {
    throw validationError(400, 'Media kind does not match the file content')
  }

  // Validate optional alternative text.
  let altText = ''

  if (body.altText !== undefined) {
    if (typeof body.altText !== 'string') {
      throw validationError(400, 'Alternative text must be a string')
    }

    altText = body.altText.trim()

    if (
      altText.length > 500 ||
      hasControlCharacters(altText)
    ) {
      throw validationError(400, 'Invalid alternative text')
    }
  }

  return {
    originalName,
    kind,
    contentType,
    sizeBytes,
    altText,
  }
}

async function validateMedia(req, res, next) {
  try {
    req.mediaUpload = await validateMediaFile(
      req.file,
      req.body || {},
    )

    return next()
  } catch (error) {
    return next(error)
  }
}

module.exports = {
  validateMedia,
  validateMediaFile,
  MAX_IMAGE_BYTES,
  MAX_AUDIO_BYTES,
}
