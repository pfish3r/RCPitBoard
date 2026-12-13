import React, { useState } from "react";
import { Copy, ExternalLink } from "lucide-react";

export default function StreamSettings() {
  const url = new URL("/stream", window.location.origin).href;
  const [message, setMessage] = useState("");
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
    <p className="mt-2 text-sm text-rd-muted">Add a Browser Source above your camera in OBS. Paste this URL and match your canvas size, for example 1920 × 1080. The overlay is transparent and silent.</p>
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
      <input id="stream-url" aria-label="OBS Browser Source URL" className="h-10 min-w-0 flex-auto rounded-lg border border-rd-border bg-rd-surface px-3 text-rd-bright" readOnly value={url} onFocus={e => e.target.select()} />
      <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-full bg-rd-accent px-4 py-2 font-semibold text-rd-ink"><Copy size={15} />Copy URL</button>
      <a href="/stream" target="_blank" rel="noopener" className="inline-flex items-center gap-2 text-rd-bright">Preview <ExternalLink size={15} /></a>
    </div>
    {message && <p className="mt-2 text-xs text-rd-muted" role="status">{message}</p>}
  </section>;
}
