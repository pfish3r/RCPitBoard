// Piper en_GB-cori-medium is trained on the Hi-Fi TTS corpus. See README
// for the model and dataset credits. Only static files are fetched.
const jsdelivr = 'https://cdn.jsdelivr.net/npm/';
const ortBase = jsdelivr + 'onnxruntime-web@1.18.0/dist/';
const phonBase = jsdelivr + '@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const model = 'https://huggingface.co/rhasspy/piper-voices/resolve/787e2bde51f316fdd6727dbe37b765f37c766413/en/en_GB/cori/medium/en_GB-cori-medium.onnx';

export const voiceAssets = [
    [ortBase + 'ort.wasm.min.js', 'kFM6P9cAbff4l8DWPEaJltpcjkMOOZZNkuvlhsSZZhQ='],
    [ortBase + 'ort-wasm-simd.wasm', '9TO18heQVj11VsYRw4NaxlhI7jJtomiarFTtfZzIxqQ='],
    [phonBase + '.js', '/vDC/EQtJP3vXHx8w31dojFEB2QP4Rqxv+NHxyPf8Zs='],
    [phonBase + '.wasm', 't3fNEHqR0rzGoepG8sJqZip0BzlP6EWJGYrqqD3XqdY='],
    [phonBase + '.data', 'KfECXrI6W1wZLNFKbvvORQlAL/JlQFBy7m99Ggm3j4w='],
    [model, 'LgpV4UDeZyqhmxgmArQHYHvS5sNfxgIMCxUWBTwC6ZU='],
].map(([url, hash]) => ({url, hash, name: url.split('/').pop()}));
