import {useMemo,useState} from 'react';
import type {AppData,TaskTemplate} from '../types';
import {aiDuplicate,aiMinutes,aiWarnings,buildAIPrompt,parseAIImportBatch,prepareAITask,prepareAITemplate,aiTemplateDuplicate} from '../aiImport';
import {recurrenceLabel} from '../recurrence';
type Entry={raw:string;selected:boolean;allowDuplicate:boolean};
import {extractTemplatePlaceholders} from '../templateVariables';
import {parseRelativeStep,offsetDescription,templateAnchorKind} from '../relativePlanning';
export function AIImport({data,onClose,onImport}:{data:AppData;onClose:()=>void;onImport:(rows:{value:unknown;allowDuplicate:boolean}[],templates:unknown[])=>void}){
 const [raw,setRaw]=useState(''),[entries,setEntries]=useState<Entry[]>([]),[templateEntries,setTemplateEntries]=useState<Entry[]>([]),[error,setError]=useState(''),[message,setMessage]=useState(''),[showPrompt,setShowPrompt]=useState(false);
 const prompt=buildAIPrompt(data);
 const templatePreview=useMemo(()=>templateEntries.map(e=>{try{return {template:prepareAITemplate(JSON.parse(e.raw)),error:''}}catch(err){return {template:null,error:(err as Error).message}}}),[templateEntries]);
 const templateDuplicate=(i:number)=>{const t=templatePreview[i].template;return !!t&&aiTemplateDuplicate(t,[...data.templates,...templatePreview.slice(0,i).flatMap((p,j)=>templateEntries[j].selected&&p.template?[p.template]:[])])};
 const chosenTemplates=templateEntries.map((e,i)=>({e,i})).filter(({e})=>e.selected);
 const templateBlocked=chosenTemplates.some(({i})=>!templatePreview[i].template||templateDuplicate(i));
 const previewData={...data,templates:[...data.templates,...chosenTemplates.flatMap(({i})=>templatePreview[i].template&&!templateDuplicate(i)?[templatePreview[i].template as TaskTemplate]:[])]};
 const changeTemplate=(i:number,p:Partial<Entry>)=>setTemplateEntries(old=>old.map((e,j)=>j===i?{...e,...p}:e));
 const preview=useMemo(()=>entries.map(e=>{try{return {task:prepareAITask(JSON.parse(e.raw),previewData),error:''}}catch(err){return {task:null,error:(err as Error).message}}}),[entries,data,templateEntries]);
 const change=(i:number,p:Partial<Entry>)=>setEntries(old=>old.map((e,j)=>j===i?{...e,...p}:e));
 const recognize=()=>{try{const batch=parseAIImportBatch(raw);const entry=(v:unknown)=>({raw:JSON.stringify(v,null,2),selected:true,allowDuplicate:false});setEntries(batch.tasks.map(entry));setTemplateEntries(batch.templates.map(entry));setError('')}catch(e){setEntries([]);setTemplateEntries([]);setError((e as Error).message)}};
 const duplicate=(i:number)=>{const t=preview[i].task;return !!t&&aiDuplicate(t,[...data.tasks,...preview.slice(0,i).flatMap((p,j)=>entries[j].selected&&p.task?[p.task]:[])])};
 const chosen=entries.map((e,i)=>({e,i})).filter(({e})=>e.selected);
 const blocked=chosen.some(({e,i})=>!preview[i].task||(duplicate(i)&&!e.allowDuplicate));
 const setInput=(v:string)=>{setRaw(v);setEntries([]);setTemplateEntries([]);setError('')};
 return <div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
 <section className="modal" role="dialog" aria-modal="true" aria-labelledby="ai-title" onKeyDown={e=>{if(e.key==='Escape')onClose()}} style={{width:'min(760px,96vw)',maxHeight:'90vh',overflowY:'auto'}}>
 <h2 id="ai-title">KI-Schnellimport</h2><p>Prompt in ChatGPT einfügen, Aufgaben oder Vorlagen diktieren und JSON hier übernehmen. Bestehende Aufgaben bleiben erhalten.</p>
 <div className="quick-actions"><button type="button" className="primary" onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setMessage('Prompt kopiert.')}catch{setShowPrompt(true);setMessage('Bitte Prompt manuell kopieren.')}}}>ChatGPT-Prompt kopieren</button><button type="button" className="ghost" onClick={()=>setShowPrompt(v=>!v)}>Prompt anzeigen/ausblenden</button></div>
 {showPrompt&&<textarea aria-label="ChatGPT-Prompt" readOnly value={prompt} rows={8} style={{width:'100%'}}/>}
 <label htmlFor="ai-json">JSON-Antwort</label><textarea autoFocus id="ai-json" rows={6} value={raw} onChange={e=>setInput(e.target.value)} style={{width:'100%'}} placeholder='{"version":1,"tasks":[...]}'/>
 <div className="quick-actions"><button type="button" className="ghost" onClick={async()=>{try{setInput(await navigator.clipboard.readText())}catch{setMessage('Bitte mit Strg/⌘ + V einfügen.')}}}>Einfügen</button><button type="button" className="primary" disabled={!raw.trim()} onClick={recognize}>Aufgaben erkennen</button></div>
 {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
 {!!templateEntries.length&&<h3>{templateEntries.length} Vorlagen erkannt</h3>}
 {templateEntries.map((entry,i)=>{const {template,error:problem}=templatePreview[i];return <fieldset key={'tpl'+i} style={{margin:'12px 0',minWidth:0,padding:12,borderRadius:8}}>
 <legend><label><input type="checkbox" checked={entry.selected} onChange={e=>changeTemplate(i,{selected:e.target.checked})}/> Vorlage {i+1}</label></legend>
 {template&&<><strong>{template.name}</strong><p>Bezug: {templateAnchorKind(template)==='event'?'Ereignis':'Deadline'} · {template.estimatedMinutes??'–'} Min.</p>
 {template.description&&<p>{template.description}</p>}<p>Platzhalter: {extractTemplatePlaceholders(template).join(', ')||'Keine'}</p>
 <ul>{template.steps.map((raw,j)=>{const s=parseRelativeStep(raw);return <li key={j}>{s.title} · {s.offset?offsetDescription(s.offset,templateAnchorKind(template)==='event'?'Ereignis':'Deadline'):'flexibel'} · {template.stepEstimatesMinutes?.[j]??'–'} Min.</li>})}</ul></>}
 {problem&&<p role="alert">{problem}</p>}{templateDuplicate(i)&&<p role="alert">Eine Vorlage mit diesem Namen existiert bereits. Bitte umbenennen oder abwählen.</p>}
 <details open={problem?true:undefined}><summary>Vorlage bearbeiten (JSON)</summary><textarea aria-label={'Vorlage '+(i+1)+' bearbeiten'} rows={8} value={entry.raw} onChange={e=>changeTemplate(i,{raw:e.target.value})} style={{width:'100%'}}/></details>
 </fieldset>})}
 {!!entries.length&&<h3>{entries.length} Aufgaben erkannt</h3>}
 {entries.map((entry,i)=>{const {task,error:problem}=preview[i];return <fieldset key={i} style={{margin:'12px 0',minWidth:0,padding:12,borderRadius:8}}>
 <legend><label><input type="checkbox" checked={entry.selected} onChange={e=>change(i,{selected:e.target.checked})}/> Aufgabe {i+1}</label></legend>
 {task&&<><strong>{task.title}</strong><p>{data.projects.find(p=>p.id===task.projectId)?.name??'Eingang'} · P{task.priority} · {task.estimatedMinutes==null?'Dauer offen':task.estimatedMinutes+' Min.'}</p>
 <p>Geplant: {task.scheduledDate??'–'} · Deadline: {task.deadlineDate??'–'} · Ereignis: {task.eventDate??'–'} {task.recurrence?' · '+recurrenceLabel(task.recurrence):''}</p>
 {task.description&&<p>{task.description}</p>}{!!task.subtasks?.length&&<ul>{task.subtasks.map((s,j)=><li key={j}>{s.title} · {s.plannedDate??'ohne Termin'} · {s.estimatedMinutes??'–'} Min.</li>)}</ul>}
 {aiWarnings(task).map(w=><p key={w} role="status">{w}</p>)}</>}
 {problem&&<p role="alert">{problem}</p>}
 {task&&<label>Projekt <select value={task.projectId??''} onChange={e=>{const row=JSON.parse(entry.raw);row.project=data.projects.find(p=>p.id===e.target.value)?.name??null;change(i,{raw:JSON.stringify(row,null,2),allowDuplicate:false})}}><option value="">Eingang</option>{data.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
 {duplicate(i)&&<label><input type="checkbox" checked={entry.allowDuplicate} onChange={e=>change(i,{allowDuplicate:e.target.checked})}/> Mögliches Duplikat – trotzdem importieren</label>}
 <details open={problem?true:undefined}><summary>Aufgabenfelder bearbeiten (JSON)</summary><textarea aria-label={'Aufgabe '+(i+1)+' bearbeiten'} rows={8} value={entry.raw} onChange={e=>change(i,{raw:e.target.value,allowDuplicate:false})} style={{width:'100%'}}/></details>
 </fieldset>})}
 <p>{chosen.length} Aufgaben, {chosenTemplates.length} Vorlagen ausgewählt · {chosen.reduce((n,{i})=>n+(preview[i].task?aiMinutes(preview[i].task!):0),0)} Min. bekannter Aufwand</p>
 <div className="quick-actions"><button type="button" className="ghost" onClick={onClose}>Abbrechen</button><button type="button" className="primary" disabled={(!chosen.length&&!chosenTemplates.length)||blocked||templateBlocked} onClick={()=>{try{onImport(chosen.map(({e})=>({value:JSON.parse(e.raw),allowDuplicate:e.allowDuplicate})),chosenTemplates.map(({e})=>JSON.parse(e.raw)))}catch(e){setError((e as Error).message)}}}>{chosen.length?chosen.length+' Aufgaben':''}{chosen.length&&chosenTemplates.length?' und ':''}{chosenTemplates.length?chosenTemplates.length+' Vorlagen':''} importieren</button></div>
 </section></div>;
}
