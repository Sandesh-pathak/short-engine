/**
 * Lightweight RIFF/WAV utilities for local audio inspection,
 * waveform peak extraction, concatenation, and offline cue synthesis.
 */

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataOffset: number;
  dataSize: number;
  durationSec: number;
}

export function parseWavInfo(buf: Buffer): WavInfo {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Invalid WAV buffer: missing RIFF/WAVE header.');
  }

  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataSize = Math.max(0, buf.length - 44);

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ' && bodyStart + 16 <= buf.length) {
      channels = buf.readUInt16LE(bodyStart + 2);
      sampleRate = buf.readUInt32LE(bodyStart + 4);
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buf.length - bodyStart);
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  const bytesPerSecond = Math.max(1, sampleRate * channels * (bitsPerSample / 8));
  const durationSec = Number((dataSize / bytesPerSecond).toFixed(3));

  return {
    sampleRate,
    channels,
    bitsPerSample,
    dataOffset,
    dataSize,
    durationSec,
  };
}

/**
 * Extracts normalized [0..1] RMS waveform peaks from a 16-bit PCM WAV buffer.
 */
export function extractWaveformPeaks(buf: Buffer, bucketCount = 48): number[] {
  try {
    const info = parseWavInfo(buf);
    if (info.bitsPerSample !== 16 || info.dataSize < 2) {
      return Array.from({ length: bucketCount }, () => 0.15);
    }

    const totalSamples = Math.floor(info.dataSize / 2);
    const samplesPerBucket = Math.max(1, Math.floor(totalSamples / bucketCount));
    const peaks: number[] = [];
    let maxRms = 0.0001;

    for (let b = 0; b < bucketCount; b++) {
      const startSample = b * samplesPerBucket;
      const endSample = Math.min(totalSamples, startSample + samplesPerBucket);
      let sumSq = 0;
      let count = 0;

      // Stride through samples for fast peak extraction on long clips
      const stride = Math.max(1, Math.floor((endSample - startSample) / 256));
      for (let s = startSample; s < endSample; s += stride) {
        const byteIdx = info.dataOffset + s * 2;
        if (byteIdx + 1 >= buf.length) break;
        const val = buf.readInt16LE(byteIdx) / 32768;
        sumSq += val * val;
        count++;
      }

      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      if (rms > maxRms) maxRms = rms;
      peaks.push(rms);
    }

    return peaks.map((p) => Number(Math.max(0.06, Math.min(1, p / maxRms)).toFixed(3)));
  } catch {
    return Array.from({ length: bucketCount }, () => 0.2);
  }
}

/**
 * Builds a complete standard RIFF WAV buffer from 16-bit mono PCM bytes.
 */
export function buildWavFromPcm(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // BitsPerSample
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

/**
 * Concatenates multiple 24kHz mono 16-bit WAV clips with a short natural pause
 * between segments, returning the combined WAV buffer and exact per-segment timings.
 */
export function concatWavSegments(
  segments: Array<{ id: string; buffer: Buffer }>,
  pauseSec = 0.22
): {
  wavBuffer: Buffer;
  totalDurationSec: number;
  timings: Array<{ id: string; startSec: number; endSec: number; durationSec: number }>;
} {
  const sampleRate = 24000;
  const pauseSamples = Math.round(sampleRate * pauseSec);
  const pauseBuf = Buffer.alloc(pauseSamples * 2);

  const pcmParts: Buffer[] = [];
  const timings: Array<{ id: string; startSec: number; endSec: number; durationSec: number }> = [];
  let cursorSec = 0;

  segments.forEach((seg, idx) => {
    const info = parseWavInfo(seg.buffer);
    const pcm = seg.buffer.subarray(info.dataOffset, info.dataOffset + info.dataSize);
    const startSec = Number(cursorSec.toFixed(3));
    const endSec = Number((cursorSec + info.durationSec).toFixed(3));

    timings.push({
      id: seg.id,
      startSec,
      endSec,
      durationSec: info.durationSec,
    });

    pcmParts.push(pcm);
    cursorSec += info.durationSec;

    if (idx < segments.length - 1 && pauseSamples > 0) {
      pcmParts.push(pauseBuf);
      cursorSec += pauseSec;
    }
  });

  const combinedPcm = Buffer.concat(pcmParts);
  const wavBuffer = buildWavFromPcm(combinedPcm, sampleRate, 1);
  return {
    wavBuffer,
    totalDurationSec: Number(cursorSec.toFixed(3)),
    timings,
  };
}

/**
 * Generates a gentle, speech-paced local voiceover timing track (subtle warm formant/cadence tones)
 * shaped to the selected voice register (Man / Girl / Child) as a zero-dependency local fallback.
 */
export function synthesizeLocalCadenceWav(
  text: string,
  speakingRate = 1.0,
  baseFreqHz = 195
): Buffer {
  const sampleRate = 24000;
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const wordCount = Math.max(3, words.length);
  // Roughly ~2.55 words/sec for crisp short-form pacing
  const rawDuration = Math.max(
    1.8,
    Math.min(22, wordCount / 2.55 / Math.max(0.7, Math.min(1.4, speakingRate)))
  );
  const totalSamples = Math.floor(sampleRate * rawDuration);
  const pcm = Buffer.alloc(totalSamples * 2);

  // Subtle syllable cadence envelope so waveform and timeline preview look natural
  const syllables = Math.max(4, Math.round(wordCount * 1.45));
  const sylSamples = Math.floor(totalSamples / syllables);
  const clampedBase = Math.max(95, Math.min(360, baseFreqHz));

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const sylIdx = Math.floor(i / Math.max(1, sylSamples));
    const localPos = (i % Math.max(1, sylSamples)) / Math.max(1, sylSamples);

    // Smooth bell envelope per syllable with small inter-word breath
    const env = Math.sin(Math.PI * Math.min(1, localPos / 0.85)) * (localPos < 0.85 ? 1 : 0.08);
    // Warm subtle acoustic cue pitch variation scaled to Man / Girl / Child register
    const baseFreq = clampedBase + ((sylIdx * 19) % 42);
    const wave =
      0.55 * Math.sin(2 * Math.PI * baseFreq * t) +
      0.28 * Math.sin(2 * Math.PI * (baseFreq * 1.5) * t) +
      0.17 * Math.sin(2 * Math.PI * (baseFreq * 2) * t);

    // Keep level gentle (-18 dBFS) so it serves cleanly as an audible timing reference
    const sample = Math.max(-1, Math.min(1, wave * env * 0.16));
    pcm.writeInt16LE(Math.round(sample * 32767), i * 2);
  }

  return buildWavFromPcm(pcm, sampleRate, 1);
}
