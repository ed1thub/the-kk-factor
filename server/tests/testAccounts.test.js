const bcrypt = require('bcrypt')
const mongoose = require('mongoose')
const User = require('../src/models/User')
const RefreshSession = require('../src/models/RefreshSession')
const {
  TEST_ACCOUNTS,
  TEST_EMAILS,
  generatePassword,
  createAccounts,
  removeAccounts,
} = require('../scripts/testAccounts')

// Tests for the role test account script (T1.24). Database calls are mocked.

afterEach(() => {
  jest.restoreAllMocks()
})

function mockFindOne(existingByEmail) {
  return jest.spyOn(User, 'findOne').mockImplementation(({ email }) => ({
    select: () => ({ lean: () => Promise.resolve(existingByEmail[email] || null) }),
  }))
}

describe('test account definitions', () => {
  it('has exactly one Admin, Editor and Reader, all on the reserved example.com domain', () => {
    expect(TEST_ACCOUNTS.map((account) => account.role)).toEqual(['admin', 'editor', 'reader'])

    for (const account of TEST_ACCOUNTS) {
      expect(account.email).toMatch(/^tc03\.[a-z]+@example\.com$/)
    }
  })

  it('generates long, different passwords within the API password rules', () => {
    const first = generatePassword()
    const second = generatePassword()

    expect(first).toHaveLength(32)
    expect(Buffer.byteLength(first)).toBeLessThanOrEqual(72)
    expect(first).not.toBe(second)
  })
})

describe('createAccounts()', () => {
  it('creates missing accounts with bcrypt hashes and returns each password once', async () => {
    mockFindOne({})
    const create = jest.spyOn(User, 'create').mockResolvedValue({})
    const update = jest.spyOn(User, 'updateOne')
    let counter = 0

    const results = await createAccounts({ makePassword: () => `password-${(counter += 1)}-abcdef` })

    expect(update).not.toHaveBeenCalled()
    expect(create).toHaveBeenCalledTimes(3)

    for (const [index, call] of create.mock.calls.entries()) {
      const saved = call[0]
      expect(saved).toMatchObject(TEST_ACCOUNTS[index])
      expect(saved.passwordHash).toMatch(/^\$2[aby]\$12\$/)
      expect(saved.password).toBeUndefined()
      expect(await bcrypt.compare(results[index].password, saved.passwordHash)).toBe(true)
    }

    expect(results.map((result) => result.status)).toEqual(['created', 'created', 'created'])
  })

  it('resets the password and role of existing accounts and revokes their sessions', async () => {
    const adminId = new mongoose.Types.ObjectId()
    mockFindOne({ 'tc03.admin@example.com': { _id: adminId } })
    jest.spyOn(User, 'create').mockResolvedValue({})
    const update = jest.spyOn(User, 'updateOne').mockResolvedValue({ matchedCount: 1 })
    const revoke = jest.spyOn(RefreshSession, 'deleteMany').mockResolvedValue({ deletedCount: 2 })

    const results = await createAccounts()

    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0][0]).toEqual({ _id: adminId })
    expect(update.mock.calls[0][1].$set).toMatchObject({ role: 'admin', name: 'TC03 Test Admin' })
    expect(update.mock.calls[0][1].$set.passwordHash).toMatch(/^\$2[aby]\$12\$/)
    expect(revoke).toHaveBeenCalledWith({ userId: adminId })
    expect(results[0].status).toBe('password reset')
  })
})

describe('removeAccounts()', () => {
  it('deletes only the three test accounts and their sessions', async () => {
    const ids = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()]
    const find = jest.spyOn(User, 'find').mockReturnValue({
      select: () => ({ lean: () => Promise.resolve(ids.map((_id) => ({ _id }))) }),
    })
    const revoke = jest.spyOn(RefreshSession, 'deleteMany').mockResolvedValue({ deletedCount: 0 })
    const remove = jest.spyOn(User, 'deleteMany').mockResolvedValue({ deletedCount: 2 })

    const deleted = await removeAccounts()

    expect(find).toHaveBeenCalledWith({ email: { $in: TEST_EMAILS } })
    expect(revoke).toHaveBeenCalledWith({ userId: { $in: ids } })
    expect(remove).toHaveBeenCalledWith({ _id: { $in: ids }, email: { $in: TEST_EMAILS } })
    expect(deleted).toBe(2)
  })
})
