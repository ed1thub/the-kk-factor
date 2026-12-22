// Runs the real import script against a small fake API, so no database or storage is needed.
const { execFile } = require('node:child_process')
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const http = require('node:http')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const script = join(__dirname, '..', 'scripts', 'seedDemoTracks.js')
const track = (id, title, durationSeconds) => ({
  id, title, durationSeconds, artist: 'Kevin MacLeod', licence: { name: 'CC BY 4.0' },
})

let server
let directory
let writes

beforeEach(async () => {
  writes = []
  directory = mkdtempSync(join(tmpdir(), 'demo-audio-'))
  // Backbay Lounge is the only track missing from the fake catalogue, so only its file is read.
  writeFileSync(join(directory, 'USUAN1700068.mp3'), 'audio')
  const tracks = [
    track('t1', 'Carefree', 205), track('t2', 'Monkeys Spinning Monkeys', 125), track('t3', 'Morning', null),
    track('t4', 'Cloud Dancer', 1), track('t5', 'On Hold for You', 218), track('t6', 'Tiki Bar Mixer', 212),
    track('t7', 'Study And Relax', 223), track('t8', 'Del Rio Bravo', 204), track('t9', 'Getting it Done', 210),
  ]
  server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', chunk => chunks.push(chunk)).on('end', () => {
      const route = `${req.method} ${req.url.split('?')[0]}`
      const json = req.headers['content-type'] === 'application/json'
      if (json) writes.push({ route, body: JSON.parse(Buffer.concat(chunks).toString()) })
      const answers = {
        'GET /api/auth/me': { user: { role: 'admin' } },
        'GET /api/tracks': tracks,
        'GET /api/media': { pagination: { total: 0 }, media: [] },
        'POST /api/media': { id: 'm10' },
        'POST /api/tracks': { id: 't10' },
      }
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(answers[route] ?? {}))
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
})

afterEach(async () => {
  await new Promise(resolve => server.close(resolve))
  rmSync(directory, { recursive: true, force: true })
})

test('stores the length of a new track and fills in only an empty one', async () => {
  const env = {
    ...process.env,
    DEMO_API_ORIGIN: `http://127.0.0.1:${server.address().port}`,
    DEMO_AUDIO_DIR: directory,
    DEMO_LICENCES_VERIFIED: '1',
    DEMO_ACCESS_COOKIE: 'accessToken=test',
  }
  const output = await new Promise((resolve, reject) => {
    execFile(process.execPath, [script], { env }, (error, stdout, stderr) =>
      error ? reject(new Error(stderr)) : resolve(stdout))
  })

  expect(writes).toEqual([
    { route: 'PATCH /api/tracks/t3', body: { durationSeconds: 153 } },
    { route: 'POST /api/tracks', body: expect.objectContaining({ title: 'Backbay Lounge', durationSeconds: 267 }) },
  ])
  expect(output).toContain('Length added: Morning')
  expect(output).toContain('Already present: Cloud Dancer')
  expect(output).toContain('Created: Backbay Lounge (t10)')
})
