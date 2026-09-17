import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {HelpSearch} from './HelpSearch';
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowRight,
  BookOpen,
  BracketsCurly,
  Check,
  CheckCircle,
  CaretDown,
  Clock,
  Code,
  Database,
  Download,
  FileSql,
  FolderOpen,
  GearSix,
  GitBranch,
  HardDrives,
  Key,
  Lightning,
  MagnifyingGlass,
  Moon,
  Play,
  PlugsConnected,
  Plus,
  Rows,
  SidebarSimple,
  Stop,
  Sun,
  Table as TableIcon,
  Upload,
  Warning,
  X,
} from "@phosphor-icons/react";
import { EditorView } from "@codemirror/view";
import { format } from "sql-formatter";
import { api, download } from "./api";
import { saveEnvironment } from './environment';
import {AISettings,AIQuestion} from './AI';
import { Editor, highlightExecution } from "./Editor";
import { Grid, display } from "./Grid";
import {
  ConnectionDialog,
  ImportDialog,
  Modal,
  StructureDialog,
} from "./Dialogs";
import { Erd } from "./Erd";
import { executionRange, quoteId, serializeSQL } from "../shared/sql.mjs";
import { help } from "../shared/help.mjs";
import type { Cell, Job, Metadata, Result, Session, Tab } from "./types";

const starter = `-- Astara DB Studio에 오신 것을 환영합니다.\n-- 연결 후 현재 문장을 실행하세요. Ctrl + Enter\n\nSELECT\n    고객번호,\n    고객회사명,\n    담당자명,\n    도시,\n    마일리지\nFROM 고객\nORDER BY 마일리지 DESC;\n\n-- COUNT 위에 마우스를 올려 설명을 확인해 보세요.\nSELECT 도시, COUNT(*) AS 고객수\nFROM 고객\nGROUP BY 도시\nORDER BY 고객수 DESC;`;
const initialTab: Tab = {
  id: "first",
  name: "고객 분석.sql",
  sql: starter,
  kind: "sql",
};
const statusLabels: Record<string, string> = {
  running: "실행 중",
  cancelling: "취소 요청 중",
  cancelled: "취소 완료",
  success: "완료",
  error: "실행 오류",
  unknown: "결과 미확인",
  limited: "부분 수신 · 상한 도달",
  skipped: "실행 안 함",
  pending: "대기",
};
function readLocal<T>(key: string, fallback: T): T {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
    if (Array.isArray(fallback)) {
      if (!Array.isArray(value)) return fallback;
      const valid = value.filter(t => t && typeof t.id === 'string' && typeof t.name === 'string' && typeof t.sql === 'string' && ['sql','table','erd'].includes(t.kind));
      return (valid.length ? valid : fallback) as T;
    }
    return typeof value === typeof fallback ? value : fallback;
  } catch {
    return fallback;
  }
}
export default function App() {
  const savingFiles = useRef(new Set<string>());
  const editRevision = useRef(0), editingBusy = useRef(false);
  const [editBusy, setEditBusy] = useState(false);
  const [aiRequest,setAIRequest]=useState<{sql:string;source:{sessionId?:string;database:string}}|null>(null);
  const [editWarning,setEditWarning]=useState<string|null>(null);
  const [tabs, setTabs] = useState<Tab[]>(() =>
      readLocal<Tab[]>("astara-tabs", [initialTab]).map((t) => ({
        ...t,
        sessionId: undefined, handle: undefined,
      })),
    ),
    [activeId, setActiveId] = useState(() =>
      readLocal("astara-active", "first"),
    );
  const active = tabs.find((t) => t.id === activeId) || tabs[0];
  const [sessions, setSessions] = useState<Session[]>([]),
    [sessionId, setSessionId] = useState(""),
    [profiles, setProfiles] = useState<any[]>([]),
    [databases, setDatabases] = useState<string[]>([]),
    [database, setDatabase] = useState(""),
    [tables, setTables] = useState<any[]>([]),
    [routines, setRoutines] = useState<any[]>([]),
    [search, setSearch] = useState(""),
    [selectedObject, setSelectedObject] = useState(""),
    [metadataEntry, setMetadataEntry] = useState<{key:string;data:Metadata} | null>(null);
  const [jobs, setJobs] = useState<Record<string, Job>>({}),
    [tabJobs, setTabJobs] = useState<Record<string, string>>({}),
    [resultIndex, setResultIndex] = useState(0),
    [panel, setPanel] = useState("results"),
    [tableView, setTableView] = useState("데이터"),
    [message, setMessage] = useState(
      "SQL 초안은 복원됩니다. DB 세션은 새로 연결하세요.",
    );
  const [dialog, setDialog] = useState<string | null>(null),
    [confirm, setConfirm] = useState<{
      sql: string;
      warnings: string[];
      sessionId: string;
      tabId: string;
    } | null>(null),
    [historyItems, setHistoryItems] = useState<any[]>([]),
    [previewSQL, setPreviewSQL] = useState(""),
    [detail, setDetail] = useState<{
      value: Cell;
      row: Cell[];
      column: number;
      editable: boolean;
    } | null>(null),
    [editValue, setEditValue] = useState(""),
    [editNull, setEditNull] = useState(false),
    [editPreview, setEditPreview] = useState<any>(null),
    [pending, setPending] = useState(false);
  const [theme, setTheme] = useState(() => readLocal("astara-theme", "dark")),
    [fontSize, setFontSize] = useState(() => readLocal("astara-font", 14)),
    [showHelp, setShowHelp] = useState(() => readLocal("astara-help", true)),
    [helpItem, setHelpItem] = useState<any>(help.COUNT),
    [hover, setHover] = useState(() => readLocal("astara-hover", true)),
    [checkSyntax, setCheckSyntax] = useState(() => readLocal('astara-checkSyntax', true)),
    [hoverDelay, setHoverDelay] = useState(() =>
      readLocal("astara-delay", 500),
    ),
    [sidebar, setSidebar] = useState(() => readLocal('astara-sidebar', true)),
    [split, setSplit] = useState(() => readLocal("astara-split", 47)),
    [retention, setRetention] = useState(30),
    [exportScope, setExportScope] = useState("received"),
    [spreadsheetSafe, setSpreadsheetSafe] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const [project, setProject] = useState<any>(null);
  const [closedTabs,setClosedTabs]=useState<Tab[]>(()=>readLocal('astara-closed-tabs',[]));
  const [tabMenu,setTabMenu]=useState<string|null>(null);
  const [renameValue,setRenameValue]=useState('');
  const [draftStatus,setDraftStatus]=useState('초안 저장됨');
  const [autoConnect,setAutoConnect]=useState(false);
  const draggedTab = useRef<string | null>(null);
  const [tabDrop, setTabDrop] = useState<{ id: string; after: boolean } | null>(null);
  function clearTabDrag() {
    draggedTab.current = null;
    setTabDrop(null);
  }
  const editor = useRef<EditorView | null>(null),
    credentials = useRef<Record<string, any>>({}),
    polling = useRef(new Set<string>()),
    jobsRef = useRef(jobs),
    workspace = useRef<HTMLDivElement>(null);
  jobsRef.current = jobs;
  const session = sessions.find(
      (s) => s.id === (active?.sessionId || sessionId),
    ),
    job = jobs[tabJobs[active?.id]],
    result = job?.sessionId === session?.id ? job?.results[resultIndex] : undefined,
    busy = !!session?.busy;
  const metadataKey=JSON.stringify([active?.id,session?.id,active?.database,active?.table]);
  const metadata=metadataEntry?.key===metadataKey?metadataEntry.data:null;
  useEffect(() => {
    editRevision.current++;
    setDetail(null); setEditPreview(null);
  }, [active?.id, session?.id, job?.id, resultIndex]);
  const explorerKey=JSON.stringify([session?.id,database||session?.database]);
  const explorerContext=useRef(explorerKey),explorerRequest=useRef(0);
  explorerContext.current=explorerKey;
  const schema = useMemo(
    () =>
      Object.fromEntries(
        tables.map((t) => [
          t.name,
          metadata && active?.table === t.name
            ? metadata.columns.map((c) => c.name)
            : [],
        ]),
      ),
    [tables, metadata, active?.table],
  );
  const notify = (error: any) =>
    setMessage(
      typeof error === "string"
        ? error
        : (error.code ? error.code + " · " : "") + error.message,
    );
  const loadProfiles = () => api("/profiles").then(setProfiles).catch(notify);
  useEffect(() => {
    loadProfiles();
    api("/settings")
      .then((s) => setRetention(s.retentionDays))
      .catch(notify);
  }, []);
  useEffect(()=>{
    const native=window.astaraEnvironment;
    if(!native) return;
    native.status().then(s=>setAutoConnect(s.enabled)).catch(notify);
    native.restore().then(restored=>{
      if(restored) attachSession(restored.session,restored.profile);
    }).catch(e=>notify('자동 연결 실패 · 수동으로 연결하세요. '+e.message));
  },[]);
  useEffect(()=>{
    if(session?.stateKnown && session.connected) window.astaraEnvironment?.context({id:session.profileId,database:session.database}).catch(notify);
  },[session?.id,session?.database,session?.stateKnown]);
  useEffect(() => {
    setDraftStatus('초안 저장 중…');
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          "astara-tabs",
          JSON.stringify(tabs.map(({ sessionId, ...t }) => t)),
        );
        localStorage.setItem("astara-active", JSON.stringify(activeId));
        localStorage.setItem('astara-closed-tabs',JSON.stringify(closedTabs));
        saveEnvironment();
        setDraftStatus('초안 저장됨');
      } catch {
        setMessage("초안 저장 공간이 부족합니다. SQL 파일로 저장하세요.");
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [tabs, activeId, closedTabs]);
  const latestWorkspace=useRef({tabs,activeId,closedTabs,sessions,sessionId});
  latestWorkspace.current={tabs,activeId,closedTabs,sessions,sessionId};
  useEffect(()=>{
    const flush=()=>{
      const latest=latestWorkspace.current;
      const currentSQL=editor.current?.state.doc.toString();
      const drafts=latest.tabs.map(({sessionId,handle,...tab})=>tab.id===latest.activeId && tab.kind==='sql' && currentSQL!==undefined ? {...tab,sql:currentSQL}:tab);
      localStorage.setItem('astara-tabs',JSON.stringify(drafts));
      localStorage.setItem('astara-active',JSON.stringify(latest.activeId));
      localStorage.setItem('astara-closed-tabs',JSON.stringify(latest.closedTabs));
      try {saveEnvironment();} catch {}
    };
    window.addEventListener('beforeunload',flush);
    return ()=>window.removeEventListener('beforeunload',flush);
  },[]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    for (const [key, value] of Object.entries({
      theme,
      font: fontSize,
      help: showHelp,
      hover,
      checkSyntax,
      delay: hoverDelay,
      split,
      sidebar,
    }))
      localStorage.setItem("astara-" + key, JSON.stringify(value));
    try {saveEnvironment();} catch(e) {notify(e);}
  }, [theme, fontSize, showHelp, hover, hoverDelay, split, sidebar, checkSyntax]);
  async function loadMeta(refresh = false) {
    if (!session) return;
    const request=++explorerRequest.current,key=explorerKey;
    const current=()=>request===explorerRequest.current && key===explorerContext.current;
    try {
      const d = await api(
        `/meta/${session.id}${refresh ? "?refresh=true" : ""}`,
      );
      if(!current())return;
      setDatabases(d.databases);
      const name = database || session.database;
      if (name) {
        const m = await api(
          `/meta/${session.id}?database=${encodeURIComponent(name)}&refresh=${refresh}`,
        );
        if(!current())return;
        setTables(m.tables);
        setRoutines(m.routines);
      }
    } catch (e) {
      if(current())notify(e);
    }
  }
  useEffect(() => {
    setDatabases([]);setTables([]);setRoutines([]);
    loadMeta();
    return ()=>{explorerRequest.current++;};
  }, [explorerKey]);
  useEffect(() => {
    let current=true;
    setResultIndex(0);
    setTableView("데이터");
    setMetadataEntry(null);
    if (active?.kind === "table" && session)
      api(
        `/meta/${session.id}?database=${encodeURIComponent(active.database!)}&table=${encodeURIComponent(active.table!)}`,
      )
        .then(data=>{if(current)setMetadataEntry({key:metadataKey,data});})
        .catch(e=>{if(current)notify(e);});
    return ()=>{current=false;};
  }, [metadataKey]);
  function newTab(sql = "", name?: string) {
    const tab: Tab = {
      id: crypto.randomUUID(),
      name:
        name || `쿼리 ${tabs.filter((t) => t.kind === "sql").length + 1}.sql`,
      sql,
      kind: "sql",
      sessionId: session?.id,
    };
    setTabs((t) => [...t, tab]);
    setActiveId(tab.id);
    setPanel("results");
    return tab;
  }
  function attachSession(s: Session, p: any) {
    credentials.current[s.id] = p;
    setSessions((old) => [...old.filter((x) => x.id !== s.id), s]);
    setSessionId(s.id);
    setDatabase(s.database || "");
    setTabs((ts) =>
      ts.map((t) => (!t.sessionId ? { ...t, sessionId: s.id } : t)),
    );
    notify(`연결됨 · MySQL ${s.version} · 세션 S${s.threadId}`);
    window.astaraEnvironment?.status().then(s=>setAutoConnect(s.enabled)).catch(notify);
  }
  function connectToWorkspace(s: Session, p: any) {
    attachSession(s, p);
    const target = latestWorkspace.current.tabs.find(t=>t.id===latestWorkspace.current.activeId);
    const previous = latestWorkspace.current.sessions.find(x=>x.id===(target?.sessionId || latestWorkspace.current.sessionId));
    if (!target || target.kind!=='sql' || previous?.busy || previous?.inTransaction || (previous && !previous.stateKnown)) {
      const tab:Tab={id:crypto.randomUUID(),name:`${p.name || '새 연결'}.sql`,sql:'',kind:'sql',sessionId:s.id};
      setTabs(ts=>[...ts,tab]);setActiveId(tab.id);
      notify('새 연결의 SQL 탭을 열었습니다. 기존 탭의 연결과 작업은 유지됩니다.');
    } else {
      setTabs(ts=>ts.map(t=>t.id===target.id?{...t,sessionId:s.id}:t));
      setTabJobs(old=>{const next={...old};delete next[target.id];return next;});
      notify(`현재 탭 연결 변경 · ${p.name} · ${s.database || 'DB 미선택'} · S${s.threadId}`);
    }
    setMetadataEntry(null);setResultIndex(0);setPanel('results');
  }
  async function newSession() {
    if (!session) return;
    try {
      const p = credentials.current[session.id];
      const restored = p?.password === undefined && window.astaraEnvironment ? await window.astaraEnvironment.restore(p?.id) : null;
      if (p?.password === undefined && !restored) throw Error('연결 관리에서 비밀번호를 입력해 새로 연결하세요.');
      const s = restored?.session || await api("/connect", { profile: p });
      attachSession(s, p);
      const tab = newTab("-- 독립 실행 세션\n");
      setTabs((ts) =>
        ts.map((t) => (t.id === tab.id ? { ...t, sessionId: s.id } : t)),
      );
    } catch (e) {
      notify(e);
    }
  }
  function updateSession(s: Session) {
    if (!s) return;
    setSessions((old) => old.map((x) => (x.id === s.id ? s : x)));
  }
  async function poll(jobId: string) {
    if (polling.current.has(jobId)) return;
    polling.current.add(jobId);
    let offsets: number[] = [];
    let gathered: Result[] = [];
    try {
      for (;;) {
        const current: Job = await api(
          "/jobs/" +
            jobId +
            "?offsets=" +
            encodeURIComponent(JSON.stringify(offsets)),
        );
        gathered = current.results.map((r, i) => {
          const rows = [...(gathered[i]?.rows || []), ...r.rows];
          return {
            ...r,
            rows,
            complete: r.complete && rows.length >= (r.storedRows || 0),
          };
        });
        offsets = gathered.map((r) => r.rows.length);
        const combined = { ...current, results: gathered };
        setJobs((old) => {
          const next = { ...old, [jobId]: combined };
          let bytes = Object.values(next).reduce(
            (total, j) => total + (j.bytes || 0),
            0,
          );
          for (const key of Object.keys(next)) {
            if (Object.keys(next).length <= 6 && bytes <= 48 * 1024 * 1024)
              break;
            if (
              key !== jobId &&
              !["running", "cancelling"].includes(next[key].status)
            ) {
              bytes -= next[key].bytes || 0;
              delete next[key];
            }
          }
          return next;
        });
        updateSession(current.session);
        if (
          !["running", "cancelling"].includes(current.status) &&
          gathered.every(
            (r, i) => r.rows.length >= (current.results[i].storedRows || 0),
          )
        ) {
          notify(
            `${statusLabels[current.status]} · ${current.elapsedMs?.toFixed(1)} ms${current.error ? " · " + current.error.message : ""}`,
          );
          break;
        }
        await new Promise((r) =>
          setTimeout(
            r,
            gathered.some(
              (r, i) => r.rows.length < (current.results[i].storedRows || 0),
            )
              ? 10
              : 100,
          ),
        );
      }
    } catch (e) {
      notify(e);
    } finally {
      polling.current.delete(jobId);
    }
  }
  async function runSQL(
    sql: string,
    confirmed = false,
    targetTab = active.id,
    targetSession = session?.id,
  ) {
    if (!targetSession) {
      setDialog("connection");
      return;
    }
    setPending(true);
    try {
      const response = await api("/run/" + targetSession, { sql, confirmed });
      if (response.confirmationRequired) {
        setConfirm({
          sql,
          warnings: response.warnings,
          sessionId: targetSession,
          tabId: targetTab,
        });
        return;
      }
      setTabJobs((old) => ({ ...old, [targetTab]: response.jobId }));
      setResultIndex(0);
      setPanel("results");
      setSessions((old) =>
        old.map((s) =>
          s.id === targetSession ? { ...s, busy: response.jobId } : s,
        ),
      );
      notify("실행 요청을 전송했습니다.");
      void poll(response.jobId);
    } catch (e) {
      notify(e);
    } finally {
      setPending(false);
    }
  }
  function execute(mode = "current", explain = false, analyze = false) {
    if (!active) return;
    const selection = editor.current?.state.selection.main;
    const source =
      active.kind === "sql" && editor.current
        ? editor.current.state.doc.toString()
        : active.sql;
    const ranges = executionRange(
      source,
      selection?.from || 0,
      selection?.to || 0,
      mode,
      {
        noBackslashEscapes:
          session?.sqlMode?.includes("NO_BACKSLASH_ESCAPES") || false,
        ansiQuotes: session?.sqlMode?.includes("ANSI_QUOTES") || false,
      },
    );
    if (!ranges.length) {
      notify("실행할 SQL이 없습니다.");
      return;
    }
    if (mode !== "all" && editor.current) {
      highlightExecution(editor.current, ranges[0].from, ranges.at(-1)!.to);
    }
    let text = mode === "all" ? source : serializeSQL(ranges);
    if (explain)
      text = (analyze ? "EXPLAIN ANALYZE " : "EXPLAIN ") + ranges[0].sql;
    runSQL(text);
  }
  async function openTable(name: string) {
    if (!session) return;
    let tab = tabs.find(
      (t) =>
        t.kind === "table" &&
        t.table === name &&
        t.database === database &&
        t.sessionId === session.id,
    );
    if (!tab) {
      tab = {
        id: crypto.randomUUID(),
        name,
        sql: `SELECT * FROM ${quoteId(database)}.${quoteId(name)} LIMIT 500;`,
        kind: "table",
        table: name,
        database,
        sessionId: session.id,
      };
      setTabs((ts) => [...ts, tab!]);
    }
    setActiveId(tab.id);
    setSelectedObject(name);
    if (!tabJobs[tab.id]) runSQL(tab.sql, false, tab.id, session.id);
  }
  function openErd() {
    if (!session) return;
    const tab: Tab = {
      id: crypto.randomUUID(),
      name: database + " · ERD",
      kind: "erd",
      sql: "",
      database,
      sessionId: session.id,
    };
    setTabs((ts) => [...ts, tab]);
    setActiveId(tab.id);
  }
  async function objectHelp(name: string) {
    if (!session) return null;
    const parts = name.split("."),
      tableName = tables.some((t) => t.name === parts[0])
        ? parts[0]
        : active.table;
    if (!tableName) return null;
    const columnName =
      parts.length === 2 ? parts[1] : name === tableName ? null : name;
    try {
      const m: Metadata = await api(
        "/meta/" +
          session.id +
          "?database=" +
          encodeURIComponent(database) +
          "&table=" +
          encodeURIComponent(tableName),
      );
      if (columnName) {
        const c = m.columns.find((c) => c.name === columnName);
        if (!c) return null;
        return {
          title: tableName + "." + c.name,
          description:
            "타입 " +
            c.type +
            " · NULL " +
            (c.nullable ? "허용" : "허용 안 함"),
          syntax:
            "기본값: " +
            display(c.default ?? null) +
            " · 키: " +
            (c.key || "없음"),
          example: c.comment || "컬럼 주석 없음",
          caution:
            m.keys
              .filter((k) => k.column === c.name && k.referencedTable)
              .map(
                (k) => "FK → " + k.referencedTable + "." + k.referencedColumn,
              )
              .join(" / ") || "정의된 외래 키 없음",
        };
      }
      return {
        title: database + "." + tableName,
        description:
          tables.find((t) => t.name === tableName)?.comment ||
          "실제 DB 메타데이터",
        syntax: m.columns.map((c) => c.name + " " + c.type).join("\n"),
        example:
          "SELECT * FROM " +
          quoteId(database) +
          "." +
          quoteId(tableName) +
          " LIMIT 500;",
        caution:
          "PK: " +
          (m.columns
            .filter((c) => c.key === "PRI")
            .map((c) => c.name)
            .join(", ") || "없음") +
          " · 조회 " +
          new Date(m.fetchedAt).toLocaleTimeString(),
      };
    } catch {
      return null;
    }
  }
  function closeTab(id: string) {
    if (tabs.length === 1) return;
    const t = tabs.find((t) => t.id === id);
    if(t?.pinned) {notify('고정한 탭은 고정 해제 후 닫으세요.');return;}
    if (t?.sessionId && sessions.find((s) => s.id === t.sessionId)?.busy) {
      notify("실행 중인 세션의 탭은 작업 완료 후 닫으세요.");
      return;
    }
    if(t) setClosedTabs(old=>[{...t,sql:t.id===activeId && t.kind==='sql' ? editor.current?.state.doc.toString() ?? t.sql : t.sql},...old].slice(0,10));
    setTabs((ts) => ts.filter((t) => t.id !== id));
    if (activeId === id) setActiveId(tabs.find((t) => t.id !== id)!.id);
  }
  async function showHistory() {
    try {
      setHistoryItems(await api("/history"));
      setDialog("history");
    } catch (e) {
      notify(e);
    }
  }
  function viewCell(row: Cell[], column: number) {
    editRevision.current++;
    const value = row[column],
      editable =
        active.kind === "table" &&
        !!metadata?.columns.some((c) => c.key === "PRI") &&
        !!result?.columns.every((c) => c.table === active.table) &&
        !busy &&
        typeof value !== "object";
    setDetail({
      value,
      row,
      column,
      editable:
        editable ||
        (value === null &&
          active.kind === "table" &&
          !!metadata?.columns.some((c) => c.key === "PRI") &&
          !busy),
    });
    setEditValue(value === null ? "" : display(value));
    setEditNull(value === null);
    setEditPreview(null);
  }
  function editBody() {
    return {
      database: active.database,
      sourceJobId: job?.id,
      table: active.table,
      original: Object.fromEntries(
        result!.columns.map((c, i) => [c.name, detail!.row[i]]),
      ),
      changes: [
        {
          column: result!.columns[detail!.column].name,
          value: editNull ? null : editValue,
        },
      ],
    };
  }
  async function previewEdit() {
    if (editingBusy.current) return;
    const revision = editRevision.current, body = editBody(), target = session!.id;
    editingBusy.current = true; setEditBusy(true);
    try {
      const response = await api("/edit/" + target, body);
      if (revision === editRevision.current) setEditPreview({...response, body, target, revision});
    } catch (e) {
      notify(e);
    } finally {
      editingBusy.current = false; setEditBusy(false);
    }
  }
  async function applyEdit() {
    if (editingBusy.current || !editPreview || editPreview.revision !== editRevision.current || editPreview.target !== session?.id) return;
    const reviewed = editPreview;
    editingBusy.current = true; setEditBusy(true); setEditPreview(null);
    try {
      const r = await api("/edit/" + reviewed.target, {
        ...reviewed.body,
        confirmed: true,
      });
      setDetail(null);
      if(r.warnings?.length)setEditWarning(r.warnings.join(' '));
      notify(
        [`변경 SQL 적용 · ${r.affectedRows}행 · 세션의 COMMIT 상태를 확인하세요.`, ...(r.warnings||[])].join(' '),
      );
      runSQL(active.sql);
      api("/sessions").then(setSessions);
    } catch (e) {
      notify(e);
    } finally {
      editingBusy.current = false; setEditBusy(false);
    }
  }
  async function saveFile() {
    if (savingFiles.current.has(active.id)) return;
    savingFiles.current.add(active.id);
    try {
      const sql =
        active.kind === "sql" && editor.current
          ? editor.current.state.doc.toString()
          : active.sql;
      if (window.astaraFiles) {
        const result = await window.astaraFiles.saveSQL(
          sql,
          active.name,
          active.handle,
        );
        if (result) {
          setTabs((ts) =>
            ts.map((t) => (t.id === active.id ? { ...t, ...result, savedSQL: sql } : t)),
          );
          notify("저장 완료 · " + result.path);
        }
      } else
        download(
          active.name.endsWith(".sql") ? active.name : active.name + ".sql",
          sql,
        );
    } catch (e) {
      notify(e);
    } finally {
      savingFiles.current.delete(active.id);
    }
  }
  async function openProject() {
    try {
      const result = await window.astaraFiles?.openProject();
      if (result) {
        setProject({ ...result, profileId: session?.profileId });
        localStorage.setItem(
          "astara-project",
          JSON.stringify({
            name: result.name,
            root: result.root,
            profileId: session?.profileId,
          }),
        );
        notify(
          "프로젝트 SQL 폴더를 열었습니다. 파일 선택은 실행하지 않습니다.",
        );
      }
    } catch (e) {
      notify(e);
    }
  }
  async function readProject(handle: string) {
    try {
      const file = await window.astaraFiles!.readProjectFile(handle);
      const tab = newTab(file.sql, file.name);
      setTabs((ts) =>
        ts.map((t) =>
          t.id === tab.id ? { ...t, handle: file.handle, path: file.path, savedSQL: file.sql } : t,
        ),
      );
    } catch (e) {
      notify(e);
    }
  }
  async function importFile() {
    if (window.astaraFiles) {
      try {
        const file = await window.astaraFiles.openSQL();
        if (file) {
          const tab = newTab(file.sql, file.name);
          setTabs((ts) =>
            ts.map((t) =>
              t.id === tab.id
                ? { ...t, handle: file.handle, path: file.path, savedSQL: file.sql }
                : t,
            ),
          );
        }
      } catch (e) {
        notify(e);
      }
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".sql,.txt";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (f) newTab(await f.text(), f.name);
    };
    input.click();
  }
  function formatSQL() {
    try {
      const formatted = format(
        active.kind === "sql" && editor.current
          ? editor.current.state.doc.toString()
          : active.sql,
        { language: "mysql", tabWidth: 4, keywordCase: "upper" },
      );
      setTabs((ts) =>
        ts.map((t) => (t.id === active.id ? { ...t, sql: formatted } : t)),
      );
      notify("SQL 포맷팅 완료");
    } catch (e) {
      notify(e);
    }
  }
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveFile();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        if (event.shiftKey) void openProject();
        else void importFile();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [active]);
  const canAnalyze =
    !!session &&
    ((/^8\./.test(session.version) &&
      Number(session.version.split(".")[1]) >= 4) ||
      (/^8\.0\./.test(session.version) &&
        Number(session.version.split(".")[2]) >= 18));
  return (
    <div className="app">
      <header className="titlebar">
        <div className="brand-mark">
          <Database weight="duotone" />
        </div>
        <strong>
          ASTARA <span>DB STUDIO</span>
        </strong>
        <span className="title-divider" />
        <span className="workspace-label">SQL 작업 공간</span>
        <div className="spacer" />
        <span className="version">LOCAL WORKSPACE</span>
        <button
          className="icon-button"
          aria-label="테마 변경"
          onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        >
          {theme === "dark" ? <Sun /> : <Moon />}
        </button>
        <button
          className="icon-button"
          aria-label="설정"
          onClick={() => setDialog("settings")}
        >
          <GearSix />
        </button>
      </header>
      <nav className="menubar">
        <button onClick={() => newTab()}>새 SQL</button>
        <button onClick={importFile}>파일 열기</button>
        <button onClick={saveFile}>저장</button>
        {window.astaraFiles && (
          <button onClick={openProject}>프로젝트 열기</button>
        )}
        <button onClick={showHistory}>히스토리</button>
        {window.astaraEnvironment && <button onClick={()=>window.astaraEnvironment!.manual().catch(notify)} title="PDF 사용 설명서 열기">사용 설명서</button>}
        <button onClick={()=>setDialog('shortcuts')}>단축키</button>
        <button disabled={!closedTabs.length} onClick={()=>{
          const restored={...closedTabs[0],id:crypto.randomUUID(),sessionId:session?.id,handle:undefined};
          setTabs(old=>[...old,restored]);setActiveId(restored.id);setClosedTabs(old=>old.slice(1));
        }}>닫은 탭 복원</button>
        <button
          onClick={() => {
            setShowHelp((v) => !v);
          }}
        >
          도움말
        </button>
        <div className="spacer" />
        <span>
          <span className={session ? "status-dot" : "status-dot off"} />
          {session ? `MySQL ${session.version}` : "연결되지 않음"}
        </span>
      </nav>
      <div
        className="main-layout"
        style={{
          gridTemplateColumns: `${sidebar ? "242px" : "0px"} minmax(0,1fr) ${showHelp ? "290px" : "0px"}`,
        }}
      >
        <aside className="explorer" aria-label="DB 탐색기">
          <div className="section-title">
            <span>탐색기</span>
            <button
              aria-label="연결 추가"
              className="icon-button"
              onClick={() => setDialog("connection")}
            >
              <Plus />
            </button>
          </div>
          <button
            className="connection-card"
            onClick={() => setDialog("connection")}
          >
            <HardDrives size={21} />
            <span>
              <strong>{session?.name || "MySQL에 연결"}</strong>
              <small>
                {session
                  ? `${credentials.current[session.id]?.host || "연결됨"}:${credentials.current[session.id]?.port || 3306}`
                  : "연결 프로필을 추가하세요"}
              </small>
            </span>
            <CaretDown />
          </button>
          <div className="explorer-search">
            <MagnifyingGlass />
            <input
              aria-label="객체 검색"
              placeholder="테이블 검색…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <kbd>⌕</kbd>
          </div>
          <div className="tree-heading">
            <span>DATABASES</span>
            <button
              className="icon-button"
              aria-label="탐색기 새로고침"
              disabled={!session}
              onClick={() => loadMeta(true)}
            >
              <ArrowClockwise />
            </button>
          </div>
          {!session ? (
            <div className="explorer-empty">
              <Database size={32} />
              <p>
                실제 데이터베이스를
                <br />
                연결해 작업을 시작하세요.
              </p>
              <button onClick={() => setDialog("connection")}>
                연결 관리 <ArrowRight />
              </button>
            </div>
          ) : (
            <>
              <select
                className="database-select"
                aria-label="탐색 DB"
                value={database}
                onChange={(e) => {
                  setDatabase(e.target.value);
                }}
              >
                {!database && <option value="">DB 선택</option>}
                {databases.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <div className="tree-heading">
                <span>
                  <CaretDown /> 테이블 · 뷰
                </span>
                <span>{tables.length}</span>
              </div>
              <div className="object-list">
                {tables
                  .filter((t) =>
                    t.name.toLowerCase().includes(search.toLowerCase()),
                  )
                  .map((t) => (
                    <button
                      key={t.name}
                      className={
                        selectedObject === t.name ? "object selected" : "object"
                      }
                      onClick={() => setSelectedObject(t.name)}
                      onDoubleClick={() => openTable(t.name)}
                      title={t.comment || t.type}
                    >
                      <TableIcon
                        weight={
                          selectedObject === t.name ? "duotone" : "regular"
                        }
                      />
                      <span>{t.name}</span>
                      {t.type === "VIEW" && <small>VIEW</small>}
                      <span
                        className="object-open"
                        onClick={(e) => {
                          e.stopPropagation();
                          openTable(t.name);
                        }}
                        title="테이블 열기"
                      >
                        ↗
                      </span>
                    </button>
                  ))}
              </div>
              <div className="tree-heading">
                <span>루틴</span>
                <span>{routines.length}</span>
              </div>
              {routines.map((r) => (
                <div className="routine" key={r.name}>
                  <Code />
                  {r.name}
                  <small>{r.type}</small>
                </div>
              ))}
              {!routines.length && (
                <div className="tree-empty">조회 가능한 루틴 없음</div>
              )}
            </>
          )}
          {project && (
            <div className="project-files">
              <div className="tree-heading">
                <span>{project.name}</span>
                <FolderOpen />
              </div>
              {project.files.map((file: any) => (
                <button
                  key={file.handle}
                  onClick={() => readProject(file.handle)}
                  title={file.relative}
                >
                  <FileSql />
                  {file.relative}
                </button>
              ))}
              {!project.files.length && (
                <p className="tree-empty">SQL 파일 없음</p>
              )}
            </div>
          )}
          <div className="explorer-bottom">
            <button disabled={!session || !database} onClick={openErd}>
              <GitBranch /> 관계도 열기 <span>ERD</span>
            </button>
            <button
              disabled={!session || !database}
              onClick={() => setDialog("structure")}
            >
              <Plus /> 테이블 만들기
            </button>
            <button
              disabled={!session || !database}
              onClick={() => setDialog("import")}
            >
              <Upload /> CSV 가져오기
            </button>
          </div>
        </aside>
        <main className="workspace" ref={workspace}>
          <div className="tabbar">
            <button
              aria-label="탐색기 접기"
              className="icon-button"
              onClick={() => setSidebar((v) => !v)}
            >
              <SidebarSimple />
            </button>
            <div className="tabs" onDragOver={(event) => {
              if (!draggedTab.current) return;
              event.preventDefault();
              const bounds = event.currentTarget.getBoundingClientRect();
              if (event.clientX < bounds.left + 40) event.currentTarget.scrollLeft -= 24;
              if (event.clientX > bounds.right - 40) event.currentTarget.scrollLeft += 24;
            }} onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTabDrop(null);
            }}>
              {tabs.map((t) => (
                <div
                  className={`tab${t.id === active.id ? " active" : ""}${tabDrop?.id === t.id ? tabDrop.after ? " drop-after" : " drop-before" : ""}`}
                  key={t.id}
                  data-tab-id={t.id}
                  onContextMenu={event=>{event.preventDefault();setTabMenu(t.id);setRenameValue(t.name);}}
                  onDragOver={(event) => {
                    if (!draggedTab.current) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    const bounds = event.currentTarget.getBoundingClientRect();
                    setTabDrop({ id: t.id, after: event.clientX > bounds.left + bounds.width / 2 });
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const source = draggedTab.current;
                    const bounds = event.currentTarget.getBoundingClientRect();
                    const after = event.clientX > bounds.left + bounds.width / 2;
                    if (source && source !== t.id) setTabs((current) => {
                      const moving = current.find((tab) => tab.id === source);
                      if (!moving || !current.some((tab) => tab.id === t.id)) return current;
                      const reordered = current.filter((tab) => tab.id !== source);
                      reordered.splice(reordered.findIndex((tab) => tab.id === t.id) + (after ? 1 : 0), 0, moving);
                      return reordered;
                    });
                    clearTabDrag();
                  }}
                >
                  <button draggable title="드래그하여 탭 순서 변경" onDragStart={(event) => {
                    draggedTab.current = t.id;
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("application/x-astara-tab", t.id);
                  }} onDragEnd={clearTabDrag} onClick={() => setActiveId(t.id)}>
                    {t.kind === "sql" ? (
                      <FileSql />
                    ) : t.kind === "table" ? (
                      <TableIcon />
                    ) : (
                      <GitBranch />
                    )}
                    <span>{t.pinned ? '📌 ' : ''}{t.name}</span>
                    {t.kind === "sql" && t.sql !== t.savedSQL && <i title="파일에 저장하지 않은 변경" />}
                  </button>
                  <button
                    className="close-tab"
                    aria-label={`${t.name} 닫기`}
                    disabled={tabs.length === 1 || t.pinned}
                    onClick={() => closeTab(t.id)}
                  >
                    <X />
                  </button>
                </div>
              ))}
            </div>
            <button
              className="icon-button"
              aria-label="새 SQL 탭"
              onClick={() => newTab()}
            >
              <Plus />
            </button>
          </div>
          <div className="sessionbar">
            <span className="connection-state" title="현재 실행 세션의 서버와 연결 상태">{session?.connected ? `${session.stateKnown ? '연결됨' : '상태 확인 필요'} · ${credentials.current[session.id]?.host || ''}:${credentials.current[session.id]?.port || ''}` : '연결 필요'}</span>
            <span className="environment">{session?.tag || "미연결"}</span>
            <Database size={14} />
            <strong>{session?.database || "DB 미선택"}</strong>
            <span className="muted">/</span>
            <select
              aria-label="실행 세션"
              value={session?.id || ""}
              onChange={(e) => {
                setTabJobs(old => { const next = {...old}; delete next[active.id]; return next; });
                editRevision.current++; setDetail(null); setEditPreview(null); setResultIndex(0);
                setSessionId(e.target.value);
                setTabs((ts) =>
                  ts.map((t) =>
                    t.id === active.id
                      ? { ...t, sessionId: e.target.value }
                      : t,
                  ),
                );
                const s = sessions.find((s) => s.id === e.target.value);
                if (s) setDatabase(s.database || "");
              }}
            >
              <option value="" disabled>
                세션 없음
              </option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  S{s.threadId} · {s.name}
                  {s.busy ? " · 사용 중" : ""}
                </option>
              ))}
            </select>
            <button
              title="독립 트랜잭션용 세션"
              disabled={!session}
              onClick={newSession}
            >
              새 세션
            </button>
            <div className="spacer" />
            <span title="같은 세션의 모든 탭에 적용">
              {database && database !== session?.database && (
                <button
                  disabled={busy}
                  onClick={() => runSQL("USE " + quoteId(database) + ";")}
                >
                  탐색 DB를 실행 DB로 설정
                </button>
              )}
              {session?.stateKnown
                ? session.inTransaction
                  ? "열린 트랜잭션"
                  : "열린 트랜잭션 없음"
                : "상태 확인 필요"}
            </span>
          </div>
          {active.kind === "erd" && session ? (
            <Erd
              session={session}
              database={active.database || database}
              tables={tables}
              onOpen={openTable}
            />
          ) : (
            <>
              <div className="toolbar">
                <button
                  className="primary"
                  disabled={busy || pending}
                  onClick={() =>
                    active.kind === "table" ? runSQL(active.sql) : execute()
                  }
                >
                  <Play weight="fill" />
                  {active.kind === "table"
                    ? "데이터 새로고침"
                    : hasSelection
                      ? "선택 영역 실행"
                      : "현재 문장 실행"}
                  <kbd>Ctrl ↵</kbd>
                </button>
                {active.kind === "sql" && (
                  <>
                    <button
                      disabled={busy || pending}
                      onClick={() => execute("all")}
                    >
                      <Lightning /> 전체 실행
                    </button>
                    <span className="tool-separator" />
                    <button
                      title="기본 EXPLAIN"
                      disabled={busy || !session}
                      onClick={() => execute("current", true)}
                    >
                      <GitBranch /> 실행계획
                    </button>
                    <button
                      title={
                        canAnalyze
                          ? "실제 문장을 실행하는 계획 분석"
                          : "MySQL 8.0.18 이상에서 사용 가능"
                      }
                      disabled={busy || !canAnalyze}
                      onClick={() => execute("current", true, true)}
                    >
                      분석
                    </button>
                    <button
                      className="icon-button"
                      aria-label="SQL 포맷팅"
                      onClick={formatSQL}
                    >
                      <BracketsCurly />
                    </button>
                  </>
                )}
                <button
                  title="서버에 취소 요청"
                  className={busy ? "stop-button" : "icon-button"}
                  aria-label="실행 중단"
                  disabled={!busy || !job}
                  onClick={async () => {
                    try {
                      notify("취소 요청 중 · 서버의 종료 응답을 기다립니다.");
                      await api("/cancel/" + session!.id, { jobId: job.id });
                    } catch (e) {
                      notify(e);
                    }
                  }}
                >
                  <Stop weight="fill" />
                  {busy && "중단"}
                </button>
                <div className="spacer" />
                <button
                  className="autocommit"
                  disabled={!session || busy}
                  onClick={() =>
                    runSQL(`SET autocommit = ${session?.autocommit ? 0 : 1};`)
                  }
                >
                  <span
                    className={session?.autocommit ? "switch on" : "switch"}
                  />
                  자동 커밋{" "}
                  {session?.stateKnown
                    ? session.autocommit
                      ? "ON"
                      : "OFF"
                    : "?"}
                </button>
              </div>
              {session && (!session.autocommit || session.inTransaction) && (
                <div className="transaction-banner">
                  <Warning /> S{session.threadId}의 모든 탭에 적용됩니다.
                  <span className="spacer" />
                  <button disabled={busy} onClick={() => runSQL("COMMIT;")}>
                    <Check /> COMMIT
                  </button>
                  <button disabled={busy} onClick={() => runSQL("ROLLBACK;")}>
                    <ArrowCounterClockwise /> ROLLBACK
                  </button>
                </div>
              )}
              {active.kind === "table" && (
                <div className="table-tabs">
                  {["데이터", "컬럼", "키·관계", "인덱스", "DDL"].map((v) => (
                    <button
                      className={tableView === v ? "chosen" : ""}
                      key={v}
                      onClick={() => setTableView(v)}
                    >
                      {v}
                    </button>
                  ))}
                  <div className="spacer" />
                  <button onClick={() => setDialog("structure")}>
                    <GearSix /> 구조 편집
                  </button>
                </div>
              )}
              {active.kind === "table" && tableView !== "데이터" ? (
                <div className="structure-view">
                  {!metadata ? (
                    <p>메타데이터 조회 중…</p>
                  ) : (
                    <>
                      <div className="structure-caption">
                        {active.database}.{active.table}
                        <span>
                          조회{" "}
                          {new Date(metadata.fetchedAt).toLocaleTimeString()}{" "}
                          {metadata.cached ? "· 캐시" : ""}
                        </span>
                      </div>
                      {tableView === "컬럼" && (
                        <table className="plain-table">
                          <thead>
                            <tr>
                              <th>컬럼</th>
                              <th>타입</th>
                              <th>NULL</th>
                              <th>기본값</th>
                              <th>키</th>
                              <th>설명</th>
                            </tr>
                          </thead>
                          <tbody>
                            {metadata.columns.map((c) => (
                              <tr key={c.name}>
                                <td>
                                  <button
                                    onClick={() => {
                                      setHelpItem({
                                        title: active.table + "." + c.name,
                                        description: `타입: ${c.type} · NULL 허용: ${c.nullable ? "예" : "아니요"}`,
                                        syntax: `기본값: ${display(c.default ?? null)} · 키: ${c.key || "없음"}`,
                                        example:
                                          c.comment ||
                                          "등록된 컬럼 설명이 없습니다.",
                                        caution:
                                          metadata.keys
                                            .filter(
                                              (k) =>
                                                k.column === c.name &&
                                                k.referencedTable,
                                            )
                                            .map(
                                              (k) =>
                                                `FK → ${k.referencedTable}.${k.referencedColumn}`,
                                            )
                                            .join("\n") ||
                                          "정의된 외래 키 없음",
                                      });
                                      setShowHelp(true);
                                    }}
                                  >
                                    {c.key === "PRI" && <Key />}
                                    {c.name}
                                  </button>
                                </td>
                                <td>
                                  <code>{c.type}</code>
                                </td>
                                <td>{c.nullable ? "허용" : "아니요"}</td>
                                <td>{display(c.default ?? null)}</td>
                                <td>{c.key || "—"}</td>
                                <td>{c.comment || "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      {tableView === "키·관계" && (
                        <>
                          <table className="plain-table">
                            <thead>
                              <tr>
                                <th>키 이름</th>
                                <th>컬럼</th>
                                <th>참조 테이블</th>
                                <th>참조 컬럼</th>
                              </tr>
                            </thead>
                            <tbody>
                              {metadata.keys.map((k, i) => (
                                <tr key={i}>
                                  <td>{k.name}</td>
                                  <td>{k.column}</td>
                                  <td>{k.referencedTable || "—"}</td>
                                  <td>{k.referencedColumn || "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <p className="note">
                            실제 메타데이터에 정의된 관계만 표시합니다.
                          </p>
                        </>
                      )}
                      {tableView === "인덱스" && (
                        <pre className="code-preview">
                          {JSON.stringify(metadata.indexes, null, 2)}
                        </pre>
                      )}
                      {tableView === "DDL" && (
                        <>
                          <button
                            onClick={() =>
                              download(active.table + ".sql", metadata.ddl)
                            }
                          >
                            DDL 파일 저장
                          </button>
                          <pre className="code-preview">{metadata.ddl}</pre>
                        </>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <>
                  {active.kind === "sql" && (
                    <div
                      className="editor-area"
                      style={{ flex: `0 0 ${split}%` }}
                    >
                      <div className="editor-breadcrumb">
                        <FileSql />
                        {active.name}
                        <span>/</span>
                        <span>MySQL</span>
                        <div className="spacer" />
                        <span>UTF-8</span>
                      </div>
                      <Editor
                        key={active.id}
                        value={active.sql}
                        onChange={(sql) =>
                          setTabs((ts) =>
                            ts.map((t) =>
                              t.id === active.id ? { ...t, sql } : t,
                            ),
                          )
                        }
                        onReady={(v) => (editor.current = v)}
                        onHelp={(h) => {
                          setHelpItem(h);
                          setShowHelp(true);
                        }}
                        onRun={() => execute()}
                        onAsk={sql=>setAIRequest({sql,source:{sessionId:session?.id,database:session?.database || ''}})}
                        sqlMode={session?.sqlMode || ''}
                        onObjectHelp={objectHelp}
                        onSelection={setHasSelection}
                        schema={schema}
                        theme={theme}
                        fontSize={fontSize}
                        hover={hover}
                        delay={hoverDelay}
                        checkSyntax={checkSyntax}
                      />
                    </div>
                  )}
                  {active.kind === "sql" && (
                    <div
                      className="splitter"
                      role="separator"
                      tabIndex={0}
                      aria-label="결과 패널 크기"
                      onKeyDown={(e) => {
                        if (e.key === "ArrowUp")
                          setSplit((s: number) => Math.max(18, s - 5));
                        if (e.key === "ArrowDown")
                          setSplit((s: number) => Math.min(65, s + 5));
                      }}
                      onPointerDown={() => {
                        const move = (e: PointerEvent) => {
                          const rect =
                            workspace.current!.getBoundingClientRect();
                          setSplit(
                            Math.max(
                              18,
                              Math.min(
                                65,
                                ((e.clientY - rect.top - 140) / rect.height) *
                                  100,
                              ),
                            ),
                          );
                        };
                        const up = () => {
                          window.removeEventListener("pointermove", move);
                          window.removeEventListener("pointerup", up);
                        };
                        window.addEventListener("pointermove", move);
                        window.addEventListener("pointerup", up);
                      }}
                    />
                  )}
                  <section className="results">
                    <div className="results-tabs">
                      <button
                        className={panel === "results" ? "chosen" : ""}
                        onClick={() => setPanel("results")}
                      >
                        <Rows /> 결과{" "}
                        {job && (
                          <span className="count">{job.results.length}</span>
                        )}
                      </button>
                      <button
                        className={panel === "messages" ? "chosen" : ""}
                        onClick={() => setPanel("messages")}
                      >
                        <Clock /> 실행 메시지{" "}
                        {job?.error && <span className="error-dot" />}
                      </button>
                      <button
                        className={panel === "sql" ? "chosen" : ""}
                        onClick={() => setPanel("sql")}
                      >
                        <Code /> 실행 SQL
                      </button>
                      <div className="spacer" />
                      {job && (
                        <span className="result-status">
                          {["running", "cancelling"].includes(job.status) ? (
                            <span className="spinner" />
                          ) : (
                            <CheckCircle />
                          )}
                          {statusLabels[job.status]}
                        </span>
                      )}
                      <button
                        className="icon-button"
                        title="CSV 내보내기"
                        aria-label="CSV 내보내기"
                        disabled={!result?.columns.length}
                        onClick={() => setDialog("export")}
                      >
                        <Download />
                      </button>
                    </div>
                    {(job?.warnings.length || 0) > 0 && (
                      <div className="result-warning">
                        <Warning />
                        <span>{job!.warnings[0]}</span>
                        <button onClick={() => setPanel("messages")}>
                          주의사항 확인
                        </button>
                      </div>
                    )}
                    {panel === "results" ? (
                      result ? (
                        <>
                          <div className="result-meta">
                            {job.results.length > 1 && (
                              <select
                                aria-label="결과 선택"
                                value={resultIndex}
                                onChange={(e) =>
                                  setResultIndex(Number(e.target.value))
                                }
                              >
                                {job.results.map((r, i) => (
                                  <option key={i} value={i}>
                                    결과 {i + 1} · 문장 {r.statementIndex + 1}
                                  </option>
                                ))}
                              </select>
                            )}
                            <span>
                              {result.columns.length
                                ? `${result.rows.length.toLocaleString()}행 수신됨`
                                : `변경 영향 ${result.affectedRows ?? 0}행`}
                            </span>
                            <span className="muted">
                              {result.complete
                                ? "수신 완료"
                                : "전체 행 수: 아직 확인되지 않음"}
                            </span>
                            <div className="spacer" />
                            {result.receiveMs !== undefined && (
                              <span>수신 {result.receiveMs.toFixed(1)} ms</span>
                            )}
                            {active.kind === "table" && (
                              <span className="read-only">
                                {metadata?.columns.some((c) => c.key === "PRI")
                                  ? "셀 더블클릭 → 편집 검토"
                                  : "읽기 전용"}
                              </span>
                            )}
                          </div>
                          {result.columns.length ? (
                            <Grid
                              key={job.id + "-" + resultIndex}
                              result={result}
                              onEdit={viewCell}
                              onStatus={notify}
                            />
                          ) : (
                            <div className="empty-state compact">
                              <CheckCircle size={32} />
                              <h3>문장 실행 완료</h3>
                              <p>
                                {result.affectedRows}행에 영향을 주었습니다.
                                세션의 커밋 상태를 확인하세요.
                              </p>
                            </div>
                          )}
                        </>
                      ) : job?.error ? (
                        <div className="error-panel">
                          <Warning />
                          <h3>{job.error.code}</h3>
                          <p>{job.error.message}</p>
                          <p className="muted">{job.error.explanation}</p>
                          <button onClick={() => setPanel("messages")}>
                            실패한 SQL 확인
                          </button>
                          <button onClick={()=>navigator.clipboard.writeText(`${job.error?.code || ''}\n${job.error?.message || ''}\n${job.statements.filter(s=>s.error).map(s=>s.sql).join('\n')}`).then(()=>notify('오류와 실패 SQL을 복사했습니다.')).catch(notify)}>오류·SQL 복사</button>
                          <button disabled={active.kind!=='sql'} onClick={()=>{
                            const failed=job.statements.find(s=>s.error)?.sql;
                            const view=editor.current;
                            const from=failed && view ? view.state.doc.toString().indexOf(failed) : -1;
                            if(from<0 || !view || !failed) {notify('현재 에디터에서 같은 SQL을 찾지 못했습니다. 실행 메시지를 확인하세요.');return;}
                            view.dispatch({selection:{anchor:from},scrollIntoView:true});view.focus();
                          }}>실패 문장으로 이동</button>
                        </div>
                      ) : (
                        <div className="empty-state">
                          <div className="empty-icon">
                            <Rows size={28} />
                          </div>
                          <h3>
                            {busy
                              ? "서버 응답을 기다리는 중"
                              : "쿼리 결과가 여기에 표시됩니다"}
                          </h3>
                          <p>
                            {busy
                              ? "실행 중에도 SQL 편집과 다른 탭 작업을 계속할 수 있습니다."
                              : "연결을 선택하고 SQL 문장을 실행하세요."}
                          </p>
                          <span>
                            <kbd>Ctrl</kbd> + <kbd>Enter</kbd> 선택 영역 또는
                            현재 문장 실행
                          </span>
                        </div>
                      )
                    ) : panel === "sql" ? (
                      <pre className="executed-sql">
                        {result?.sql ||
                          job?.sql ||
                          "아직 실행한 SQL이 없습니다."}
                      </pre>
                    ) : (
                      <div className="messages-panel">
                        {!job ? (
                          <p>아직 실행 기록이 없습니다.</p>
                        ) : (
                          <>
                            {job.warnings.map((w, i) => (
                              <p className="notice" key={i}>
                                {w}
                              </p>
                            ))}
                            {job.statements.map((s, i) => (
                              <article key={i}>
                                <div>
                                  <span className={"status-label " + s.status}>
                                    {statusLabels[s.status] || s.status}
                                  </span>
                                  <strong>문장 {i + 1}</strong>
                                </div>
                                <pre>{s.sql}</pre>
                                {s.error && (
                                  <>
                                    <p className="error-line">
                                      {s.error.code} · {s.error.message}
                                    </p>
                                    <p>{s.error.explanation}</p>
                                  </>
                                )}
                              </article>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}
        </main>
        <aside className="help-panel">
          <div className="section-title">
            <span>
              <BookOpen /> 문맥 도움말
            </span>
            <button
              aria-label="도움말 닫기"
              className="icon-button"
              onClick={() => setShowHelp(false)}
            >
              <X />
            </button>
          </div>
          <div className="help-content">
            <HelpSearch onChoose={setHelpItem}/>
            <span className="eyebrow">SQL REFERENCE</span>
            <h2>{helpItem.title?.split(" — ")[0]}</h2>
            <p className="help-subtitle">
              {helpItem.title?.split(" — ")[1] || "객체 정보"}
            </p>
            <span className="local-badge">
              <span className="status-dot" /> 로컬 도움말
            </span>
            <p className="help-description">{helpItem.description}</p>
            <h4>문법</h4>
            <pre>{helpItem.syntax}</pre>
            <h4>사용 예시</h4>
            <pre>{helpItem.example}</pre>
            {helpItem.originalText && <details><summary>영문 원문 참고</summary><pre>{helpItem.originalText}</pre></details>}
            <div className="help-caution">
              <BookOpen />
              <p>{helpItem.caution}</p>
            </div>
            {helpItem.source && (
              <a href={helpItem.source} target="_blank" rel="noreferrer">
                MySQL 공식 문서 ↗
              </a>
            )}
            <div className="help-related">
              <h4>함께 알아보기</h4>
              {[
                "SELECT",
                "COUNT",
                "GROUP BY",
                "LEFT JOIN",
                "NULL",
                "COMMIT",
                "ROLLBACK",
                "EXPLAIN",
              ]
                .filter((k) => help[k as keyof typeof help] !== helpItem)
                .map((k) => (
                  <button
                    key={k}
                    onClick={() => setHelpItem(help[k as keyof typeof help])}
                  >
                    {k}
                    <ArrowRight />
                  </button>
                ))}
            </div>
          </div>
          <div className="help-footer">
            <kbd>Ctrl Shift H</kbd>
            <span>커서 위치 도움말</span>
          </div>
        </aside>
      </div>
      <footer className="statusbar">
        <span title="초안 저장은 SQL 파일 저장과 별개입니다.">{draftStatus}{active.kind==='sql' ? active.sql===active.savedSQL ? ' · 파일 저장됨' : ' · 파일 미저장' : ''}</span>
        <span className={busy ? "status-dot working" : "status-dot"} />
        <span className="status-message" role="status">
          {message}
        </span>
        <div className="spacer" />
        <span>{session ? "S" + session.threadId : "세션 없음"}</span>
        <span>{session?.tls ? "TLS 검증" : "TLS 미사용"}</span>
        <span>MySQL</span>
        <button onClick={() => setFontSize((s: number) => Math.max(10, s - 1))}>
          A−
        </button>
        <span>{fontSize}px</span>
        <button onClick={() => setFontSize((s: number) => Math.min(24, s + 1))}>
          A+
        </button>
      </footer>
      {dialog === "connection" && (
        <ConnectionDialog
          profiles={profiles}
          onClose={() => setDialog(null)}
          onConnected={connectToWorkspace}
          onSaved={loadProfiles}
        />
      )}
      {aiRequest!==null && dialog!=='settings' && <AIQuestion sql={aiRequest.sql} source={aiRequest.source} onClose={()=>setAIRequest(null)} onSettings={()=>setDialog('settings')}/>}
      {editWarning && <Modal title="DB 변경은 적용되었습니다" onClose={()=>setEditWarning(null)}><div className="modal-content"><p role="alert">{editWarning}</p></div><footer><button onClick={()=>setEditWarning(null)}>확인</button></footer></Modal>}
      {tabMenu && <Modal title="탭 관리" onClose={()=>setTabMenu(null)}>
        <div className="modal-content"><label>탭 이름<input value={renameValue} onChange={e=>setRenameValue(e.target.value)}/></label></div>
        <footer>
          <button disabled={!renameValue.trim()} onClick={()=>{setTabs(old=>old.map(t=>t.id===tabMenu?{...t,name:renameValue.trim()}:t));setTabMenu(null);}}>이름 변경</button>
          <button onClick={()=>{const t=tabs.find(t=>t.id===tabMenu)!;const copy={...t,id:crypto.randomUUID(),name:t.name+' 복사',handle:undefined,path:undefined,savedSQL:undefined,pinned:false,sql:t.id===activeId && t.kind==='sql'?editor.current?.state.doc.toString()??t.sql:t.sql};setTabs(old=>[...old,copy]);setActiveId(copy.id);setTabMenu(null);}}>탭 복제</button>
          <button onClick={()=>{setTabs(old=>old.map(t=>t.id===tabMenu?{...t,pinned:!t.pinned}:t));setTabMenu(null);}}>{tabs.find(t=>t.id===tabMenu)?.pinned?'고정 해제':'탭 고정'}</button>
          <button onClick={()=>{closeTab(tabMenu);setTabMenu(null);}}>탭 닫기</button>
        </footer>
      </Modal>}
      {dialog==='shortcuts' && <Modal title="단축키 안내" onClose={()=>setDialog(null)}><div className="modal-content"><p>Ctrl+Enter: 선택 영역 또는 현재 문장 실행</p><p>Ctrl+Space: 자동완성 · Enter / Tab: 후보 확정</p><p>Ctrl+F: 찾기 · Ctrl+Shift+H: SQL 도움말</p><p>Ctrl+O: 파일 열기 · Ctrl+S: 저장 · Ctrl+Shift+O: 프로젝트 열기</p><p>탭 이름 우클릭: 이름 변경·복제·고정 · 탭 드래그: 순서 변경</p></div></Modal>}
      {dialog === "import" && session && (
        <ImportDialog
          session={session}
          database={database}
          tables={tables}
          onClose={() => setDialog(null)}
          onDone={(text) => {
            notify(text);
            loadMeta(true);
          }}
        />
      )}
      {dialog === "structure" && (
        <StructureDialog
          database={database}
          table={active.kind === "table" ? active.table : undefined}
          onClose={() => setDialog(null)}
          onSQL={(sql) => newTab(sql, "구조 변경.sql")}
        />
      )}
      {confirm && (
        <Modal title="실행 SQL 확인" wide onClose={() => setConfirm(null)}>
          <div className="modal-content">
            {confirm.warnings.map((w) => (
              <p className="notice" key={w}>
                <Warning />
                {w}
              </p>
            ))}
            <p>
              대상 세션:{" "}
              {sessions.find((s) => s.id === confirm.sessionId)?.name} · S
              {sessions.find((s) => s.id === confirm.sessionId)?.threadId} ·{" "}
              {sessions.find((s) => s.id === confirm.sessionId)?.database}
            </p>
            <pre className="code-preview">{confirm.sql}</pre>
          </div>
          <footer>
            <button onClick={() => setConfirm(null)}>취소</button>
            <span className="spacer" />
            <button
              className="primary"
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                runSQL(c.sql, true, c.tabId, c.sessionId);
              }}
            >
              확인한 SQL 실행
            </button>
          </footer>
        </Modal>
      )}
      {detail && (
        <Modal
          title={detail.editable ? "셀 값 · 변경 검토" : "셀 값 · 읽기 전용"}
          onClose={() => { if (!editingBusy.current) { editRevision.current++; setDetail(null); } }}
        >
          <div className="modal-content">
            <label>
              {result?.columns[detail.column]?.name}
              <textarea
                aria-label="셀 값"
                readOnly={!detail.editable}
                value={editValue}
                onChange={(e) => {
                  editRevision.current++;
                  setEditValue(e.target.value);
                  setEditPreview(null);
                }}
              />
            </label>
            {detail.editable && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={editNull}
                  onChange={(e) => {
                    editRevision.current++;
                    setEditNull(e.target.checked);
                    setEditPreview(null);
                  }}
                />
                NULL로 설정
              </label>
            )}
            <p className="note">
              {detail.editable
                ? "화면 편집 → 변경 SQL 확인 → DB 적용 → 필요 시 COMMIT. 적용 시 원본 행과 충돌을 검사합니다."
                : "일반 SQL 결과는 읽기 전용입니다. 기본 키가 있는 테이블 데이터 탭에서 편집하세요."}
            </p>
            {editPreview && (
              <pre className="code-preview">{editPreview.sql}</pre>
            )}
          </div>
          <footer>
            <button disabled={editBusy} onClick={() => { editRevision.current++; setDetail(null); }}>화면 편집 취소</button>
            <span className="spacer" />
            {detail.editable && (
              <>
                <button disabled={editBusy} onClick={previewEdit}>변경 SQL 확인</button>
                <button
                  className="primary"
                  disabled={!editPreview || editBusy}
                  onClick={applyEdit}
                >
                  DB에 적용
                </button>
              </>
            )}
          </footer>
        </Modal>
      )}
      {dialog === "history" && (
        <Modal title="쿼리 히스토리" wide onClose={() => setDialog(null)}>
          <div className="modal-content">
            <p className="note">
              실행 결과 데이터는 장기 저장하지 않습니다. 가져오기는 SQL을
              실행하지 않습니다.
            </p>
            {historyItems.length ? (
              historyItems.map((h) => (
                <article className="history-item" key={h.id}>
                  <div>
                    <span>{new Date(h.at).toLocaleString()}</span>
                    <span>
                      {h.profile} · {h.database}
                    </span>
                    <span>
                      {statusLabels[h.status]} · {h.elapsedMs}ms
                    </span>
                  </div>
                  <pre>{h.sql}</pre>
                  <button
                    onClick={() => {
                      newTab(h.sql, "히스토리.sql");
                      setDialog(null);
                    }}
                  >
                    에디터로 가져오기
                  </button>
                </article>
              ))
            ) : (
              <div className="empty-state compact">
                저장된 히스토리가 없습니다.
              </div>
            )}
          </div>
          <footer>
            <button
              onClick={async () => {
                await api("/history", undefined, "DELETE");
                setHistoryItems([]);
              }}
            >
              전체 히스토리 삭제
            </button>
            <span className="spacer" />
            <button onClick={() => setDialog(null)}>닫기</button>
          </footer>
        </Modal>
      )}
      {dialog === "settings" && (
        <Modal title="작업 환경" onClose={() => setDialog(null)}>
          <div className="modal-content">
            <AISettings/>
            <label className="check">
              <input type="checkbox" checked={checkSyntax} onChange={(e) => setCheckSyntax(e.target.checked)} />
              실행 전 SQL 문법 검사
            </label>
            <p className="note">입력을 멈추면 오류 밑줄과 줄 번호 옆 표시가 나타납니다. 표시 위에 마우스를 올리면 설명을 볼 수 있습니다. 미완성·지원 차이는 경고로 안내하며, 테이블·칼럼 존재 여부와 실행 성공까지 보장하지는 않습니다.</p>
            {window.astaraEnvironment && <><p>시작 시 자동 연결: {autoConnect?'켜짐':'꺼짐'}</p><button disabled={!autoConnect} onClick={async()=>{await window.astaraEnvironment!.forget();setAutoConnect(false);notify('저장된 자동 연결 정보를 삭제했습니다. 현재 연결은 유지됩니다.');}}>자동 연결 끄기 · 저장 비밀번호 삭제</button><p className="note">켜려면 연결 관리에서 암호화 저장·자동 연결을 선택하고 연결하세요.</p></>}
            <label className="check">
              <input
                type="checkbox"
                checked={hover}
                onChange={(e) => setHover(e.target.checked)}
              />
              SQL 호버 도움말 자동 표시
            </label>
            <p className="note">명령어를 드래그로 선택하면 호버 설정과 관계없이 설명을 표시합니다. 여러 용어가 있으면 팝업에서 선택할 수 있습니다. Esc로 닫습니다.</p>
            <label>
              호버 대기 시간 (ms)
              <input
                type="number"
                min={200}
                max={2000}
                step={100}
                value={hoverDelay}
                onChange={(e) =>
                  setHoverDelay(
                    Math.max(200, Math.min(2000, Number(e.target.value))),
                  )
                }
              />
            </label>
            <label>
              히스토리 보관 기간 (일)
              <input
                type="number"
                min={1}
                max={365}
                value={retention}
                onChange={(e) => setRetention(Number(e.target.value))}
              />
            </label>
            <p className="note">
              초안·탭·패널·글자 크기·테마를 이 기기에 저장합니다. 재시작 후
              SQL과 트랜잭션을 자동으로 재실행하지 않습니다.
            </p>
            {session && (
              <button onClick={() => setDialog("disconnect")}>
                현재 실행 세션 연결 해제
              </button>
            )}
          </div>
          <footer>
            <span className="spacer" />
            <button
              className="primary"
              onClick={async () => {
                await api("/settings", { retentionDays: retention });
                setDialog(null);
              }}
            >
              저장
            </button>
          </footer>
        </Modal>
      )}
      {dialog === "disconnect" && session && (
        <Modal title="실행 세션 연결 해제" onClose={() => setDialog(null)}>
          <div className="modal-content">
            <p>
              S{session.threadId}의 연결을 닫습니다. 열린 트랜잭션의 미커밋
              변경은 서버에서 롤백됩니다. 이미 커밋한 변경은 유지됩니다.
            </p>
          </div>
          <footer>
            <button onClick={() => setDialog(null)}>돌아가기</button>
            <button
              disabled={busy}
              onClick={async () => {
                try {
                  await api("/sessions/" + session.id, undefined, "DELETE");
                  setSessions((ss) => ss.filter((s) => s.id !== session.id));
                  setTabs((ts) =>
                    ts.map((t) =>
                      t.sessionId === session.id
                        ? { ...t, sessionId: undefined }
                        : t,
                    ),
                  );
                  delete credentials.current[session.id];
                  setSessionId("");
                  setDialog(null);
                  notify("연결 해제됨");
                } catch (e) {
                  notify(e);
                }
              }}
            >
              연결 해제
            </button>
          </footer>
        </Modal>
      )}
      {dialog === "export" && result && job && (
        <Modal title="CSV 내보내기" onClose={() => setDialog(null)}>
          <div className="modal-content">
            <label>
              내보낼 범위
              <select
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value)}
              >
                <option value="received">
                  현재 수신한 결과 ({result.rows.length}행)
                </option>
                <option value="all" disabled={!result.complete}>
                  전체 결과{" "}
                  {result.complete ? "(수신 완료)" : "(아직 확인되지 않음)"}
                </option>
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={spreadsheetSafe}
                onChange={(e) => setSpreadsheetSafe(e.target.checked)}
              />
              스프레드시트 수식 문자 앞에 작은따옴표 추가
            </label>
            <p className="note">
              UTF-8 BOM · NULL은 \\N · 빈 문자열은 빈 필드. 수식 보호를 켜면
              해당 문자열이 변경됩니다. 그리드의 화면 필터는 내보내기에 적용되지
              않습니다.
            </p>
          </div>
          <footer>
            <button onClick={() => setDialog(null)}>취소</button>
            <span className="spacer" />
            <button
              className="primary"
              onClick={async () => {
                try {
                  const blob = await api("/csv/export", {
                    jobId: job.id,
                    resultIndex,
                    scope: exportScope,
                    spreadsheetSafe,
                  });
                  download("astara-result.csv", blob);
                  setDialog(null);
                  notify("CSV 내보내기 완료");
                } catch (e) {
                  notify(e);
                }
              }}
            >
              파일 저장
            </button>
          </footer>
        </Modal>
      )}
    </div>
  );
}
