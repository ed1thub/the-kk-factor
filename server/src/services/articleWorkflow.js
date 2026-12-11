function buildPublishTransition(now = new Date()) {
  return {
    filter: {
      status: 'draft',
    },
    update: {
      $set: {
        status: 'published',
        publishedAt: now,
        scheduledFor: null,
      },
    },
  }
}

function buildUnpublishTransition() {
  return {
    filter: {
      status: 'published',
    },
    update: {
      $set: {
        status: 'unpublished',
        scheduledFor: null,
      },
    },
  }
}

module.exports = {
  buildPublishTransition,
  buildUnpublishTransition,
}
