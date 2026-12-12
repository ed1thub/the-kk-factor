const { HISTORY_LIMIT } = require('../models/Article')

// Build a server-controlled editorial history entry.
function buildHistoryEntry(
  userId,
  action,
  fields = [],
  now = new Date(),
) {
  return {
    user: userId,
    action,
    at: now,
    fields: [...new Set(fields)],
  }
}

// Append history in the same atomic update as the article change.
function withArticleHistory(update, historyEntry) {
  return {
    ...update,
    $set: {
      ...update.$set,
      lastEditedBy: historyEntry.user,
    },
    $push: {
      ...update.$push,
      editHistory: {
        $each: [historyEntry],
        $slice: -HISTORY_LIMIT,
      },
    },
  }
}

module.exports = {
  buildHistoryEntry,
  withArticleHistory,
}
