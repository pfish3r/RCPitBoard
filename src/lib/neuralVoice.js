import { voiceAssets } from '../../shared/voiceAssets.js';

async function asset({ url, hash, name }) {
  const options = {
    integrity: 'sha256-' + hash, credentials: 'same-origin', cache: 'force-cache',
    referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(90000),
  };
  const local = await fetch('/voice/' + name, options).catch(() => null);
  if (local?.ok) return local.arrayBuffer();
  // Standalone Vite builds can also run without the Docker asset stage.
  const remote = await fetch(url, options);
  if (!remote.ok) throw new Error('Unable to load stream voice');
  return remote.arrayBuffer();
}

// Run the pinned libraries as classic scripts in this dedicated worker.
function loadScript(bytes) {
  const url = URL.createObjectURL(new Blob([bytes], {type:'text/javascript'}));
  try { self.importScripts(url); }
  finally { URL.revokeObjectURL(url); }
}

export async function loadNeuralVoice() {
  const [runtime, wasm, phon, phonWasm, data, weights] = await Promise.all(voiceAssets.map(asset));
  loadScript(runtime);
  loadScript(phon);
  const {ort, createPiperPhonemize} = self;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.simd = true;
  const binary = URL.createObjectURL(new Blob([wasm], {type:'application/wasm'}));
  ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': binary };
  let session;
  try {
    session = await ort.InferenceSession.create(new Uint8Array(weights), {executionProviders:['wasm']});
  } finally {
    URL.revokeObjectURL(binary);
  }
  return async text => {
    const phrases = [];
    const phonemizer = await createPiperPhonemize({
      wasmBinary: phonWasm,
      getPreloadedPackage: () => data,
      print: line => phrases.push(JSON.parse(line).phoneme_ids),
    });
    phonemizer.callMain(['-l', 'en-gb-x-rp', '--input', JSON.stringify([{text: raceSpeech(text)}]),
      '--espeak_data', '/espeak-ng-data']);
    if (!phrases.length) throw new Error('Empty pronunciation');
    const clips = [];
    for (const ids of phrases) {
      const {output} = await session.run({
        input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
        input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
        // Piper's middle scale controls duration, independently of pitch.
        scales: new ort.Tensor('float32', Float32Array.of(0.5, 1.07, 0.333), [3]),
      });
      clips.push(output.data);
    }
    return wave(clips);
  };
}

export function raceSpeech(text) {
  return text.replace(/\b([24])wd\b/gi, '$1 wheel drive')
    .replace(/\bRC\b/gi, 'R C')
    .replace(/\b(\d+)\.(\d+)\b/g, (_, whole, fraction) => whole + ' point ' + fraction.split('').join(' '));
}

export function wave(clips) {
  const size = clips.reduce((total, samples) => total + samples.length * 2, 0);
  if (!size) throw new Error('No audio samples');
  const wav = new ArrayBuffer(44 + size);
  const header = new DataView(wav);
  const tag = (pos, value) => new Uint8Array(wav, pos, 4).set(new TextEncoder().encode(value));
  const u32 = (pos, value) => header.setUint32(pos, value, true);
  const u16 = (pos, value) => header.setUint16(pos, value, true);
  tag(0, 'RIFF'); u32(4, size + 36); tag(8, 'WAVE'); tag(12, 'fmt ');
  u32(16, 16); u16(20, 1); u16(22, 1); u32(24, 22050); u32(28, 44100);
  u16(32, 2); u16(34, 16); tag(36, 'data'); u32(40, size);
  let offset = 44;
  for (const samples of clips) {
    for (const sample of samples) {
      header.setInt16(offset, Math.max(-1, Math.min(1, sample)) * 32767, true);
      offset += 2;
    }
  }
  return wav;
}
