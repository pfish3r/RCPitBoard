import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUDIO_KEY, connectAudio, streamVoice } from '../src/lib/announcementAudio.js';
import { createRaceCommentator, spokenGap } from '../src/lib/raceCommentary.js';
import { buildLive } from '../server/liverc.js';

test('leader first, second and third use gaps to first, never the interval to second', () => {
  const drivers = {};
  for (const [pos, name, gap] of [[3, 'Sam', '3.624'], [2, 'Alex', '+1.2'], [1, 'Jo', '']]) {
    const parts = [pos, name, pos, 9, '18.1', '', '17/5:02.123'];
    parts[16] = '0.921';
    parts[43] = gap;
    drivers['p' + pos] = parts.join('|');
  }
  const live = buildLive({race:'2WD (Heat 2)|1|running||2|10|Q1',clock:'150|150',drivers:JSON.stringify(drivers)});
  const tick = createRaceCommentator(() => 0);
  const settings = {leaderPace:true};
  tick({live}, 0, settings);
  assert.equal(tick({live}, 18000, settings),
    'Jo leads, on pace for 17 laps in 5 minutes and 2.1 seconds. Second, Alex, 1.2 seconds behind the leader. Third, Sam, 3.62 seconds behind the leader.');
  assert.equal(tick({live}, 38000, settings), '');
  live.rows[2].gapToLeader = '1 Lap';
  assert.match(tick({live}, 40000, settings), /Third, Sam, 1 lap down\./);
  live.rows[1].gapToLeader = '';
  live.rows[2].laps = '0';
  assert.match(tick({live}, 60000, settings), /Second, Alex\.$/);
});

test('fallback compares valid same-lap times only and ignores missing or negative intervals', () => {
  const lead = {laps:7, elapsed:'2:02.400'};
  const gap = (row) => spokenGap({laps:7, ...row}, lead);
  assert.equal(gap({elapsed:'123.400'}), '1 second behind the leader');
  assert.equal(gap({elapsed:'100'}), '');
  assert.equal(gap({laps:6, elapsed:'124.500',difference:'3.123'}), '');
  assert.equal(gap({gapToLeader:'+2 Laps'}), '2 laps down');
  assert.equal(gap({gapToLeader:'0.002'}), 'less than a hundredth behind');
  assert.equal(gap({gapToLeader:'--'}), '');
});

function audioTest() {
  const target = new EventTarget();
  const values = new Map();
  target.localStorage = { getItem:key => values.get(key), setItem:(key, value) => values.set(key, value) };
  const events = [];
  const voice = {say:text => events.push(text), stop:() => events.push('stop'), prime:() => events.push('prime')};
  const audio = connectAudio(voice, on => events.push(on), target);
  return {target, audio, events};
}

test('speaker stops in-flight audio immediately, bars new announcements and silent priming until unmuted', () => {
  const {target, audio, events} = audioTest();
  audio.say('First');
  audio.toggle();
  audio.say('Muted');
  target.dispatchEvent(new Event('pointerdown'));
  assert.deepEqual(events, ['First','stop',false]);
  audio.toggle();
  audio.say('Next heat');
  assert.deepEqual(events.slice(-2), [true,'Next heat']);
  audio.dispose();
});

test('mute reaches another tab and blocks even a tick racing the storage event', () => {
  const {target, audio, events} = audioTest();
  target.localStorage.setItem(AUDIO_KEY, 'off');
  audio.say('Stale tick');
  const event = Object.assign(new Event('storage'), {key:AUDIO_KEY});
  target.dispatchEvent(event);
  audio.say('Muted');
  assert.deepEqual(events, ['stop',false]);
  audio.dispose();
  target.dispatchEvent(event);
  assert.equal(events.length,3);
});

test('OBS mute cancels playing audio, queued calls and late worker replies', () => {
  const events = [];
  const worker = {postMessage:text => events.push(text), terminate:() => events.push('terminate')};
  const audio = { play:async () => events.push('play'), pause:() => events.push('pause'), removeAttribute:() => {} };
  const voice = streamVoice({makeWorker: () => worker, audio});
  voice.say('Leader');
  voice.say('Next');
  assert.equal(voice.busy, true);
  worker.onmessage({data:{wav:new ArrayBuffer(8)}});
  voice.stop();
  audio.onended();
  worker.onmessage({data:{wav:new ArrayBuffer(8)}});
  assert.equal(voice.busy, false);
  assert.deepEqual(events, [{text:'Leader',basic:false,preview:false},'play','terminate','pause']);
});
