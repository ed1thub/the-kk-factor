// Explicit, sequential demo import. Never run automatically on deployment.
const { readFile } = require('node:fs/promises')
const { join } = require('node:path')
const { createHash } = require('node:crypto')

// Every track is by Kevin MacLeod on incompetech.com, licensed CC BY 4.0. Each source page is
// https://incompetech.com/music/royalty-free/index.html?isrc=<isrc>. The first two were imported on
// 14/12/2026; the other eight were chosen on 23/12/2026 (T2.05 evidence, Section "Ten tracks").
const candidates = [
  { title: 'Carefree', isrc: 'USUAN1400037', durationSeconds: 205 },
  { title: 'Monkeys Spinning Monkeys', isrc: 'USUAN1400011', durationSeconds: 125 },
  { title: 'Morning', isrc: 'USUAN2300003', durationSeconds: 153 },
  { title: 'Cloud Dancer', isrc: 'USUAN2300007', durationSeconds: 220 },
  { title: 'On Hold for You', isrc: 'USUAN2000019', durationSeconds: 218 },
  { title: 'Tiki Bar Mixer', isrc: 'USUAN2000006', durationSeconds: 212 },
  { title: 'Study And Relax', isrc: 'USUAN1900030', durationSeconds: 223 },
  { title: 'Del Rio Bravo', isrc: 'USUAN1900031', durationSeconds: 204 },
  { title: 'Getting it Done', isrc: 'USUAN1800004', durationSeconds: 210 },
  { title: 'Backbay Lounge', isrc: 'USUAN1700068', durationSeconds: 267 },
]
const artist = 'Kevin MacLeod'
const licenceName = 'CC BY 4.0'

async function main() {
  const base = new URL(process.env.DEMO_API_ORIGIN || 'http://localhost:3000')
  const local = ['localhost', '127.0.0.1'].includes(base.hostname)
  if (base.username || base.password || base.pathname !== '/' || base.search || base.hash ||
      (!local && (base.protocol !== 'https:' || process.env.DEMO_ALLOW_REMOTE !== '1'))) {
    throw new Error('Use a local origin or explicitly authorise a remote HTTPS origin')
  }
  const directory = process.env.DEMO_AUDIO_DIR
  if (!directory || process.env.DEMO_LICENCES_VERIFIED !== '1') {
    throw new Error('Provide verified original MP3 files and confirm their licences')
  }
  const cookie = process.env.DEMO_ACCESS_COOKIE
  if (!cookie || !/^accessToken=[A-Za-z0-9._-]+$/.test(cookie)) {
    throw new Error('Provide a current admin access cookie through the environment')
  }
  async function api(path, method = 'GET', body) {
    const headers = { Cookie: cookie, Origin: base.origin }
    if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'
    const response = await fetch(new URL('/api' + path, base), {
      method, headers, redirect: 'error', signal: AbortSignal.timeout(60000),
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) throw new Error(method + ' ' + path.split('?')[0] + ' returned ' + response.status)
    return response.json()
  }
  const me = await api('/auth/me')
  if (me.user?.role !== 'admin') throw new Error('Admin session required')
  const tracks = await api('/tracks')
  if (!Array.isArray(tracks) || tracks.length >= 100) throw new Error('Catalogue may be truncated; stop to avoid duplicates')
  for (const candidate of candidates) {
    const sourceUrl = 'https://incompetech.com/music/royalty-free/index.html?isrc=' + candidate.isrc
    const existing = tracks.filter(track => track.title === candidate.title && track.artist === artist)
    if (existing.length) {
      if (existing.length !== 1 || existing[0].licence?.name !== licenceName) throw new Error('Existing track needs manual review')
      // Tracks imported before the script stored lengths show 0:00 in the player; a stored length is kept.
      if (existing[0].durationSeconds === null) {
        await api('/tracks/' + existing[0].id, 'PATCH', { durationSeconds: candidate.durationSeconds })
        console.log('Length added: ' + candidate.title)
        continue
      }
      console.log('Already present: ' + candidate.title)
      continue
    }
    const bytes = await readFile(join(directory, candidate.isrc + '.mp3'))
    if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error('Invalid audio size')
    const hash = createHash('sha256').update(bytes).digest('hex')
    const filename = candidate.isrc + '-' + hash + '.mp3'
    const listing = await api('/media?kind=audio&limit=50&search=' + encodeURIComponent(filename))
    if (listing.pagination.total > 50) throw new Error('Media search truncated')
    const matches = listing.media.filter(media => media.originalName === filename && media.sizeBytes === bytes.length)
    if (matches.length > 1) throw new Error('Duplicate media requires manual review')
    let media = matches[0]
    if (!media) {
      const form = new FormData()
      form.append('file', new Blob([bytes], { type: 'audio/mpeg' }), filename)
      form.append('kind', 'audio')
      media = await api('/media', 'POST', form)
    }
    const track = await api('/tracks', 'POST', {
      title: candidate.title, artist, durationSeconds: candidate.durationSeconds, audio: media.id,
      licence: { name: licenceName, sourceUrl, attribution: candidate.title + ' by Kevin MacLeod (incompetech.com), Creative Commons Attribution 4.0 International (https://creativecommons.org/licenses/by/4.0/). Original audio, unmodified.' },
    })
    tracks.push(track)
    console.log('Created: ' + candidate.title + ' (' + track.id + ')')
  }
}
main().catch(error => {
  console.error('Demo import stopped: ' + error.message)
  process.exitCode = 1
})
