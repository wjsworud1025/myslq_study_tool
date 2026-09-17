import { useEffect, useMemo, useRef, useState } from "react";
import { searchHelp } from "../shared/help-search.mjs";
import { help } from "../shared/help.mjs";
export function HelpSearch({ onChoose }: { onChoose: (item: any) => void }) {
  const [query, setQuery] = useState(""),
    [active, setActive] = useState(0);
  const results = useMemo(() => searchHelp(query), [query]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const choose = (key: string) => onChoose(help[key]);
  return (
    <div className="help-search">
      <label htmlFor="help-query">명령어·설명 검색</label>
      <div className="help-search-input">
        <input
          id="help-query"
          value={query}
          maxLength={100}
          placeholder="예: 반올림, SELECT, selecet"
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) =>
                Math.max(0, Math.min(i + 1, results.length - 1)),
              );
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            }
            if (e.key === "Enter" && results[active]) {
              e.preventDefault();
              choose(results[active].key);
            }
            if (e.key === "Escape") {
              setQuery("");
              setActive(0);
            }
          }}
        />
        {query && (
          <button
            aria-label="도움말 검색 지우기"
            onClick={() => {
              setQuery("");
              setActive(0);
            }}
          >
            ×
          </button>
        )}
      </div>
      {query.trim() ? (
        <>
          <p className="note" role="status">
            {results.length
              ? `${results.length}개 추천 · 클릭하거나 Enter로 설명 보기`
              : "검색 결과가 없습니다. 더 짧은 이름이나 기능 설명으로 찾아보세요."}
          </p>
          <div
            ref={list}
            className="help-search-results"
            aria-label="도움말 검색 결과"
          >
            {results.map((r, i) => (
              <button
                key={r.key}
                aria-current={i === active ? true : undefined}
                className={i === active ? "active" : ""}
                onFocus={() => setActive(i)}
                onClick={() => choose(r.key)}
              >
                <strong>{r.key}</strong>
                <small>{r.reason}</small>
                <span>{r.title.split(" — ")[1]}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="note">
          이름 일부나 한국어 뜻으로 찾을 수 있습니다. 틀린 철자도 비슷한 항목을
          제안합니다.
        </p>
      )}
    </div>
  );
}
