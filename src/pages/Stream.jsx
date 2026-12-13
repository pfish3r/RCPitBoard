import React, { useEffect, useState } from 'react';
import useRaceDaySnapshot from '@/hooks/useRaceDaySnapshot';
import useAudioAnnouncements from '@/hooks/useAudioAnnouncements';
import { useSearchParams } from 'react-router-dom';
import { streamData } from '@/lib/stream';
import { formatClock, formatCountdown } from '@/lib/raceday';
import './stream.css';

function Field({ rows, fastest, paused }) {
  const [page, setPage] = useState(0);
  const count = Math.ceil(rows.length / 10);
  useEffect(() => {
    if (paused || count < 2) return;
    const timer = setInterval(() => setPage(n => (n + 1) % count), 10000);
    return () => clearInterval(timer);
  }, [count, paused]);
  if (!rows.length) return null;
  const start = (page % count) * 10;
  const visible = rows.slice(start, start + 10);
  return <ol className="obs-field" aria-label="Race positions" style={{ '--columns': Math.min(5, visible.length) }}>
    {visible.map(row => <li key={row.pos}>
      <b className={row.pos === 1 ? 'obs-leader' : ''}>{row.pos}</b>
      <div>
        <strong>{row.name}</strong>
        <div className="obs-times">
          <span>Laps <em>{row.laps || 0}</em></span>
          <span>Last <em>{row.lapTime || '-'}</em></span>
          <span>Best <em className={row === fastest ? 'obs-record' : ''}>{row.fastLap || '-'}</em></span>
        </div>
      </div>
    </li>)}
  </ol>;
}

export default function Stream() {
  const { snapshot, now, health } = useRaceDaySnapshot();
  const live = snapshot?.live;
  const { rows, status, clock, fastest, next, nextAt, nextSeconds, timeline } = streamData(snapshot, now, health);
  const [params] = useSearchParams();
  const [active, setActive] = useState(true);
  useEffect(() => {
    const change = event => setActive(event.detail.active);
    window.addEventListener('obsSourceActiveChanged', change);
    return () => window.removeEventListener('obsSourceActiveChanged', change);
  }, []);
  useAudioAnnouncements({
    snapshot, now, timeline, stream: params.get('voice') === 'basic' ? 'basic' : 'neural',
    paused: !active || !health.estimatesAvailable || params.get('audio') === '0',
  });
  const key = [live?.roundCode, live?.raceIndex, live?.className, live?.heat].join('|');
  useEffect(() => {
    document.documentElement.classList.add('obs-source');
    return () => document.documentElement.classList.remove('obs-source');
  }, []);
  const title = [live?.className, live?.heat, live?.roundCode, live?.raceIndex && 'Race ' + live.raceIndex].filter(Boolean).join('  /  ');
  return <main className="obs-board">
    <section>
      <header>
        <b className={status === 'Live' ? 'obs-live' : ''}>{status}</b>
        <h1>{title || snapshot?.event?.name || 'RCPitBoard'}</h1>
        <span>{snapshot?.track?.name}</span>
        {clock && <strong>{clock}</strong>}
      </header>
      <Field key={key} rows={rows} fastest={fastest} paused={!health.estimatesAvailable} />
    </section>
    <footer>
      {fastest && <div><b>Fastest lap</b><span>{fastest.name}</span><strong>{fastest.fastLap}s</strong></div>}
      {next && <div><b>Next up</b><span>Race {next.seq} / {next.className} {next.heat}</span>
        {nextAt !== null && <strong>Est. {formatClock(nextAt)} / {nextSeconds ? 'in ' + formatCountdown(nextSeconds) : 'Due'}</strong>}
      </div>}
    </footer>
  </main>;
}
