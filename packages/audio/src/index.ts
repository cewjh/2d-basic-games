export { ProceduralAudio, midiToFreq, type NoteTimbre } from './synth';
export {
  mixDownToMono,
  computeSpectralFlux,
  findNearestZeroCrossing,
  detectOnsets,
  buildWaveformPeaks,
  type DetectOnsetsOptions
} from './onset';
export {
  MAX_AUDIO_FILE_BYTES,
  SUPPORTED_AUDIO_ACCEPT,
  decodeAudioArrayBuffer,
  decodeAudioFile,
  type DecodeAudioResult,
  type DecodeAudioFileResult
} from './decode';
export {
  CustomAudioPlayer,
  type CustomAudioPlaybackMode,
  type CustomAudioTrackConfig,
  type CustomAudioHost
} from './slicer';
export {
  AUDIO_DB_NAME,
  AUDIO_STORE_NAME,
  MAX_STORED_TRACKS,
  createIndexedDbTrackStore,
  createMemoryTrackStore,
  type StoredAudioTrackMeta,
  type StoredAudioTrack,
  type TrackStore
} from './trackStore';
