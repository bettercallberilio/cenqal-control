'use strict';
let cSurveyData=null;
function cSurveyFlat(data){
  return data.responses.map(r=>{const {answers,...row}=r;for(const [k,v] of Object.entries(answers||{}))row[k]=Array.isArray(v)?v.join(' | '):v;return row;});
}
function cSurveyDict(data){
  const seen=new Set(),rows=[];
  for(const c of data.campaigns)for(const q of c.definition){const key=c.instrument_version+':'+q.id;if(seen.has(key))continue;seen.add(key);rows.push({version:c.instrument_version,variable:q.id,pregunta:q.label,tipo:q.type,opciones:(q.options||[]).map(o=>o.value+' = '+o.label).join(' | '),referencia_pre:q.pre_reference||'Sin equivalencia PRE directa',tratamiento:'NA y omisión = dato ausente; no convertir en cero. AR05 tiene sentido inverso. No sumar utilidad, malestar y aprendizaje.'});}
  return rows;
}
function cSurveySummary(data){
  const rows=[];
  for(const c of data.campaigns){
    const responses=data.responses.filter(r=>r.campaign_code===c.code);
    for(const q of c.definition){if(q.type==='text')continue;
      const valid=responses.filter(r=>r.answers?.[q.id]!=null&&(!Array.isArray(r.answers[q.id])||r.answers[q.id].length));
      for(const option of q.options){const count=valid.filter(r=>Array.isArray(r.answers[q.id])?r.answers[q.id].includes(option.value):String(r.answers[q.id])===option.value).length;
        rows.push({campana:c.code,fase:c.phase,variable:q.id,opcion:option.label,n_entregas:responses.length,n_responden:valid.length,n_opcion:count,porcentaje:valid.length?Math.round(1000*count/valid.length)/10:null});
      }
    }
  }
  return rows;
}
async function cSurveyLoad(){
  const host=document.getElementById('cSurveyStatus');host.textContent='Consultando entregas…';
  try{
    cSurveyData=await rpc('cenqal_control_survey_report_v1',{p_token:TOKEN,p_research_only:false});
    host.replaceChildren();
    for(const c of cSurveyData.campaigns){const p=document.createElement('p');p.textContent=c.title+' · '+c.phase+' · '+new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}).format(new Date(c.opens_at))+' → '+new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}).format(new Date(c.closes_at));host.append(p);}
    const rows=cSurveyData.completion;
    const p=document.createElement('p');p.textContent=`${rows.filter(x=>x.status==='entregado').length} entregas de ${rows.length} previstas. La entrega no modifica calificaciones automáticamente.`;host.append(p);
    const table=document.createElement('table');table.className='table';
    const head=table.createTHead().insertRow();for(const h of ['Campaña','Alumno','Estado','Entrega','Acceso alternativo']){const th=document.createElement('th');th.textContent=h;head.append(th);}
    const body=table.createTBody();for(const x of rows){const row=body.insertRow();for(const value of [x.campaign_code,x.full_name||x.student_code,x.status,x.submitted_at?fmtDate(x.submitted_at):'—'])row.insertCell().textContent=value;
      const btn=document.createElement('button');btn.className='btn';btn.textContent='Preparar enlace personal';btn.onclick=()=>cSurveyLink(x.campaign_code,x.student_code);row.insertCell().append(btn);
    }
    const wrap=document.createElement('div');wrap.className='tablewrap';wrap.append(table);host.append(wrap);
  }catch(e){host.textContent='No se ha podido cargar el módulo de encuestas: '+e.message;}
}
async function cSurveyLink(campaign,student){
  try{const d=await rpc('cenqal_control_survey_link_v1',{p_token:TOKEN,p_campaign:campaign,p_student_code:student});
    const input=document.createElement('textarea');input.readOnly=true;input.setAttribute('aria-label','Enlace individual para '+student);input.value='https://bettercallberilio.github.io/cenqal-gym/survey.html?campaign='+encodeURIComponent(campaign)+'#token='+encodeURIComponent(d.token);
    const host=document.getElementById('cSurveyPrivateLink');host.replaceChildren();const label=document.createElement('p');label.textContent='Enlace personal para '+student+'. Entrégalo únicamente a este alumno; no lo publiques en el grupo.';host.append(label,input);input.focus();input.select();
  }catch(e){toast(e.message,true);}
}
async function cSurveyAppendSheets(wb,researchOnly=false){
  const data=await rpc('cenqal_control_survey_report_v1',{p_token:TOKEN,p_research_only:researchOnly});
  v69AddSheet(wb,'ENCUESTA_DATOS',cSurveyFlat(data),Array(55).fill(18));
  v69AddSheet(wb,'ENCUESTA_RESUMEN',cSurveySummary(data),Array(10).fill(20));
  v69AddSheet(wb,'ENCUESTA_DICCIONARIO',cSurveyDict(data),[22,18,75,18,70,55,80]);
  v69AddSheet(wb,'ENCUESTA_METODO',[{modo:researchOnly?'Solo con autorización científica; seudonimizado; sin texto libre':'Uso docente; contiene códigos personales y comentarios',fecha_exportacion:data.exported_at,version:'CENQAL-SURVEY-1',advertencia:'Estudio descriptivo intermedio. Aprendizaje percibido no equivale a conocimiento medido. No calcular ganancias entre ítems no equivalentes ni atribuir causalidad. Comparar MID y FINAL con igual versión. Revisar equivalencia PRE de AR01–AR05 y consentimiento para reutilizar datos previos.'}],[50,25,25,100]);
  if(!researchOnly)v69AddSheet(wb,'ENCUESTA_ENTREGAS',data.completion,Array(5).fill(25));
}
async function cSurveyResearchExport(){
  try{const wb=v69Workbook();await cSurveyAppendSheets(wb,true);v742PrepareExcel(wb,'CENQAL_Encuesta_Investigacion_Seudonimizada.xlsx');toast('Exportación científica preparada; incluye únicamente respuestas autorizadas.');}catch(e){toast(e.message,true);}
}


/* Encuesta final voluntaria: almacenamiento independiente, sin student_id ni enlaces personales. */
function cAnonSurveyRows(c){
  const out=[];
  for(const q of c.definition){
    if(q.type==='text')continue;
    const valid=c.responses.filter(r=>{const a=r.answers?.[q.id];return q.type==='multi'?Array.isArray(a)&&a.length>0:a!=null&&a!==''&&a!=='NA'&&a!=='NU';});
    for(const o of q.options||[]){
      const n=c.responses.filter(r=>{const a=r.answers?.[q.id];return Array.isArray(a)?a.includes(o.value):a===o.value;}).length;
      const denominator=['NA','NU'].includes(o.value)?c.responses.length:valid.length;
      out.push({campaña:c.code,variable:q.id,pregunta:q.label,opcion:o.label,n_respuestas:c.responses.length,n_validas:valid.length,n_opcion:n,denominador:denominator,porcentaje:denominator?Math.round(1000*n/denominator)/10:null});
    }
    const missing=c.responses.filter(r=>r.answers?.[q.id]==null||(Array.isArray(r.answers[q.id])&&!r.answers[q.id].length)).length;
    out.push({campaña:c.code,variable:q.id,pregunta:q.label,opcion:'Omitida',n_respuestas:c.responses.length,n_validas:valid.length,n_opcion:missing,denominador:c.responses.length,porcentaje:c.responses.length?Math.round(1000*missing/c.responses.length)/10:null});
  }
  return out;
}
async function cAnonSurveyGet(research=false){return rpc('cenqal_control_anon_report_v2',{p_token:TOKEN,p_research_only:research});}
async function cAnonSurveyExport(research=false){
  try{
    const data=await cAnonSurveyGet(research), wb=v69Workbook(),rows=[],dict=[],summary=[],comments=[],meta=[];
    for(const c of data.campaigns){
      meta.push({campaña:c.code,titulo:c.title,version:'CENQAL-FINAL-2',universo:c.planned,recibidas:c.n_total,autorizadas:c.n_research,incluidas:c.responses.length,modo:research?'Investigación: solo autorizadas; excluye texto libre':'Mejora docente: uso reservado',apertura:c.opens_at,cierre:c.closes_at,advertencia:'Sin vínculo individual ni fecha exacta de entrega. No identificar alumnos ni difundir filas individuales. n pequeño; análisis descriptivo. Opiniones y datos académicos separados. No asumir causalidad. NA=no valorable; NU=no utilizado; vacío=omitido. Los porcentajes de opciones sustantivas usan n válido; NA/NU y omisión usan todas las respuestas incluidas. Selección múltiple puede superar el 100%. Ítems Q23 y Q29 expresan dificultades, no invertir sin justificar. Revisar requisitos institucionales.'});
      for(const q of c.definition)dict.push({campaña:c.code,variable:q.id,bloque:q.group,pregunta:q.label,tipo:q.type,opciones:(q.options||[]).map(o=>o.value+' = '+o.label).join(' | ')});
      for(let i=0;i<c.responses.length;i++){const a=c.responses[i].answers||{},row={campaña:c.code,respuesta:'R'+String(i+1).padStart(2,'0')};for(const q of c.definition){if(q.type==='text'){if(!research&&a[q.id])comments.push({campaña:c.code,pregunta:q.label,respuesta:String(a[q.id])});continue;}const v=a[q.id];row[q.id]=Array.isArray(v)?v.join(' | '):v??'';}rows.push(row);}
      summary.push(...cAnonSurveyRows(c));
    }
    v69AddSheet(wb,'FINAL_METODO',meta,[24,55,22,12,12,12,12,42,27,27,120]);
    v69AddSheet(wb,'FINAL_DATOS',rows,Array(41).fill(14));
    v69AddSheet(wb,'FINAL_RESUMEN',summary,[24,12,70,42,15,15,15,15,18]);
    v69AddSheet(wb,'FINAL_DICCIONARIO',dict,[24,12,32,90,16,100]);
    if(!research)v69AddSheet(wb,'FINAL_COMENTARIOS_PRIVADOS',comments,[24,80,100]);
    v742PrepareExcel(wb,research?'CENQAL_Final_2026_Investigacion.xlsx':'CENQAL_Final_2026_Docencia.xlsx');
  }catch(e){toast(e.message,true);}
}
async function cAnonSurveyLoad(){
  const host=document.getElementById('cAnonSurveyStatus');if(!host)return;host.textContent='Consultando campaña final…';
  try{const data=await cAnonSurveyGet(false);host.replaceChildren();
    for(const c of data.campaigns){
      const h=document.createElement('h4');h.textContent=c.title+' · '+c.code;host.append(h);
      const p=document.createElement('p');p.textContent=c.n_total+' de '+c.planned+' respuestas ('+(c.planned?Math.round(c.n_total/c.planned*1000)/10:0)+'%) · '+c.n_research+' autorizadas para investigación.';host.append(p);
      const note=document.createElement('p');note.textContent='No hay lista individual de entregas: los códigos se reparten al azar, no están asociados a personas. Los resultados individuales no deben publicarse.';host.append(note);
      if(!c.n_total)continue;
      const table=document.createElement('table');table.className='table';const head=table.createTHead().insertRow();for(const t of ['Pregunta','Opción','n','Base','%']){const th=document.createElement('th');th.textContent=t;head.append(th);}
      const body=table.createTBody();for(const x of cAnonSurveyRows(c)){const row=body.insertRow();for(const value of [x.variable+' · '+x.pregunta,x.opcion,x.n_opcion,x.denominador,x.porcentaje==null?'—':x.porcentaje+'%'])row.insertCell().textContent=value;}
      const wrap=document.createElement('div');wrap.className='tablewrap';wrap.append(table);host.append(wrap);
    }
    if(!data.campaigns.length)host.textContent='No hay campañas finales para este curso.';
  }catch(e){host.textContent='No se ha podido consultar la encuesta final: '+e.message;}
}
function cAnonSurveyMount(){
  if(document.getElementById('cAnonSurveyPanel'))return;
  const anchor=document.getElementById('cSurveyPrivateLink');if(!anchor)return;
  const box=document.createElement('section');box.id='cAnonSurveyPanel';box.className='card';
  const h=document.createElement('h3');h.textContent='Encuesta final anónima · 4/12/2026';box.append(h);
  const p=document.createElement('p');p.textContent='Campaña independiente. Seis respuestas previstas; participación voluntaria. No afecta a notas ni puntos. Exportación exclusiva del docente.';box.append(p);
  const actions=document.createElement('div');actions.className='actions';
  for(const [label,fn] of [['Consultar resultados',cAnonSurveyLoad],['Excel docente (reservado)',()=>cAnonSurveyExport(false)],['Excel investigación (autorizadas)',()=>cAnonSurveyExport(true)]]){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=label;b.onclick=fn;actions.append(b);}
  box.append(actions);const status=document.createElement('div');status.id='cAnonSurveyStatus';box.append(status);anchor.after(box);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',cAnonSurveyMount);else cAnonSurveyMount();
