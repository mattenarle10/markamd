import type { EditorState } from "@codemirror/state";

/** The view owns the active state. Only inactive, open tabs need a snapshot. */
export class DocumentStates {
  private readonly inactive = new Map<string, EditorState>();
  private activeId: string;
  private readonly create: (doc: string) => EditorState;

  constructor(activeId: string, create: (doc: string) => EditorState) {
    this.activeId = activeId;
    this.create = create;
  }

  switchTo(id: string, value: string, current: EditorState): EditorState | null {
    if (id === this.activeId) return null;
    this.inactive.set(this.activeId, current);
    this.activeId = id;
    const saved = this.inactive.get(id);
    this.inactive.delete(id);
    // Never restore stale text if the file changed while the tab was inactive.
    return saved?.doc.toString() === value ? saved : this.create(value);
  }

  retain(openIds: string[]) {
    if (!this.inactive.size) return;
    const open = new Set(openIds);
    for (const id of this.inactive.keys()) {
      if (!open.has(id)) this.inactive.delete(id);
    }
  }
}
