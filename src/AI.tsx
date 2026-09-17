import {useEffect,useState,useRef} from 'react';
import {CodexSettings} from './CodexSettings';
import {Modal} from './Dialogs';
import {AISchema,type SchemaSource,type SchemaChoice,type SchemaPreview} from './AISchema';
export const DEFAULT_QUESTION='쿼리문을 해석하고 문제가 있다면 개선안을 제안해줘';
declare global {
  interface Window {astaraAI?: {
    status:()=>Promise<{configured:boolean;model:string;provider?:'api'|'codex';plan?:string;loginPending?:boolean}>;
    provider:(value:{provider:'api'|'codex';model?:string})=>Promise<any>;
    login:()=>Promise<any>;
    cancelLogin:()=>Promise<void>;
    logout:()=>Promise<void>;
    models:()=>Promise<{id:string;model:string;name:string;isDefault:boolean}[]>;
    limits:()=>Promise<any>;
    onEvent:(callback:(data:any)=>void)=>()=>void;
    save:(value:{key:string;model:string})=>Promise<{configured:boolean;model:string}>;
    forget:()=>Promise<{configured:boolean;model:string}>;
    schemaList:(value:{sessionId:string;database:string;sql:string;refresh?:boolean})=>Promise<{database:string;tables:{name:string;type:string}[];suggested:string[];fetchedAt:string}>;
    schemaPreview:(value:{sessionId:string;database:string;tables:string[];refresh?:boolean})=>Promise<SchemaPreview>;
    ask:(value:{sql:string;question:string;requestId?:string;schemaToken?:string;sessionId?:string;database?:string})=>Promise<{text:string;incomplete:boolean;model:string}>;
    cancel:()=>Promise<void>;
  }}
}
export function AISettings() {
  const [provider,setProvider]=useState<'api'|'codex'>('api');
  const [key,setKey]=useState(''),[model,setModel]=useState('gpt-4.1-mini'),[configured,setConfigured]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  useEffect(()=>{window.astaraAI?.status().then(s=>{setProvider(s.provider||'api');setConfigured(s.configured);if(s.provider!=='codex')setModel(s.model);}).catch(e=>setMessage(e.message));},[]);
  async function save(){setBusy(true);try{const s=await window.astaraAI!.save({key,model:model.trim()});setConfigured(s.configured);setKey('');setMessage('API 설정을 저장했습니다.');}catch(e:any){setMessage(e.message);}finally{setBusy(false);}}
  return <section className="ai-settings"><h3>AI 연결 · OpenAI</h3>{window.astaraAI ? <>
    <label>AI 연결 방식<select value={provider} disabled={busy} onChange={async e=>{const value=e.target.value as 'api'|'codex';setBusy(true);setMessage('');try{const s=await window.astaraAI!.provider({provider:value});setProvider(value);setConfigured(s.configured);if(value==='api')setModel(s.model);}catch(e:any){setMessage(e.message);}finally{setBusy(false);}}}><option value="api">OpenAI API 키</option><option value="codex">ChatGPT 계정 · Codex</option></select></label>
    {provider==='codex'?<CodexSettings/>:<>
    <p>{configured?'API 키 등록됨':'API 키 미등록'}</p>
    <label>OpenAI API 키<input type="password" autoComplete="off" value={key} placeholder={configured?'변경할 때만 새 키 입력':'sk-…'} onChange={e=>setKey(e.target.value)}/></label>
    <label>AI 모델<input value={model} onChange={e=>setModel(e.target.value)} maxLength={100}/></label>
    <p className="note">키는 이 Windows 계정에 암호화해 저장합니다. 질문을 보내면 첨부 SQL·질문과 선택한 DB 구조가 OpenAI로 전송되며 API 사용 요금이 발생할 수 있습니다.</p>
    <div className="ai-actions"><button onClick={save} disabled={busy || (!configured && !key.trim())}>API 저장</button><button disabled={busy || !configured} onClick={async()=>{setBusy(true);try{await window.astaraAI!.forget();setConfigured(false);setKey('');setMessage('API 키를 삭제했습니다.');}catch(e:any){setMessage(e.message);}finally{setBusy(false);}}}>API 키 삭제</button></div>
    </>}
    <p role="status">{message}</p>
  </>:<p>AI 연결은 설치된 데스크톱 앱에서 설정할 수 있습니다.</p>}</section>;
}
export function AIQuestion({sql,source,onClose,onSettings}:{sql:string;source?:SchemaSource;onClose:()=>void;onSettings:()=>void}) {
  const request=useRef<string|null>(null);
  const [provider,setProvider]=useState('api');
  const [schemaChoice,setSchemaChoice]=useState<SchemaChoice>({enabled:!!(source?.sessionId && source.database && window.astaraAI?.schemaList)});
  const [question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[configured,setConfigured]=useState(false),[model,setModel]=useState(''),[incomplete,setIncomplete]=useState(false);
  useEffect(()=>{window.astaraAI?.status().then(s=>{setProvider(s.provider||'api');setConfigured(s.configured);setModel(s.model);}).catch(e=>setError(e.message));const off=window.astaraAI?.onEvent?.(e=>{if(e.type==='delta' && e.requestId===request.current)setAnswer(e.text);});return()=>{request.current=null;off?.();void window.astaraAI?.cancel().catch(()=>{});};},[]);
  async function send(){if(schemaChoice.enabled && !schemaChoice.token)return;const id=crypto.randomUUID();request.current=id;setBusy(true);setError('');setAnswer('');setIncomplete(false);try{const r=await window.astaraAI!.ask({sql,question,requestId:id,...(schemaChoice.enabled?{schemaToken:schemaChoice.token,sessionId:source?.sessionId,database:source?.database}:{})});if(request.current!==id)return;setAnswer(r.text);setModel(r.model);setIncomplete(r.incomplete);}catch(e:any){if(request.current===id)setError(e.message);}finally{if(request.current===id){request.current=null;setBusy(false);}}}
  return <Modal title="AI에게 질문하기" wide onClose={onClose}><div className="modal-content ai-question">
    <span className="local-badge">첨부 SQL · {sql.length.toLocaleString()}자</span><pre className="ai-sql" aria-label="첨부 SQL">{sql}</pre>
    <AISchema source={source} sql={sql} busy={busy} onChange={setSchemaChoice}/>
    <label>질문<textarea value={question} onChange={e=>setQuestion(e.target.value)} maxLength={8000} placeholder={DEFAULT_QUESTION} disabled={busy}/></label>
    <p className="note">질문을 비우면 “{DEFAULT_QUESTION}”로 보냅니다. 첨부 SQL·질문과 선택한 DB 구조를 OpenAI로 전송합니다.</p>
    <p className="note">{provider==='codex'?'ChatGPT 계정의 Codex 사용 권한·한도와 데이터 처리 정책이 적용됩니다. 한도 초과 시 API로 자동 전환하지 않습니다.':'OpenAI API 사용량으로 처리됩니다.'}</p>
    {!configured && <p>{provider==='codex'?'먼저 상단 설정에서 ChatGPT 계정으로 로그인하세요.':'먼저 상단 설정에서 API 키를 등록하세요.'} <button onClick={onSettings}>{provider==='codex'?'AI 설정 열기':'API 설정 열기'}</button></p>}
    {error && <p role="alert" className="ai-error">{error}</p>}
    {busy && <p role="status">AI 답변을 기다리는 중…</p>}
    {answer && <section><h3>AI 답변 · {model}</h3><pre className="ai-answer" aria-label="AI 답변">{answer}</pre>{incomplete && <p role="alert">답변이 길어 일부만 수신했습니다. 범위를 좁혀 다시 질문하세요.</p>}<button onClick={()=>navigator.clipboard.writeText(answer).catch(e=>setError(e.message))}>답변 복사</button></section>}
  </div><footer><button onClick={onClose}>닫기</button><span className="spacer"/>{busy?<button onClick={()=>window.astaraAI?.cancel().catch(e=>setError(e.message))}>응답 취소</button>:<button className="primary" disabled={!configured || !sql.trim() || sql.length>100000 || (schemaChoice.enabled && !schemaChoice.token)} onClick={send}>질문 보내기</button>}</footer></Modal>;
}
