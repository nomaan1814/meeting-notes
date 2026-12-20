// Audio format used everywhere: 16 kHz, mono, 16-bit
export const SAMPLE_RATE = 16000;
export const BYTES_PER_SECOND = SAMPLE_RATE * 2;
export const WAV_HEADER_BYTES = 44;

/** The app sends audio to the backend in windows of this length */
export const CHUNK_SECONDS = 30;
