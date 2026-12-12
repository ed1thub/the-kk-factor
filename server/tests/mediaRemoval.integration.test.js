const { execFileSync } = require('node:child_process')
const path = require('node:path')

const integration =
  process.env.RUN_MEDIA_REMOVAL_INTEGRATION === '1'
    ? describe
    : describe.skip

integration('Media removal integration (T2.12)', () => {
  test('removes media and recovers from partial failures', () => {
    const helper = path.join(
      __dirname,
      'helpers',
      'mediaRemoval.integration.js',
    )

    const output = execFileSync(
      process.execPath,
      [helper],
      {
        encoding: 'utf8',
        timeout: 60000,
        env: {
          ...process.env,
          NODE_ENV: 'test',
        },
      },
    )

    const checkpoints = [
      'PASS: Isolated replica set database connected',
      'PASS: Private removal test container created',
      'PASS: Unused media and blob removed',
      'PASS: Referenced media and blob preserved',
      'PASS: Missing blob metadata cleaned up',
      'PASS: Storage failure preserves recoverable metadata',
      'PASS: Storage failure retry completed',
      'PASS: Metadata failure preserves deletion state',
      'PASS: Metadata cleanup retry completed',
      'PASS: Previously removed media returns 404',
      'PASS: Temporary test resources cleaned up',
      'Media removal integration passed',
    ]

    for (const checkpoint of checkpoints) {
      expect(output).toContain(checkpoint)
    }
  }, 65000)
})
