import {randomUUID} from 'node:crypto';
import {query} from './db.mjs';

const TTL=60000, MAX_TABLES=20, MAX_BYTES=65536;
export function suggestTables(sql, tables, database, relations) {
  // Name matching is a suggestion, not a SQL parser or a declared relationship.
  const tokens=(sql.match(/--[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|''|[^'])*'|"(?:\\.|""|[^"])*"|`(?:``|[^`])*`|[\p{L}\p{N}_$]+|\./gu)||[])
    .filter(t=>!/^['"#]|^--|^\/\*/.test(t)).map(t=>t.startsWith('`')?t.slice(1,-1).replaceAll('``','`'):t);
  const names=new Set(tables.map(t=>t.name));
  const selected=new Set(tokens.filter((t,i)=>names.has(t) && (tokens[i-1]!=='.' || tokens[i-2]===database)));
  const direct=new Set(selected);
  for(const r of relations) {
    if(direct.has(r.table) && r.referencedDatabase===database && names.has(r.referencedTable))selected.add(r.referencedTable);
    if(r.referencedDatabase===database && direct.has(r.referencedTable) && names.has(r.table))selected.add(r.table);
  }
  return [...selected].slice(0,MAX_TABLES);
}

export function createSchemaService(db) {
  const snapshots=new Map();
  function session(input) {
    if(!input || typeof input.sessionId!=='string' || typeof input.database!=='string' || !input.database)throw Error('쿼리 탭에 연결된 DB를 먼저 선택하세요.');
    const s=db.get(input.sessionId);
    if(!s.connected || !s.stateKnown || s.database!==input.database)throw Error('쿼리 탭의 연결 또는 DB가 변경되었습니다. 질문창을 다시 열어 주세요.');
    return s;
  }
  async function catalog(input) {
    const s=session(input), key=s.id+'/ai-schema/'+input.database;
    const cached=db.cache.get(key), revision=db.schemaRevision || 0;
    if(input.refresh) {
      for(const k of db.cache.keys())if(k.startsWith(s.id+'/ai-table/'+input.database+'/'))db.cache.delete(k);
      for(const [token,snapshot] of snapshots)if(snapshot.sessionId===s.id && snapshot.database===input.database)snapshots.delete(token);
    }
    if(!input.refresh && cached?.schemaCatalog && cached.revision===revision && Date.now()-cached.time<TTL)return cached.value;
    const {rows}=await query(s.meta,'SELECT TABLE_NAME,TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME LIMIT 501',[input.database]);
    if(rows.length>500)throw Error('DB 구조 첨부는 테이블 500개 이하의 DB에서 사용할 수 있습니다.');
    const keys=await query(s.meta,'SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,ORDINAL_POSITION,REFERENCED_TABLE_SCHEMA,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION LIMIT 10001',[input.database]);
    if(keys.rows.length>10000)throw Error('외래 키 정보가 너무 많습니다. 구조 첨부 범위를 줄여 주세요.');
    session(input);
    if(revision!==(db.schemaRevision || 0))throw Error('구조가 변경되었습니다. 다시 새로고침하세요.');
    const value={revision,database:input.database,tables:rows.map(r=>({name:r[0],type:r[1]})),relations:keys.rows.map(r=>({table:r[0],name:r[1],column:r[2],position:Number(r[3]),referencedDatabase:r[4],referencedTable:r[5],referencedColumn:r[6]})),fetchedAt:new Date().toISOString()};
    db.cache.set(key,{schemaCatalog:true,revision,time:Date.now(),value});return value;
  }
  async function list(input) {
    if(typeof input.sql!=='string' || input.sql.length>100000)throw Error('SQL 길이를 확인하세요.');
    const c=await catalog(input);
    return {database:c.database,tables:c.tables,suggested:suggestTables(input.sql,c.tables,c.database,c.relations),fetchedAt:c.fetchedAt};
  }
  async function preview(input) {
    const s=session(input);
    if(!Array.isArray(input.tables) || !input.tables.length || input.tables.length>MAX_TABLES || input.tables.some(t=>typeof t!=='string'))throw Error('첨부할 테이블을 1~20개 선택하세요.');
    const names=[...new Set(input.tables)], c=await catalog(input);
    if(names.some(t=>!c.tables.some(x=>x.name===t)))throw Error('선택한 테이블을 찾을 수 없습니다. 구조를 새로고침하세요.');
    const revision=db.schemaRevision || 0;
    if(c.revision!==revision)throw Error('구조가 변경되었습니다. 다시 새로고침하세요.');
    const tableData=[];
    for(const name of names) {
      const cacheKey=s.id+'/ai-table/'+input.database+'/'+name,cached=db.cache.get(cacheKey);
      if(!input.refresh && cached?.schemaTable && cached.revision===revision && Date.now()-cached.time<TTL){tableData.push(cached.value);continue;}
      const cols=await query(s.meta,'SELECT COLUMN_NAME,DATA_TYPE,IS_NULLABLE,CHARACTER_MAXIMUM_LENGTH,NUMERIC_PRECISION,NUMERIC_SCALE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY ORDINAL_POSITION',[input.database,name]);
      if(!cols.rows.length)throw Error('테이블 구조를 읽을 수 없습니다. 권한 또는 테이블 변경을 확인하세요.');
      const keys=await query(s.meta,'SELECT CONSTRAINT_NAME,COLUMN_NAME,ORDINAL_POSITION FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND REFERENCED_TABLE_NAME IS NULL ORDER BY CONSTRAINT_NAME,ORDINAL_POSITION',[input.database,name]);
      const indexes=await query(s.meta,'SELECT INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME,INDEX_TYPE,SUB_PART FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX',[input.database,name]);
      const value={name,type:c.tables.find(t=>t.name===name).type,
        columns:cols.rows.map(r=>({name:r[0],type:r[1],nullable:r[2]==='YES',maxLength:r[3],precision:r[4],scale:r[5]})),
        keys:keys.rows.map(r=>({name:r[0],column:r[1],position:Number(r[2])})),
        indexes:indexes.rows.map(r=>({name:r[0],unique:Number(r[1])===0,position:Number(r[2]),column:r[3],type:r[4],prefixLength:r[5]}))};
      db.cache.set(cacheKey,{schemaTable:true,revision,time:Date.now(),value});tableData.push(value);
    }
    session(input);
    if(revision!==(db.schemaRevision || 0))throw Error('구조가 변경되었습니다. 다시 새로고침하세요.');
    const context={database:input.database,tables:tableData,foreignKeys:c.relations.filter(r=>names.includes(r.table)),scope:'Selected tables only. Foreign keys are declared constraints; absence does not prove no logical relationship. No rows, samples, defaults, comments, expressions, DDL, or statistics included.'};
    const bytes=Buffer.byteLength(JSON.stringify(context));if(bytes>MAX_BYTES)throw Error('구조 정보가 64KiB를 넘습니다. 첨부 테이블을 줄여 주세요.');
    const token=randomUUID(),fetchedAt=new Date().toISOString();
    while(snapshots.size>=8)snapshots.delete(snapshots.keys().next().value);
    snapshots.set(token,{sessionId:s.id,database:input.database,context,revision,time:Date.now()});
    return {token,context,bytes,fetchedAt};
  }
  function resolve(input) {
    session(input);
    const snapshot=snapshots.get(input.schemaToken);
    if(!snapshot || snapshot.sessionId!==input.sessionId || snapshot.database!==input.database || snapshot.revision!==(db.schemaRevision || 0) || Date.now()-snapshot.time>300000)throw Error('첨부 구조가 만료되거나 변경되었습니다. 구조를 새로고침하세요.');
    return snapshot.context;
  }
  return {list,preview,resolve};
}
