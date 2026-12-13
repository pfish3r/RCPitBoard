import { buildTimeline, formatCountdown } from './raceday.js';
import { fullscreenRaceStatus } from './fullscreenRaceStatus.js';

export function streamData(snapshot, now, health) {
  const { live, current, rounds, timing } = snapshot || {};
  const round = rounds?.find(r => r.id === snapshot.activeRoundId);
  const paused = Boolean(snapshot?.board?.paused);
  const reliable = health.estimatesAvailable || paused;
  const timeline = buildTimeline({ ...snapshot, round, now, estimatesAvailable: reliable, viewerRoundIsActive: true });
  const { remaining, next, nextAt, nextSeconds } = fullscreenRaceStatus({
    current, timeline, timing, now, paused, estimatesAvailable: health.estimatesAvailable,
  });
  const synced = live?.raceIndex === current?.seq && (!live?.roundId || live.roundId === current?.roundId);
  const status = paused ? 'Paused' : !reliable ? health.label : ({
    running: 'Live', staging: 'Staging', complete: 'Finished',
  }[live?.status] || 'Waiting for timing');
  let clock = null;
  if (reliable && live?.status === 'running') {
    if (live.raceLengthType === 'L') clock = live.timeRemaining ? live.timeRemaining + ' laps' : null;
    else if (synced && remaining !== null) clock = remaining === 0 ? '0:00' : formatCountdown(remaining);
    else clock = live.timeRemaining;
  }
  const rows = [...(live?.rows || [])].sort((a, b) => a.pos - b.pos);
  const fastest = rows.reduce((best, row) =>
    Number(row.laps) > 0 && Number(row.fastLap) > 0 && (!best || Number(row.fastLap) < Number(best.fastLap)) ? row : best, null);
  return { rows, status, clock, fastest, next, nextAt, nextSeconds, timeline };
}
