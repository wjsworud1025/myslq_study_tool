const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createSQLWriter} = require('../electron/save-file.cjs');
const tick = () => new Promise(resolve => setImmediate(resolve));
function memoryIO(initial = {}) {
  const files = new Map(Object.entries(initial));
  return {
    files,
    async realpath(file) { return path.resolve(file); },
    async writeFile(file, text) { files.set(file, text); },
    async rename(from, to) { files.set(to, files.get(from)); files.delete(from); },
    async unlink(file) { files.delete(file); },
  };
}
test('SQL file save preserves existing contents when writing temporary file fails', async () => {
  const target = path.resolve('existing.sql'), io = memoryIO({[target]:'old SQL'});
  io.writeFile = async (file) => {io.files.set(file, 'partial'); throw Object.assign(Error('disk full'), {code:'ENOSPC'});};
  await assert.rejects(createSQLWriter(io)(target,'new SQL'), {code:'ENOSPC'});
  assert.deepEqual([...io.files], [[target,'old SQL']]);
});
test('SQL file save preserves existing contents when replacement fails', async () => {
  const target = path.resolve('existing.sql'), io = memoryIO({[target]:'old SQL'});
  io.rename = async () => {throw Object.assign(Error('sharing violation'), {code:'EPERM'});};
  await assert.rejects(createSQLWriter(io)(target,'new SQL'), {code:'EPERM'});
  assert.deepEqual([...io.files], [[target,'old SQL']]);
});
test('SQL file writer preserves invocation order despite delayed path resolution', async () => {
  const target = path.resolve('existing.sql'), io = memoryIO({[target]:'original'});
  let calls = 0;
  io.realpath = async file => {if (++calls === 1) await tick(); return path.resolve(file);};
  const save = createSQLWriter(io);
  await Promise.all([save(target,'older snapshot'), save(target,'newer snapshot')]);
  assert.equal(io.files.get(target),'newer snapshot');
});
test('SQL file writer queues same path while allowing another path to progress', async () => {
  const a = path.resolve('a.sql'), b = path.resolve('b.sql'), io = memoryIO();
  let release;
  const gate = new Promise(resolve => {release = resolve;});
  const write = io.writeFile;
  const writes=[];
  io.writeFile = async (file, text) => {writes.push(text); if(text==='A1') await gate; await write(file,text);};
  const save = createSQLWriter(io);
  const a1=save(a,'A1'), a2=save(a,'A2'), b1=save(b,'B1');
  await b1;
  assert.equal(io.files.get(b),'B1');
  assert.equal(writes.includes('A2'),false);
  release(); await Promise.all([a1,a2]);
  assert.equal(io.files.get(a),'A2');
});
test('SQL file writer recovers after failed save and replaces real Unicode file', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(),'astara-save-review-'));
  const target = path.join(directory,'학습 쿼리.sql');
  try {
    const save = createSQLWriter();
    await save(target,'SELECT 1;');
    await Promise.all([save(target,'SELECT 2;'),save(target,"SELECT '고객';")]);
    assert.equal(await fs.readFile(target,'utf8'),"SELECT '고객';");
    assert.deepEqual(await fs.readdir(directory),['학습 쿼리.sql']);
    const io = memoryIO({[path.resolve('retry.sql')]:'old'}), write=io.writeFile;
    let fail=true;
    io.writeFile = async (...args) => {if(fail){fail=false;throw Error('first write failed');} await write(...args);};
    const retry=createSQLWriter(io);
    await assert.rejects(retry('retry.sql','first'));
    await retry('retry.sql','second');
    assert.equal(io.files.get(path.resolve('retry.sql')),'second');
  } finally {
    for (const entry of await fs.readdir(directory,{withFileTypes:true})) {
      assert.equal(entry.isFile(),true);
      await fs.unlink(path.join(directory,entry.name));
    }
    await fs.rmdir(directory);
  }
});
