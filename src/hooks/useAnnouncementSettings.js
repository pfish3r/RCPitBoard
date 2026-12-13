import { useCallback, useState, useEffect } from "react";

export const ANNOUNCEMENT_OPTIONS = [
  { key: "raceStart", label: "Race starts" },
  { key: "leaderPace", label: "Leader, pace and top three gaps" },
  { key: "leaderLaps", label: "Top three lap highlights" },
  { key: "fastestLap", label: "Fastest lap of the heat" },
  { key: "raceFinish", label: "Race finishes" },
  { key: "podium", label: "Top three finishers" },
  { key: "qualifying", label: "Overall qualifying positions" },
  { key: "nextRace", label: "Next race / staging" },
  { key: "roundFinish", label: "Round finished" },
  { key: "heatStartChime", label: "Heat-start chime" },
];

const STORAGE_PREFIX = "lpr_raceday_announcement_";

export default function useAnnouncementSettings() {
  const read = () => Object.fromEntries(
    ANNOUNCEMENT_OPTIONS.map(({ key }) => [key, localStorage.getItem(`${STORAGE_PREFIX}${key}`) !== "off"])
  );
  const [settings, setSettings] = useState(read);

  useEffect(() => {
    const sync = (event) => {
      if (event.key === null || event.key.startsWith(STORAGE_PREFIX)) setSettings(read());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const updateSetting = useCallback((key, enabled) => {
    localStorage.setItem(`${STORAGE_PREFIX}${key}`, enabled ? "on" : "off");
    setSettings((previous) => ({ ...previous, [key]: enabled }));
  }, []);

  return { settings, updateSetting };
}
