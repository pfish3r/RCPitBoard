import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveEvent, fetchPage } from '../server/liverc.js';
import snapshot from '../server/snapshot.js';
import { feedHealth } from '../src/lib/feedHealth.js';
import { streamData } from '../src/lib/stream.js';

const row = (id, name, date) => `<tr><td><a href="/results/?p=view_event&amp;id=${id}">${name}</a></td>
  <td><span class="hidden">${date} 00:00:00</span></td></tr>`;

test('archive lookup skips distant registrations, old results and ambiguous dates', () => {
  const now = Date.parse('2026-12-18T12:00Z');
  const archive = row(10, 'Xmas GP', '2026-12-27') + row(20, 'Winter series', '2026-12-19') + row(30, 'Previous', '2026-11-07');
  assert.equal(archiveEvent(archive, null, now), '20');
  assert.equal(archiveEvent(archive, null, now + 2 * 86400000), null);
  assert.equal(archiveEvent(archive, { eventName: 'Other event' }, now), null);
  const today = archive + row(40, 'Club night', '2026-12-18');
  assert.equal(archiveEvent(today, null, now), '40');
  assert.equal(archiveEvent(today + row(50, 'Another', '2026-12-18'), null, now), null);
});

test('archive redirect loads the published order and waits without old results or countdowns', async t => {
  const origin = 'https://potteriesrcmcc.liverc.com';
  const today = new Date().toISOString().slice(0, 10);
  const pages = {
    '/live/scoring/': '',
    '/events/': '<title>Potteries RCMCC :: Archived Results :: LiveRC</title>' + row(522383, 'Round 4', today),
    '/results/?p=view_event&id=522383': '<h3 class="page-header text-nowrap pull-left">Round 4</h3><a href="?p=view_heat_sheet&id=11186194">Seeding Round 1</a>',
    '/results/?p=view_heat_sheet&id=11186194': '<div class="race_num">1</div><span class="class_header">2WD Vintage (Heat 1/2)</span><span class="race_status">Not yet run</span>',
  };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'manual');
    if (url === origin + '/results/') return new Response(null, { status: 302, headers: {Location: '/events/'} });
    const page = pages[url.slice(origin.length)];
    assert.notEqual(page, undefined);
    return new Response(page);
  });
  const response = await snapshot({live_url: origin + '/live/', results_url: origin + '/results/'});
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.track.name, 'Potteries RCMCC');
  assert.equal(data.current.className, '2WD Vintage');
  assert.equal(data.live, null);
  const health = feedHealth(data, null, Date.now());
  assert.equal(health.label, 'Event not started');
  assert.equal(health.estimatesAvailable, false);
  const obs = streamData(data, Date.now(), health);
  assert.equal(obs.status, 'Event not started');
  assert.equal(obs.nextAt, null);
  assert.equal(feedHealth(data, 'Network error', Date.now()).state, 'disconnected');
  assert.equal(feedHealth({...data, board: {paused:true}}, null, Date.now()).state, 'paused');
});

test('an empty event archive is a waiting board, while an upstream error still fails', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/live/scoring/')) return new Response('');
    if (url.endsWith('/events/')) return new Response('<title>Test Club :: Archived Results :: LiveRC</title>');
    return new Response(null, { status: 503 });
  });
  const origin = 'https://testclub.liverc.com';
  const request = path => snapshot({ live_url: origin + '/live/', results_url: origin + path });
  const data = await (await request('/events/')).json();
  assert.equal(data.track.name, 'Test Club');
  assert.equal(data.feed.eventNotStarted, true);
  assert.deepEqual(data.rounds, []);
  assert.equal((await request('/results/')).status, 502);
});

test('rejects off-track redirects, downgrades and loops before requesting unsafe targets', async t => {
  const url = 'https://track.liverc.com/results/';
  let location;
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status: 302, headers: {location}}));
  for (location of ['https://other.liverc.com/events/', 'http://track.liverc.com/events/', '/admin']) {
    await assert.rejects(fetchPage(url), /Unexpected LiveRC redirect/);
  }
  assert.equal(fetch.mock.callCount(), 3);
  location = '/results/';
  await assert.rejects(fetchPage(url), /Unexpected LiveRC redirect/);
  assert.equal(fetch.mock.callCount(), 7);
});
