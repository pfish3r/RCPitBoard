import { useCallback, useEffect, useRef, useState } from "react";
import useAnnouncementSettings from "@/hooks/useAnnouncementSettings";
import { createRaceCommentator } from "@/lib/raceCommentary";

export const AUDIO_KEY = "lpr_raceday_audio";

function synth() {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  return window.speechSynthesis;
}

function announce(text) {
  const engine = synth();
  if (!engine || !text) return;
  const utterance = new SpeechSynthesisUtterance(String(text).replace(/\s*\/\s*/g, " of "));
  utterance.rate = 1;
  utterance.lang = "en-GB";
  utterance.pitch = 1;
  engine.speak(utterance);
}

function spokenLead(minutes) {
  if (minutes === null || minutes === undefined) return "";
  if (minutes <= 1) return ", any moment now";
  if (minutes < 60) return `, about ${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourText = `${hours} hour${hours === 1 ? "" : "s"}`;
  return rest ? `, about ${hourText} ${rest} minutes` : `, about ${hourText}`;
}

export default function useAudioAnnouncements({ snapshot, now, timeline, paused = false }) {
  const { settings, updateSetting } = useAnnouncementSettings();
  const [enabled, setEnabled] = useState(() => localStorage.getItem(AUDIO_KEY) !== "off");
  const previous = useRef(null);
  const commentator = useRef(null);

  const toggle = useCallback(() => {
    const next = !enabled;
    localStorage.setItem(AUDIO_KEY, next ? "on" : "off");
    synth()?.cancel();
    if (next && !paused) announce("Announcements on");
    setEnabled(next);
  }, [enabled, paused]);

  const changeSetting = useCallback((key, value) => {
    updateSetting(key, value);
    if (!value && key !== "heatStartChime") synth()?.cancel();
  }, [updateSetting]);

  useEffect(() => {
    if (paused) synth()?.cancel();
  }, [paused]);

  // Browsers only allow speech once the visitor has touched the page.
  useEffect(() => {
    const prime = () => {
      const engine = synth();
      if (!engine) return;
      const warmUp = new SpeechSynthesisUtterance(" ");
      warmUp.volume = 0;
      engine.speak(warmUp);
    };
    window.addEventListener("pointerdown", prime, { once: true });
    return () => {
      window.removeEventListener("pointerdown", prime);
      synth()?.cancel();
    };
  }, []);

  useEffect(() => {
    const engine = synth();
    if (!engine || !snapshot || paused || !enabled) {
      commentator.current = previous.current = null;
      return;
    }
    commentator.current ??= createRaceCommentator();
    const text = commentator.current(snapshot, now, settings, engine.speaking || engine.pending);
    if (text) announce(text);

    const current = snapshot.current;
    if (!current?.seq) return;
    const meeting = JSON.stringify([snapshot.track?.liveUrl, snapshot.event]);
    const before = previous.current;
    previous.current = { ...current, meeting };
    if (!before || before.meeting !== meeting) return;
    const newRound = current.roundId !== before.roundId;
    if (!newRound && before.seq === current.seq && before.status === current.status) return;

    const races = timeline || [];
    const describe = (race) => [race?.className, race?.heat].filter(Boolean).join(", ");
    const spoken = [];

    if (newRound || current.seq > before.seq) {
      if (before.status !== "complete" && settings.raceFinish && !text) spoken.push(`Race ${before.seq} is finished.`);
      if (newRound && before.status !== "complete" && settings.roundFinish) spoken.push("That is the last race of the round.");
      if (current.status === "running" && settings.raceStart) {
        spoken.push(`Race ${current.seq} is on the track.`);
      } else if (current.status === "pending" && settings.nextRace) {
        spoken.push(
          `Next on the line is race ${current.seq}${describe(current) ? `, ${describe(current)}` : ""}.`
        );
      }
    } else if (current.status === "complete" && before.status !== "complete") {
      if (settings.raceFinish && !text) spoken.push(`Race ${current.seq} is finished.`);
      const nextUp = races.find((race) => race.seq === current.seq + 1);
      if (nextUp && settings.nextRace) {
        spoken.push(
          `Next up is race ${nextUp.seq}${describe(nextUp) ? `, ${describe(nextUp)}` : ""}${spokenLead(
            nextUp.minutesAhead
          )}.`
        );
      } else if (!nextUp && settings.roundFinish) {
        spoken.push("That is the last race of the round.");
      }
    } else if (current.status === "running" && before.status !== "running" && settings.raceStart) {
      spoken.push(`Race ${current.seq} is on the track.`);
    }

    if (spoken.length) announce(spoken.join(" "));
  }, [snapshot, now, timeline, settings, paused, enabled]);

  return { enabled, toggle, settings, changeSetting };
}
