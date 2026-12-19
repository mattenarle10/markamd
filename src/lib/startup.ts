import { DEMO_MARKDOWN } from "./demo";

export const STARTUP_MODES = ["welcome", "blank"] as const;

export type StartupMode = (typeof STARTUP_MODES)[number];

export const DEFAULT_STARTUP_MODE: StartupMode = "welcome";

export function normalizeStartupMode(value: unknown): StartupMode {
  return value === "blank" ? "blank" : DEFAULT_STARTUP_MODE;
}

export function canReplaceStartupDemo(tabs: readonly {
  path: string | null;
  source: string;
  savedContent: string;
  waitMarkers: readonly string[];
}[]): boolean {
  const [tab] = tabs;
  return tabs.length === 1 && tab.path === null && tab.waitMarkers.length === 0
    && tab.source === DEMO_MARKDOWN && tab.savedContent === DEMO_MARKDOWN;
}
