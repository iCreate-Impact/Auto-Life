import type { LapInvalidReason, LapSummary, SectorTime } from "@auto-life/shared";

export function formatLapTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) {
    return "—:—.———";
  }
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const remainder = safe - minutes * 60;
  return `${minutes}:${remainder.toFixed(3).padStart(6, "0")}`;
}

export function formatDelta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) {
    return "—.———";
  }
  const sign = seconds >= 0 ? "+" : "−";
  return `${sign}${Math.abs(seconds).toFixed(3)}`;
}

export function formatSector(sector: SectorTime | undefined): string {
  if (!sector || sector.timeSeconds === null) {
    return "—";
  }
  const value = sector.timeSeconds.toFixed(3);
  return sector.valid ? value : `${value}*`;
}

export function formatCountdown(seconds: number): string {
  if (seconds <= 0) {
    return "GO";
  }
  return String(Math.ceil(seconds));
}

export function lapInvalidLabel(reason: LapInvalidReason): string {
  switch (reason) {
    case "offTrack":
      return "Off track";
    case "wallContact":
      return "Wall contact";
    case "carContact":
      return "Car contact";
    case "pitLane":
      return "Pit lane";
    case "inLap":
      return "In lap";
    case "outLap":
      return "Out lap";
    case "wrongWay":
      return "Wrong way";
    case "reset":
      return "Reset";
    case "shortcut":
      return "Shortcut";
    case "incomplete":
      return "Incomplete";
    default:
      return "Invalid";
  }
}

export function sortedLapBoard(laps: readonly LapSummary[]): LapSummary[] {
  return [...laps].sort((a, b) => {
    if (a.valid !== b.valid) {
      return a.valid ? -1 : 1;
    }
    return (
      (a.lapTimeSeconds ?? Number.POSITIVE_INFINITY) -
      (b.lapTimeSeconds ?? Number.POSITIVE_INFINITY)
    );
  });
}
