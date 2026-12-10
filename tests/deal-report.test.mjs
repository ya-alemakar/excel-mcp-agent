import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
process.env.DEAL_REPORT_PATH=`artifacts/test-report-${randomUUID()}.json`;
const {reportState,recordEvidence,attachScreenshot,clearReport}=await import('../lib/deal-report.mjs');
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCUAAAAAASUVORK5CYII=';
test('PDF заблокирован до четырёх проверок со снимками; тестовая модель не засчитывается',async()=>{
 await mkdir('artifacts',{recursive:true});
 const r={realModel:false,id:'test',events:[],report:'test',calls:2,limit:10,status:'завершён',plan:[]};
 await recordEvidence('confirm',r,[]);assert.equal(reportState().checks[0].evidence,null);
 await assert.rejects(attachScreenshot('unknown',png),/устарел/);
 for(const kind of ['confirm','reject','schedule','limit']){
  assert.equal(reportState().ready,false);
  await recordEvidence(kind,{...r,realModel:true},[]);
  const e=reportState().checks.find(c=>c.kind===kind).evidence;
  await assert.rejects(attachScreenshot(e.id,'data:image/png;base64,YQ=='),/PNG/);
  assert.equal(reportState().ready,false);await attachScreenshot(e.id,png);
 }
 assert.equal(reportState().ready,true);
 const saved=JSON.parse(await readFile(process.env.DEAL_REPORT_PATH,'utf8'));assert.equal(Object.keys(saved).length,4);assert.ok(Object.values(saved).every(e=>e.image===png));
 const id=reportState().checks[0].evidence.id;
 await recordEvidence('confirm',{...r,realModel:true},[]);assert.equal(reportState().checks[0].evidence.id,id,'Сохранённый снимок не теряется при новых проверках');
 await clearReport();assert.equal(reportState().ready,false);assert.ok(reportState().checks.every(c=>c.evidence===null));
});
