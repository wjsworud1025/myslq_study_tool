import { useEffect, useRef, useState } from "react";
import {
  EditorView,
  hoverTooltip,
  showTooltip,
  keymap,
  Decoration,
  type Tooltip,
} from "@codemirror/view";
import {
  EditorState,
  Compartment,
  StateEffect,
  StateField,
  Prec,
} from "@codemirror/state";
import { basicSetup } from "codemirror";
import { mysqlCompletion, functionHints } from './function-completion';
import { indentWithTab } from "@codemirror/commands";
import { acceptCompletion } from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import { help, helpAt, helpMask, helpSelection } from "../shared/help.mjs";
import { executionRange } from "../shared/sql.mjs";
import { sqlChecker } from './sql-checker';
import { setDiagnostics } from '@codemirror/lint';
import {sqlColors} from './sql-colors';
const executionMark = StateEffect.define<{ from: number; to: number }>();
const selectedHelp = StateEffect.define<Tooltip | null>();
const selectedHelpField = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    if (tr.docChanged || tr.selection) value = null;
    for (const effect of tr.effects)
      if (effect.is(selectedHelp)) value = effect.value;
    return value;
  },
  provide: (field) => showTooltip.from(field),
});
function helpPopup(
  items: any[],
  onHelp: (h: any) => void,
  onClose?: () => void,
) {
  const dom = document.createElement("div");
  dom.className = "sql-tooltip";
  dom.setAttribute("role", "dialog");
  dom.setAttribute("aria-label", "SQL 용어 설명");
  const body = document.createElement("div");
  if (onClose)
    dom.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    });
  function render(found: any) {
    body.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = found.title;
    const desc = document.createElement("p");
    desc.textContent = found.description;
    const code = document.createElement("code");
    code.textContent = found.example;
    const pin = document.createElement("button");
    pin.textContent = "설명 패널에 고정 →";
    pin.onclick = () => onHelp(found);
    body.append(title, desc, code, pin);
    if (found.originalText) {
      const details = document.createElement("details"),
        summary = document.createElement("summary"),
        pre = document.createElement("pre");
      summary.textContent = "영문 원문 참고";
      pre.textContent = found.originalText;
      details.append(summary, pre);
      body.append(details);
    }
    if (found.related?.length > 1) {
      const related = document.createElement("select");
      related.setAttribute("aria-label", "관련 공식 도움말");
      const first = document.createElement("option");
      first.textContent = "관련 도움말 선택";
      first.value = "";
      related.append(first);
      for (const key of found.related) {
        const option = document.createElement("option");
        option.value = key;
        option.textContent = key;
        related.append(option);
      }
      related.onchange = () => {
        if (related.value) render(help[related.value]);
      };
      body.append(related);
    }
  }
  if (items.length > 1) {
    const select = document.createElement("select");
    select.setAttribute("aria-label", "선택 영역의 용어");
    items.forEach((h, i) => {
      const option = document.createElement("option");
      option.value = String(i);
      option.textContent = h.key;
      select.append(option);
    });
    select.onchange = () => render(items[Number(select.value)]);
    dom.append(select);
  }
  if (onClose) {
    const close = document.createElement("button");
    close.className = "help-popup-close";
    close.setAttribute("aria-label", "용어 설명 닫기");
    close.textContent = "닫기 ×";
    close.onclick = onClose;
    dom.append(close);
  }
  render(items[0]);
  dom.append(body);
  return { dom };
}
const markedRange = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    if (transaction.docChanged) value = Decoration.none;
    for (const effect of transaction.effects)
      if (effect.is(executionMark))
        value = Decoration.set([
          Decoration.mark({ class: "executing-range" }).range(
            effect.value.from,
            effect.value.to,
          ),
        ]);
    return value;
  },
  provide: (field) => EditorView.decorations.from(field),
});
export function highlightExecution(view: EditorView, from: number, to: number) {
  if (to > from) view.dispatch({ effects: executionMark.of({ from, to }) });
}
export function Editor({
  value,
  onChange,
  onReady,
  onHelp,
  onObjectHelp,
  onSelection,
  onRun,
  onAsk,
  sqlMode = "",
  schema,
  theme,
  fontSize,
  hover,
  delay,
  checkSyntax = true,
}: {
  value: string;
  onChange: (s: string) => void;
  onReady: (v: EditorView) => void;
  onHelp: (h: any) => void;
  onObjectHelp: (name: string) => Promise<any>;
  onSelection: (selected: boolean) => void;
  onRun: () => void;
  onAsk: (sql: string) => void;
  sqlMode?: string;
  schema: Record<string, string[]>;
  theme: string;
  fontSize: number;
  hover: boolean;
  delay: number;
  checkSyntax?: boolean;
}) {
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    sql: string;
  } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);
  const host = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | undefined>(undefined),
    callbacks = useRef({
      onChange,
      onHelp,
      onObjectHelp,
      onSelection,
      onRun,
      onReady,
    }),
    language = useRef(new Compartment()),
    appearance = useRef(new Compartment()),
    tips = useRef(new Compartment());
  const checker = useRef(new Compartment());
  const modeRef = useRef(sqlMode);
  modeRef.current = sqlMode;
  callbacks.current = {
    onChange,
    onHelp,
    onObjectHelp,
    onSelection,
    onRun,
    onReady,
  };
  function tooltip() {
    return hoverTooltip(
      async (v, pos) => {
        if (v.composing || v.state.field(selectedHelpField)) return null;
        const node = syntaxTree(v.state).resolveInner(pos, -1);
        if (/Comment|String/.test(node.name)) return null;
        const line = v.state.doc.lineAt(pos),
          local = pos - line.from;
        const text = v.state.doc.toString();
        let found: any = helpAt(
          text,
          pos,
          helpMask(text, {
            noBackslashEscapes: modeRef.current.includes(
              "NO_BACKSLASH_ESCAPES",
            ),
          }),
        );
        if (!found) {
          const tokens = [
            ...line.text.matchAll(/[`\p{L}\p{N}_]+(?:\.[`\p{L}\p{N}_]+)?/gu),
          ];
          const token = tokens.find(
            (m) => local >= m.index! && local <= m.index! + m[0].length,
          );
          if (token) {
            const object = await callbacks.current.onObjectHelp(
              token[0].replaceAll("`", ""),
            );
            if (object)
              found = {
                ...object,
                from: line.from + token.index!,
                to: line.from + token.index! + token[0].length,
              };
          }
        }
        if (!found) return null;
        return {
          pos: found.from,
          end: found.to,
          above: true,
          create: () => helpPopup([found], (h) => callbacks.current.onHelp(h)),
        };
      },
      { hoverTime: delay },
    );
  }
  const style = () =>
    EditorView.theme(
      {
        "&": {
          height: "100%",
          fontSize: fontSize + "px",
          backgroundColor: "var(--editor)",
          color: "var(--text)",
        },
        ".cm-scroller": {
          fontFamily: 'Consolas, "D2Coding", monospace',
          lineHeight: "1.85",
        },
        ".cm-content": { padding: "20px 0" },
        ".cm-line": { padding: "0 22px" },
        ".cm-gutters": {
          backgroundColor: "var(--editor)",
          color: "var(--muted)",
          border: "none",
          minWidth: "48px",
        },
        ".cm-activeLine": {
          backgroundColor: "var(--editor-active-line)",
        },
        ".cm-activeLineGutter": {
          backgroundColor: "var(--hover)",
        },
        ".cm-cursor": { borderLeftColor: "var(--accent)" },
        ".cm-selectionBackground,&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground":
          {
            backgroundColor: "var(--editor-selection)",
          },
        ".cm-panels,.cm-tooltip": {
          backgroundColor: "var(--panel)",
          color: "var(--text)",
          borderColor: "var(--border)",
        },
        ".cm-searchMatch": { backgroundColor: "#59672b80" },
        ".cm-tooltip-lint": { maxWidth: 'min(440px, 80vw)', whiteSpace: 'normal' },
        ".cm-diagnostic": { fontSize: '13px', lineHeight: '1.65', overflowWrap: 'anywhere' },
      },
      { dark: theme === "dark" },
    );
  useEffect(() => {
    let changeTimer: ReturnType<typeof setTimeout> | undefined;
    let selectionTimer: ReturnType<typeof setTimeout> | undefined;
    let dragging = false;
    const queueSelectionHelp = (editor: EditorView) => {
      clearTimeout(selectionTimer);
      selectionTimer = setTimeout(() => {
        if (dragging || editor.composing || !editor.hasFocus) return;
        const selection = editor.state.selection.main;
        if (selection.empty) return;
        const text = editor.state.doc.toString();
        const items = helpSelection(
          text,
          selection.from,
          selection.to,
          helpMask(text, {
            noBackslashEscapes: modeRef.current.includes(
              "NO_BACKSLASH_ESCAPES",
            ),
          }),
        );
        if (!items.length) return;
        editor.dispatch({
          effects: selectedHelp.of({
            pos: selection.from,
            end: selection.to,
            above: true,
            create: () =>
              helpPopup(
                items,
                (h) => callbacks.current.onHelp(h),
                () => editor.dispatch({ effects: selectedHelp.of(null) }),
              ),
          }),
        });
      }, 180);
    };
    let changed = false;
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          sqlColors,
          functionHints(() => modeRef.current),
          checker.current.of(checkSyntax ? sqlChecker(sqlMode) : []),
          markedRange,
          selectedHelpField,
          EditorView.domEventHandlers({
            mousedown: () => {
              dragging = true;
            },
            blur: (event, editor) => {
              if (!(
                event.relatedTarget instanceof Element &&
                event.relatedTarget.closest(".sql-tooltip")
              )) {
                clearTimeout(selectionTimer);
                editor.dispatch({ effects: selectedHelp.of(null) });
              }
            },
          }),
          Prec.highest(
            keymap.of([
              {
                key: "Escape",
                run: (editor) => {
                  if (!editor.state.field(selectedHelpField)) return false;
                  editor.dispatch({ effects: selectedHelp.of(null) });
                  return true;
                },
              },
              { key: "Tab", run: acceptCompletion },
              { key: "Enter", run: acceptCompletion },
              indentWithTab,
              {
                key: "Ctrl-Enter",
                run: () => {
                  callbacks.current.onRun();
                  return true;
                },
              },
              {
                key: "Mod-Shift-h",
                run: (v) => {
                  const p = v.state.selection.main.head;
                  const h = helpAt(
                    v.state.doc.toString(),
                    p,
                    helpMask(v.state.doc.toString(), {
                      noBackslashEscapes: modeRef.current.includes(
                        "NO_BACKSLASH_ESCAPES",
                      ),
                    }),
                  );
                  if (h) callbacks.current.onHelp(h);
                  return true;
                },
              },
            ]),
          ),
          language.current.of(mysqlCompletion(schema)),
          appearance.current.of(style()),
          tips.current.of(hover ? tooltip() : []),
          EditorView.updateListener.of((update) => {
            if (update.selectionSet || update.docChanged)
              queueSelectionHelp(update.view);
            if (update.selectionSet || update.docChanged)
              callbacks.current.onSelection(!update.state.selection.main.empty);
            if (update.docChanged) {
              changed = true;
              clearTimeout(changeTimer);
              changeTimer = setTimeout(() => {
                changed = false;
                callbacks.current.onChange(update.view.state.doc.toString());
              }, 150);
            }
          }),
          EditorView.contentAttributes.of({
            "aria-label": "SQL 에디터",
            spellcheck: "false",
          }),
        ],
      }),
    });
    view.current = v;
    const release = () => {
      if (dragging) {
        dragging = false;
        queueSelectionHelp(v);
      }
    };
    window.addEventListener("mouseup", release);
    callbacks.current.onReady(v);
    callbacks.current.onSelection(!v.state.selection.main.empty);
    return () => {
      clearTimeout(changeTimer);
      clearTimeout(selectionTimer);
      window.removeEventListener("mouseup", release);
      if (changed) callbacks.current.onChange(v.state.doc.toString());
      v.destroy();
    };
  }, []);
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value)
      v.dispatch({
        changes: { from: 0, to: v.state.doc.length, insert: value },
      });
  }, [value]);
  useEffect(() => {
    view.current?.dispatch({
      effects: language.current.reconfigure(mysqlCompletion(schema)),
    });
  }, [schema]);
  useEffect(() => {
    view.current?.dispatch({
      effects: appearance.current.reconfigure(style()),
    });
  }, [theme, fontSize]);
  useEffect(() => {
    view.current?.dispatch({
      effects: tips.current.reconfigure(hover ? tooltip() : []),
    });
  }, [hover, delay]);
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.dispatch(setDiagnostics(v.state, []));
    v.dispatch({ effects: checker.current.reconfigure(checkSyntax ? sqlChecker(sqlMode) : []) });
  }, [checkSyntax, sqlMode]);
  return (
    <>
      <div
        className="editor-host"
        ref={host}
        onContextMenu={(e) => {
          e.preventDefault();
          const v = view.current;
          if (!v) return;
          const source = v.state.doc.toString(),
            selection = v.state.selection.main;
          const pos =
            v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? selection.head;
          const sql = selection.empty
            ? executionRange(source, pos, pos, "current", {
                noBackslashEscapes: sqlMode.includes("NO_BACKSLASH_ESCAPES"),
              })[0]?.sql || ""
            : source.slice(selection.from, selection.to);
          setMenu({
            x: Math.max(8, Math.min(e.clientX, window.innerWidth - 190)),
            y: Math.max(8, Math.min(e.clientY, window.innerHeight - 60)),
            sql,
          });
        }}
      />
      {menu && (
        <div
          className="sql-context-menu"
          role="menu"
          aria-label="쿼리 메뉴"
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            role="menuitem"
            autoFocus
            disabled={!menu.sql.trim()}
            onClick={() => {
              onAsk(menu.sql);
              setMenu(null);
            }}
          >
            AI에게 질문하기
          </button>
        </div>
      )}
    </>
  );
}
