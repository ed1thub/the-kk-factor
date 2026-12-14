const mongoose = require('mongoose')
const Track = require('../src/models/Track')
const Playlist = require('../src/models/Playlist')

const id = () => new mongoose.Types.ObjectId()

test('track requires a licence and audio reference', async () => {
  await expect(new Track({ title: 'Demo', artist: 'Artist', addedBy: id() }).validate()).rejects.toThrow(/audio.*required/)
})

test('track accepts licence metadata and an audio reference', async () => {
  await expect(new Track({
    title: 'Demo', artist: 'Artist', audio: id(), addedBy: id(),
    licence: { name: 'Test licence', sourceUrl: 'https://example.com/licence', attribution: '' },
  }).validate()).resolves.toBeUndefined()
})

test('playlist requires an owner and preserves track order', async () => {
  const tracks = [id(), id()]
  await expect(new Playlist({ name: 'Demo' }).validate()).rejects.toThrow(/owner.*required/)
  const playlist = new Playlist({ name: 'Demo', owner: id(), tracks })
  await playlist.validate()
  expect(playlist.tracks.map(String)).toEqual(tracks.map(String))
})

test('playlist rejects more than 100 tracks', async () => {
  await expect(new Playlist({
    name: 'Demo', owner: id(), tracks: Array.from({ length: 101 }, id),
  }).validate()).rejects.toThrow(/tracks/)
})
