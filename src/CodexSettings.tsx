import {useEffect,useState} from 'react';

export function CodexSettings() {
  const [status,setStatus]=useState<any>({}),[models,setModels]=useState<any[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[limits,setLimits]=useState<any>(null);
  async function refresh(){const api=window.astaraAI!;setStatus(await api.status());setModels(await api.models());}
  useEffect(()=>{
    let alive=true;
    const load=async()=>{try{const api=window.astaraAI!;const s=await api.status();if(alive)setStatus(s);const m=await api.models();if(alive)setModels(m);}catch(e:any){if(alive)setMessage(e.message);}};
    void load();const off=window.astaraAI!.onEvent(e=>{if(e.type==='status'||e.type==='login'){if(e.type==='login')setMessage(e.success?'로그인되었습니다.':e.error);void load();}});
    return()=>{alive=false;off();};
  },[]);
  async function action(fn:()=>Promise<unknown>){setBusy(true);setMessage('');try{await fn();await refresh();}catch(e:any){setMessage(e.message);}finally{setBusy(false);}}
  const windows=Object.entries(limits?.rateLimitsByLimitId || (limits?.rateLimits?{codex:limits.rateLimits}:{}));
  return <div>
    <p>{status.configured?`ChatGPT 연결됨${status.plan?' · '+status.plan:''}`:status.loginPending?'브라우저에서 로그인을 완료해 주세요.':'ChatGPT 계정 미연결'}</p>
    <div className="ai-actions">
      <button disabled={busy||status.loginPending} onClick={()=>action(()=>window.astaraAI!.login())}>ChatGPT로 로그인</button>
      {status.loginPending && <button disabled={busy} onClick={()=>action(()=>window.astaraAI!.cancelLogin())}>로그인 취소</button>}
      <button disabled={busy||!status.configured} onClick={()=>action(async()=>{await window.astaraAI!.logout();setLimits(null);})}>ChatGPT 로그아웃</button>
      <button disabled={busy} onClick={()=>action(()=>Promise.resolve())}>연결 상태 새로고침</button>
    </div>
    <label>Codex 모델<select value={status.model||''} disabled={busy} onChange={e=>{const model=e.target.value;void action(()=>window.astaraAI!.provider({provider:'codex',model}));}}><option value="">계정 기본 모델</option>{models.map(m=><option key={m.id} value={m.model}>{m.name}</option>)}</select></label>
    <button disabled={busy||!status.configured} onClick={()=>action(async()=>setLimits(await window.astaraAI!.limits()))}>계정 사용 한도 확인</button>
    {windows.map(([name,value]:[string,any])=><p key={name}>{name}: {[value.primary,value.secondary].filter(Boolean).map((w:any)=>`${w.windowDurationMins?Math.round(w.windowDurationMins/60)+'시간 ':''}${typeof w.usedPercent==='number'?Math.max(0,100-w.usedPercent)+'% 남음':'확인 불가'}`).join(' · ')||'확인 불가'}</p>)}
    <p className="note">공식 브라우저 로그인으로 연결합니다. Astara 전용 로그인은 기존 Codex와 별도로 관리됩니다. 계정의 Codex 사용 권한·한도가 적용되며, 한도 초과 시 API로 자동 전환하지 않습니다. 첨부한 SQL과 선택 DB 구조가 OpenAI로 전송됩니다. API 방식과 데이터 처리·보관 정책이 다를 수 있습니다.</p>
    <p role="status">{busy?'연결 정보를 확인하는 중…':message}</p>
  </div>;
}
