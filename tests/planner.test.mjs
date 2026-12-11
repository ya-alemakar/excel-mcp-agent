import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {MockLanguageModelV3} from 'ai/test';
import {createPlanner,seed,validatePlan} from '../lib/planner.mjs';

const plan={placements:[['report','11:00','13:00'],['project','14:00','15:30'],['mail','09:00','10:00'],['study','16:30','17:30']].map(([taskId,start,end])=>({taskId,start,end,reason:'Срок и приоритет соблюдены'})),unplaced:[],explanation:'Все задачи помещаются. Фиксированные события сохранены.',options:[]};
function calls(p=plan){return [['get_tasks',{}],['get_calendar',{}],['check_intervals',p],['prepare_plan',p]];}
function mock(sequence){let n=0;return new MockLanguageModelV3({doGenerate:async()=>{
  const c=sequence[n++];if(c instanceof Error)throw c;if(!c)throw Error('Неожиданный лишний запрос');
  return {content:[{type:'tool-call',toolCallId:'call-'+n,toolName:c[0],input:JSON.stringify(c[1])}],finishReason:{unified:'tool-calls',raw:undefined},usage:{inputTokens:{total:1},outputTokens:{total:1}},warnings:[]};
}});}
async function setup(sequence=calls()){const path=join(await mkdtemp(join(tmpdir(),'planner-')),'state.json');const model=mock(sequence);return {app:await createPlanner({path,model}),model,path};}
async function done(app,id){const deadline=Date.now()+5000;while(Date.now()<deadline){const r=(await app.read()).runs.find(r=>r.id===id);if(!['running','scheduled'].includes(r.status))return r;await new Promise(r=>setTimeout(r,10));}throw Error('Timeout');}
const decision=r=>({id:r.id,planHash:r.planHash,approve:true});

test('1. План → подтверждение → повторное чтение → повтор подтверждения без дублей; сохранность после перезапуска',async()=>{
  const {app,path}=await setup();const before=(await app.read()).events;const r=await done(app,(await app.createRun({})).id);
  assert.equal(r.status,'pending');assert.deepEqual((await app.read()).events,before);
  const saved=await app.decide(decision(r));assert.equal(saved.status,'saved');assert.ok(saved.events.some(e=>e.tool==='verify_saved_plan'));
  await app.decide(decision(r));const s=await app.read();assert.equal(s.events.length,7);assert.equal(new Set(s.events.map(e=>e.id)).size,7);
  assert.deepEqual(s.events.filter(e=>e.kind==='fixed'),before);
  const reopened=await createPlanner({path});assert.deepEqual((await reopened.read()).events,s.events);
});
test('2. Отказ не меняет календарь; устаревший план требует нового анализа',async()=>{
  const {app}=await setup([...calls(),...calls()]);const before=(await app.read()).events;
  const r=await done(app,(await app.createRun({})).id);assert.equal((await app.decide({...decision(r),approve:false})).status,'rejected');assert.deepEqual((await app.read()).events,before);
  const r2=await done(app,(await app.createRun({})).id);await app.addTask({title:'Новая',duration:30,priority:3,deadline:'18:00'});
  assert.equal((await app.decide(decision(r2))).status,'stale');assert.deepEqual((await app.read()).events,before);
});
test('3. Ошибочные интервалы возвращаются модели, исправленный план принимается',async()=>{
  const bad=structuredClone(plan);bad.placements[0].start='10:00';
  const {app}=await setup([['get_tasks',{}],['get_calendar',{}],['check_intervals',bad],['check_intervals',plan],['prepare_plan',plan]]);
  const r=await done(app,(await app.createRun({})).id);assert.equal(r.status,'pending');assert.equal(r.calls,5);
  assert.equal(r.events.filter(e=>e.tool==='check_intervals')[0].result.ok,false);
  const s=seed();for(const edit of [p=>p.placements.pop(),p=>p.placements[0].end='18:00',p=>p.placements[1].start='08:00',p=>p.placements.push(p.placements[0])]){const p=structuredClone(plan);edit(p);assert.equal(validatePlan(s,p).ok,false);}
});
test('4. Невместимая задача явно показана с конфликтом и вариантами решения',async()=>{
  const p=structuredClone(plan);p.unplaced=[{taskId:'oversize',reason:'Задача 540 минут, свободно только 60 минут. Нужен другой день.'}];p.options=['Согласовать перенос на следующий день'];
  const {app}=await setup(calls(p));await app.addTask({title:'Большая задача',duration:540,priority:1,deadline:'18:00'});
  const state=await app.read();p.unplaced[0].taskId=state.tasks.at(-1).id;
  const r=await done(app,(await app.createRun({})).id);assert.equal(r.status,'pending');assert.equal(r.plan.unplaced.length,1);assert.equal((await app.read()).tasks.length,5);
});
test('5. Однократная проверка автоматически замечает срочную задачу; без изменений — отчёт об актуальности',async()=>{
  const updated=structuredClone(plan);updated.placements[1].start='16:30';updated.placements[1].end='18:00';updated.placements[2].start='14:00';updated.placements[2].end='15:00';updated.placements[3].start='15:00';updated.placements[3].end='16:00';
  const urgent={taskId:'later',start:'09:00',end:'10:00',reason:'Новая срочная задача до 13:00, остальные перемещены'};updated.placements.push(urgent);
  const {app}=await setup([...calls(),...calls(updated),...calls(updated)]);
  const initial=await done(app,(await app.createRun({})).id);await app.decide(decision(initial));const before=(await app.read()).events;
  const scheduled=await app.createRun({scheduledAt:new Date(Date.now()+80).toISOString()});
  urgent.taskId=(await app.addTask({title:'Срочная',duration:60,priority:3,deadline:'13:00'})).tasks.at(-1).id;
  await new Promise(r=>setTimeout(r,100));assert.equal(await app.tick(),1);assert.equal(await app.tick(),0);
  const r=await done(app,scheduled.id);assert.equal(r.status,'pending');assert.ok(r.changes.some(c=>c.type==='переместить'));assert.deepEqual((await app.read()).events,before);
  await app.decide(decision(r));assert.equal(validatePlan(await app.read(),updated).ok,true);assert.equal((await app.read()).events.length,8);
  const current=await done(app,(await app.createRun({})).id);assert.equal(current.status,'current');assert.equal(current.report,'План актуален, перепланирование не требуется');
});
test('6. Лимит шагов и ошибка API останавливают работу; промежуточный журнал сохраняется',async()=>{
  const {app,model,path}=await setup(calls());const r=await done(app,(await app.createRun({limit:1})).id);assert.equal(r.status,'limit');assert.equal(model.doGenerateCalls.length,1);assert.equal(r.events.length,1);assert.equal((await app.read()).events.length,3);assert.equal(JSON.parse(await readFile(path)).runs[0].status,'limit');
  const failed=await setup([new Error('API недоступен')]);const e=await done(failed.app,(await failed.app.createRun({})).id);assert.equal(e.status,'error');assert.equal(failed.model.doGenerateCalls.length,1);assert.equal((await failed.app.read()).events.length,3);
});
