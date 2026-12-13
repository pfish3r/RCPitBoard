export const AUDIO_KEY = 'lpr_raceday_audio';

export function browserVoice() {
  const engine = window.speechSynthesis;
  if (!engine || !window.SpeechSynthesisUtterance) return null;
  let primed = false;
  return {
    get busy() { return engine.speaking || engine.pending; },
    say(text, volume = 1) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-GB';
      utterance.volume = volume;
      engine.speak(utterance);
    },
    prime() {
      if (!primed && !this.busy) this.say(' ', 0);
      primed = true;
    },
    stop() { engine.cancel(); },
  };
}

// Use page audio for OBS so the source mixer can control the voice.
// At most one clip is synthesised or playing. Only race transitions can
// queue behind it. Cancelling also discards work still in the worker.
export function streamVoice(makeWorker = () => new Worker(new URL('./streamVoice.worker.js', import.meta.url), { type: 'module' }), audio = new Audio()) {
  const queue = [];
  let worker;
  let url;
  let blocked = false;

  function play() {
    const clip = url;
    audio.play().catch(error => {
      if (clip !== url) return;
      if (error.name === 'NotAllowedError') {
        // Discard blocked audio. A click should never replay old race calls.
        stop();
        blocked = true;
      } else finish();
    });
  }

  function release() {
    blocked = false;
    if (url) URL.revokeObjectURL(url);
    url = null;
  }

  function render() {
    if (!worker) {
      const instance = makeWorker();
      worker = instance;
      instance.onmessage = ({data}) => {
        if (worker !== instance || !queue.length) return;
        url = URL.createObjectURL(new Blob([data], {type: 'audio/wav'}));
        audio.src = url;
        play();
      };
      instance.onerror = () => { if (worker === instance) stop(); };
    }
    worker.postMessage(queue[0]);
  }

  function finish() {
    if (!url) return;
    release();
    queue.shift();
    if (queue.length) render();
  }

  function stop() {
    queue.length = 0;
    worker?.terminate();
    worker = null;
    audio.pause();
    audio.removeAttribute('src');
    release();
  }

  audio.onended = audio.onerror = finish;
  return {
    get busy() { return queue.length > 0; },
    say(text) {
      queue.push(text);
      if (queue.length === 1) render();
    },
    prime() {
      if (!blocked) return;
      blocked = false;
      // A short silent PCM clip unlocks this element within the user gesture.
      audio.src = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
      audio.play().catch(() => {});
    },
    stop,
  };
}

export function connectAudio(voice, onChange, target = window) {
  const enabled = () => target.localStorage.getItem(AUDIO_KEY) !== 'off';
  function set(value) {
    if (!value) voice?.stop();
    onChange(value);
  }
  function sync(event) {
    if (event.key === AUDIO_KEY || event.key === null) set(enabled());
  }
  function prime() {
    if (enabled()) voice?.prime();
  }
  target.addEventListener('storage', sync);
  target.addEventListener('pointerdown', prime);
  return {
    get busy() { return voice?.busy; },
    say(text) {
      if (enabled() && text) voice?.say(text.replace(/\s*\/\s*/g, ' of '));
    },
    toggle() {
      const next = !enabled();
      target.localStorage.setItem(AUDIO_KEY, next ? 'on' : 'off');
      set(next);
      return next;
    },
    stop() { voice?.stop(); },
    dispose() {
      target.removeEventListener('storage', sync);
      target.removeEventListener('pointerdown', prime);
      voice?.stop();
    },
  };
}
