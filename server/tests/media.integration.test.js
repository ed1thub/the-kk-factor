const path = require('node:path')
const { execFileSync } = require('node:child_process')

const integration =
  process.env.RUN_MEDIA_API_INTEGRATION === '1'
    ? describe
    : describe.skip

integration('Media API integration (T2.12)', () => {
  test('uploads media using real MongoDB and Azurite', () => {
    const output = execFileSync(
      process.execPath,
      [
        path.join(
          __dirname,
          'helpers',
          'mediaUpload.integration.js',
        ),
      ],
      {
        cwd: path.resolve(__dirname, '..'),
        encoding: 'utf8',
        timeout: 60000,
      },
    )

    expect(output).toContain(
      'Media integration passed',
    )
  }, 65000)
})
