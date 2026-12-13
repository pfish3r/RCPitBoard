import { fetchPage, stripTags } from './liverc.js';

const normal = text => String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();
const cells = row => [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m => m[1]);
const rows = html => [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m => cells(m[1]));
const time = text => text.match(/\b\d+\s*\/\s*(?:\d+:)?\d+\.\d+/)?.[0].replace(/\s/g, '');

export function pointsId(html) {
  for (const [,href,label] of html.matchAll(/<a\b[^>]*href="([^"]*view_points[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (/\bqual\w*\s+points\b/i.test(stripTags(label))) return href.match(/[?&](?:amp;)?id=(\d+)/)?.[1];
  }
}

// Read the published result, never the starting grid or a live pace prediction.
export function parseFinish(html) {
  for (const [,table] of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const headers = [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(m => stripTags(m[1]));
    const pos = headers.indexOf('Pos');
    const fast = headers.findIndex(label => /^Fastest Lap/i.test(label)) - pos;
    const total = headers.indexOf('Laps/Time') - pos;
    if (pos < 0 || total < 1) continue;
    const drivers = [];
    for (const row of rows(table)) {
      const name = row[1]?.match(/class="driver_name"[^>]*>([^<]+)</i)?.[1];
      const result = stripTags(row[total]);
      const lapsTime = time(result);
      if (!name || !lapsTime || !parseInt(lapsTime, 10) || !/^\d+$/.test(stripTags(row[0])) || /DNS|DSQ|DQ\b/i.test(result)) continue;
      const fastLap = stripTags(row[fast]?.split(/<sup/i)[0]).split(' ')[0];
      drivers.push({ name: stripTags(name), pos: Number(stripTags(row[0])), fastLap, lapsTime });
    }
    return drivers.sort((a,b) => a.pos - b.pos);
  }
  return [];
}

// Match the exact class and this round's laps/time. An old points table may
// already contain every driver's name before this heat has been scored.
export function withPoints(drivers, html, className, round) {
  for (const [,table] of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const label = table.match(/class="class_header"[^>]*>([^<]+)</i)?.[1];
    if (normal(stripTags(label)) !== normal(className)) continue;
    const headings = [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(m => stripTags(m[1]));
    const start = headings.indexOf('#');
    const column = headings.indexOf('Round ' + round) - start;
    if (start < 0 || column < 2) continue;
    const standings = rows(table).map(row => row.map(stripTags));
    return drivers.map(driver => {
      const matches = standings.filter(row => normal(row[1]) === normal(driver.name));
      const row = matches[0];
      if (matches.length !== 1 || !/^[1-9]\d*$/.test(row[0]) || time(row[column] || '') !== driver.lapsTime) return driver;
      return { ...driver, overall: Number(row[0]) };
    });
  }
  return drivers;
}

export async function latestFinish(rounds, current, base, points, live) {
  // Limit extra requests to the gap and the opening minute of the next race.
  if (live?.status === 'running' && /^\d+:\d\d$/.test(live.timeElapsed) && parseInt(live.timeElapsed, 10) >= 1) return null;
  const index = rounds.findIndex(r => r.id === current?.id);
  if (index < 0) return null;
  for (let i = index; i >= 0; i--) {
    const round = rounds[i];
    const done = round.races.findLastIndex(r => r.status === 'complete');
    if (done < 0) continue;
    const race = round.races[done];
    if (!race.resultsId) return null;
    const qual = round.label.match(/^(?:qual\w*|Q)\s*(?:round\s+)?(\d+)/i);
    const [resultHtml, pointsHtml] = await Promise.all([
      fetchPage(base + '?p=view_race_result&id=' + race.resultsId, 2500),
      qual && points ? fetchPage(base + '?p=view_points&id=' + points, 2500).catch(() => '') : '',
    ]);
    const drivers = parseFinish(resultHtml);
    if (!drivers.length) return null;
    return { roundId: round.id, seq: done + 1, rows: pointsHtml ? withPoints(drivers, pointsHtml, race.className, qual[1]) : drivers };
  }
  return null;
}
