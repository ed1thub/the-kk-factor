
// Prototype-only audio from SoundHelix's public example playlist.
// These tracks are not the licensed production catalogue; confirm reuse terms
// with the provider before shipping them beyond development/demo use.
export const sampleTracks = [
  {
    id: "track-1",
    title: "SoundHelix Song 1",
    artist: "SoundHelix",
    album: "Sample Collection",
    duration: "Sample audio",
    audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
  },
  {
    id: "track-2",
    title: "SoundHelix Song 2",
    artist: "SoundHelix",
    album: "Sample Collection",
    duration: "Sample audio",
    audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3",
  },
  {
    id: "track-3",
    title: "SoundHelix Song 3",
    artist: "SoundHelix",
    album: "Sample Collection",
    duration: "Sample audio",
    audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3",
  },
];

// Future integration point for the T2.05 playlist API.
// We will replace this sample data with the agreed API response
// once the endpoint and response format are confirmed.
export function getSampleTracks() {
  return sampleTracks;
}
