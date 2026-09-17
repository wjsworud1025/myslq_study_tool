import {useEffect,useState} from 'react';
export type SchemaSource={sessionId?:string;database:string};
export type SchemaChoice={enabled:boolean;token?:string};
export type SchemaPreview={token:string;context:unknown;bytes:number;fetchedAt:string};
export function AISchema({source,sql,busy,onChange}:{source?:SchemaSource;sql:string;busy:boolean;onChange:(value:SchemaChoice)=>void}) {
  const available=!!(source?.sessionId && source.database && window.astaraAI?.schemaList);
  const [enabled,setEnabled]=useState(available),[tables,setTables]=useState<{name:string;type:string}[]>([]),[selected,setSelected]=useState<string[]>([]),[preview,setPreview]=useState<SchemaPreview|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[refresh,setRefresh]=useState(0),[loaded,setLoaded]=useState(false),[filter,setFilter]=useState('');
  useEffect(()=>{
    if(!enabled || !available){onChange({enabled:false});setPreview(null);return;}
    let alive=true;setLoading(true);setError('');setLoaded(false);setPreview(null);onChange({enabled:true});
    window.astaraAI!.schemaList({sessionId:source!.sessionId!,database:source!.database,sql,refresh:refresh>0}).then(result=>{
      if(!alive)return;setTables(result.tables);setSelected(old=>refresh ? old.filter(t=>result.tables.some(x=>x.name===t)) : result.suggested);setLoaded(true);
    }).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;};
  },[enabled,available,source?.sessionId,source?.database,sql,refresh,onChange]);
  useEffect(()=>{
    if(!enabled || !available || !loaded)return;
    let alive=true;setPreview(null);onChange({enabled:true});setError('');
    if(!selected.length){setLoading(false);return;}
    setLoading(true);
    const timer=setTimeout(()=>{
      window.astaraAI!.schemaPreview({sessionId:source!.sessionId!,database:source!.database,tables:selected}).then(result=>{if(alive){setPreview(result);onChange({enabled:true,token:result.token});}}).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setLoading(false);});
    },150);
    return()=>{alive=false;clearTimeout(timer);};
  },[enabled,available,loaded,selected,refresh,source?.sessionId,source?.database,onChange]);
  return <section className="ai-schema">
    <label className="check"><input type="checkbox" checked={enabled} disabled={!available || busy} onChange={e=>{setEnabled(e.target.checked);onChange({enabled:e.target.checked});}}/>DB 구조 포함</label>
    {!available && <p className="note">이 쿼리 탭에 연결된 DB가 있어야 구조를 첨부할 수 있습니다.</p>}
    {enabled && <>
      <p>대상 DB: <strong>{source?.database}</strong> · 선택 {selected.length}/20개</p>
      <p className="note">SQL의 이름과 선언된 외래 키의 인접 테이블을 추천합니다. 첨부 대상을 확인하세요. 다른 DB의 구조는 자동으로 가져오지 않습니다.</p>
      <input aria-label="첨부 테이블 검색" placeholder="테이블 찾기" value={filter} onChange={e=>setFilter(e.target.value)}/>
      <div className="ai-schema-tables">{tables.filter(t=>t.name.toLowerCase().includes(filter.toLowerCase())).map(t=><label className="check" key={t.name}><input type="checkbox" aria-label={`구조 첨부 ${t.name}`} checked={selected.includes(t.name)} disabled={busy || (!selected.includes(t.name) && selected.length>=20)} onChange={e=>{setPreview(null);onChange({enabled:true});setSelected(old=>e.target.checked?[...old,t.name]:old.filter(n=>n!==t.name));}}/>{t.name}{t.type==='VIEW'?' (뷰)':''}</label>)}</div>
      <button disabled={busy || loading} onClick={()=>{setPreview(null);onChange({enabled:true});setRefresh(n=>n+1);}}>구조 새로고침</button>
      {loading && <p role="status">DB 구조를 읽는 중…</p>}
      {!loading && loaded && !selected.length && <p>테이블을 선택하거나 ‘DB 구조 포함’을 꺼 주세요.</p>}
      {error && <p role="alert">{error}</p>}
      {preview && <details><summary>전송할 구조 보기 · {(preview.bytes/1024).toFixed(1)} KiB</summary><p className="note">첨부 준비: {new Date(preview.fetchedAt).toLocaleTimeString()} · 최근 1분 이내 캐시를 사용할 수 있습니다.</p><pre aria-label="첨부 DB 구조">{JSON.stringify(preview.context,null,2)}</pre></details>}
      <p className="note">칼럼·자료형·키·인덱스·선언된 관계만 첨부합니다. 행 데이터, 샘플 값, 주석, 기본값, DDL, 통계는 제외합니다.</p>
    </>}
  </section>;
}
