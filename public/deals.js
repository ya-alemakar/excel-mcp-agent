const $=id=>document.getElementById(id);
async function api(path,data){const r=await fetch(path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const out=await r.json();if(!r.ok)throw Error(out.error);return out;}
function node(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
function action(fn){return async()=>{try{$('error').textContent='';await fn();}catch(e){$('error').textContent=e.message;}};}
async function table(){const rows=await api('/api/deals');$('deals').replaceChildren();for(const r of rows){const tr=node('tr');for(const k of ['id','name','status','days','next','priority'])tr.append(node('td',r[k]||'—'));$('deals').append(tr);}}
let previous='';
async function poll(){
 const runs=await api('/api/deal-runs');const signature=JSON.stringify(runs);
 if(signature!==previous){previous=signature;$('runs').replaceChildren();for(const r of runs.reverse()){
  const section=node('section');section.className='data-panel';section.append(node('h2',`Статус: ${r.status}`),node('p',`Обращений к модели: ${r.calls}/${r.limit}${r.scheduledAt?' · запуск '+new Date(r.scheduledAt).toLocaleString('ru-RU'):''}`),node('p',r.report));
  if(r.plan)for(const p of r.plan){const box=node('div');box.className='confirmation';box.append(node('strong',`${p.name} · №${p.id}`),node('p',p.reasons.join('; ')),node('p',`Приоритет: ${p.before.priority} → ${p.after.priority}\nСледующий шаг: ${p.before.next||'—'} → ${p.after.next||'—'}`));section.append(box);}
  if(r.status==='ожидает подтверждения')for(const [label,approve] of [['Подтвердить этот план',true],['Отклонить',false]]){const b=node('button',label);b.onclick=action(async()=>{b.disabled=true;await api('/api/deal-decision',{id:r.id,planHash:r.planHash,approve});await table();await poll();});section.append(b);}
  const details=node('details');details.append(node('summary','Последовательность инструментов агента'));const pre=node('pre',JSON.stringify(r.events,null,2));details.append(pre);section.append(details);$('runs').append(section);
 }await table();}
 const trace=await api('/api/traces');$('mcp').replaceChildren();for(const c of trace.filter(c=>c.arguments?.sheet==='Сделки').slice(-40).reverse()){const d=node('details');d.append(node('summary',`${c.tool} · ${c.status} · ${c.source}`),node('pre',JSON.stringify(c,null,2)));$('mcp').append(d);}
}
$('refresh').onclick=action(table);
$('reset-data').onclick=action(async()=>{if(!confirm('Вернуть пять исходных учебных сделок? Планы и расписания будут отменены.'))return;await api('/api/deals/reset',{});await table();await poll();});
$('run-form').onsubmit=e=>{e.preventDefault();void action(async()=>{await api('/api/deal-runs',{message:$('task').value,limit:Number($('limit').value)});await poll();})();};
$('minute').onclick=()=>{const d=new Date(Date.now()+65000);const local=new Date(d.getTime()-d.getTimezoneOffset()*60000);$('when').value=local.toISOString().slice(0,19);};
$('schedule-form').onsubmit=e=>{e.preventDefault();void action(async()=>{await api('/api/deal-runs',{message:$('task').value,limit:Number($('limit').value),scheduledAt:new Date($('when').value).toISOString()});await poll();})();};
void action(async()=>{await table();await poll();})();setInterval(()=>void action(poll)(),1500);
