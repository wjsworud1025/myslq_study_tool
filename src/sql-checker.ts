import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { lintGutter, setDiagnostics } from '@codemirror/lint';

export function sqlChecker(mode: string) {
  return [lintGutter(), ViewPlugin.fromClass(class {
    worker?: Worker;
    timer?: ReturnType<typeof setTimeout>;
    watchdog?: ReturnType<typeof setTimeout>;
    id = 0;
    destroyed = false;
    constructor(readonly view: EditorView) { this.queue(); }
    clear() { this.view.dispatch(setDiagnostics(this.view.state, [])); }
    queue() {
      this.id++;
      clearTimeout(this.timer);
      clearTimeout(this.watchdog);
      // Terminate outdated work as well as ignoring outdated responses.
      this.worker?.terminate();
      this.worker = undefined;
      this.timer = setTimeout(() => {
        if (this.view.composing) { this.queue(); return; }
        this.clear();
        const sql = this.view.state.doc.toString();
        if (!sql.trim()) return;
        const id = this.id;
        const failed = () => {
          if (this.destroyed || id !== this.id) return;
          this.worker?.terminate();
          clearTimeout(this.watchdog);
          this.view.dispatch(setDiagnostics(this.view.state, [{ from: 0, to: Math.min(1, sql.length), severity: 'warning', message: '자동 문법 검사를 완료하지 못했습니다. SQL 실행은 가능합니다. 편집하면 다시 검사합니다.' }]));
        };
        try {
          const worker = this.worker = new Worker(new URL('./sql-checker.worker.ts', import.meta.url), { type: 'module' });
          worker.onmessage = ({ data }) => {
            if (this.destroyed || data.id !== this.id) return;
            clearTimeout(this.watchdog);
            if (data.failed) { failed(); return; }
            this.view.dispatch(setDiagnostics(this.view.state, data.diagnostics));
            worker.terminate();
            this.worker = undefined;
          };
          worker.onerror = failed;
          this.watchdog = setTimeout(failed, 5000);
          worker.postMessage({ id, sql, mode });
        } catch { failed(); }
      }, 600);
    }
    update(update: ViewUpdate) {
      if (update.docChanged) {
        this.queue();
        // Dispatch outside the current editor update.
        const id = this.id;
        queueMicrotask(() => { if (!this.destroyed && id === this.id) this.clear(); });
      }
    }
    destroy() {
      this.destroyed = true;
      clearTimeout(this.timer);
      clearTimeout(this.watchdog);
      this.worker?.terminate();
    }
  })];
}
