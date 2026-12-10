const $=id=>document.getElementById(id);
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
let capturing=false,downloading=false,lastRender='';
const newReportButton=el('button','Начать новый отчёт');newReportButton.className='secondary';newReportButton.style.marginLeft='10px';$('download-report').after(newReportButton);
newReportButton.onclick=async()=>{if(capturing||downloading)return;if(!confirm('Начать новый отчёт? Сохранённые результаты и снимки будут очищены. Сделки не изменятся; четыре проверки потребуется пройти заново.'))return;try{const r=await fetch('/api/deal-report/new',{method:'POST'});if(!r.ok)throw Error((await r.json()).error);$('report-error').textContent='Новый отчёт начат. Пройдите четыре проверки.';await refresh();}catch(e){$('report-error').textContent=e.message;}};
async function state(){const r=await fetch('/api/deal-report');if(!r.ok)throw Error('Не удалось получить результаты проверок');return r.json();}
function card(e){
 const section=el('section');section.className='proof-card';section.dataset.evidenceId=e.id;
 section.append(el('p','AI CRM · Подтверждённый результат обязательной проверки'),el('h2',e.title),el('p',`Результат: проверка пройдена · Статус запуска: ${e.status}`),el('p',`Дата: ${new Date(e.time).toLocaleString('ru-RU')} · Модель: ${e.model} · Обращения: ${e.calls}/${e.limit}`),el('p',e.report));
 if(e.scheduledAt)section.append(el('p',`Назначено: ${new Date(e.scheduledAt).toLocaleString('ru-RU')} · Фактический старт: ${new Date(e.startedAt).toLocaleString('ru-RU')}`));
 if(e.plan){section.append(el('h3','План и причины выбора'));for(const p of e.plan)section.append(el('p',`${p.name} (${p.id}): ${p.reasons.join('; ')}. Приоритет: ${p.before.priority} → ${p.after.priority}. Следующий шаг: ${p.before.next||'—'} → ${p.after.next||'—'}.`));}
 section.append(el('h3','Значения Excel, полученные проверочным чтением MCP'));
 const table=el('table');const header=el('tr');for(const title of ['ID','Сделка','Статус','Дней','Следующий шаг','Приоритет'])header.append(el('th',title));table.append(header);
 for(const r of e.rows){const tr=el('tr');for(const k of ['id','name','status','days','next','priority'])tr.append(el('td',r[k]??'—'));table.append(tr);}section.append(table);
 section.append(el('h3','Последовательность инструментов агента и программных проверок'));
 for(const event of e.events)section.append(el('p',`${new Date(event.time).toLocaleTimeString('ru-RU')} · ${event.tool}${event.result?.verified?' · verified: true':''}`));
 section.append(el('p','Excel MCP: read_range — чтение; write_range — только разрешённые ячейки E/F после подтверждения. Подробные параметры и ответы доступны в журнале приложения.'));
 section.append(el('p',`Запуск: ${e.runId} · Результат: ${e.id}`));return section;
}
async function raster(element){
 // Capture the same evidence card rendered by the interface at a fixed readable print width.
 const host=el('div');host.className='pdf-capture-host';const clone=element.cloneNode(true);host.append(clone);document.body.append(host);
 try{await document.fonts.ready;return await window.html2canvas(clone,{scale:1.6,backgroundColor:'#ffffff',logging:false,windowWidth:1200});}finally{host.remove();}
}
async function refresh(){
 if(capturing||downloading)return;capturing=true;
 try{
  const s=await state();
  for(const check of s.checks){const e=check.evidence;if(!e||e.image)continue;
   const canvas=await raster(card(e));const response=await fetch('/api/deal-report/screenshot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:e.id,image:canvas.toDataURL('image/png')})});
   if(!response.ok)throw Error((await response.json()).error);e.image=canvas.toDataURL('image/png');
  }
  const ready=s.checks.every(c=>c.evidence?.image);const signature=JSON.stringify(s.checks.map(c=>[c.kind,c.evidence?.id,Boolean(c.evidence?.image)]));
  if(signature!==lastRender){lastRender=signature;$('report-checks').replaceChildren();$('report-evidence').replaceChildren();for(const c of s.checks){$('report-checks').append(el('p',`${c.evidence?.image?'✓':'○'} ${c.title}${c.evidence&&!c.evidence.image?' — сохраняется снимок':''}`));if(c.evidence)$('report-evidence').append(card(c.evidence));}}
  $('download-report').disabled=!ready;$('download-report').textContent=ready?'Скачать PDF для сдачи':`Скачать PDF: пройдено ${s.checks.filter(c=>c.evidence?.image).length} из 4`;
 }catch(e){$('report-error').textContent=e.message;}finally{capturing=false;}
}
function intro(checks){const section=el('section');section.className='proof-card';section.append(el('p','Учебный проект · Итоговый отчёт'),el('h1','AI-агент для анализа сделок через Excel MCP'),el('p',`Сформирован: ${new Date().toLocaleString('ru-RU')}`),el('h2','Краткое описание проекта'),el('p','Приложение получает одно составное поручение, читает актуальные сделки, выбирает требующие внимания записи, готовит план с причинами и ждёт подтверждения. После согласия выполняет разрешённые изменения и независимо проверяет сохранённые значения.'),el('p','CRM: локальный requests.xlsx, лист «Сделки». Пять вымышленных сделок с ID 201–205. Готовый MCP-сервер: haris-musa/excel-mcp-server. Подключение: официальный MCP SDK, stdio. Чтение и запись — исключительно через MCP; прямое чтение XLSX приложением не используется.'),el('p','Сервер MCP: https://github.com/haris-musa/excel-mcp-server'),el('h2','Правила и контроль'),el('p','Внимание требуется открытой сделке, если контакта нет ≥7 дней или следующий шаг пуст. Выбор: Альфа, Бета, Эпсилон. Устанавливается высокий приоритет; пустой шаг заменяется на «Связаться с клиентом». Заполненный шаг, закрытые сделки и остальные поля сохраняются.'),el('p','Подтверждение привязано к хешу конкретного плана. Код проверяет допустимые ID, поля и значения, а после записи сравнивает весь лист с ожидаемым результатом. Лимит: 1–10 обращений к модели. Одноразовое расписание запускает только анализ, а не запись.'),el('h2','Обязательные проверки'));
 for(const c of checks)section.append(el('p',`✓ ${c.title} — ${new Date(c.evidence.time).toLocaleString('ru-RU')}`));
 section.append(el('p','Следующие страницы содержат снимки карточек реальных проверок в приложении: причины, план, проверенные данные Excel, время и инструменты. Снимки карточек получены автоматически при прохождении проверок; тестовая замена модели для зачёта не используется.'));return section;}
function addCanvas(pdf,canvas,first){
 const usableW=186,usableH=273;const pxPerMm=canvas.width/usableW;const sliceHeight=Math.floor(usableH*pxPerMm);
 for(let offset=0;offset<canvas.height;offset+=sliceHeight){if(!first||offset>0)pdf.addPage();first=false;const slice=document.createElement('canvas');slice.width=canvas.width;slice.height=Math.min(sliceHeight,canvas.height-offset);slice.getContext('2d').drawImage(canvas,0,offset,canvas.width,slice.height,0,0,canvas.width,slice.height);pdf.addImage(slice.toDataURL('image/png'),'PNG',12,12,usableW,slice.height/pxPerMm);}
}
$('download-report').onclick=async()=>{
 if(downloading||capturing)return;downloading=true;$('download-report').disabled=true;$('report-error').textContent='Готовлю PDF…';
 try{const s=await state();if(!s.ready)throw Error('Сначала завершите все четыре проверки и сохраните снимки');const pdf=new window.jspdf.jsPDF({unit:'mm',format:'a4',compress:true});pdf.setProperties({title:'AI CRM — отчёт о проверках',subject:'Описание проекта и снимки обязательных проверок'});addCanvas(pdf,await raster(intro(s.checks)),true);
  for(const c of s.checks){const img=new Image();img.src=c.evidence.image;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext('2d').drawImage(img,0,0);addCanvas(pdf,canvas,false);}
  for(let n=1;n<=pdf.getNumberOfPages();n++){pdf.setPage(n);pdf.setFontSize(9);pdf.text(`${n} / ${pdf.getNumberOfPages()}`,190,291,{align:'right'});}
  pdf.save('AI-CRM-report.pdf');$('report-error').textContent='PDF скачан. Проверьте папку загрузок браузера.';
 }catch(e){$('report-error').textContent=e.message;}finally{downloading=false;await refresh();}
};
void refresh();setInterval(()=>void refresh(),2500);
