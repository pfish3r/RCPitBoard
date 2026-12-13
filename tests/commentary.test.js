import test from 'node:test';
import assert from 'node:assert/strict';
import { createRaceCommentator } from '../src/lib/raceCommentary.js';
import { latestFinish, parseFinish, pointsId, withPoints } from '../server/heat-results.js';

const all = { leaderPace: true, leaderLaps: true, fastestLap: true, podium: true, qualifying: true };
const driver = (laps, lapTime = '20.123') => ({ name: 'JO SMITH', pos: 1, laps, lapTime, fastLap: '19.850', pace: '15/5:02.123' });
const field = [driver(15), {name: 'Ella', pos: 2, laps: 14}, {name: 'Chris', pos: 3, laps: 14},
  { name: 'Ali', pos: 4, laps: 13, fastLap: '18.754' }];
const sample = (rows = field, status = 'running', raceIndex = 8) =>
  ({ live: { roundCode: 'Q4', roundId: 'q4', raceIndex, rows, status }, current: { seq: raceIndex, status } });

test('random intervals, clear predicted time, no overlapping or stale commentary', () => {
  for (const [random, due] of [[0, 18000], [0.99999, 32000]]) {
    const tick = createRaceCommentator(() => random);
    const race = sample();
    assert.equal(tick(race, 0, all), '');
    assert.equal(tick(race, due - 1, all), '');
    assert.equal(tick(race, due, all, true), '');
    assert.match(tick(race, due + 100, all), /Jo Smith.*15 laps in 5 minutes and 2.1 seconds/);
    assert.equal(tick(race, due * 2, all), '');
    assert.match(tick(race, due * 2 + 100, all), /Ali.*18.754 seconds/);
    assert.equal(tick(race, due * 4, all), '');
  }
});

test('compares distinct laps from the top three against their own recent median', () => {
  const settings = {leaderLaps: true};
  const tick = createRaceCommentator(() => 0);
  const lap = (laps, time, now) => tick(sample([{ ...driver(laps, time), pos: 3 }]), now, settings);
  assert.equal(lap(1, 20, 0), '');
  assert.equal(lap(1, 20, 18000), '');
  assert.equal(lap(2, 21, 21000), '');
  assert.match(lap(3, 19, 42000), /quick lap for Jo Smith, 19 seconds/);
  assert.equal(lap(3, 19, 62000), '');
  assert.match(lap(4, 23, 64000), /slower lap for Jo Smith, 23 seconds/);
  assert.equal(tick(sample([{...driver(5, 40), pos: 4}]), 90000, settings), '');
});

test('no historic podium on load or fabricated lap data, clocks carry rounded seconds', () => {
  const tick = createRaceCommentator(() => 0);
  assert.equal(tick(sample(field, 'complete'), 0, all), '');
  assert.equal(tick(sample([driver(0)]), 1000, all), '');
  assert.equal(tick(sample([driver(0)]), 20000, all), '');
  assert.match(tick(sample([{...driver(3), pace:'18/4:59.999'}]), 21000, all), /18 laps in 5 minutes\./);
  assert.equal(tick(sample(), 43000, {}), '');
  assert.equal(tick(sample(field, 'complete'), 44000, {}), '');
});

test('finish calls cover podium and outright fastest, followed by newly scored places only', () => {
  const tick = createRaceCommentator();
  tick(sample(), 0, all);
  const done = sample(field, 'complete');
  done.current = {seq: 1, roundId: 'finals', status: 'pending'};
  done.epd = {rows:[{name:'Chris',pos:1}]};
  const summary = tick(done, 8000, all);
  assert.match(summary, /First, Jo Smith\. Second, Ella\. Third, Chris\. Fastest lap of the heat, Ali, 18.754 seconds/);
  assert.doesNotMatch(summary, /qualifying/);
  done.finish = {roundId: 'q4', seq: 8, rows: field.map(d => ({...d, overall:d.pos === 3 ? 7 : d.pos}))};
  const positions = tick(done, 28000, all);
  assert.match(positions, /Chris, now 7th overall in qualifying/);
  assert.doesNotMatch(positions, /Fastest|Third/);
  assert.equal(tick(done, 48000, all), '');
});

test('skipped completion waits for the correct published heat, ignores another round and DNS', () => {
  const tick = createRaceCommentator();
  tick(sample(), 0, all);
  const next = sample([], 'staging', 9);
  next.finish = {roundId:'q3', seq:8, rows:field};
  assert.equal(tick(next, 20000, all), '');
  next.finish = {roundId:'q4', seq:8, rows:[{name:'Lee',pos:1,overall:11}]};
  assert.match(tick(next, 40000, all), /^Race 8 results\. First, Lee, now 11th overall in qualifying\.$/);
  assert.equal(tick(next, 60000, all), '');
  const fresh = createRaceCommentator();
  fresh(sample(), 0, all);
  assert.equal(fresh(sample([], 'staging', 9), 10000, all), '');
  assert.equal(fresh(next, 110000, all), '');
});

const result = '<table><tr><th>Pos</th><th>Driver</th><th>Qual</th><th>Laps/Time</th><th>Fastest Lap</th></tr>' +
  '<tr><td>3</td><td><span class="car_num">2</span><span class="driver_name">CHRIS</span></td><td>2</td><td>20/5:10.825</td><td>15.051<sup>9</sup></td></tr>' +
  '<tr><td>4</td><td><span class="driver_name">DNS</span></td><td>4</td><td>0/0:00.000</td><td></td></tr></table>';
const points = '<table><tr><th><span class="class_header">2wd</span></th></tr>' +
  '<tr><th>#</th><th>Driver</th><th>Result</th><th>Round 3</th><th>Round 4</th></tr>' +
  '<tr><td>7</td><td>Chris</td><td>11</td><td>2 : 19/5:09.856</td><td>4 : 20/5:10.825</td></tr></table>';

test('uses confirmed class and round times, never grid position or previously published points', () => {
  assert.equal(pointsId('<a href="/results/?p=view_points&amp;id=42">Qual Points (2 of 4)</a>'), '42');
  const parsed = parseFinish(result);
  assert.deepEqual(parsed, [{pos:3,name:'CHRIS',lapsTime:'20/5:10.825',fastLap:'15.051'}]);
  assert.equal(withPoints(parsed,points,'2WD',4)[0].overall, 7);
  assert.deepEqual(withPoints(parsed,points,'2wd',3), parsed);
  assert.deepEqual(withPoints(parsed,points,'4wd',4), parsed);
  assert.deepEqual(withPoints(parsed,points.replace('10.825','12.000'),'2wd',4), parsed);
});

test('published finish survives a round change and missing points', async (t) => {
  const done = {id:'q4',label:'Qualifier Round 4',races:[{status:'complete',resultsId:'456',className:'2wd'}]};
  const current = {id:'finals',races:[]};
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('view_points')) throw new Error('points offline');
    return new Response(result);
  });
  const finish = await latestFinish([done,current],current,'https://example.invalid/results/', '42', {status:'staging'});
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual(finish, {roundId:'q4', seq:1, rows:parseFinish(result)});
});
