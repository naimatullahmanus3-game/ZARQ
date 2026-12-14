import { RNG } from "./core";
import type { WeatherKind, WeatherProfile } from "./types";

export const WEATHER_PROFILES: Record<WeatherKind, WeatherProfile> = {
  clear: { kind: "clear", label: "Clear", visibility: 1, footstepMask: 1, handling: 1, ambient: "#87ceeb" },
  overcast: { kind: "overcast", label: "Overcast", visibility: 1, footstepMask: 1, handling: 1, ambient: "#9aa5ad" },
  rain: { kind: "rain", label: "Light Rain", visibility: 0.85, footstepMask: 0.8, handling: 0.98, ambient: "#7d8892" },
  heavyRain: { kind: "heavyRain", label: "Heavy Rain", visibility: 0.6, footstepMask: 0.6, handling: 0.95, ambient: "#5c6870" },
  fog: { kind: "fog", label: "Fog", visibility: 0.4, footstepMask: 0.7, handling: 1, ambient: "#b7bec3" },
  sandstorm: { kind: "sandstorm", label: "Sandstorm", visibility: 0.45, footstepMask: 0.65, handling: 0.92, ambient: "#c2a878" },
  thunderstorm: { kind: "thunderstorm", label: "Thunderstorm", visibility: 0.7, footstepMask: 0.75, handling: 0.95, ambient: "#6a6f78" },
  night: { kind: "night", label: "Night", visibility: 0.55, footstepMask: 0.85, handling: 1, ambient: "#1d2733" },
};

export interface ForecastEntry {
  atMinute: number;
  kind: WeatherKind;
}

/**
 * Weather is published for the whole match at the start so it is a planning
 * input rather than a random slap (design doc 05-world.md).
 */
export function buildForecast(seed: number, matchMinutes: number): ForecastEntry[] {
  const rng = new RNG(seed ^ 0x5f3759df);
  const order: WeatherKind[] = ["clear", "overcast", "rain", "fog", "heavyRain", "sandstorm", "thunderstorm", "night"];
  const forecast: ForecastEntry[] = [];
  let current: WeatherKind = "clear";
  let minute = 0;
  while (minute < matchMinutes) {
    forecast.push({ atMinute: minute, kind: current });
    const gap = rng.int(4, 7);
    minute += gap;
    current = rng.chance(0.5) ? current : rng.pick(order);
  }
  forecast.push({ atMinute: matchMinutes, kind: current });
  return forecast;
}

export function weatherAt(forecast: ForecastEntry[], elapsedMinutes: number): WeatherProfile {
  let active = forecast[0];
  for (const entry of forecast) {
    if (entry.atMinute <= elapsedMinutes) active = entry;
    else break;
  }
  return WEATHER_PROFILES[active.kind];
}
