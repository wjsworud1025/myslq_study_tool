import { useEffect, useRef, useState } from "react";
import {
  X,
  PlugsConnected,
  Database as DatabaseIcon,
  ArrowRight,
} from "@phosphor-icons/react";
import { api, fileBase64 } from "./api";
import { mappings } from "../shared/fixtures.mjs";
import { quoteId } from "../shared/sql.mjs";
import type { Metadata, Session } from "./types";
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "modal wide" : "modal"}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="닫기" className="icon-button" onClick={onClose}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
const freshProfile = () => ({ id: crypto.randomUUID(), name: '로컬 MySQL', host: '127.0.0.1', port: 3306, user: 'root', password: '', database: '', tag: '실습', tls: false, history: true });
export function ConnectionDialog({
  profiles,
  onClose,
  onConnected,
  onSaved,
}: {
  profiles: any[];
  onClose: () => void;
  onConnected: (s: Session, p: any) => void;
  onSaved: () => void;
}) {
  const [p, setP] = useState<any>({
      id: crypto.randomUUID(),
      name: "로컬 MySQL",
      host: "127.0.0.1",
      port: 3306,
      user: "root",
      password: "",
      database: "",
      tag: "실습",
      tls: false,
      history: true,
    }),
    [status, setStatus] = useState(""),
    [working, setWorking] = useState(false);
  const [remember, setRemember] = useState(!!window.astaraEnvironment);
  const field = (key: string, value: any) =>
    setP((old: any) => ({ ...old, [key]: value }));
  async function connect(testOnly = false) {
    setWorking(true);
    setStatus(testOnly ? "접속 테스트 중…" : "실행 세션 연결 중…");
    try {
      const s = await api("/connect", { profile: p, testOnly });
      if (testOnly) setStatus(`접속 성공 · MySQL ${s.version}`);
      else {
        await api("/profiles", p);
        if (window.astaraEnvironment) {
          try {
            if (remember) await window.astaraEnvironment.remember(p);
            else await window.astaraEnvironment.forget();
          } catch (error: any) {
            onSaved(); onConnected(s, p);
            setStatus('연결은 성공했으나 자동 연결 저장 실패: ' + error.message);
            return;
          }
        }
        onSaved();
        onConnected(s, p);
        onClose();
      }
    } catch (e: any) {
      setStatus((e.code ? e.code + " · " : "") + e.message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <Modal title="연결 관리" onClose={onClose}>
      <div className="modal-content">
        <p className="muted">연결하면 현재 SQL 탭에 적용합니다. 진행 중인 작업이 있으면 새 탭을 엽니다.</p>
        {profiles.length > 0 && (
          <label>
            저장된 프로필
            <select
              value={profiles.some((x) => x.id === p.id) ? p.id : ""}
              onChange={(e) => {
                const profile = profiles.find((x) => x.id === e.target.value);
                setP(profile ? { ...profile, password: "" } : freshProfile());
              }}
            >
              <option value="">새 연결</option>
              {profiles.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.host}:{x.port} · {x.database || '기본 DB 미선택'}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          연결 이름
          <input
            value={p.name}
            onChange={(e) => field("name", e.target.value)}
          />
        </label>
        <div className="form-row">
          <label>
            Host
            <input
              value={p.host}
              onChange={(e) => field("host", e.target.value)}
            />
          </label>
          <label className="small-field">
            Port
            <input
              type="number"
              value={p.port}
              onChange={(e) => field("port", e.target.value)}
            />
          </label>
        </div>
        <div className="form-row">
          <label>
            사용자명
            <input
              value={p.user}
              onChange={(e) => field("user", e.target.value)}
            />
          </label>
          <label>
            비밀번호
            <input
              type="password"
              autoComplete="off"
              value={p.password}
              onChange={(e) => field("password", e.target.value)}
            />
          </label>
        </div>
        <div className="form-row">
          <label>
            기본 DB
            <input
              placeholder="예: bookstore"
              aria-label="기본 DB"
              value={p.database}
              onChange={(e) => field("database", e.target.value)}
            />
            <small>연결 이름과 별개입니다. 사용할 DB 이름을 입력하세요.</small>
          </label>
          <label>
            환경 태그
            <select
              value={p.tag}
              onChange={(e) => field("tag", e.target.value)}
            >
              <option>실습</option>
              <option>개발</option>
              <option>운영</option>
            </select>
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={p.tls}
            onChange={(e) => field("tls", e.target.checked)}
          />
          TLS 연결 · 서버 인증서 검증
        </label>
        {p.tls && (
          <label>
            CA 인증서 (PEM, 선택)
            <textarea
              value={p.ca || ""}
              onChange={(e) => field("ca", e.target.value)}
              placeholder="사설 CA 사용 시 인증서 내용을 입력하세요."
            />
          </label>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={p.history}
            onChange={(e) => field("history", e.target.checked)}
          />
          이 연결의 SQL 히스토리 기록
        </label>
        {window.astaraEnvironment && <label className="check"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>이 기기에 암호화하여 저장하고 다음 실행 시 자동 연결</label>}
        <p className="note">자동 연결을 선택하면 마지막 연결 한 개를 Windows 계정 기반으로 암호화해 저장합니다. 이전 SQL과 트랜잭션은 재실행하지 않습니다. 설정에서 저장된 연결을 삭제할 수 있습니다.</p>
        {status && (
          <div role="status" className="notice">
            {status}
          </div>
        )}
      </div>
      <footer>
        <button onClick={() => connect(true)} disabled={working}>
          접속 테스트
        </button>
        <span className="spacer" />
        <button onClick={onClose}>취소</button>
        <button
          className="primary"
          onClick={() => connect()}
          disabled={working}
        >
          <PlugsConnected /> 연결
        </button>
      </footer>
    </Modal>
  );
}
export function ImportDialog({
  session,
  database,
  tables,
  onClose,
  onDone,
}: {
  session: Session;
  database: string;
  tables: { name: string }[];
  onClose: () => void;
  onDone: (s: string) => void;
}) {
  const [body, setBody] = useState<any>({
      database,
      table: tables[0]?.name || "",
      base64: "",
      encoding: "utf8",
      delimiter: ",",
      emptyAsNull: false,
      nullToken: "\\N",
      mapping: [],
      mode: "atomic",
    }),
    [parsed, setParsed] = useState<any>(null),
    [meta, setMeta] = useState<Metadata | null>(null),
    [preview, setPreview] = useState<any>(null),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [fileName, setFileName] = useState("");
  const revision = useRef(0), working = useRef(false), fileRequest = useRef(0);
  useEffect(() => {
    let cancelled = false;
    setMeta(null);
    if (body.table)
      api(
        `/meta/${session.id}?database=${encodeURIComponent(database)}&table=${encodeURIComponent(body.table)}`,
      )
        .then(m => { if (!cancelled) setMeta(m); })
        .catch((e) => { if (!cancelled) setStatus(e.message); });
    return () => { cancelled = true; };
  }, [body.table, session.id, database]);
  function change(key: string, value: any) {
    revision.current++;
    setBody((b: any) => ({ ...b, [key]: value }));
    setPreview(null);
    setStatus("");
    if (["base64", "table", "encoding", "delimiter"].includes(key)) setParsed(null);
  }
  async function parse(next = body) {
    if (working.current || !meta) return;
    working.current = true; setBusy(true);
    const current = ++revision.current;
    setPreview(null);
    try {
      setStatus("");
      const p = await api("/csv/parse", next);
      if (current !== revision.current) return;
      setParsed(p);
      let mapping = p.headers.map(
        (h: string) => meta?.columns.find((c) => c.name === h)?.name || "",
      );
      const key = fileName.split("_")[0] as keyof typeof mappings;
      const known = mappings[key];
      if (known && known.table === next.table) mapping = known.columns;
      setBody({ ...next, mapping });
      setPreview(null);
    } catch (e: any) {
      if (current === revision.current) setStatus(e.message);
    } finally {
      working.current = false; setBusy(false);
    }
  }
  async function validate() {
    if (working.current) return;
    working.current = true;
    const current = ++revision.current, snapshot = body;
    setPreview(null);
    setBusy(true);
    try {
      const p = await api("/csv/import/" + session.id, {
        ...body,
        confirmed: false,
      });
      if (current !== revision.current) return;
      setPreview({...p, body: snapshot, revision: current, sessionId: session.id});
      setStatus(
        p.errors.length
          ? `${p.errors.length}개 오류를 확인하세요.`
          : "검증 완료. 아래 SQL과 매핑을 확인한 후 적용하세요.",
      );
    } catch (e: any) {
      if (current === revision.current) setStatus(e.message);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function apply() {
    if (working.current || !preview || preview.revision !== revision.current || preview.sessionId !== session.id) return;
    const reviewed = preview;
    working.current = true;
    setPreview(null);
    setBusy(true);
    try {
      const r = await api("/csv/import/" + session.id, {
        ...reviewed.body,
        confirmed: true,
      });
      if (r.success) {
        onDone(
          `${r.committedRows.toLocaleString()}행 가져오기 완료 · COMMIT됨`,
        );
        onClose();
      } else
        setStatus(r.outcome === "unknown"
          ? `반영 여부 확인 필요 · 확인된 커밋 ${r.committedRows || 0}행 · 레코드 ${r.uncertainRecords?.from}–${r.uncertainRecords?.to}는 이미 반영됐을 수 있습니다. 다시 가져오기 전에 연결을 복구하고 실제 데이터를 확인하세요. ${r.error?.message || ""}`
          : `실패 · 이미 커밋한 행 ${r.committedRows || 0} · 레코드 ${r.failedRecord || "?"}: ${r.error?.message || "검증 오류"}`);
    } catch (e: any) {
      setStatus(e.message);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal title="CSV 가져오기" onClose={() => { if (!working.current) onClose(); }} wide>
      <div className="modal-content">
        <div className="steps">
          파일 확인 <ArrowRight /> 컬럼 매핑 <ArrowRight /> 검증 <ArrowRight />{" "}
          DB 반영
        </div>
        <label>
          CSV 파일
          <input
            type="file"
            accept=".csv,.tsv"
            disabled={busy}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                const request = ++fileRequest.current;
                change("base64", "");
                setFileName(f.name);
                try {
                  const base64 = await fileBase64(f);
                  if (request === fileRequest.current) change("base64", base64);
                } catch (e: any) { if (request === fileRequest.current) setStatus(e.message); }
              }
            }}
          />
        </label>
        <div className="form-row">
          <label>
            인코딩
            <select
              aria-label="CSV 인코딩"
              value={body.encoding}
              onChange={(e) => change("encoding", e.target.value)}
            >
              <option value="utf8">UTF-8 / UTF-8 BOM</option>
              <option value="cp949">CP949</option>
            </select>
          </label>
          <label>
            구분자
            <select
              aria-label="CSV 구분자"
              value={body.delimiter}
              onChange={(e) => change("delimiter", e.target.value)}
            >
              <option value=",">쉼표 (,)</option>
              <option value=";">세미콜론 (;)</option>
              <option value={"\t"}>탭</option>
              <option value="|">파이프 (|)</option>
            </select>
          </label>
          <label>
            대상 테이블
            <select
              aria-label="대상 테이블"
              value={body.table}
              onChange={(e) => {
                change("table", e.target.value);
                setParsed(null);
              }}
            >
              {tables.map((t) => (
                <option key={t.name}>{t.name}</option>
              ))}
            </select>
          </label>
        </div>
        <button disabled={!body.base64 || !body.table || !meta || busy} onClick={() => parse()}>
          파일 미리보기
        </button>
        {parsed && (
          <>
            <p className="muted">
              {fileName} · {parsed.rowCount}레코드 · 원본 → 대상 컬럼
            </p>
            <div className="mapping-list">
              {parsed.headers.map((h: string, i: number) => (
                <label key={h}>
                  <span>{h}</span>
                  <ArrowRight />
                  <select
                    value={body.mapping[i] || ""}
                    onChange={(e) => {
                      const m = [...body.mapping];
                      m[i] = e.target.value;
                      change("mapping", m);
                    }}
                  >
                    <option value="">가져오지 않음</option>
                    {meta?.columns.map((c) => (
                      <option key={c.name}>{c.name}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={body.emptyAsNull}
                onChange={(e) => change("emptyAsNull", e.target.checked)}
              />
              빈 필드를 NULL로 변환 (해제하면 빈 문자열 유지)
            </label>
            <div className="form-row">
              <label>
                NULL 표시 문자열
                <input
                  value={body.nullToken}
                  onChange={(e) => change("nullToken", e.target.value)}
                />
              </label>
              <label>
                반영 방식
                <select
                  value={body.mode}
                  onChange={(e) => change("mode", e.target.value)}
                >
                  <option value="atomic">
                    전체 성공 시 COMMIT · 실패 시 전체 ROLLBACK
                  </option>
                  <option value="chunks">
                    200행마다 COMMIT · 실패 전 구간 유지
                  </option>
                </select>
              </label>
            </div>
            <pre className="code-preview">
              {JSON.stringify(
                (preview?.sample || parsed.sample).slice(0, 3),
                null,
                2,
              )}
            </pre>
          </>
        )}
        {preview && (
          <>
            <pre className="code-preview">{preview.sql}</pre>
            {preview.warnings?.map((w: string) => (
              <p className="notice" key={w}>
                {w}
              </p>
            ))}
            {preview.errors.map((e: any, i: number) => (
              <div className="error-line" key={i}>
                레코드 {e.record} · {e.column} · {JSON.stringify(e.value)}:{" "}
                {e.message}
              </div>
            ))}
          </>
        )}
        {status && (
          <p role="status" className="notice">
            {status}
          </p>
        )}
      </div>
      <footer>
        <span className="muted">
          {database} · S{session.threadId}
        </span>
        <span className="spacer" />
        <button disabled={busy} onClick={onClose}>취소</button>
        <button disabled={!parsed || busy} onClick={validate}>
          검증
        </button>
        <button
          className="primary"
          disabled={!preview || preview.errors.length > 0 || busy}
          onClick={apply}
        >
          확인한 데이터 적용
        </button>
      </footer>
    </Modal>
  );
}
export function StructureDialog({
  database,
  table,
  onClose,
  onSQL,
}: {
  database: string;
  table?: string;
  onClose: () => void;
  onSQL: (s: string) => void;
}) {
  const [action, setAction] = useState(table ? "add" : "create"),
    [name, setName] = useState(table || ""),
    [column, setColumn] = useState(""),
    [type, setType] = useState("VARCHAR(100)"),
    [nullable, setNullable] = useState(true),
    [pk, setPk] = useState(false),
    [reference, setReference] = useState(""),
    [referenceColumn, setReferenceColumn] = useState(""),
    [index, setIndex] = useState("");
  let ddl = "";
  try {
    const target = quoteId(database) + "." + quoteId(name);
    if (action === "create")
      ddl = `CREATE TABLE ${target} (\n  ${quoteId(column)} ${type}${nullable ? "" : " NOT NULL"}${pk ? " PRIMARY KEY" : ""}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;
    if (action === "add")
      ddl = `ALTER TABLE ${target} ADD COLUMN ${quoteId(column)} ${type}${nullable ? "" : " NOT NULL"};`;
    if (action === "modify")
      ddl = `ALTER TABLE ${target} MODIFY COLUMN ${quoteId(column)} ${type}${nullable ? "" : " NOT NULL"};`;
    if (action === "drop")
      ddl = `ALTER TABLE ${target} DROP COLUMN ${quoteId(column)};`;
    if (action === "index")
      ddl = `CREATE INDEX ${quoteId(index)} ON ${target} (${column
        .split(",")
        .map((c) => quoteId(c.trim()))
        .join(", ")});`;
    if (action === "primary")
      ddl = `ALTER TABLE ${target} ADD PRIMARY KEY (${column
        .split(",")
        .map((c) => quoteId(c.trim()))
        .join(", ")});`;
    if (action === "foreign")
      ddl = `ALTER TABLE ${target} ADD CONSTRAINT ${quoteId(index)} FOREIGN KEY (${quoteId(column)}) REFERENCES ${quoteId(database)}.${quoteId(reference)} (${quoteId(referenceColumn)});`;
  } catch {
    ddl = "";
  }
  return (
    <Modal
      title={table ? "테이블 구조 변경" : "테이블 만들기"}
      onClose={onClose}
    >
      <div className="modal-content">
        <div className="form-row">
          <label>
            작업
            <select value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="create">테이블 생성</option>
              <option value="add">컬럼 추가</option>
              <option value="modify">컬럼 변경</option>
              <option value="drop">컬럼 삭제</option>
              <option value="index">인덱스 생성</option>
              <option value="primary">기본 키 설정</option>
              <option value="foreign">외래 키 설정</option>
            </select>
          </label>
          <label>
            테이블 이름
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
        <label>
          컬럼 이름{" "}
          {["index", "primary"].includes(action)
            ? "(여러 컬럼은 쉼표로 구분)"
            : ""}
          <input value={column} onChange={(e) => setColumn(e.target.value)} />
        </label>
        {["create", "add", "modify"].includes(action) && (
          <>
            <label>
              타입
              <input value={type} onChange={(e) => setType(e.target.value)} />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={nullable}
                onChange={(e) => setNullable(e.target.checked)}
              />
              NULL 허용
            </label>
            {action === "create" && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={pk}
                  onChange={(e) => setPk(e.target.checked)}
                />
                PRIMARY KEY
              </label>
            )}
          </>
        )}
        {["index", "foreign"].includes(action) && (
          <label>
            키·인덱스 이름
            <input value={index} onChange={(e) => setIndex(e.target.value)} />
          </label>
        )}
        {action === "foreign" && (
          <div className="form-row">
            <label>
              참조 테이블
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </label>
            <label>
              참조 컬럼
              <input
                value={referenceColumn}
                onChange={(e) => setReferenceColumn(e.target.value)}
              />
            </label>
          </div>
        )}
        <p className="note">
          DDL은 암묵적 커밋을 일으킬 수 있습니다. 에디터에서 최종 SQL과 변경
          대상을 확인한 뒤 실행합니다.
        </p>
        <pre className="code-preview">
          {ddl || "대상과 컬럼 정보를 입력하세요."}
        </pre>
      </div>
      <footer>
        <button onClick={onClose}>취소</button>
        <span className="spacer" />
        <button
          className="primary"
          disabled={!ddl}
          onClick={() => {
            onSQL(ddl);
            onClose();
          }}
        >
          SQL 에디터로 가져오기
        </button>
      </footer>
    </Modal>
  );
}
