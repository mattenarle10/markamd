import { useCallback, useState } from "react";
import { STORAGE_KEYS, type StartupMode } from "@/lib";
import { usePersistedState } from "./use-persisted-state";

type UseOverlaysResult = {
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean | ((p: boolean) => boolean)) => void;
  helpOpen: boolean;
  setHelpOpen: (v: boolean | ((p: boolean) => boolean)) => void;
  aboutOpen: boolean;
  setAboutOpen: (v: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (v: boolean) => void;
  welcomeView: "start" | "tutorial" | null;
  dismissWelcome: () => void;
  showWelcome: () => void;
  showHelp: () => void;
  showAbout: () => void;
  showSettings: () => void;
};

export function useOverlays({ startupMode, hasSession }: {
  startupMode: StartupMode;
  hasSession: boolean;
}): UseOverlaysResult {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [welcomed, setWelcomed] = usePersistedState<boolean>(STORAGE_KEYS.welcomed, false);
  const [welcomeView, setWelcomeView] = useState<UseOverlaysResult["welcomeView"]>(
    !welcomed && !hasSession && startupMode === "welcome" ? "start" : null,
  );

  const dismissWelcome = useCallback(() => {
    setWelcomeView(null);
    setWelcomed(true);
  }, [setWelcomed]);

  const showWelcome = useCallback(() => setWelcomeView("tutorial"), []);
  const showHelp = useCallback(() => setHelpOpen(true), []);
  const showAbout = useCallback(() => setAboutOpen(true), []);
  const showSettings = useCallback(() => setSettingsOpen(true), []);

  return {
    paletteOpen,
    setPaletteOpen,
    helpOpen,
    setHelpOpen,
    aboutOpen,
    setAboutOpen,
    settingsOpen,
    setSettingsOpen,
    welcomeView,
    dismissWelcome,
    showWelcome,
    showHelp,
    showAbout,
    showSettings,
  };
}
