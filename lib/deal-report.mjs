import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const path=process.env.DEAL_REPORT_PATH||'artifacts/deal-report-evidence.json';
export const reportKinds={confirm:'Подтверждение изменений',reject:'Отказ от изменений',schedule:'Запуск через минуту',limit:'Остановка по малому лимиту'};
let evidence={};
try { evidence=JSON.parse(await readFile(path,'utf8')); } catch(e) {if(e.code!=='ENOENT') console.error('Не удалось загрузить результаты проверок:',e.message);}
let writes=Promise.resolve();
function save(){const snapshot=JSON.stringify(evidence);const next=writes.then(async()=>{await mkdir('artifacts',{recursive:true});await writeFile(path+'.tmp',snapshot);await rename(path+'.tmp',path);});writes=next.catch(()=>{});return next;}
export async function recordEvidence(kind,r,rows){
 if(!r.realModel || !reportKinds[kind]) return;
 // Preserve a captured result across subsequent resets and independent checks.
 if(evidence[kind]?.image) return;
 evidence[kind]={id:randomUUID(),kind,title:reportKinds[kind],runId:r.id,time:new Date().toISOString(),status:r.status,report:r.report,calls:r.calls,limit:r.limit,scheduledAt:r.scheduledAt,startedAt:r.startedAt,createdAt:r.createdAt,plan:r.plan,events:structuredClone(r.events),rows:structuredClone(rows),model:process.env.OPENAI_API_KEY?(process.env.OPENAI_MODEL||'gpt-6.1-sol'):(process.env.AGENT_MODEL||'openai/gpt-6.1-sol'),image:null};
 await save();
}
export function reportState(){return {checks:Object.entries(reportKinds).map(([kind,title])=>({kind,title,evidence:evidence[kind]||null})),ready:Object.keys(reportKinds).every(k=>Boolean(evidence[k]?.image))};}
export async function clearReport(){evidence={};await save();}
export async function attachScreenshot(id,image){
 const item=Object.values(evidence).find(e=>e.id===id);
 if(!item) throw new Error('Результат проверки устарел');
 if(typeof image!=='string' || image.length>3000000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image))throw new Error('Неверный формат снимка');
 const bytes=Buffer.from(image.split(',')[1],'base64');
 if(bytes.length<33 || bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a' || bytes.readUInt32BE(16)<1 || bytes.readUInt32BE(20)<1)throw new Error('Не удалось проверить PNG-снимок');
 if(item.image)return;
 item.image=image;await save();
}
