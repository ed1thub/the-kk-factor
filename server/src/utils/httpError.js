// An error that errorMiddleware answers with this status and message.
function httpError(status, message) {
  return Object.assign(new Error(message), { status })
}

module.exports = httpError
