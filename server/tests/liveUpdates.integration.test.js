const { execFileSync } = require('node:child_process')
const path = require('node:path')

const integration = process.env.RUN_LIVE_INTEGRATION === '1' ? describe : describe.skip

integration('T3.01 live updates on a real MongoDB', () => {
  it('passes the live story and update tests', () => {
    expect(() => execFileSync(
      process.execPath,
      ['--test', path.join(__dirname, '../integration/liveUpdates.integration.cjs')],
      { stdio: 'inherit', timeout: 60000 },
    )).not.toThrow()
  }, 65000)
})
