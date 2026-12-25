const { execFileSync } = require('node:child_process')
const path = require('node:path')

const integration =
  process.env.RUN_USER_ACCOUNTS_INTEGRATION === '1'
    ? describe
    : describe.skip

integration('T2.28 real MongoDB role management', () => {
  it('lists users, changes roles and protects the last Admin', () => {
    expect(() => execFileSync(
      process.execPath,
      [
        '--test',
        path.join(
          __dirname,
          '../integration/userAccounts.integration.cjs',
        ),
      ],
      {
        stdio: 'inherit',
        timeout: 60000,
      },
    )).not.toThrow()
  }, 65000)
})
