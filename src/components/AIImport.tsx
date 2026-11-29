import {useMemo,useState} from 'react';
import type {AppData} from '../types';
import {aiDuplicate,aiMinutes,aiWarnings,buildAIPrompt,parseAIImport,prepareAITask} from '../aiImport';
import {recurrenceLabel} from '../recurrence';
type Entry={raw:string;selected:boolean;allowDuplicate:boolean};
export function AIImport({data,onClose,onImport}:{data:AppData;onClose:()=>void;onImport:(rows:{value:unknown;allowDuplicate:boolean}[])=>void}){
 const [raw,setRaw]=useState(''),[entries,setEntries]=useState<Entry[]>([]),[error,setError]=useState(''),[message,setMessage]=useState(''),[showPrompt,setShowPrompt]=useState(false);
 const prompt=buildAIPrompt(data);
 const preview=useMemo(()=>entries.map(e=>{try{return {task:prepareAITask(JSON.parse(e.raw),data),error:''}}catch(err){return {task:null,error:(err as Error).message}}}),[entries,data]);
 const change=(i:number,p:Partial<Entry>)=>setEntries(old=>old.map((e,j)=>j===i?{...e,...p}:e));
 const recognize=()=>{try{setEntries(parseAIImport(raw).map(v=>({raw:JSON.stringify(v,null,2),selected:true,allowDuplicate:false})));setError('')}catch(e){setEntries([]);setError((e as Error).message)}};
 const duplicate=(i:number)=>{const t=preview[i].task;return !!t&&aiDuplicate(t,[...data.tasks,...preview.slice(0,i).flatMap((p,j)=>entries[j].selected&&p.task?[p.task]:[])])};
 const chosen=entries.map((e,i)=>({e,i})).filter(({e})=>e.selected);
 const blocked=chosen.some(({e,i})=>!preview[i].task||(duplicate(i)&&!e.allowDuplicate));
 const setInput=(v:string)=>{setRaw(v);setEntries([]);setError('')};
 return <div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
 <section className="modal" role="dialog" aria-modal="true" aria-labelledby="ai-title" onKeyDown={e=>{if(e.key==='Escape')onClose()}} style={{width:'min(760px,96vw)',maxHeight:'90vh',overflowY:'auto'}}>
 <h2 id="ai-title">KI-Schnellimport</h2><p>Prompt in ChatGPT einfügen, Aufgaben diktieren und JSON hier übernehmen. Bestehende Aufgaben bleiben erhalten.</p>
 <div className="quick-actions"><button type="button" className="primary" onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setMessage('Prompt kopiert.')}catch{setShowPrompt(true);setMessage('Bitte Prompt manuell kopieren.')}}}>ChatGPT-Prompt kopieren</button><button type="button" className="ghost" onClick={()=>setShowPrompt(v=>!v)}>Prompt anzeigen/ausblenden</button></div>
 {showPrompt&&<textarea aria-label="ChatGPT-Prompt" readOnly value={prompt} rows={8} style={{width:'100%'}}/>}
 <label htmlFor="ai-json">JSON-Antwort</label><textarea autoFocus id="ai-json" rows={6} value={raw} onChange={e=>setInput(e.target.value)} style={{width:'100%'}} placeholder='{"version":1,"tasks":[...]}'/>
 <div className="quick-actions"><button type="button" className="ghost" onClick={async()=>{try{setInput(await navigator.clipboard.readText())}catch{setMessage('Bitte mit Strg/⌘ + V einfügen.')}}}>Einfügen</button><button type="button" className="primary" disabled={!raw.trim()} onClick={recognize}>Aufgaben erkennen</button></div>
 {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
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
 <p>{chosen.length} ausgewählt · {chosen.reduce((n,{i})=>n+(preview[i].task?aiMinutes(preview[i].task!):0),0)} Min. bekannter Aufwand</p>
 <div className="quick-actions"><button type="button" className="ghost" onClick={onClose}>Abbrechen</button><button type="button" className="primary" disabled={!chosen.length||blocked} onClick={()=>{try{onImport(chosen.map(({e})=>({value:JSON.parse(e.raw),allowDuplicate:e.allowDuplicate})))}catch(e){setError((e as Error).message)}}}>{chosen.length} Aufgaben importieren</button></div>
 </section></div>;
}
