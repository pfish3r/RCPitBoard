import test from 'node:test';
import assert from 'node:assert/strict';
import { raceSpeech, wave } from '../src/lib/neuralVoice.js';
import { streamVoice } from '../src/lib/announcementAudio.js';

test('neural speech expands RC classes and speaks each decimal digit in race times', () => {
  assert.equal(raceSpeech('RC, 2WD and 4wd. Last lap 17.023 seconds.'),
    'R C, 2 wheel drive and 4 wheel drive. Last lap 17 point 0 2 3 seconds.');
  assert.equal(raceSpeech('Third, Chris, 1.26 seconds behind the leader.'),
    'Third, Chris, 1 point 2 6 seconds behind the leader.');
});

test('wave combines each phrase into a single mono clip and limits out-of-range samples', () => {
  const buf = Buffer.from(wave([[0, 0.5], [-2, 2]]));
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WAVE');
  assert.equal(buf.readUInt32LE(4), buf.length - 8);
  assert.equal(buf.readUInt32LE(24), 22050);
  assert.equal(buf.readUInt32LE(40), 8);
  assert.equal(buf.readInt16LE(48), -32767);
  assert.equal(buf.readInt16LE(50), 32767);
  assert.throws(() => wave([]), /No audio/);
});

test('prepares one neural worker per source and never loads the model for basic audio', () => {
  for (const basic of [false,true]) {
    const events = [];
    const worker = {postMessage: value => events.push(value), terminate() {}};
    const audio = {pause() {},removeAttribute() {}};
    const voice = streamVoice({basic,makeWorker:()=>worker,audio});
    voice.prepare();
    voice.prepare();
    assert.deepEqual(events, basic ? [] : [{prepare:true}]);
    assert.equal(voice.busy,false);
    voice.say('Race one');
    assert.deepEqual(events.at(-1),{text:'Race one',basic,preview:false});
    voice.stop();
    assert.equal(voice.busy,false);
  }
});

test('stopping a preview ignores a late result and a preview waits for the chosen voice', () => {
  const events = [];
  const worker = {postMessage: value => events.push(value), terminate() {}};
  const audio = {pause() {}, removeAttribute() {}, play:async()=>events.push('audio')};
  const voice = streamVoice({preview:true,makeWorker:()=>worker,audio,onState: value=>events.push(value)});
  voice.say('Preview');
  voice.stop();
  worker.onmessage({data:{voice:'neural',wav:wave([[0.5]])}});
  assert.deepEqual(events,[{text:'Preview',basic:false,preview:true}]);
});
