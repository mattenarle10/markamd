import { expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import { history, redo, undo, undoDepth } from "@codemirror/commands";
import { DocumentStates } from "../src/components/editor/document-states";

const create = (doc: string) => EditorState.create({ doc, extensions: [history()] });

test("each tab keeps its own selection, undo and redo even with identical text", () => {
  const tabs = new DocumentStates("a", create);
  let state = create("a").update({ changes: { from: 1, insert: "b" }, selection: { anchor: 2 } }).state;
  const target = {
    get state() { return state; },
    dispatch: (tr: import("@codemirror/state").Transaction) => { state = tr.state; },
  };
  state = tabs.switchTo("b", "ab", state)!;
  expect(undo(target)).toBe(false);
  state = state.update({ changes: { from: 2, insert: "c" } }).state;
  state = tabs.switchTo("a", "ab", state)!;
  expect(state.selection.main.head).toBe(2);
  expect(undo(target)).toBe(true);
  expect(state.doc.toString()).toBe("a");
  state = tabs.switchTo("b", "abc", state)!;
  expect(undo(target)).toBe(true);
  expect(state.doc.toString()).toBe("ab");
  expect(undo(target)).toBe(false);
  state = tabs.switchTo("a", "a", state)!;
  expect(redo(target)).toBe(true);
  expect(state.doc.toString()).toBe("ab");
});

test("closed tabs and replaced content cannot restore old history", () => {
  const tabs = new DocumentStates("a", create);
  const a = create("a").update({ changes: { from: 1, insert: "!" } }).state;
  const b = tabs.switchTo("b", "b", a)!;
  tabs.retain(["b"]);
  expect(undoDepth(tabs.switchTo("a", "a!", b)!)).toBe(0);
  tabs.switchTo("b", "b", a);
  const fresh = tabs.switchTo("a", "updated", b)!;
  expect(fresh.doc.toString()).toBe("updated");
  expect(undoDepth(fresh)).toBe(0);
  expect(tabs.switchTo("a", "updated", fresh)).toBeNull();
});
