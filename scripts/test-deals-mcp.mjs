// Explicit test double for the unavailable LLM; all workbook operations use real MCP.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {initDeals,readDeals,expectedPlan,createRun,decideRun,startScheduler} from '../lib/deals.mjs';
import {close} from '../lib/mcp.mjs';
const proof={mode:'scripted model test double + REAL MCP (not real LLM evidence)',checks:[]};let timer;
const model=async ({tools,messages})=>({toolCalls:[{toolCallId:'test-call',toolName:tools.read_deals?'read_deals':'propose_plan',input:tools.read_deals?{}:{changes:expectedPlan(messages.at(-1).content[0].output.value).map(p=>({id:p.id,...p.after}))}}]});
const run=o=>createRun(o,model);
async function wait(r){while(['ожидает','выполняется'].includes(r.status))await new Promise(resolve=>setTimeout(resolve,200));return r;}
try{
 let initial=await initDeals(true);let r=await wait(run());assert.equal(r.status,'ожидает подтверждения');assert.deepEqual(r.plan.map(p=>p.name),['Альфа','Бета','Эпсилон']);assert.deepEqual(await readDeals(),initial);await assert.rejects(decideRun(r.id,'wrong',true));await decideRun(r.id,r.planHash,true);assert.equal(r.status,'завершён');assert.ok(r.events.some(e=>e.tool==='verify_saved_plan'));const saved=await readDeals();assert.deepEqual(saved[2],initial[2]);assert.deepEqual(saved[3],initial[3]);proof.checks.push({case:'confirm',run:structuredClone(r),saved});
 initial=await initDeals(true);r=await wait(run());await decideRun(r.id,r.planHash,false);assert.deepEqual(await readDeals(),initial);proof.checks.push({case:'reject',run:structuredClone(r)});
 initial=await initDeals(true);r=await wait(run({limit:1}));assert.equal(r.status,'ошибка');assert.equal(r.plan,null);assert.deepEqual(await readDeals(),initial);proof.checks.push({case:'limit',run:structuredClone(r)});
 const invalid=async({tools})=>({toolCalls:[{toolCallId:'bad',toolName:tools.read_deals?'read_deals':'propose_plan',input:tools.read_deals?{}:{changes:[{id:204,priority:'Высокий',next:'Нельзя'}]}}]});r=await wait(createRun({},invalid));assert.equal(r.status,'ошибка');assert.equal(r.plan,null);assert.deepEqual(await readDeals(),initial);proof.checks.push({case:'invalid-model-plan',run:structuredClone(r)});
 timer=startScheduler();r=run({scheduledAt:new Date(Date.now()+61000).toISOString()});assert.equal(r.status,'ожидает');console.log('Ожидание запуска через 61 секунду');await wait(r);assert.equal(r.status,'ожидает подтверждения');assert.deepEqual(await readDeals(),initial);proof.checks.push({case:'schedule',run:structuredClone(r),unchanged:true});proof.ok=true;
}catch(e){proof.ok=false;proof.error=e.stack;console.error(e);process.exitCode=1;}
finally{clearInterval(timer);await writeFile('artifacts/deals-mcp-check.json',JSON.stringify(proof,null,2));await close();}
