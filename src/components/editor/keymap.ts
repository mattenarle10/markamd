import { defaultKeymap, historyKeymap, indentWithTab } from "@codemirror/commands";
import { searchKeymap } from "@codemirror/search";

// Help owns Mod-/. CodeMirror's toggleComment would edit the note before
// the shortcut reaches the app's window listener.
export const editorKeymap = [
  ...defaultKeymap.filter(binding => binding.key !== "Mod-/"),
  ...historyKeymap,
  ...searchKeymap,
  indentWithTab,
];
