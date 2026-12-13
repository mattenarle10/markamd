import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { HighlightStyle, syntaxHighlighting, bracketMatching } from "@codemirror/language";
import { search, searchKeymap } from "@codemirror/search";
import { markdown } from "@codemirror/lang-markdown";
import { tags as t } from "@lezer/highlight";
import { remove } from "@tauri-apps/plugin-fs";
import { clipboardImage, MAX_CLIPBOARD_IMAGE_BYTES, saveClipboardImage } from "@/lib/clipboard-image";
import { dirname, isMarkdownPath, joinPath } from "@/lib/files";
import { useI18n } from "@/lib/i18n";
import { DocumentStates } from "./document-states";

const mdHighlight = HighlightStyle.define([
  { tag: t.heading1, fontSize: "1.35em", fontWeight: "600", color: "var(--fg)" },
  { tag: t.heading2, fontSize: "1.18em", fontWeight: "600", color: "var(--fg)" },
  { tag: t.heading3, fontSize: "1.08em", fontWeight: "600", color: "var(--fg)" },
  { tag: [t.heading4, t.heading5, t.heading6], fontWeight: "600", color: "var(--fg)" },
  { tag: t.strong, fontWeight: "600", color: "var(--fg)" },
  { tag: t.emphasis, fontStyle: "italic", color: "var(--fg)" },
  { tag: t.strikethrough, textDecoration: "line-through", color: "var(--muted)" },
  { tag: t.link, color: "var(--accent)", textDecoration: "none" },
  { tag: t.url, color: "var(--accent)" },
  { tag: t.quote, color: "var(--muted)", fontStyle: "italic" },
  { tag: t.monospace, color: "var(--accent)" },
  { tag: t.list, color: "var(--accent)" },
  { tag: t.contentSeparator, color: "var(--muted)" },
  { tag: t.meta, color: "var(--muted)" },
  { tag: t.processingInstruction, color: "var(--muted)" },
]);

type EditorProps = {
  value: string;
  onChange: (next: string) => void;
  documentId: string;
  openDocumentIds: string[];
  filePath: string | null;
  onPasteError: (message: string) => void;
  /** opt-in vim keybindings (lazy-loaded on first true) */
  vimOn?: boolean;
  /** fired when vim mode changes; null when vim is off (#23) */
  onVimMode?: (mode: "normal" | "insert" | "visual" | "replace" | null) => void;
  /** shared ref populated with the EditorView once it mounts */
  viewRef?: RefObject<EditorView | null>;
};

function buildTheme() {
  return EditorView.theme(
    {
      "&": {
        height: "100%",
        backgroundColor: "transparent",
        color: "var(--fg)",
        fontFamily: "var(--font-mono)",
        fontSize: "var(--mdv-writing-font-size)",
      },
      ".cm-scroller": {
        fontFamily: "var(--font-mono)",
        lineHeight: "var(--mdv-writing-line-height)",
        padding: "20px 28px 80px 0",
      },
      ".cm-content": {
        caretColor: "var(--accent)",
        paddingLeft: "10px",
      },
      ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: "var(--accent)",
        borderLeftWidth: "1.5px",
      },
      ".cm-gutters": {
        backgroundColor: "transparent",
        color: "var(--muted)",
        border: "none",
        fontFamily: "var(--font-mono)",
        fontSize: "11px",
        margin: "0",
        padding: "0",
        boxShadow: "none",
      },
      ".cm-lineNumbers": {
        boxSizing: "border-box",
        borderRight: "1px solid color-mix(in srgb, var(--border) 72%, transparent)",
        minWidth: "36px",
        width: "36px",
      },
      ".cm-lineNumbers .cm-gutterElement": {
        boxSizing: "border-box",
        minWidth: "36px",
        padding: "0 8px 0 0",
        textAlign: "right",
      },
      ".cm-activeLine": {
        backgroundColor: "transparent",
      },
      ".cm-activeLineGutter": {
        backgroundColor: "transparent",
        color: "var(--fg)",
      },
      "&.cm-focused": {
        outline: "none",
      },
      "&.cm-focused .cm-selectionBackground, ::selection, .cm-selectionBackground": {
        backgroundColor: "color-mix(in srgb, var(--accent) 22%, transparent)",
      },
      ".cm-line": {
        padding: "0",
      },
    },
    { dark: false },
  );
}

export function Editor({ value, onChange, documentId, openDocumentIds, filePath, onPasteError, vimOn = false, onVimMode, viewRef: externalViewRef }: EditorProps) {
  const { t: translate } = useI18n();
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const documents = useRef<DocumentStates | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const pasteContext = useRef({ documentId, filePath, onPasteError, translate });
  pasteContext.current = { documentId, filePath, onPasteError, translate };
  // Compartment lets us swap the vim extension at runtime without rebuilding
  // the EditorState (preserves doc, history, selection, undo stack).
  const vimCompartment = useRef(new Compartment());

  useEffect(() => {
    if (!hostRef.current) return;

    const createState = (doc: string) => EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        bracketMatching(),
        syntaxHighlighting(mdHighlight, { fallback: true }),
        markdown(),
        EditorView.domEventHandlers({
          paste(event, view) {
            if (view.state.readOnly) return false;
            const image = clipboardImage(event.clipboardData);
            if (!image) return false;
            const context = pasteContext.current;
            const report = (key: string) => context.onPasteError(context.translate(key));
            const path = context.filePath;
            if (!path || !isMarkdownPath(path)) {
              report("app.pasteImageNeedsSave");
              return true;
            }
            if (image.size > MAX_CLIPBOARD_IMAGE_BYTES) {
              report("app.pasteImageTooLarge");
              return true;
            }

            const { doc, selection } = view.state;
            const { from, to } = selection.main;
            const stillEditing = () => viewRef.current === view && view.state.doc === doc
              && pasteContext.current.documentId === context.documentId && pasteContext.current.filePath === path;
            void (async () => {
              try {
                const bytes = await image.arrayBuffer();
                if (!stillEditing()) {
                  report("app.pasteImageChanged");
                  return;
                }
                const name = await saveClipboardImage(path, bytes);
                if (!stillEditing()) {
                  await remove(joinPath(dirname(path), name));
                  report("app.pasteImageChanged");
                  return;
                }
                const insert = `![${context.translate("app.pastedImageAlt")}](./${name})`;
                view.dispatch({
                  changes: { from, to, insert },
                  selection: { anchor: from + insert.length },
                  userEvent: "input.paste",
                  scrollIntoView: true,
                });
              } catch (err) {
                console.error("marka.md: failed to paste image", err);
                report("app.pasteImageFailed");
              }
            })();
            return true;
          },
        }),
        EditorView.lineWrapping,
        search({ top: true }),
        // vim slot — empty until user toggles vimOn (#23)
        vimCompartment.current.of([]),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
        buildTheme(),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    documents.current = new DocumentStates(documentId, createState);
    const view = new EditorView({ state: createState(value), parent: hostRef.current });
    viewRef.current = view;
    if (externalViewRef) externalViewRef.current = view;

    return () => {
      view.destroy();
      documents.current = null;
      viewRef.current = null;
      if (externalViewRef) externalViewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A tab switch is not an edit. Swap states before syncing the text, even
  // when both tabs have identical contents.
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!view || !documents.current) return;
    const next = documents.current.switchTo(documentId, value, view.state);
    if (next) view.setState(next);
    documents.current.retain(openDocumentIds);
  }, [documentId, openDocumentIds, value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  // vim mode toggle (#23). Lazy-loads @replit/codemirror-vim on first enable
  // so non-vim users don't pay the ~200KB cost. Persists across re-renders via
  // the Compartment.reconfigure effect — doc + history are preserved.
  // Wires `vim-mode-change` signal from the legacy CM adapter through onVimMode.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const compartment = vimCompartment.current;
    let cancelled = false;
    let detach: (() => void) | undefined;
    if (vimOn) {
      void import("@replit/codemirror-vim")
        .then(({ vim, getCM }) => {
          if (cancelled) return;
          view.dispatch({ effects: compartment.reconfigure(vim()) });
          // attach mode-change listener via legacy CodeMirror adapter
          const cm = getCM(view);
          if (cm && onVimMode) {
            onVimMode("normal"); // vim starts in normal mode
            const handler = (e: { mode: string }) => {
              const m = e.mode as "normal" | "insert" | "visual" | "replace";
              onVimMode(m);
            };
            cm.on("vim-mode-change", handler);
            detach = () => cm.off("vim-mode-change", handler);
          }
        })
        .catch((err) => {
          if (cancelled) return;
          console.error("marka.md: failed to load vim mode", err);
        });
    } else {
      view.dispatch({ effects: compartment.reconfigure([]) });
      onVimMode?.(null);
    }
    return () => {
      cancelled = true;
      detach?.();
    };
  }, [documentId, vimOn, onVimMode]);

  return <div ref={hostRef} className="mdv-editor" />;
}
