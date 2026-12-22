const { execFileSync } = require('node:child_process')
const path = require('node:path')

const integration =
  process.env.RUN_SEARCH_INTEGRATION === '1'
    ? describe
    : describe.skip

integration('T2.14 real MongoDB search integration', () => {
  it('finds, filters and answers in time across 1,000 articles', () => {
    expect(() => execFileSync(
      process.execPath,
      [
        '--test',
        path.join(
          __dirname,
          '../integration/newsSearch.integration.cjs',
        ),
      ],
      {
        stdio: 'inherit',
        timeout: 60000,
      },
    )).not.toThrow()
  }, 65000)
})
