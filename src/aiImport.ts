import {todayLocal,isValidDate} from './date';
import {id} from './domain';
import {migrateData} from './repository';
import {taskFromTemplate} from './checklists';
import {expandTaskTemplate,extractTemplatePlaceholders} from './templateVariables';
import {resolveRelativeSubtasks,templateAnchorKind} from './relativePlanning';
import {intervalRecurrence,firstOccurrence,recurrence} from './recurrence';
import type {AppData,Task,Subtask,Priority} from './types';

type Row=Record<string,unknown>;
function record(v:unknown):Row{if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Objekt erwartet.');return v as Row}
function fields(r:Row,allowed:string[]){for(const k of Object.keys(r))if(!allowed.includes(k))throw new Error('Unbekanntes Feld: '+k)}
function text(v:unknown,label:string):string{if(typeof v!=='string'||!v.trim())throw new Error(label+' fehlt oder ist ungültig.');return v.trim()}
function date(v:unknown,label:string):string|null{if(v==null)return null;if(typeof v!=='string'||!isValidDate(v))throw new Error(label+': YYYY-MM-DD erwartet.');return v}
function minutes(v:unknown):number|null{if(v==null)return null;if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>1440)throw new Error('Dauer: 0–1440 ganze Minuten erwartet.');return v}
function named<T extends {name:string}>(list:T[],v:unknown,label:string):T{const name=text(v,label);const matches=list.filter(x=>x.name.toLowerCase()===name.toLowerCase());if(matches.length!==1)throw new Error(label+' nicht eindeutig gefunden: '+name);return matches[0]}
export function parseAIImport(raw:string):unknown[]{
 if(raw.length>250000)throw new Error('Import zu groß.');
 const cleaned=raw.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n\s*```$/i,'$1');
 let parsed:unknown;try{parsed=JSON.parse(cleaned)}catch{throw new Error('Ungültiges JSON.')}
 const r=record(parsed);fields(r,['version','tasks']);
 if(r.version!==1||!Array.isArray(r.tasks)||!r.tasks.length||r.tasks.length>100)throw new Error('Version 1 mit 1–100 Aufgaben erwartet.');
 return r.tasks;
}
export function prepareAITask(value:unknown,data:AppData,now=new Date()):Task{
 const r=record(value);fields(r,['title','description','project','priority','scheduledDate','deadlineDate','eventDate','estimatedMinutes','recurrence','subtasks','template','variables']);
 const projectId=r.project==null||r.project==='Eingang'?null:named(data.projects,r.project,'Projekt').id, stamp=now.toISOString();
 let base:Task={id:id(),title:'',description:'',projectId,priority:4,scheduledDate:null,deadlineDate:null,eventDate:null,recurrence:null,estimatedMinutes:null,subtasks:[],completedAt:null,createdAt:stamp,updatedAt:stamp};
 if(r.template!=null){
  const t=named(data.templates,r.template,'Vorlage'),v=record(r.variables??{});fields(v,extractTemplatePlaceholders(t));
  const values=Object.fromEntries(Object.entries(v).map(([k,val])=>[k,text(val,k)]));
  base=taskFromTemplate(expandTaskTemplate(t,values),projectId,now);
  if(r.subtasks!=null)throw new Error('Bei Vorlagen subtasks weglassen.');
  if(templateAnchorKind(t)==='event'&&!r.eventDate)throw new Error('Ereignisdatum der Vorlage fehlt.');
  if(templateAnchorKind(t)==='deadline'&&!r.deadlineDate&&base.subtasks?.some(s=>s.offset))throw new Error('Deadline der Vorlage fehlt.');
 }else if(r.variables!=null)throw new Error('Variablen benötigen eine Vorlage.');
 const title=r.title==null&&r.template!=null?base.title:text(r.title,'Titel');
 if(r.description!=null&&typeof r.description!=='string')throw new Error('Beschreibung muss Text sein.');
 const priority=r.priority??4;if(typeof priority!=='number'||![1,2,3,4].includes(priority))throw new Error('Priorität: 1–4 erwartet.');
 const scheduledDate=date(r.scheduledDate,'Planung'),deadlineDate=date(r.deadlineDate,'Deadline'),eventDate=date(r.eventDate,'Ereignis');
 let rule:Task['recurrence']=null;
 if(r.recurrence!=null){const x=record(r.recurrence);
  if(x.kind==='weekdays'){fields(x,['kind','weekdays']);if(!Array.isArray(x.weekdays)||!x.weekdays.length||!x.weekdays.every(d=>typeof d==='number'&&Number.isInteger(d)&&d>=0&&d<=6))throw new Error('Wochentage: Zahlen 0–6 erwartet.');rule=recurrence(x.weekdays)}
  else if(x.kind==='interval'){fields(x,['kind','every','unit','anchorDate']);if(typeof x.every!=='number'||!['days','weeks','months'].includes(String(x.unit)))throw new Error('Ungültiges Intervall.');const anchor=date(x.anchorDate,'Beginn');if(!anchor)throw new Error('Wiederholungsbeginn fehlt.');rule=intervalRecurrence(x.every,x.unit as 'days'|'weeks'|'months',anchor)}
  else throw new Error('Unbekannte Wiederholung.');
 }
 let subtasks:Subtask[]=resolveRelativeSubtasks(base.subtasks??[],eventDate??deadlineDate).map(({offset,...s})=>({...s,...(offset?{offset}:{})}));
 if(r.subtasks!=null){if(!Array.isArray(r.subtasks)||r.subtasks.length>100)throw new Error('Maximal 100 Unteraufgaben.');subtasks=r.subtasks.map(item=>{const s=record(item);fields(s,['title','plannedDate','estimatedMinutes']);return{id:id(),title:text(s.title,'Unteraufgabentitel'),completed:false,plannedDate:date(s.plannedDate,'Unteraufgabentermin'),estimatedMinutes:minutes(s.estimatedMinutes)}})}
 return {...base,title,description:typeof r.description==='string'?r.description:base.description,priority:priority as Priority,scheduledDate:scheduledDate??(rule?firstOccurrence(todayLocal(now),rule):null),deadlineDate,eventDate,recurrence:rule,subtasks,estimatedMinutes:r.estimatedMinutes===undefined?base.estimatedMinutes??null:minutes(r.estimatedMinutes)};
}
export const aiDuplicate=(t:Task,others:Task[])=>others.some(x=>(!x.completedAt||x.recurrence!==null)&&x.title.trim().toLowerCase()===t.title.trim().toLowerCase()&&x.projectId===t.projectId);
export const aiMinutes=(t:Task)=>t.estimatedMinutes??(t.subtasks??[]).reduce((n,s)=>n+(s.estimatedMinutes??0),0);
export const aiWarnings=(t:Task)=>[...(t.scheduledDate&&t.deadlineDate&&t.scheduledDate>t.deadlineDate?['Planung nach Deadline']:[]),...((t.subtasks??[]).some(s=>s.plannedDate&&t.deadlineDate&&s.plannedDate>t.deadlineDate)?['Unteraufgabe nach Deadline']:[])];
export function undoAIImport(data:AppData,imported:Task[]):AppData{
 const canonical=(t:Task)=>JSON.stringify(migrateData({...data,tasks:[t]}).tasks[0]);
 const unchanged=new Set(imported.filter(old=>data.tasks.some(t=>t.id===old.id&&canonical(t)===canonical(old))&&!data.completionEvents.some(e=>e.taskId===old.id)).map(t=>t.id));
 return {...data,tasks:data.tasks.filter(t=>!unchanged.has(t.id))};
}
export function buildAIPrompt(data:AppData,now=new Date()):string{return [
 'Strukturiere meine diktierten Aufgaben für Task Companion. Antworte ausschließlich mit gültigem JSON im Codeblock.',
 'Heute: '+todayLocal(now)+' (Europe/Berlin). Eindeutige relative Daten auflösen; unklare Zeiträume in description festhalten. Nichts erfinden.',
 'Projekte (exakte Namen, sonst null für Eingang): '+JSON.stringify(data.projects.map(p=>p.name)),
 'Vorlagen: '+JSON.stringify(data.templates.map(t=>({name:t.name,anchor:templateAnchorKind(t),variables:extractTemplatePlaceholders(t)}))),
 'Format: '+JSON.stringify({version:1,tasks:[{title:'Beispiel',description:'',project:null,priority:4,scheduledDate:null,deadlineDate:null,eventDate:null,estimatedMinutes:null,recurrence:null,subtasks:[{title:'Schritt',plannedDate:null,estimatedMinutes:null}]}]},null,2),
 'scheduledDate = Arbeitstag; deadlineDate = spätestens fertig; eventDate = tatsächlicher Ereignistag. YYYY-MM-DD; Dauer 0–1440 Minuten; Priorität 1 (hoch) bis 4 (normal). Fehlende Felder weglassen oder null.',
 'Wiederholung optional: {"kind":"weekdays","weekdays":[5]} (0=Sonntag) oder {"kind":"interval","every":2,"unit":"weeks","anchorDate":"YYYY-MM-DD"} (days/weeks/months).',
 'Bei ausdrücklich gewünschter Vorlage: template = exakter Name, variables = Objekt mit Platzhalterwerten, eventDate oder deadlineDate gemäß Vorlage. title/description weglassen für Vorlagentext; subtasks weglassen, App erzeugt sie. Keine IDs oder neuen Projekte. Warte auf meine Beschreibung.'
 ].join('\n\n')}
