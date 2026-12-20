/* CENQAL private documentary catalogue. No student access or public publishing. */
(()=>{
"use strict";
const $=id=>document.getElementById(id);
const types={portfolio:"Porfolio",weekly_challenge:"Reto",atlas:"Gran Atlas",contribution:"Aportación",teacher_pdf:"PDF docente"};
const errors={unauthorized:"Sesión caducada. Vuelve a iniciar sesión.",course_not_selected:"Selecciona un curso.",duplicate_pdf:"Este PDF ya está registrado (misma huella SHA-256).",not_pdf:"El archivo no tiene una cabecera PDF válida.",invalid_document:"Comprueba el archivo, el título y la autoría (máximo 10 MB).",original_unavailable:"El PDF original no está disponible.",storage_upload_failed:"No se ha podido guardar el archivo.",register_failed:"No se ha podido registrar el documento.",search_failed:"No se ha podido consultar el catálogo."};
function message(s,bad=false){$("libStatus").textContent=s;$("libStatus").className=bad?"note danger":"note"}
async function request(payload){
 if(!TOKEN)throw Error(errors.unauthorized);
 const multipart=payload instanceof FormData;
 const headers={apikey:PUBLIC_SUPABASE_KEY,"x-cenqal-token":TOKEN};
 if(!multipart)headers["Content-Type"]="application/json";
 const r=await fetch(PUBLIC_SUPABASE_URL+"/functions/v1/cenqal-private-library",{method:"POST",headers,body:multipart?payload:JSON.stringify(payload),cache:"no-store",referrerPolicy:"no-referrer"});
 let d;try{d=await r.json()}catch{throw Error("El servicio documental no responde correctamente.")}
 if(!r.ok||!d.ok)throw Error(errors[d.error]||("Error documental: "+(d.error||r.status)));
 return d;
}
function el(tag,text,parent){const x=document.createElement(tag);if(text!=null)x.textContent=text;if(parent)parent.appendChild(x);return x}
function citation(row){
 const date=row.document_kind==="teacher_pdf"?(row.publication_year||"s. f."):(row.document_date?String(row.document_date).slice(0,10):"s. f.");
 const auth=row.authors||"Autoría por verificar";
 return auth+" ("+date+"). "+row.title+". ["+(types[row.document_kind]||row.document_kind)+(row.version_label?"; versión "+row.version_label:"")+"]. CENQAL, Universidad Europea Miguel de Cervantes. Registro "+row.document_key+(row.academic_year?". Curso "+row.academic_year+".":". Curso sin asignar.")+(row.attribution_basis==="group_registry_verify_individual_authorship"?" Autoría colectiva registrada; integrantes del equipo: "+(row.registered_team_members||"sin confirmar")+". No acredita coautoría individual.":"")+(row.document_kind==="teacher_pdf"&&row.source_reference?" Fuente: "+row.source_reference:"");
}
let loading=0;
async function load(){
 const seq=++loading;
 $("libRows").replaceChildren();
 message("Consultando biblioteca privada…");
 try{
 const d=await request({action:"search",query:$("libQuery").value,kind:$("libKind").value||null,all_courses:$("libAll").checked});
 if(seq!==loading)return;
 const rows=d.rows||[];
 message(rows.length+" resultado(s)"+(rows.length===200?". Acota por tipo o término para ver el resto.":""));
 for(const row of rows){
 const article=el("article",null,$("libRows"));article.className="card";article.style.marginBottom="10px";
 el("h3",row.title,article);el("p",(types[row.document_kind]||row.document_kind)+" · "+(row.authors||"Autoría por verificar")+" · "+(row.academic_status||"Sin estado")+(row.course_id==null?" · Sin curso asignado":""),article).className="subtle";
 if(row.excerpt)el("p",row.excerpt,article).style.whiteSpace="pre-wrap";
 const cite=el("p",citation(row),article);cite.className="subtle";
 const buttons=el("div",null,article);buttons.className="actions";
 const get=el("button",row.has_original_pdf?"⬇ PDF original":"📄 Ver / imprimir registro",buttons);get.className="btn primary";get.type="button";get.onclick=()=>open(row);
 const copy=el("button","Copiar referencia",buttons);copy.className="btn";copy.type="button";copy.onclick=async()=>{try{await navigator.clipboard.writeText(citation(row));message("Referencia copiada.")}catch{message("No se pudo copiar. Selecciona la referencia visible.",true)}};
 }
 }catch(e){if(seq===loading)message(e.message||String(e),true)}
}
async function open(row){
 const popup=row.has_original_pdf?null:window.open("","_blank");
 if(popup){popup.opener=null;popup.document.title="CENQAL · Registro";popup.document.body.textContent="Recuperando registro privado…";}
 try{
 const d=await request({action:"get",document_key:row.document_key});
 if(d.signed_url){
 const u=new URL(d.signed_url);if(u.origin!==new URL(PUBLIC_SUPABASE_URL).origin||!u.pathname.startsWith("/storage/v1/object/sign/"))throw Error("Enlace de descarga no válido.");
 const res=await fetch(u.href,{cache:"no-store",referrerPolicy:"no-referrer"});if(!res.ok)throw Error("No se pudo descargar el PDF.");
 const blob=await res.blob(),url=URL.createObjectURL(blob),a=el("a",null,document.body);a.href=url;a.download=String(d.row.file_name||"CENQAL.pdf").replace(/[\\/]/g,"_");a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);message("PDF original recuperado. Conserva su referencia de autoría.");
 }else{
 const p=popup;if(!p)throw Error("Permite las ventanas emergentes para imprimir el registro.");
 const doc=p.document;doc.body.replaceChildren();doc.body.style.cssText="font:16px/1.5 system-ui,sans-serif;max-width:780px;margin:36px auto;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere";
 const append=(tag,text)=>{const a=doc.createElement(tag);a.textContent=text;doc.body.appendChild(a);return a};
 append("h1",d.row.title);append("p",citation(d.row));append("p","Reproducción del registro textual de CENQAL. No es un PDF original entregado por el alumno.");
 const print=append("button","Imprimir / Guardar como PDF");print.onclick=()=>p.print();const st=doc.createElement("style");st.textContent="@media print{button{display:none}}";doc.head.appendChild(st);
 append("hr","");append("div",d.row.document_text||"No hay texto recuperable.");if(d.row.source_reference)append("p","\nFuentes registradas:\n"+d.row.source_reference);
 }
 }catch(e){if(popup)popup.close();message(e.message||String(e),true)}
}
let selectedFile=null,extractedFile=null;
async function extract(){
 const f=$("libFile").files[0];if(!f)return;
 if(f.size>10*1024*1024){message("Máximo 10 MB por PDF.",true);return}
 if(!$("libTitle").value)$("libTitle").value=f.name.replace(/\.pdf$/i,"");
 selectedFile=f;extractedFile=null;$("libText").value="";$("libExtract").disabled=true;$("libUpload").disabled=true;
 message("Extrayendo texto en este dispositivo…");
 try{
 const base="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.5.438/";
 const pdfjs=await import(base+"pdf.min.mjs");pdfjs.GlobalWorkerOptions.workerSrc=base+"pdf.worker.min.mjs";
 const task=pdfjs.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false,useSystemFonts:true});
 const pdf=await task.promise;let parts=[],size=0;
 try{for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i);const content=await page.getTextContent();const txt=content.items.map(x=>typeof x.str==="string"?x.str+(x.hasEOL?"\n":" "):"").join("").trim();if(txt){size+=txt.length+30;if(size>2000000)throw Error("El texto supera el límite. Puedes pegar un extracto manual.");parts.push("[Página "+i+"]\n"+txt)}page.cleanup()}}
 finally{await pdf.destroy()}
 if($("libFile").files[0]!==f)return;
 $("libText").value=parts.join("\n\n");extractedFile=f;
 message(parts.length?"Texto extraído. Revisa la autoría y el contenido antes de guardar.":"No se encontró texto seleccionable. Puedes conservar el original y añadir texto manualmente; quedará pendiente de OCR.",!parts.length);
 }catch(e){message("No se pudo extraer el texto. El original puede guardarse igualmente; pega texto si dispones de él. "+(e.message||""),true)}
 finally{$("libExtract").disabled=false;$("libUpload").disabled=false}
}
async function upload(e){
 e.preventDefault();const f=$("libFile").files[0];if(!f)return;
 if(f.size>10*1024*1024){message("Máximo 10 MB por PDF.",true);return}
 if(!$("libUploadForm").reportValidity())return;
 if(!$("libText").value.trim()&&!confirm("El PDF se guardará sin texto de consulta y quedará pendiente de OCR. ¿Continuar?"))return;
 $("libUpload").disabled=true;$("libExtract").disabled=true;message("Guardando PDF y metadatos de autoría…");
 try{
 const fd=new FormData($("libUploadForm"));const d=await request(fd);
 $("libUploadForm").reset();selectedFile=null;extractedFile=null;
 $("libKind").value="teacher_pdf";$("libQuery").value="";await load();
 message("PDF guardado · "+d.document_key+" · "+(d.extraction_status==="extracted"?"Texto recuperable":"Pendiente de OCR"));
 }catch(e){message(e.message||String(e),true)}
 finally{$("libUpload").disabled=false;$("libExtract").disabled=false}
}
$("libSearch").onclick=load;$("libKind").onchange=load;$("libAll").onchange=load;
$("libQuery").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();load()}});
$("libFile").addEventListener("change",()=>{const f=$("libFile").files[0];if(f&&f!==selectedFile){$("libText").value="";selectedFile=f;extractedFile=null;$("libTitle").value=f.name.replace(/\.pdf$/i,"");}});
$("libExtract").onclick=extract;$("libUploadForm").onsubmit=upload;
window.cenqalLibrary={load};
})();