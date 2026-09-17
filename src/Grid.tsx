import { useEffect, useMemo, useRef, useState } from "react";
import { saveEnvironment } from './environment';
import { compareDecimal } from "../shared/values.mjs";
import type { Cell, Result } from "./types";
export const display = (v: Cell) =>
  v === null
    ? "NULL"
    : typeof v === "object"
      ? "0x" + v.binary
      : v === ""
        ? "빈 문자열"
        : String(v);
export function Grid({
  result,
  onEdit,
  onStatus,
}: {
  result: Result;
  onEdit?: (row: Cell[], column: number) => void;
  onStatus?: (text: string) => void;
}) {
  const [top, setTop] = useState(0),
    [filter, setFilter] = useState(""),
    [sort, setSort] = useState<{ index: number; desc: boolean } | null>(null),
    [selected, setSelected] = useState<{ r: number; c: number } | null>(null),
    [end, setEnd] = useState<{ r: number; c: number } | null>(null),
    [widths, setWidths] = useState<Record<number, number>>(()=>{
      try {return JSON.parse(localStorage.getItem('astara-grid-widths')||'{}')[JSON.stringify(result.columns.map(c=>[c.database,c.table,c.name]))]||{};} catch{return {};}
    });
  useEffect(()=>{
    const timer=setTimeout(()=>{
      try {
        const all=JSON.parse(localStorage.getItem('astara-grid-widths')||'{}');
        const key=JSON.stringify(result.columns.map(c=>[c.database,c.table,c.name]));
        delete all[key];all[key]=widths;
        localStorage.setItem('astara-grid-widths',JSON.stringify(Object.fromEntries(Object.entries(all).slice(-50))));
        saveEnvironment();
      } catch {onStatus?.('열 너비 설정을 저장하지 못했습니다.');}
    },400);
    return ()=>clearTimeout(timer);
  },[widths,result.columns]);
  const dragging = useRef(false);
  const rows = useMemo(() => {
    const rows = result.rows.filter(
      (row) =>
        !filter ||
        row.some((v) =>
          display(v).toLocaleLowerCase().includes(filter.toLocaleLowerCase()),
        ),
    );
    if (sort)
      rows.sort((a, b) => {
        const av = a[sort.index],
          bv = b[sort.index];
        if (av === bv) return 0;
        if (av === null) return sort.desc ? 1 : -1;
        if (bv === null) return sort.desc ? -1 : 1;
        const numeric = [0, 1, 2, 3, 4, 5, 8, 9, 13, 246].includes(
          Number(result.columns[sort.index].type),
        );
        return (
          (numeric
            ? compareDecimal(display(av), display(bv))
            : display(av).localeCompare(display(bv), "ko")) *
          (sort.desc ? -1 : 1)
        );
      });
    return rows;
  }, [result.rows, filter, sort]);
  const start = Math.max(0, Math.floor(top / 32) - 5),
    visible = rows.slice(start, start + 40),
    template =
      "46px " +
      result.columns
        .map(
          (c, i) =>
            (widths[i] ||
              Math.max(132, Math.min(240, c.name.length * 16 + 60))) + "px",
        )
        .join(" ");
  function copy() {
    if (!selected) return;
    const e = end || selected;
    const output = rows
      .slice(Math.min(selected.r, e.r), Math.max(selected.r, e.r) + 1)
      .map((row) =>
        row
          .slice(Math.min(selected.c, e.c), Math.max(selected.c, e.c) + 1)
          .map((v) =>
            v === null ? "\\N" : typeof v === "object" ? "0x" + v.binary : v,
          )
          .join("\t"),
      )
      .join("\n");
    navigator.clipboard
      .writeText(output)
      .then(() => onStatus?.("선택 영역을 복사했습니다."))
      .catch(() => onStatus?.("클립보드에 접근할 수 없습니다."));
  }
  return (
    <div className="grid-wrap">
      <div className="grid-tools">
        <input
          aria-label="수신 데이터 필터"
          placeholder="수신 데이터에서 검색…"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setTop(0);
            setSelected(null);
          }}
        />
        <span>정렬·필터: 현재 수신한 데이터에 적용</span>
        <button disabled={!selected} onClick={copy}>
          선택 복사
        </button>
      </div>
      <div
        className="data-grid"
        tabIndex={0}
        role="grid"
        aria-label="쿼리 결과"
        onScroll={(e) => setTop(e.currentTarget.scrollTop)}
        onPointerUp={() => (dragging.current = false)}
        onPointerLeave={() => (dragging.current = false)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "c") {
            e.preventDefault();
            copy();
          }
          if (
            selected &&
            ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)
          ) {
            e.preventDefault();
            setSelected({
              r: Math.max(
                0,
                Math.min(
                  rows.length - 1,
                  selected.r +
                    (e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0),
                ),
              ),
              c: Math.max(
                0,
                Math.min(
                  result.columns.length - 1,
                  selected.c +
                    (e.key === "ArrowRight"
                      ? 1
                      : e.key === "ArrowLeft"
                        ? -1
                        : 0),
                ),
              ),
            });
            setEnd(null);
          }
        }}
      >
        <div
          className="grid-header"
          role="row"
          style={{ gridTemplateColumns: template }}
        >
          <span>#</span>
          {result.columns.map((c, i) => (
            <div key={i} role="columnheader">
              <button
                onClick={() => {
                  setSort({
                    index: i,
                    desc: sort?.index === i ? !sort.desc : false,
                  });
                  setSelected(null);
                }}
              >
                {c.name}
                {sort?.index === i ? (sort.desc ? " ↓" : " ↑") : ""}
              </button>
              <i
                onPointerDown={(e) => {
                  const x = e.clientX,
                    w =
                      widths[i] ||
                      Math.max(132, Math.min(240, c.name.length * 16 + 60));
                  const move = (event: PointerEvent) =>
                    setWidths((old) => ({
                      ...old,
                      [i]: Math.max(90, w + event.clientX - x),
                    }));
                  const up = () => {
                    window.removeEventListener("pointermove", move);
                    window.removeEventListener("pointerup", up);
                  };
                  window.addEventListener("pointermove", move);
                  window.addEventListener("pointerup", up);
                }}
              />
            </div>
          ))}
        </div>
        <div
          style={{
            height: rows.length * 32,
            position: "relative",
            minWidth: "max-content",
          }}
        >
          <div
            style={{
              position: "absolute",
              top: start * 32,
              left: 0,
              minWidth: "100%",
            }}
          >
            {visible.map((row, j) => {
              const r = start + j;
              return (
                <div
                  className="grid-row"
                  role="row"
                  key={r}
                  style={{ gridTemplateColumns: template }}
                >
                  <button
                    className="row-number"
                    onClick={() => {
                      setSelected({ r, c: 0 });
                      setEnd({ r, c: row.length - 1 });
                    }}
                  >
                    {r + 1}
                  </button>
                  {row.map((value, c) => {
                    const e = end || selected,
                      active =
                        selected &&
                        e &&
                        r >= Math.min(selected.r, e.r) &&
                        r <= Math.max(selected.r, e.r) &&
                        c >= Math.min(selected.c, e.c) &&
                        c <= Math.max(selected.c, e.c);
                    return (
                      <div
                        role="gridcell"
                        className={
                          (value === null
                            ? "null-cell "
                            : value === ""
                              ? "empty-cell "
                              : "") + (active ? "selected-cell" : "")
                        }
                        key={c}
                        title={display(value)}
                        onPointerDown={() => {
                          setSelected({ r, c });
                          setEnd(null);
                          dragging.current = true;
                        }}
                        onPointerEnter={() => {
                          if (dragging.current) setEnd({ r, c });
                        }}
                        onDoubleClick={() => onEdit?.(row, c)}
                      >
                        {display(value)}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
        {!rows.length && (
          <div className="empty-result">조건에 맞는 수신 행이 없습니다.</div>
        )}
      </div>
    </div>
  );
}
