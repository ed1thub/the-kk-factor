const { randomUUID } = require('node:crypto')

const {
  BlobServiceClient,
  BlobSASPermissions,
  SASProtocol,
  generateBlobSASQueryParameters,
} = require('@azure/storage-blob')

const { ManagedIdentityCredential } = require('@azure/identity')
const env = require('../config/env')

const DELEGATION_KEY_LIFETIME_MS = 60 * 60 * 1000
const DELEGATION_KEY_REFRESH_MARGIN_MS = 2 * 60 * 1000

let serviceClient
let cachedDelegationKey
let pendingDelegationKey

function storageUnavailable() {
  const error = new Error('Media storage is unavailable')
  error.status = 503
  return error
}

// Initialise storage only when a media operation is requested.
function getServiceClient() {
  if (serviceClient) {
    return serviceClient
  }

  if (env.azureStorageMode === 'azurite' && !env.isProduction) {
    serviceClient = BlobServiceClient.fromConnectionString(
      'UseDevelopmentStorage=true',
    )

    return serviceClient
  }

  if (
    env.azureStorageMode === 'azure' &&
    /^[a-z0-9]{3,24}$/.test(env.azureStorageAccountName)
  ) {
    const accountUrl =
      `https://${env.azureStorageAccountName}.blob.core.windows.net`

    serviceClient = new BlobServiceClient(
      accountUrl,
      new ManagedIdentityCredential(),
    )

    return serviceClient
  }

  throw storageUnavailable()
}

function getContainerClient() {
  return getServiceClient().getContainerClient(
    env.azureStorageContainer,
  )
}

function canReuseDelegationKey(key, startsOn, expiresOn) {
  if (!key) {
    return false
  }

  const keyStart = new Date(key.signedStartsOn).getTime()
  const keyExpiry = new Date(key.signedExpiresOn).getTime()

  return (
    keyStart <= startsOn.getTime() &&
    keyExpiry >=
      expiresOn.getTime() + DELEGATION_KEY_REFRESH_MARGIN_MS
  )
}

// Reuse one delegation key for multiple short-lived SAS URLs.
// Concurrent requests share the same Azure key request.
async function getDelegationKey(client, startsOn, expiresOn) {
  if (
    canReuseDelegationKey(
      cachedDelegationKey,
      startsOn,
      expiresOn,
    )
  ) {
    return cachedDelegationKey
  }

  if (!pendingDelegationKey) {
    const keyExpiresOn = new Date(
      Date.now() + DELEGATION_KEY_LIFETIME_MS,
    )

    pendingDelegationKey = client
      .getUserDelegationKey(startsOn, keyExpiresOn)
      .then((key) => {
        cachedDelegationKey = key
        return key
      })
      .finally(() => {
        pendingDelegationKey = undefined
      })
  }

  const key = await pendingDelegationKey

  // Never issue a SAS URL beyond the key's validity period.
  if (!canReuseDelegationKey(key, startsOn, expiresOn)) {
    throw storageUnavailable()
  }

  return key
}

// Upload a previously validated file.
// The original uploaded filename is never used as the blob identifier.
async function uploadBlob(buffer, contentType) {
  const blobName = randomUUID()

  try {
    const blobClient = getContainerClient()
      .getBlockBlobClient(blobName)

    await blobClient.uploadData(buffer, {
      blobHTTPHeaders: {
        blobContentType: contentType,
      },
      conditions: {
        ifNoneMatch: '*',
      },
    })

    return blobName
  } catch {
    throw storageUnavailable()
  }
}

// Generate temporary read-only access to one stored file.
async function generateReadUrl(blobName) {
  try {
    const client = getServiceClient()

    const blobClient = getContainerClient()
      .getBlockBlobClient(blobName)

    const now = Date.now()

    const startsOn = new Date(now - 5 * 60 * 1000)

    const expiresOn = new Date(
      now + env.mediaSasExpiryMinutes * 60 * 1000,
    )

    const permissions = BlobSASPermissions.parse('r')

    // Local emulator uses its development shared key.
    if (env.azureStorageMode === 'azurite') {
      return await blobClient.generateSasUrl({
        permissions,
        startsOn,
        expiresOn,
        protocol: SASProtocol.HttpsAndHttp,
      })
    }

    // Azure uses managed identity and a user delegation key.
    const delegationKey = await getDelegationKey(
      client,
      startsOn,
      expiresOn,
   )

    const sasToken = generateBlobSASQueryParameters(
      {
        containerName: env.azureStorageContainer,
        blobName,
        permissions,
        startsOn,
        expiresOn,
        protocol: SASProtocol.Https,
      },
      delegationKey,
      env.azureStorageAccountName,
    ).toString()

    return `${blobClient.url}?${sasToken}`
  } catch {
    throw storageUnavailable()
  }
}

// The first Azure sign-in and key request can take many seconds, so do it when the API starts
// and not while the first visitor waits. A failure is only logged: the next request tries again.
async function warmUp() {
  if (env.azureStorageMode !== 'azure') return

  const startedAt = Date.now()

  try {
    // Signs a name only; no file is read, so it does not have to exist.
    await generateReadUrl('warm-up')
    console.log(`[storage] Ready after ${Date.now() - startedAt} ms`)
  } catch {
    console.warn(`[storage] Not ready after ${Date.now() - startedAt} ms`)
  }
}

// Delete an existing file without failing if it is already absent.
async function deleteBlob(blobName) {
  try {
    const blobClient = getContainerClient()
      .getBlockBlobClient(blobName)

    const result = await blobClient.deleteIfExists()

    return result.succeeded
  } catch {
    throw storageUnavailable()
  }
}

module.exports = {
  uploadBlob,
  generateReadUrl,
  warmUp,
  deleteBlob,
}
