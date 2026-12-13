import meSpeak from 'mespeak';
import config from 'mespeak/src/mespeak_config.json';
import english from 'mespeak/voices/en/en.json';
import { loadNeuralVoice } from './neuralVoice.js';

meSpeak.loadConfig(config);
meSpeak.loadVoice(english);
let loading;
let neural;
let unavailable = false;

function prepare() {
  loading ??= loadNeuralVoice().then(voice => { neural = voice; }).catch(error => {
    unavailable = true;
    console.warn('Using basic commentary because the neural voice could not load.', error);
  });
  return loading;
}

self.onmessage = async ({ data }) => {
  if (data.prepare) return prepare();
  const { text, basic, preview } = data;
  if (!basic && !unavailable) {
    if (preview) await prepare();
    else if (!neural) await Promise.race([prepare(), new Promise(resolve => setTimeout(resolve, 3000))]);
    if (neural) {
      try {
        const wav = await neural(text);
        self.postMessage({wav, voice: 'neural'}, [wav]);
        return;
      } catch (error) {
        console.warn('Could not synthesise this call with the neural voice.', error);
      }
    }
  }
  const wav = meSpeak.speak(text, { rawdata: true, speed: 165, pitch: 46 });
  self.postMessage({wav, voice: 'basic'}, [wav]);
};
