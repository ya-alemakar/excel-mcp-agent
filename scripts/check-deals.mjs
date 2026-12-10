import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {initDeals,readDeals,createRun,decideRun,startScheduler,validatePlan} from '../lib/deals.mjs';
import {close} from '../lib/mcp.mjs';
const proof={date:new Date().toISOString(),mode:'real model + real Excel MCP',checks:[]};
let timer;
async function wait(r){const until=Date.now()+180000;while(['ожидает','выполняется'].includes(r.status)){if(Date.now()>until)throw Error('Таймаут анализа');await new Promise(resolve=>setTimeout(resolve,300));}console.log(r.status,r.report);return r;}
try{
 let initial=await initDeals(true);
 assert.throws(()=>validatePlan(initial,[{id:204,priority:'Высокий',next:'Связаться с клиентом'}]));
 let r=await wait(createRun());assert.equal(r.status,'ожидает подтверждения');assert.deepEqual(r.plan.map(p=>p.name),['Альфа','Бета','Эпсилон']);assert.deepEqual(await readDeals(),initial);
 await assert.rejects(decideRun(r.id,'wrong-hash',true));
 await decideRun(r.id,r.planHash,true);assert.equal(r.status,'завершён');assert.ok(r.events.some(e=>e.tool==='verify_saved_plan'));
 let saved=await readDeals();assert.equal(saved[0].next,'Позвонить клиенту');assert.equal(saved[1].next,'Связаться с клиентом');assert.equal(saved[4].next,'Связаться с клиентом');assert.deepEqual(saved[2],initial[2]);assert.deepEqual(saved[3],initial[3]);proof.checks.push({case:'confirm',run:structuredClone(r),saved});
 initial=await initDeals(true);r=await wait(createRun());assert.equal(r.status,'ожидает подтверждения');await decideRun(r.id,r.planHash,false);assert.deepEqual(await readDeals(),initial);proof.checks.push({case:'reject',run:structuredClone(r)});
 initial=await initDeals(true);r=await wait(createRun({limit:1}));assert.equal(r.status,'ошибка');assert.equal(r.calls,1);assert.equal(r.plan,null);assert.deepEqual(await readDeals(),initial);proof.checks.push({case:'limit',run:structuredClone(r)});
 initial=await initDeals(true);timer=startScheduler();r=createRun({scheduledAt:new Date(Date.now()+61000).toISOString()});assert.equal(r.status,'ожидает');console.log('Расписание назначено:',r.scheduledAt);await wait(r);assert.equal(r.status,'ожидает подтверждения');assert.deepEqual(r.plan.map(p=>p.name),['Альфа','Бета','Эпсилон']);assert.deepEqual(await readDeals(),initial);proof.checks.push({case:'schedule',run:structuredClone(r),unchanged:true});proof.ok=true;
}catch(e){proof.ok=false;proof.error=e.stack;console.error(e);process.exitCode=1;}
finally{clearInterval(timer);await writeFile('artifacts/deals-check.json',JSON.stringify(proof,null,2));await close();}
