const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state, signature='';
const guideChecks=[...document.querySelectorAll('.test-guide input[type="checkbox"]')];
let resetCompleted=sessionStorage.getItem('planner-guide-reset')==='yes';

function updateGuide(){
  const runs=state.runs;
  const scheduled=runs.filter(r=>r.scheduledAt);
  const urgent=state.tasks.find(t=>t.title==='Срочная задача'&&t.duration===60&&t.deadline==='13:00');
  const urgentReview=scheduled.filter(r=>urgent&&r.changes?.some(c=>c.taskId===urgent.id&&c.type==='добавить'));
  const completed=[
    resetCompleted,
    runs.some(r=>r.plan&&!r.scheduledAt),
    runs.some(r=>r.status==='rejected'&&!r.scheduledAt),
    runs.some(r=>r.status==='saved'&&!r.scheduledAt&&r.events.some(e=>e.tool==='verify_saved_plan')),
    scheduled.length>0&&Boolean(urgent),
    urgentReview.some(r=>['pending','saved'].includes(r.status)),
    urgentReview.some(r=>r.status==='saved'&&r.events.some(e=>e.tool==='verify_saved_plan')),
  ];
  guideChecks.forEach((box,i)=>{if(completed[i])box.checked=true;});
}
const statuses={scheduled:'Проверка назначена',running:'Агент работает',pending:'Ожидает подтверждения',current:'План актуален',saved:'Сохранено и проверено',rejected:'Отклонено',stale:'Данные изменились',error:'Ошибка',limit:'Достигнут лимит',verification_error:'Не удалось проверить запись'};
async function api(url,data){const res=await fetch(url,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await res.json();if(!res.ok)throw Error(result.error||'Ошибка запроса');return result;}
function showError(e){$('#error').textContent=e.message;$('#error').hidden=false;}
async function action(fn){$('#error').hidden=true;try{await fn();await refresh();}catch(e){showError(e);}}
function render(){
  updateGuide();
  $('#day').textContent=new Intl.DateTimeFormat('ru',{dateStyle:'full',timeZone:'Europe/Moscow'}).format(new Date(state.date+'T12:00:00+03:00'))+' · Europe/Moscow (UTC+3)';
  $('#model').textContent=state.configured?'● API модели настроен':'○ Укажите ключ API в .env';
  const n=state.tasks.length, last=n%10, teen=n%100;$('#count').textContent=n+' '+(teen>=11&&teen<=14?'задач':last===1?'задача':last>=2&&last<=4?'задачи':'задач');
  $('#tasks').innerHTML=state.tasks.map(t=>`<div class="task"><strong>${esc(t.title)}</strong><div class="meta"><span>${t.duration} мин</span><span>До ${esc(t.deadline)}</span><span class="priority">${['','Низкий','Средний','Высокий'][t.priority]}</span></div></div>`).join('');
  $('#calendar').innerHTML=[...state.events].sort((a,b)=>a.start.localeCompare(b.start)).map(e=>`<div class="event ${e.kind==='task'?'task-event':''}"><time>${esc(e.start)} — ${esc(e.end)}</time><strong>${esc(e.title)}</strong><span class="muted">${e.kind==='fixed'?'Фиксированное событие · закреплено':'Задача · размещена агентом'}</span></div>`).join('');
  const active=state.runs.some(r=>['scheduled','running'].includes(r.status));$('#start').disabled=active;
  const next=JSON.stringify(state.runs);
  if(next!==signature){signature=next;const opened=new Set([...document.querySelectorAll('details[data-log][open]')].map(e=>e.dataset.log));
    $('#runs').innerHTML=[...state.runs].reverse().map(r=>`<article class="run"><span class="status">${statuses[r.status]||esc(r.status)} · ${r.calls}/${r.limit} обращений</span>${r.scheduledAt?`<p class="muted">Запуск: ${new Date(r.scheduledAt).toLocaleString('ru',{timeZone:'Europe/Moscow'})} МСК</p>`:''}<p class="report">${esc(r.report||'Чтение данных и составление плана…')}</p>${r.changes?.map(c=>`<div class="change"><strong>${esc(c.title)} · ${esc(c.type)}</strong>${esc(c.before)} → ${esc(c.after)}<small>${esc(c.reason)}</small></div>`).join('')||''}${r.plan?.unplaced.length?'<p class="priority">Не удалось разместить: '+r.plan.unplaced.map(u=>esc(state.tasks.find(t=>t.id===u.taskId)?.title||u.taskId)).join(', ')+'</p>':''}${r.plan?.options.length?`<p class="report">Варианты решения:<br>${r.plan.options.map(esc).join('<br>')}</p>`:''}${r.status==='pending'?`<div class="actions"><button data-id="${r.id}" data-approve="true">Подтвердить</button><button data-id="${r.id}" data-approve="false" class="quiet">Отклонить</button></div>`:''}<details data-log="${r.id}" ${opened.has(r.id)?'open':''}><summary>Журнал инструментов · ${r.events.length}</summary>${r.events.map(e=>`<p class="muted">${esc(e.tool)} · ${new Date(e.time).toLocaleTimeString('ru',{timeZone:'Europe/Moscow'})}</p><pre>${esc(JSON.stringify({input:e.input,result:e.result},null,2))}</pre>`).join('')}</details></article>`).join('');
  }
}
async function refresh(){state=await api('/api/planner');render();}
$('#add').onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));action(async()=>{await api('/api/planner/tasks',{...d,duration:Number(d.duration),priority:Number(d.priority)});e.target.reset();});};
$('#urgent').onclick=()=>action(()=>api('/api/planner/tasks',{title:'Срочная задача',duration:60,priority:3,deadline:'13:00'}));
$('#run').onsubmit=e=>{e.preventDefault();action(()=>api('/api/planner/runs',{message:$('#message').value,limit:Number($('#limit').value)}));};
$('#schedule').onsubmit=e=>{e.preventDefault();action(()=>api('/api/planner/runs',{scheduledAt:new Date($('#scheduledAt').value+':00+03:00').toISOString(),limit:Number($('#limit').value)}));};
$('#minute').onclick=()=>action(()=>api('/api/planner/runs',{scheduledAt:new Date(Date.now()+60000).toISOString(),limit:Number($('#limit').value)}));
$('#runs').onclick=e=>{const b=e.target.closest('button[data-id]');if(!b)return;const r=state.runs.find(r=>r.id===b.dataset.id);b.disabled=true;action(()=>api('/api/planner/decision',{id:r.id,planHash:r.planHash,approve:b.dataset.approve==='true'}));};
$('#reset').onclick=()=>{
  if(!confirm('Вернуть исходные задачи и события? История планировщика будет удалена.'))return;
  action(async()=>{
    await api('/api/planner/reset',{});
    resetCompleted=true;
    sessionStorage.setItem('planner-guide-reset','yes');
    guideChecks.forEach(box=>{box.checked=false;});
  });
};
await action(refresh);setInterval(()=>refresh().catch(showError),1500);
