const { execFileSync } = require('node:child_process')
const path = require('node:path')

const integration =
  process.env.RUN_CMS_INTEGRATION === '1'
    ? describe
    : describe.skip

integration('T2.10 real MongoDB CMS integration', () => {
  it('passes CMS access, visibility and database integration tests', () => {
    expect(() => execFileSync(
      process.execPath,
      [
        '--test',
        path.join(
          __dirname,
          '../integration/cms.integration.cjs',
        ),
      ],
      {
        stdio: 'inherit',
        timeout: 60000,
      },
    )).not.toThrow()
  }, 65000)
})
