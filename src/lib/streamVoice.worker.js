// Generate WAV locally, independent of the host's installed voices.
import meSpeak from 'mespeak';
import config from 'mespeak/src/mespeak_config.json';
import english from 'mespeak/voices/en/en.json';

meSpeak.loadConfig(config);
meSpeak.loadVoice(english);
self.onmessage = ({ data }) => {
  const wav = meSpeak.speak(data, { rawdata: true, speed: 165, pitch: 46 });
  self.postMessage(wav, [wav]);
};
