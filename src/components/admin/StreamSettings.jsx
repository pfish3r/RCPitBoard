import React, { useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, Volume2, Square } from "lucide-react";
import { streamVoice } from "@/lib/announcementAudio";

export default function StreamSettings() {
  const [voice, setVoice] = useState("neural");
  const suffix = { neural: "", basic: "?voice=basic", off: "?audio=0" }[voice];
  const url = new URL("/stream" + suffix, window.location.origin).href;
  const [message, setMessage] = useState("");
  const [sample, setSample] = useState("");
  const player = useRef(null);
  const playing = ["loading", "neural", "basic"].includes(sample);
  useEffect(() => () => player.current?.stop(), []);

  function stopSample() {
    player.current?.stop();
    player.current = null;
    setSample("");
  }

  function playSample() {
    setSample("loading");
    player.current ??= streamVoice({
      preview: true, basic: voice === "basic",
      onState: setSample,
    });
    player.current.prime();
    player.current.say("Will Fisher leads, on pace for 17 laps in 5 minutes and 2 seconds. Second, Paul Fisher, 1.26 seconds behind the leader. Third, Craig Jones, 3.42 seconds behind the leader.");
  }
  const copy = async () => {
    const field = document.getElementById("stream-url");
    field.select();
    try {
      await navigator.clipboard.writeText(url);
      setMessage("URL copied");
    } catch {
      // Clipboard access may be unavailable on a local HTTP connection.
      field.focus();
      field.select();
      setMessage("Press Ctrl+C or Command+C to copy the selected URL.");
    }
  };
  return <section className="mt-4 rounded-xl border border-rd-border bg-rd-surface p-4" aria-labelledby="stream-title">
    <h2 id="stream-title" className="font-display text-xl uppercase text-rd-bright">OBS streaming mode</h2>
    <p className="mt-2 text-sm text-rd-muted">Add a Browser Source above your camera. Match your canvas size and enable Control audio via OBS to adjust the voice in the mixer.</p>
    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-rd-bright">
      <label htmlFor="stream-voice">Commentary voice</label>
      <select id="stream-voice" value={voice} className="rounded-lg border border-rd-border bg-rd-panel px-3 py-2"
        onChange={event => { stopSample(); setVoice(event.target.value); setMessage(""); }}>
        <option value="neural">Cori · British English (AI)</option>
        <option value="basic">Basic · Offline</option>
        <option value="off">No commentary</option>
      </select>
      {voice !== "off" && <button type="button" onClick={playing ? stopSample : playSample}
        className="inline-flex items-center gap-2 rounded-full border border-rd-border px-4 py-2 font-semibold">
        {playing ? <Square size={14} /> : <Volume2 size={16} />}{playing ? "Stop sample" : "Play sample"}
      </button>}
    </div>
    <p className="mt-2 text-xs text-rd-muted" role="status">
      {sample === "loading" ? "Preparing voice…"
        : sample === "blocked" ? "Playback was blocked. Allow audio and try again."
        : sample === "error" ? "Voice preview unavailable. Try again."
        : sample === "basic" && voice === "neural" ? "AI voice unavailable. Playing the basic voice."
        : voice === "neural" ? "First use downloads about 89 MB. Speech runs on the streaming computer."
        : "Copy the updated URL into OBS to use this setting."}
    </p>
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
      <input id="stream-url" aria-label="OBS Browser Source URL" className="h-10 min-w-0 flex-auto rounded-lg border border-rd-border bg-rd-surface px-3 text-rd-bright" readOnly value={url} onFocus={e => e.target.select()} />
      <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-full bg-rd-accent px-4 py-2 font-semibold text-rd-ink"><Copy size={15} />Copy URL</button>
      <a href={url} target="_blank" rel="noopener" className="inline-flex items-center gap-2 text-rd-bright">Preview <ExternalLink size={15} /></a>
    </div>
    {message && <p className="mt-2 text-xs text-rd-muted" role="status">{message}</p>}
  </section>;
}
