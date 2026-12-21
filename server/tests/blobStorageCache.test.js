jest.mock('@azure/storage-blob', () => ({
  BlobServiceClient: jest.fn(),
  BlobSASPermissions: {
    parse: jest.fn(value => value),
  },
  SASProtocol: {
    Https: 'https',
    HttpsAndHttp: 'https,http',
  },
  generateBlobSASQueryParameters: jest.fn(),
}))

jest.mock('@azure/identity', () => ({
  ManagedIdentityCredential: jest.fn(),
}))

describe('Azure delegation key caching (T2.12)', () => {
  let storage
  let getUserDelegationKey
  let generateSas
  let now

  beforeEach(() => {
    jest.resetModules()

    now = Date.parse('2026-12-12T00:00:00Z')

    jest.spyOn(Date, 'now').mockImplementation(() => now)

    const sdk = require('@azure/storage-blob')
    const env = require('../src/config/env')

    Object.assign(env, {
      azureStorageMode: 'azure',
      azureStorageAccountName: 'teststorage',
      azureStorageContainer: 'media',
      mediaSasExpiryMinutes: 15,
      isProduction: true,
    })

    getUserDelegationKey = jest.fn(
      async (startsOn, expiresOn) => ({
        signedStartsOn: startsOn,
        signedExpiresOn: expiresOn,
      }),
    )

    sdk.BlobServiceClient.mockImplementation(() => ({
      getUserDelegationKey,

      getContainerClient: () => ({
        getBlockBlobClient: blobName => ({
          url: `https://teststorage.blob.core.windows.net/media/${blobName}`,
        }),
      }),
    }))

    generateSas = sdk.generateBlobSASQueryParameters

    generateSas.mockReturnValue({
      toString: () => 'sp=r&spr=https',
    })

    storage = require('../src/services/blobStorage')
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  test('reuses a delegation key for sequential requests', async () => {
    await storage.generateReadUrl('image-one')
    await storage.generateReadUrl('image-two')
    await storage.generateReadUrl('image-three')

    expect(getUserDelegationKey).toHaveBeenCalledTimes(1)
    expect(generateSas).toHaveBeenCalledTimes(3)
  })

  test('shares one key request across 20 concurrent URLs', async () => {
    const urls = await Promise.all(
      Array.from(
        { length: 20 },
        (_, index) => storage.generateReadUrl(`image-${index}`),
      ),
    )

    expect(getUserDelegationKey).toHaveBeenCalledTimes(1)
    expect(generateSas).toHaveBeenCalledTimes(20)

    expect(new Set(urls).size).toBe(20)
  })

  test('preserves read-only HTTPS SAS URLs with 15-minute expiry', async () => {
    await storage.generateReadUrl('image-one')

    const [options] = generateSas.mock.calls[0]

    expect(options.blobName).toBe('image-one')
    expect(options.containerName).toBe('media')
    expect(options.permissions).toBe('r')
    expect(options.protocol).toBe('https')

    expect(options.expiresOn.getTime() - now)
      .toBe(15 * 60 * 1000)
  })

  test('refreshes a key before it becomes too close to expiry', async () => {
    await storage.generateReadUrl('image-one')

    now += 44 * 60 * 1000

    await storage.generateReadUrl('image-two')

    expect(getUserDelegationKey).toHaveBeenCalledTimes(2)
  })

  test('recovers after an Azure delegation key request fails', async () => {
    getUserDelegationKey.mockRejectedValueOnce(
      new Error('Simulated Azure failure'),
    )

    await expect(
      storage.generateReadUrl('image-one'),
    ).rejects.toMatchObject({
      status: 503,
      message: 'Media storage is unavailable',
    })

    const url = await storage.generateReadUrl('image-two')

    expect(url).toContain('/media/image-two')
    expect(getUserDelegationKey).toHaveBeenCalledTimes(2)
  })

  test('warm-up fetches the key before the first visitor needs it', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {})
    await storage.warmUp()
    expect(getUserDelegationKey).toHaveBeenCalledTimes(1)

    await storage.generateReadUrl('song')
    expect(getUserDelegationKey).toHaveBeenCalledTimes(1)
  })

  test('a failed warm-up does not throw, and the next request tries again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    getUserDelegationKey.mockRejectedValueOnce(new Error('Simulated Azure failure'))

    await expect(storage.warmUp()).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(await storage.generateReadUrl('song')).toContain('/media/song')
  })

  test('warm-up does nothing when storage is not on Azure', async () => {
    require('../src/config/env').azureStorageMode = 'disabled'
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})

    await storage.warmUp()
    expect(getUserDelegationKey).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
  })

  test('rejects a key that cannot cover the full SAS lifetime', async () => {
    getUserDelegationKey.mockResolvedValueOnce({
      signedStartsOn: new Date(now - 5 * 60 * 1000),
      signedExpiresOn: new Date(now + 5 * 60 * 1000),
    })

    await expect(
      storage.generateReadUrl('image-one'),
    ).rejects.toMatchObject({
      status: 503,
    })

    expect(generateSas).not.toHaveBeenCalled()

    await storage.generateReadUrl('image-two')

    expect(getUserDelegationKey).toHaveBeenCalledTimes(2)
    expect(generateSas).toHaveBeenCalledTimes(1)
  })
})
