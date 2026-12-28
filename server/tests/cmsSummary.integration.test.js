const { execFileSync } = require('node:child_process')
const path = require('node:path')

const integration = process.env.RUN_SUMMARY_INTEGRATION === '1' ? describe : describe.skip

integration('T3.29 dashboard figures on a real MongoDB', () => {
  it('passes the summary tests', () => {
    expect(() => execFileSync(
      process.execPath,
      ['--test', path.join(__dirname, '../integration/cmsSummary.integration.cjs')],
      { stdio: 'inherit', timeout: 60000 },
    )).not.toThrow()
  }, 65000)
})
