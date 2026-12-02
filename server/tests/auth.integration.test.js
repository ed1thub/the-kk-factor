const { execFileSync } = require('node:child_process')
const path = require('node:path')

const integration = process.env.RUN_AUTH_INTEGRATION === '1' ? describe : describe.skip

integration('T1.12 and T1.24 real MongoDB authentication', () => {
  it('passes authentication and negative security cases in a native Node process', () => {
    // Avoid Jest VM realm differences in MongoDB driver handshake metadata.
    expect(() => execFileSync(process.execPath, ['--test', path.join(__dirname, '../integration/auth.integration.cjs')], {
      stdio: 'inherit',
      timeout: 60000,
    })).not.toThrow()
  }, 65000)
})
