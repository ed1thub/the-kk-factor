const { randomUUID } = require('node:crypto')

const {
  BlobServiceClient,
  BlobSASPermissions,
  SASProtocol,
  generateBlobSASQueryParameters,
} = require('@azure/storage-blob')

const { ManagedIdentityCredential } = require('@azure/identity')
const env = require('../config/env')

let serviceClient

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
    const delegationKey = await client.getUserDelegationKey(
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
  deleteBlob,
}
