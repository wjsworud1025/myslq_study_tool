import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import {
  Key,
  Table,
  Minus,
  MagnifyingGlass,
  Plus,
} from "@phosphor-icons/react";
import type { Metadata, Session } from "./types";
export function Erd({
  session,
  database,
  tables,
  onOpen,
}: {
  session: Session;
  database: string;
  tables: { name: string }[];
  onOpen: (name: string) => void;
}) {
  const [data, setData] = useState<Record<string, Metadata>>({}),
    [error, setError] = useState(""),
    [zoom, setZoom] = useState(1),
    [search, setSearch] = useState(""),
    [only, setOnly] = useState<string[]>([]),
    [positions, setPositions] = useState<
      Record<string, { x: number; y: number }>
    >(() => {
      try {
        return JSON.parse(localStorage.getItem("erd-" + database) || "{}");
      } catch {
        return {};
      }
    });
  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  useEffect(() => {
    let active = true;
    async function load() {
      const result: Record<string, Metadata> = {};
      for (const table of tables) {
        try {
          result[table.name] = await api(
            `/meta/${session.id}?database=${encodeURIComponent(database)}&table=${encodeURIComponent(table.name)}`,
          );
        } catch (e: any) {
          if (active) setError(e.message);
        }
      }
      if (active) setData(result);
    }
    load();
    return () => {
      active = false;
    };
  }, [session.id, database, tables]);
  useEffect(
    () => localStorage.setItem("erd-" + database, JSON.stringify(positions)),
    [positions, database],
  );
  const names = Object.keys(data).filter(
      (name) =>
        (!search || name.includes(search)) &&
        (!only.length || only.includes(name)),
    ),
    pos = (name: string) =>
      positions[name] || {
        x: 50 + (Object.keys(data).indexOf(name) % 3) * 330,
        y: 45 + Math.floor(Object.keys(data).indexOf(name) / 3) * 490,
      },
    fk = Object.values(data).flatMap((m) =>
      m.keys.filter((k) => k.referencedTable),
    );
  return (
    <div className="erd">
      <div className="erd-tools">
        <strong>{database}</strong>
        <span>실제 스키마</span>
        <input
          aria-label="ERD 테이블 검색"
          placeholder="테이블 검색"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button onClick={() => setZoom((z) => Math.max(0.4, z - 0.1))}>
          <Minus />
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button onClick={() => setZoom((z) => Math.min(1.5, z + 0.1))}>
          <Plus />
        </button>
        <button onClick={() => setPositions({})}>배치 초기화</button>
      </div>
      <div className="erd-select">
        {tables.map((t) => (
          <label className="check" key={t.name}>
            <input
              type="checkbox"
              checked={only.includes(t.name)}
              onChange={(e) =>
                setOnly((a) =>
                  e.target.checked
                    ? [...a, t.name]
                    : a.filter((n) => n !== t.name),
                )
              }
            />
            {t.name}
          </label>
        ))}
        <span>미선택 시 전체 보기</span>
      </div>
      <p className="erd-note">
        {error ||
          (!Object.keys(data).length
            ? "메타데이터 조회 중…"
            : fk.length
              ? `실제 FK 컬럼 ${fk.length}개 · 관계선은 참조 방향을 표시합니다. 카디널리티는 단정하지 않습니다.`
              : "정의된 FK가 없습니다. 컬럼 이름으로 관계를 추정해 그리지 않습니다.")}
      </p>
      <div className="erd-viewport">
        <div
          className="erd-canvas"
          style={{
            width: 1100 * zoom,
            height: Math.max(1050, Math.ceil(names.length / 3) * 490) * zoom,
          }}
        >
          <div
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: "top left",
              width: 1100,
              height: 1600,
            }}
          >
            <svg className="erd-lines" width={1800} height={1800}>
              <defs>
                <marker
                  id="arrow"
                  markerWidth="8"
                  markerHeight="8"
                  refX="7"
                  refY="4"
                  orient="auto"
                >
                  <path d="M0,0 L8,4 L0,8" fill="none" stroke="currentColor" />
                </marker>
              </defs>
              {names.flatMap((name) =>
                data[name].keys
                  .filter(
                    (k) =>
                      k.referencedTable && names.includes(k.referencedTable),
                  )
                  .map((k) => {
                    const a = pos(name),
                      b = pos(k.referencedTable!);
                    return (
                      <path
                        key={name + k.name + k.column}
                        d={`M${a.x + 270},${a.y + 70} C${a.x + 315},${a.y + 70} ${b.x - 40},${b.y + 70} ${b.x},${b.y + 70}`}
                        markerEnd="url(#arrow)"
                      />
                    );
                  }),
              )}
            </svg>
            {names.map((name) => {
              const p = pos(name);
              return (
                <section
                  className="erd-table"
                  key={name}
                  style={{ left: p.x, top: p.y }}
                >
                  <header
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest("button")) return;
                      const start = { x: e.clientX, y: e.clientY };
                      const move = (event: PointerEvent) =>
                        setPositions((old) => ({
                          ...old,
                          [name]: {
                            x: Math.max(
                              0,
                              p.x + (event.clientX - start.x) / zoom,
                            ),
                            y: Math.max(
                              0,
                              p.y + (event.clientY - start.y) / zoom,
                            ),
                          },
                        }));
                      const up = () => {
                        window.removeEventListener("pointermove", move);
                        window.removeEventListener("pointerup", up);
                      };
                      window.addEventListener("pointermove", move);
                      window.addEventListener("pointerup", up);
                    }}
                  >
                    <Table />
                    <strong>{name}</strong>
                    <button onClick={() => onOpen(name)}>열기</button>
                  </header>
                  {data[name].columns.map((c) => (
                    <div key={c.name}>
                      <span className={c.key === "PRI" ? "key" : ""}>
                        {c.key === "PRI" ? (
                          <Key />
                        ) : (
                          <span className="key-space" />
                        )}
                        {c.name}
                      </span>
                      <code>{c.type}</code>
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
