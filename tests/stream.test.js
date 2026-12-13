import test from 'node:test';
import assert from 'node:assert/strict';
import { streamData } from '../src/lib/stream.js';

const healthy = { estimatesAvailable: true };
const sample = {
  activeRoundId: 'q2',
  rounds: [{ id: 'q2', races: [{status:'running'}, {status:'pending', className:'4WD'}] }],
  timing: {at: 154000},
  current: {roundId:'q2', seq:1, status:'running'},
  live: {roundId:'q2', raceIndex:1, status:'running', rows:[
    {name:'Max',pos:2,laps:10,fastLap:'17.000'},
    {name:'Jo',pos:1,laps:11,fastLap:'18.123'},
    {name:'Pat',pos:3,laps:0,fastLap:'0.100'},
  ]},
};

test('stream follows board clock, next heat and fastest driver across the field', () => {
  const info = streamData(sample, 4000, healthy);
  assert.equal(info.status, 'Live');
  assert.equal(info.clock, '2:30');
  assert.equal(info.rows[0].name, 'Jo');
  assert.equal(info.fastest.name, 'Max');
  assert.equal(info.next.className, '4WD');
  assert.equal(info.nextSeconds, 270);
  assert.equal(streamData(sample, 154000, healthy).clock, '0:00');
});

test('stream reports paused and stale data, never presents old times as live', () => {
  const stale = {estimatesAvailable:false,label:'Timing data is stale'};
  assert.equal(streamData(null, 0, stale).rows.length, 0);
  const info = streamData(sample, 4000, stale);
  assert.equal(info.status, stale.label);
  assert.equal(info.clock, null);
  assert.equal(info.nextAt, null);
  const paused = streamData({...sample,board:{paused:true}}, 4000, stale);
  assert.equal(paused.status, 'Paused');
  assert.equal(paused.clock, '2:30');
});

test('finish and lap-count races do not show a time-based countdown', () => {
  const finished = streamData({...sample,live:{...sample.live,status:'complete'}}, 4000, healthy);
  assert.equal(finished.clock, null);
  const lapRace = streamData({...sample,live:{...sample.live,raceLengthType:'L',timeRemaining:'4'}}, 4000, healthy);
  assert.equal(lapRace.clock, '4 laps');
});
