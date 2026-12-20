const multer = require('multer')

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

const upload = multer({
  storage: multer.memoryStorage(),

  // Browsers send file names as UTF-8. The default (latin1) garbles names such as café.png.
  defParamCharset: 'utf8',

  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
    fields: 2,
    parts: 4,
    fieldNameSize: 50,
    fieldSize: 1024,
  },
}).single('file')

function uploadMedia(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return res.status(415).json({
      error: 'Expected multipart/form-data',
    })
  }

  return upload(req, res, (error) => {
    if (!error) {
      return next()
    }

    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: 'File exceeds the maximum upload size of 20 MiB',
        })
      }

      if (error.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          error: 'Only one file using the file field is allowed',
        })
      }

      return res.status(400).json({
        error: 'Upload exceeds the permitted request limits',
      })
    }

    return res.status(400).json({
      error: 'Invalid multipart upload',
    })
  })
}

module.exports = uploadMedia
