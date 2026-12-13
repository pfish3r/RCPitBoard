import { normalizeName, prettyName } from './raceday.js';

function seconds(value) {
  const match = String(value).trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  return match ? Number(match[1] || 0) * 60 + Number(match[2]) : 0;
}

function lapTime(time) {
  return time.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + ' seconds';
}

function prediction(pace) {
  const match = String(pace).match(/^([1-9]\d*)\s*\/\s*(\d+):([0-5]\d(?:\.\d+)?)$/);
  if (!match) return '';
  const total = Math.round(seconds(match[2] + ':' + match[3]) * 10);
  if (!total) return '';
  const minutes = Math.floor(total / 600);
  const rest = (total % 600) / 10;
  const duration = [minutes && minutes + (minutes === 1 ? ' minute' : ' minutes'),
    rest && rest + (rest === 1 ? ' second' : ' seconds')].filter(Boolean).join(' and ');
  return match[1] + (match[1] === '1' ? ' lap in ' : ' laps in ') + duration;
}

function ordinal(n) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';
  return n + suffix;
}

function fastest(rows) {
  return rows.reduce((best, row) => {
    const time = seconds(row.fastLap);
    return time && (!best || time < best.time) ? { name: prettyName(row.name), time } : best;
  }, null);
}

function observeLaps(race, rows, now) {
  for (const row of rows) {
    const key = normalizeName(row.name);
    const laps = Number(row.laps);
    const time = seconds(row.lapTime);
    const previous = race.drivers.get(key);
    if (previous && laps <= previous.laps) continue;
    const samples = previous?.samples || [];
    const ordered = [...samples].sort((a, b) => a - b);
    const middle = Math.floor(ordered.length / 2);
    const median = (ordered[middle] + ordered[Math.floor((ordered.length - 1) / 2)]) / 2;
    race.drivers.set(key, { laps, samples: time ? [...samples.slice(-4), time] : samples });
    if (row.pos > 3 || !time || samples.length < 2) continue;
    const change = time / median;
    if (change > 0.98 && change < 1.07) continue;
    const highlight = { key, name: prettyName(row.name), time, change, now };
    if (!race.highlight || race.highlight.now < now ||
        Math.abs(change - 1) > Math.abs(race.highlight.change - 1)) race.highlight = highlight;
  }
}

// LiveRC's regular difference can refer to the next car ahead. Only use
// differenceLeader or compare elapsed race times at the same lap count.
export function spokenGap(row, leader) {
  const raw = String(row.gapToLeader || '').trim().replace(/^\+\s*/, '');
  const laps = raw.match(/^(\d+)\s*(?:l|laps?)$/i);
  if (laps && Number(laps[1]) > 0) return Number(laps[1]) + (Number(laps[1]) === 1 ? ' lap down' : ' laps down');
  let gap = seconds(raw.replace(/\s*(?:s|secs?|seconds?)$/i, ''));
  if (!gap && Number(row.laps) === Number(leader.laps) && seconds(leader.elapsed)) {
    gap = seconds(row.elapsed) - seconds(leader.elapsed);
  }
  if (!Number.isFinite(gap) || gap <= 0) return '';
  if (gap < 0.01) return 'less than a hundredth off the lead';
  const value = Number(gap.toFixed(2));
  return value + (value === 1 ? ' second' : ' seconds') + ' off the lead';
}

function update(race, rows, settings, now, random) {
  const leader = rows.find(row => row.pos === 1);
  const chasing = [2, 3].map(pos => rows.find(row => row.pos === pos)).filter(Boolean);
  const leadKey = leader && JSON.stringify([leader.name, leader.laps, leader.pace,
    chasing.map(row => [row.pos, row.name, spokenGap(row, leader)])]);
  const best = fastest(rows);
  const lap = race.highlight;
  const options = [];
  if (settings.leaderPace && leader && leadKey !== race.lastLead) options.push('leader');
  if (settings.fastestLap && best && best.time < race.calledBest) options.push('fastest');
  if (settings.leaderLaps && lap && now - lap.now < 35000 &&
      rows.some(row => row.pos <= 3 && normalizeName(row.name) === lap.key)) options.push('lap');
  if (!options.length) return '';
  // Give each subject a turn even on a run of consecutive fastest laps.
  const topic = options.sort((a, b) => (race.lastCall[a] || 0) - (race.lastCall[b] || 0))[0];
  race.lastCall[topic] = now;
  const alternate = random() < 0.5;
  if (topic === 'leader') {
    race.lastLead = leadKey;
    const name = prettyName(leader.name);
    const pace = prediction(leader.pace);
    const intro = alternate ? name + ' leads' : 'Out in front is ' + name;
    const lines = [intro + (pace ? (alternate ? ', on pace for ' : ', with a predicted finish of ') + pace : '') + '.'];
    for (const row of chasing) {
      const gap = spokenGap(row, leader);
      const place = row.pos === 2 ? 'second' : 'third';
      lines.push(prettyName(row.name) + ' is ' + place + (gap ? ', ' + gap : '') + '.');
    }
    return lines.join(' ');
  }
  if (topic === 'fastest') {
    race.calledBest = best.time;
    if (lap?.time === best.time && lap.name === best.name) race.highlight = null;
    return alternate ? 'Fastest lap so far, ' + best.name + ' with ' + lapTime(best.time) + '.'
      : best.name + ' sets the fastest lap of the heat, ' + lapTime(best.time) + '.';
  }
  race.highlight = null;
  const intro = lap.change < 1 ? (alternate ? 'A quick lap for ' : 'A strong lap from ')
    : (alternate ? 'A slower lap for ' : 'Off their recent pace, ');
  return intro + lap.name + ', ' + lapTime(lap.time) + '.';
}

function finishCall(pending, published, settings) {
  const rows = published || pending.completed;
  if (!rows?.length) return '';
  const lines = [];
  const podium = rows.filter(row => row.pos >= 1 && row.pos <= 3).sort((a, b) => a.pos - b.pos);
  const result = !pending.spoken && settings.podium;
  for (const row of podium) {
    const overall = settings.qualifying && row.overall && !pending.placed.has(row.name);
    if (!result && !overall) continue;
    const place = ['', 'First', 'Second', 'Third'][row.pos];
    let line = (result ? place + ', ' : '') + prettyName(row.name);
    if (overall) {
      line += ', now ' + ordinal(row.overall) + ' overall in qualifying';
      pending.placed.add(row.name);
    }
    lines.push(line + '.');
  }
  const best = fastest(rows);
  if (!pending.spoken && settings.fastestLap && best) {
    lines.push('Fastest lap of the heat, ' + best.name + ', ' + lapTime(best.time) + '.');
  }
  pending.spoken = true;
  return lines.length ? 'Race ' + pending.seq + (result ? ' results. ' : '. ') + lines.join(' ') : '';
}

// Called every second. Only new lap counts contribute to the timing baseline.
// A separate finish slot lets a delayed score arrive after staging has begun.
export function createRaceCommentator(random = Math.random) {
  const delay = () => 18000 + Math.floor(random() * 14001);
  let meeting;
  let race;
  let pending;
  return function comment(snapshot, now, settings, busy = false) {
    const { live, current, finish } = snapshot;
    const event = JSON.stringify([snapshot.track?.liveUrl, snapshot.event]);
    if (event !== meeting) {
      race = pending = null;
      meeting = event;
    }
    if (!live) return '';
    const key = JSON.stringify([live.roundCode, live.raceIndex, live.className, live.heat]);
    const rows = (live.rows || []).filter(row => row.name && Number(row.laps) > 0);
    if (race && (race.key !== key || live.status !== 'running')) {
      const completed = race.key === key && live.status === 'complete' ? rows : null;
      pending = { roundId: race.roundId, seq: race.seq, completed, placed: new Set(), until: now + 90000 };
      race = null;
    }
    if (live.status === 'running' && live.raceIndex) {
      const roundId = live.roundId ?? (current?.seq === live.raceIndex && current.status === 'running' ? current.roundId : null);
      race ??= { key, seq: live.raceIndex, drivers: new Map(), calledBest: Infinity, lastCall: {}, next: now + delay() };
      race.roundId ??= roundId;
      observeLaps(race, rows, now);
    }
    if (pending && now > pending.until) pending = null;
    if (pending) {
      const published = pending.roundId && finish?.roundId === pending.roundId && finish.seq === pending.seq
        ? finish.rows : null;
      const summary = finishCall(pending, published, settings);
      if (summary) return summary;
    }
    if (!race || busy || now < race.next) return '';
    const text = update(race, rows, settings, now, random);
    if (text) race.next = now + delay();
    return text;
  };
}
