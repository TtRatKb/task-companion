import {useEffect,useMemo,useRef,useState} from 'react';import {Plus,Inbox as InboxIcon,Search as SearchIcon} from 'lucide-react';
import {addDays,formatDate,todayLocal} from './date';import {allDeadlineGroups,deadlineOverview,todayRadarGroups,overdueOpenTasks} from './deadlineRadar';import {completeTask,id,undoCompletion} from './domain';import {LocalTaskRepository} from './repository';import {emptyData,type AppData,type Project,type Task} from './types';
import {DataSettings} from './components/DataSettings';import {MenuButton,Sidebar,type View} from './components/Sidebar';import {TaskEditor} from './components/TaskEditor';import {TaskList} from './components/TaskList';
import {QuickCapture,type TaskDraft} from './components/QuickCapture';
import {CloudController,type CloudStatus} from './cloud/CloudController';
import {DeadlineRadarSummary} from './components/DeadlineRadarSummary';
import {useDeadlineNotifications} from './useDeadlineNotifications';
import {makeTemplate,taskFromTemplate,templateFromTask,toggleSubtask} from './checklists';
import {TemplatesView} from './components/TemplatesView';
import {TemplateEditor} from './components/TemplateEditor';
import {SearchView} from './components/SearchView';
import {WeekPlanner} from './components/WeekPlanner';
import {MonthCalendar} from './components/MonthCalendar';
import {executeCalendarItem,undoCalendarExecution,type CalendarExecutionMode,type CalendarExecutionReceipt,type CalendarExecutionStatus} from './calendarExecution';
import {scheduleCalendarWork,undoCalendarSchedule,type CalendarPlanReceipt,type CalendarPlanStatus} from './calendarPlanning';
import {AppShortcutRail} from './components/AppShortcutRail';
import {MoveSubtaskDialog} from './components/MoveSubtaskDialog';
import {transferSubtask,undoSubtaskTransfer,type TransferDateChoice,type TransferReceipt} from './subtaskOrganization';
import {FocusedSteps} from './components/FocusedSteps';
import {TaskBundlesView,TaskBundlesPreview} from './components/TaskBundlesView';
import {focusedSteps,stepsDueNow,parentGroupsWithoutStepOnlyDuplicates} from './focusedSteps';
import {moveWorkItem} from './weeklyPlanner';
import {resolveRelativeSubtasks,templateAnchorKind} from './relativePlanning';
import {InboxProcessor} from './components/InboxProcessor';
import {applyInboxTriage,inboxQueue,type InboxTriagePatch} from './inboxTriage';
import type {TaskTemplate} from './types';
import {AIImport} from './components/AIImport';
import {prepareAITask,aiDuplicate,undoAIImport,prepareAITemplate,aiTemplateDuplicate,undoAITemplates} from './aiImport';
type TaskGroup={key:string;title:string|null;description?:string;tasks:Task[]};
const repo=new LocalTaskRepository();const route=():View=>{const p=location.hash.slice(1).split('/');return p[0]==='today'?{kind:'today'}:p[0]==='upcoming'?{kind:'upcoming'}:p[0]==='week'?{kind:'week'}:p[0]==='calendar'?{kind:'calendar'}:p[0]==='deadlines'?{kind:'deadlines'}:p[0]==='templates'?{kind:'templates'}:p[0]==='bundles'?{kind:'bundles'}:p[0]==='search'?{kind:'search'}:p[0]==='project'?{kind:'project',id:p[1]}:{kind:'inbox'}};
export default function App(){
 const cloudRef=useRef<CloudController|null>(null);
 const searchInputRef=useRef<HTMLInputElement>(null);
 const [searchTemplate,setSearchTemplate]=useState<TaskTemplate|undefined>();
 const [today,setToday]=useState(()=>todayLocal());
 const localDataRef=useRef<AppData>(emptyData());
 const [cloudStatus,setCloudStatus]=useState<CloudStatus>({phase:'checking'});
 const [data,setData]=useState<AppData>(emptyData),[error,setError]=useState(''),[view,setView]=useState<View>(route),[side,setSide]=useState(false),[editor,setEditor]=useState<Task|undefined>(),[editorDraft,setEditorDraft]=useState<TaskDraft|undefined>(),[quick,setQuick]=useState(false),[captureVersion,setCaptureVersion]=useState(0),[settings,setSettings]=useState(false),[undo,setUndo]=useState<string|null>(null),[notice,setNotice]=useState(''),[inboxRun,setInboxRun]=useState<string[]|null>(null),[stepUndo,setStepUndo]=useState<{taskId:string;stepId:string;version:string;title:string}|null>(null),
 [moveRequest,setMoveRequest]=useState<{taskId:string;stepId:string}|null>(null),
 [moveUndo,setMoveUndo]=useState<{receipt:TransferReceipt;title:string}|null>(null),
 [calendarUndo,setCalendarUndo]=useState<CalendarPlanReceipt|null>(null),
 [executionUndo,setExecutionUndo]=useState<CalendarExecutionReceipt|null>(null);
 const [aiOpen,setAIOpen]=useState(false),[aiUndo,setAIUndo]=useState<{tasks:Task[];templates:TaskTemplate[]}|null>(null);
 const {reminderSettings,updateReminderSettings}=useDeadlineNotifications(data.tasks);
 useEffect(()=>{
   let loaded:AppData;
   try {
     loaded=repo.load();
     localDataRef.current=loaded;
     setData(loaded);
   } catch(e) {
     setError((e as Error).message);
     setCloudStatus({phase:'error',message:'Lokale Daten konnten nicht sicher gelesen werden. Die Cloud wird deshalb nicht aktiviert.'});
     return;
   }
   const controller=new CloudController(
     ()=>localDataRef.current,
     next=>{repo.save(next);localDataRef.current=next;setData(next)},
     setCloudStatus
   );
   cloudRef.current=controller;
   void controller.start();
   return ()=>{controller.dispose();if(cloudRef.current===controller)cloudRef.current=null};
 },[]);
 useEffect(()=>{
   const updateDay=()=>setToday(todayLocal());
   window.addEventListener('focus',updateDay);
   document.addEventListener('visibilitychange',updateDay);
   const interval=window.setInterval(updateDay,60_000);
   return()=>{window.clearInterval(interval);window.removeEventListener('focus',updateDay);document.removeEventListener('visibilitychange',updateDay)};
 },[]);
 useEffect(()=>{const f=()=>setView(route());addEventListener('hashchange',f);return()=>removeEventListener('hashchange',f)},[]);
 useEffect(()=>{
  const f=(e:KeyboardEvent)=>{
   const target=e.target as HTMLElement|null;
   const canSearchAncestors=!!target&&typeof target.closest==='function';
   if(canSearchAncestors&&target.closest('[role="dialog"]'))return;
   const editing=canSearchAncestors&&!!target.closest('input,textarea,select,[contenteditable="true"]');
   const searchCombo=(e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='k';
   if(searchCombo||(e.key==='/'&&!editing&&!e.ctrlKey&&!e.metaKey&&!e.altKey)){
    e.preventDefault();location.hash='search';
    window.setTimeout(()=>searchInputRef.current?.focus(),0);
    return;
   }
   if(!editing&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='q'){
    e.preventDefault();setQuick(true);
   }
  };
  addEventListener('keydown',f);
  return()=>removeEventListener('keydown',f);
 },[]);
 const commit=(next:AppData)=>{repo.save(next);localDataRef.current=next;setData(next);cloudRef.current?.notifyLocalChange()};const navigate=(v:View)=>{location.hash=v.kind==='project'?'project/'+v.id:v.kind};
 const importAI=(rows:{value:unknown;allowDuplicate:boolean}[],templateRows:unknown[])=>{
 if(error)throw new Error('Lokale Daten konnten nicht sicher gelesen werden.');
 const current=localDataRef.current,imported:Task[]=[],templates:TaskTemplate[]=[];
 for(const row of templateRows){const t=prepareAITemplate(row);if(aiTemplateDuplicate(t,[...current.templates,...templates]))throw new Error('Vorlagenname bereits vorhanden: '+t.name);templates.push(t)}
 const next={...current,templates:[...current.templates,...templates]};
 for(const row of rows){const task=prepareAITask(row.value,next);if(aiDuplicate(task,[...current.tasks,...imported])&&!row.allowDuplicate)throw new Error('Mögliches Duplikat: '+task.title);imported.push(task)}
 commit({...next,tasks:[...current.tasks,...imported]});setAIUndo({tasks:imported,templates});setAIOpen(false);
 };
 const undoAI=()=>{if(!aiUndo)return;const current=localDataRef.current,next=undoAITemplates(undoAIImport(current,aiUndo.tasks),aiUndo.templates);commit(next);setAIUndo(null);setNotice((current.tasks.length-next.tasks.length)+' unveränderte Aufgaben und '+(current.templates.length-next.templates.length)+' unveränderte Vorlagen entfernt.');};
 const active=data.tasks.filter(t=>!t.completedAt||t.recurrence!==null);
 const groups=useMemo<TaskGroup[]>(()=>{
   if(view.kind==='inbox')return [{key:'inbox',title:null,tasks:active.filter(t=>t.projectId===null)}];
   if(view.kind==='project')return [{key:'project',title:null,tasks:active.filter(t=>t.projectId===view.id)}];
   if(view.kind==='today')return parentGroupsWithoutStepOnlyDuplicates(todayRadarGroups(data.tasks,today),today);
   if(view.kind==='deadlines')return allDeadlineGroups(data.tasks,today);
   if(view.kind==='week'||view.kind==='calendar'||view.kind==='search'||view.kind==='templates'||view.kind==='bundles')return [];
   return Array.from({length:7},(_,i)=>{
     const d=addDays(today,i);
     return {key:d,title:i===0?'Heute · '+formatDate(d):formatDate(d),tasks:active.filter(t=>t.scheduledDate===d)};
   });
 },[data,view,today]);
 const overview=useMemo(()=>deadlineOverview(data.tasks,today),[data,today]);
 const focusedToday=useMemo(()=>stepsDueNow(data.tasks,today),[data.tasks,today]);
 const groupedRadar=view.kind==='today'||view.kind==='deadlines';
 const supportsOverdue=['today','upcoming','inbox','project','deadlines'].includes(view.kind);
 const overdueScope=active.filter(task=>view.kind==='inbox'?task.projectId===null:
  view.kind==='project'?task.projectId===view.id:true);
 const pinnedOverdueTasks=supportsOverdue?overdueOpenTasks(overdueScope,today):[];
 const pinnedOverdueIds=new Set(pinnedOverdueTasks.map(task=>task.id));
 const pinnedOverdueSteps=supportsOverdue&&view.kind!=='deadlines'
  ?focusedToday.overdue.filter(step=>view.kind==='inbox'?step.projectId===null:
    view.kind==='project'?step.projectId===view.id:true):[];
 const hasPinnedOverdue=pinnedOverdueTasks.length>0||pinnedOverdueSteps.length>0;
 const visibleGroups=groups.map(group=>({...group,tasks:group.tasks.filter(task=>!pinnedOverdueIds.has(task.id))}))
  .filter(group=>(!groupedRadar||group.tasks.length>0)&&!(view.kind==='deadlines'&&group.key==='overdue'));
 const title=view.kind==='inbox'?'Eingang':view.kind==='today'?'Heute':view.kind==='upcoming'?'Anstehend':view.kind==='week'?'Wochenplanung':view.kind==='calendar'?'Monatskalender':view.kind==='deadlines'?'Deadline-Radar':view.kind==='templates'?'Vorlagen':view.kind==='bundles'?'Aufgabenpakete':view.kind==='search'?'Suche':data.projects.find(p=>p.id===view.id)?.name??'Projekt';
 const finish=(taskId:string)=>{const next=completeTask(data,taskId);if(next===data)return;commit(next);setStepUndo(null);setUndo(next.completionEvents.at(-1)!.id)};
 const saveDraft=(draft:TaskDraft,editing?:Task)=>{const now=new Date().toISOString();const next=editing?{...data,tasks:data.tasks.map(t=>t.id===editing.id?{...t,...draft,updatedAt:now}:t)}:{...data,tasks:[...data.tasks,{...draft,id:id(),completedAt:null,createdAt:now,updatedAt:now}]};commit(next)};
 const saveQuick=(draft:TaskDraft)=>{saveDraft(draft);setCaptureVersion(version=>version+1)};
 const toggleChecklistStep=(taskId:string,stepId:string)=>{
  const task=localDataRef.current.tasks.find(t=>t.id===taskId);
  const step=task?.subtasks?.find(s=>s.id===stepId);
  const next=toggleSubtask(localDataRef.current,taskId,stepId);
  if(next===localDataRef.current)return;
  commit(next);
  if(step&&!step.completed){
   const changed=next.tasks.find(t=>t.id===taskId)!;
   setStepUndo({taskId,stepId,version:changed.updatedAt,title:step.title});
  }else setStepUndo(null);
 };
 const undoStep=()=>{
  if(!stepUndo)return;
  const latest=localDataRef.current.tasks.find(t=>t.id===stepUndo.taskId);
  if(latest?.updatedAt===stepUndo.version &&
     latest.subtasks?.some(s=>s.id===stepUndo.stepId&&s.completed)){
   const next=toggleSubtask(localDataRef.current,stepUndo.taskId,stepUndo.stepId);
   if(next!==localDataRef.current)commit(next);
  }else setNotice('Der Schritt wurde inzwischen verändert. Es wurde nichts überschrieben.');
  setStepUndo(null);
 };
 const saveInboxTriage=(taskId:string,expectedUpdatedAt:string,patch:InboxTriagePatch)=>{
  const result=applyInboxTriage(localDataRef.current,taskId,expectedUpdatedAt,patch);
  if(result.status==='saved'&&result.data!==localDataRef.current)commit(result.data);
  return result.status;
 };
 const movePlannedWork=(taskId:string,stepId:string|undefined,date:string|null)=>{
  const next=moveWorkItem(localDataRef.current,taskId,stepId,date);
  if(next!==localDataRef.current)commit(next);
 };
 const scheduleMonthWork=(key:string,expectedVersion:string,date:string|null):CalendarPlanStatus=>{
  const result=scheduleCalendarWork(localDataRef.current,key,expectedVersion,date);
  if(result.status==='moved'&&result.receipt){
   commit(result.data);
   setCalendarUndo(result.receipt);
  }else if(result.status==='conflict'){
   setNotice('Diese Aufgabe wurde zwischenzeitlich geändert. Bitte den aktuellen Kalenderstand prüfen.');
  }
  return result.status;
 };
 const executeMonthWork=(taskId:string,stepId:string|undefined,expectedVersion:string,mode:CalendarExecutionMode):CalendarExecutionStatus=>{
  const result=executeCalendarItem(localDataRef.current,taskId,stepId,expectedVersion,mode);
  if(result.status==='changed'&&result.receipt){
   commit(result.data);
   setExecutionUndo(result.receipt);
   setCalendarUndo(null);
  }
  return result.status;
 };
 const undoMonthExecution=()=>{
  if(!executionUndo)return;
  const result=undoCalendarExecution(localDataRef.current,executionUndo);
  if(result.status==='changed')commit(result.data);
  else setNotice('Die Aufgabe wurde inzwischen verändert. Rückgängig würde neuere Änderungen überschreiben.');
  setExecutionUndo(null);
 };
 const undoCalendarMove=()=>{
  if(!calendarUndo)return;
  const result=undoCalendarSchedule(localDataRef.current,calendarUndo);
  if(result.status==='moved')commit(result.data);
  else setNotice('Die Aufgabe wurde inzwischen verändert. Rückgängig würde neuere Änderungen überschreiben.');
  setCalendarUndo(null);
 };
 const createForCalendarDay=(date:string)=>{
  setEditor(undefined);
  setEditorDraft({title:'',description:'',projectId:null,priority:4,scheduledDate:date,
   deadlineDate:null,recurrence:null,subtasks:[]});
 };
 const updateWorkBudget=(weekdayIndex:number,minutes:number|null)=>{
  const budgets=[...data.weeklyBudgetMinutes];
  budgets[weekdayIndex]=minutes;
  commit({...data,weeklyBudgetMinutes:budgets});
 };
 const saveTaskTemplate=(draft:TaskDraft)=>{
  const prepared=templateFromTask({...draft,id:'preview',createdAt:'',updatedAt:'',completedAt:null});
  commit({...data,templates:[...data.templates,prepared]});
  setNotice('Vorlage gespeichert. Du findest sie unter „Vorlagen“.');
 };
 const useTemplate=(template:TaskTemplate,anchorDate:string|null=null)=>{
  const draft=taskFromTemplate(template,null);
  const eventBased=templateAnchorKind(template)==='event';
  setEditor(undefined);
  setEditorDraft({title:draft.title,description:draft.description,projectId:draft.projectId,priority:draft.priority,
   scheduledDate:draft.scheduledDate,deadlineDate:eventBased?null:anchorDate,
   ...(eventBased?{eventDate:anchorDate}:{}),
   recurrence:draft.recurrence,estimatedMinutes:draft.estimatedMinutes,subtasks:resolveRelativeSubtasks(draft.subtasks??[],anchorDate)});
  navigate({kind:'inbox'});
 };
 const saveTemplateDefinition=(draft:{id?:string;name:string;description:string;steps:string[];anchorKind?:'event'|'deadline';estimatedMinutes?:number|null;stepEstimatesMinutes?:(number|null)[]})=>{
  const now=new Date().toISOString();
  const templates=draft.id&&data.templates.some(t=>t.id===draft.id)?
   data.templates.map(t=>t.id===draft.id?{...t,name:draft.name,description:draft.description,steps:draft.steps,anchorKind:draft.anchorKind??t.anchorKind,estimatedMinutes:draft.estimatedMinutes,stepEstimatesMinutes:draft.stepEstimatesMinutes,updatedAt:now}:t):
   [...data.templates,makeTemplate(draft.name,draft.description,draft.steps,new Date(),draft.anchorKind,{estimatedMinutes:draft.estimatedMinutes,stepEstimatesMinutes:draft.stepEstimatesMinutes})];
  commit({...data,templates});
  setNotice('Vorlage gespeichert.');
 };
 const deleteTemplate=(templateId:string)=>{
  commit({...data,templates:data.templates.filter(t=>t.id!==templateId)});
  setNotice('Vorlage gelöscht. Bestehende Aufgaben bleiben unverändert.');
 };
 const saveEditor=(draft:TaskDraft)=>{saveDraft(draft,editor);setEditor(undefined);setEditorDraft(undefined);if(editorDraft)setCaptureVersion(version=>version+1)};
 const saveAndMoveStep=(draft:TaskDraft,stepId:string)=>{
  if(!editor||!draft.subtasks?.some(step=>step.id===stepId))return;
  const latest=localDataRef.current;
  const source=latest.tasks.find(task=>task.id===editor.id);
  if(!source||source.updatedAt!==editor.updatedAt){
   alert('Diese Aufgabe wurde inzwischen verändert. Bitte Editor schließen und aktuelle Fassung erneut öffnen.');return;
  }
  const updatedAt=new Date().toISOString();
  commit({...latest,tasks:latest.tasks.map(task=>task.id===source.id?{...task,...draft,updatedAt}:task)});
  setEditor(undefined);setEditorDraft(undefined);
  setMoveRequest({taskId:source.id,stepId});
 };
 const requestMove=(taskId:string,stepId:string)=>{setMoveRequest({taskId,stepId});setMoveUndo(null)};
 const confirmMove=(targetId:string,choice:TransferDateChoice,sourceVersion:string,targetVersion:string)=>{
  if(!moveRequest)return 'missing' as const;
  const latest=localDataRef.current;
  const source=latest.tasks.find(task=>task.id===moveRequest.taskId);
  const step=source?.subtasks?.find(s=>s.id===moveRequest.stepId);
  const result=transferSubtask(latest,moveRequest.taskId,moveRequest.stepId,targetId,choice,sourceVersion,targetVersion);
  if(result.status==='moved'&&result.receipt){
   commit(result.data);
   setMoveUndo({receipt:result.receipt,title:step?.title??'Unteraufgabe'});
   setStepUndo(null);
  }
  return result.status;
 };
 const undoMove=()=>{
  if(!moveUndo)return;
  const result=undoSubtaskTransfer(localDataRef.current,moveUndo.receipt);
  if(result.status==='moved')commit(result.data);
  else setNotice('Die Aufgaben haben sich seit der Verschiebung geändert. Rückgängig würde neuere Änderungen überschreiben.');
  setMoveUndo(null);
 };
 const createProject=()=>{const name=prompt('Name des neuen Projekts');if(!name?.trim())return;const p:Project={id:id(),name:name.trim(),color:['#5b8def','#8b6fc0','#3d9970','#d9853b'][data.projects.length%4],createdAt:new Date().toISOString()};commit({...data,projects:[...data.projects,p]});navigate({kind:'project',id:p.id})};
 const projectActions=()=>{if(view.kind!=='project')return;const project=data.projects.find(p=>p.id===view.id);if(!project)return;const name=prompt('Projekt umbenennen (leer lassen zum Löschen):',project.name);if(name===null)return;if(name.trim())commit({...data,projects:data.projects.map(p=>p.id===project.id?{...p,name:name.trim()}:p)});else if(confirm('Projekt löschen? Alle enthaltenen Aufgaben werden sicher in den Eingang verschoben.')){commit({...data,projects:data.projects.filter(p=>p.id!==project.id),tasks:data.tasks.map(t=>t.projectId===project.id?{...t,projectId:null,updatedAt:new Date().toISOString()}:t)});navigate({kind:'inbox'})}};
 return <div className="app"><Sidebar open={side} view={view} projects={data.projects} onView={navigate} onClose={()=>setSide(false)} onProject={createProject} onSettings={()=>setSettings(true)}/>
 <main><header className="topbar"><MenuButton onClick={()=>setSide(true)}/><h1>{title}</h1>{view.kind==='project'&&<button className="text-button" onClick={projectActions}>Projekt bearbeiten</button>}
 <button type="button" className="topbar-search" aria-label="Globale Suche öffnen" title="Suche öffnen (Strg/⌘ + K)"
  onClick={()=>{navigate({kind:'search'});window.setTimeout(()=>searchInputRef.current?.focus(),0)}}>
  <SearchIcon size={18}/> <span>Suche</span> <kbd>⌘K</kbd>
 </button><button type="button" className="text-button" onClick={()=>setAIOpen(true)} disabled={!!error}>KI-Import</button><button className="add-top" onClick={()=>setQuick(true)}><Plus/>Aufgabe</button></header>
 {error&&<div className="error" role="alert">{error} <button onClick={()=>setSettings(true)}>Sicherung importieren</button></div>}
 <div className="main-content-shell"><div className="content">
 {hasPinnedOverdue&&<section className="overdue-pinned" aria-label="Überfällige Aufgaben und Unteraufgaben">
  {pinnedOverdueTasks.length>0&&<div className="overdue-pinned-tasks">
   <h2>Überfällige Aufgaben <small>{pinnedOverdueTasks.length}</small></h2>
   <p>Die letzte mögliche Fertigstellung liegt zurück. Offene Aufgaben bleiben hier, bis du sie erledigst.</p>
   <TaskList tasks={pinnedOverdueTasks} today={today} projects={data.projects}
    onComplete={finish} onEdit={setEditor} onToggleSubtask={toggleChecklistStep}
    onMoveSubtask={requestMove} showSubtasks={view.kind!=='today'&&view.kind!=='upcoming'}
    empty="Keine überfälligen Aufgaben."/>
  </div>}
  {pinnedOverdueSteps.length>0&&<FocusedSteps title="Überfällige Unteraufgaben"
   description="Termine bereits vorbei, Schritte noch offen. Auch Nachbereitung nach einem Ereignis bleibt sichtbar."
   entries={pinnedOverdueSteps} projects={data.projects}
   onComplete={toggleChecklistStep} onMove={requestMove}
   onEdit={taskId=>{const task=data.tasks.find(t=>t.id===taskId);if(task)setEditor(task)}} today={today}/>}
 </section>}

 {view.kind==='today'&&<TaskBundlesPreview tasks={data.tasks} today={today} onOpen={setEditor} onAll={()=>navigate({kind:'bundles'})}/>}
 {view.kind==='bundles'&&<TaskBundlesView tasks={data.tasks} projects={data.projects} today={today}
  onEdit={setEditor} onToggleStep={toggleChecklistStep} onCompleteParent={finish}/>}
 {view.kind==='inbox'&&<section className="inbox-startbar" aria-label="Eingang effizient bearbeiten">
  <div><strong>Eingang sortieren</strong>
   <p>{inboxQueue(data.tasks).length===0?'Alles durchgesehen – aktuell keine offenen Eingangsaufgaben.':'Ordne offene Aufgaben nacheinander ein – per Tastatur oder mit wenigen Klicks.'}</p>
  </div>
  <button type="button" className="primary" disabled={inboxQueue(data.tasks).length===0}
   onClick={()=>setInboxRun(inboxQueue(data.tasks))}><InboxIcon size={17}/> Eingang aufräumen <span className="inbox-count">{inboxQueue(data.tasks).length}</span></button>
 </section>}
 {view.kind==='search'&&<SearchView data={data} inputRef={searchInputRef} onOpenTask={setEditor} onOpenTemplate={setSearchTemplate}/>}
 {view.kind==='calendar'&&<MonthCalendar tasks={data.tasks} projects={data.projects}
  budgets={data.weeklyBudgetMinutes} today={today} onEdit={setEditor}
  onSchedule={scheduleMonthWork} onExecute={executeMonthWork} onCreate={createForCalendarDay}
  onOpenWeek={()=>navigate({kind:'week'})}/>}
 {view.kind==='week'&&<WeekPlanner tasks={data.tasks} projects={data.projects}
  budgets={data.weeklyBudgetMinutes} today={today} onMove={movePlannedWork}
  onBudgetChange={updateWorkBudget} onEdit={setEditor}/>}
 {view.kind==='templates'&&<TemplatesView templates={data.templates} onUse={useTemplate} onSave={saveTemplateDefinition} onDelete={deleteTemplate}/>}
 {(view.kind==='today'||view.kind==='deadlines')&&
  <DeadlineRadarSummary summary={overview} compact={view.kind==='today'} onOpen={()=>navigate({kind:'deadlines'})}/>}
 {groupedRadar&&!hasPinnedOverdue&&visibleGroups.length===0&&(view.kind!=='today'||focusedToday.today.length===0)&&
  <div className="empty radar-all-clear"><div className="empty-check">✓</div><h2>Alles im Blick</h2><p>{view.kind==='today'?'Heute ist nichts dringend oder eingeplant.':'Aktuell sind keine offenen Aufgaben mit Deadline erfasst.'}</p></div>}
 {view.kind==='today'&&<div className="today-focus">
  <FocusedSteps title="Heute anstehende Unteraufgaben" description="Konkrete Schritte aus deinen größeren Aufgaben – direkt abhaken, ohne die Hauptaufgabe abzuschließen."
   entries={focusedToday.today} projects={data.projects} onComplete={toggleChecklistStep} onMove={requestMove}
   onEdit={taskId=>{const task=data.tasks.find(t=>t.id===taskId);if(task)setEditor(task)}} today={today}/>
 </div>}
 {view.kind!=='templates'&&view.kind!=='week'&&view.kind!=='calendar'&&view.kind!=='search'&&view.kind!=='bundles'&&visibleGroups.filter(group=>view.kind!=='upcoming'||group.tasks.length>0||focusedSteps(data.tasks,group.key).length>0).map(group=><section className={`task-section ${groupedRadar?'radar-section':''}`} key={group.key}>
  {group.title&&<h2>{group.title}<small>{group.tasks.length}</small></h2>}
  {group.description&&<p className="radar-group-description">{group.description}</p>}
  {group.tasks.length>0&&<TaskList tasks={group.tasks} today={today} projects={data.projects}
   onComplete={finish} onEdit={setEditor} onToggleSubtask={toggleChecklistStep} onMoveSubtask={requestMove}
   showSubtasks={view.kind!=='today'&&view.kind!=='upcoming'} empty="Hier ist gerade nichts geplant."/>}
  {view.kind==='upcoming'&&<FocusedSteps
   title="Unteraufgaben für diesen Tag"
   entries={focusedSteps(data.tasks,group.key)}
   projects={data.projects} today={today} onComplete={toggleChecklistStep}
   onEdit={taskId=>{const task=data.tasks.find(t=>t.id===taskId);if(task)setEditor(task)}} onMove={requestMove}/> }
 </section>)}
 {view.kind!=='templates'&&view.kind!=='search'&&view.kind!=='calendar'&&view.kind!=='bundles'&&(quick?<QuickCapture key={captureVersion} projectId={view.kind==='project'?view.id??null:null} onSave={saveQuick} onCancel={()=>setQuick(false)} onMore={draft=>setEditorDraft(draft)}/>:<button className="add-row" onClick={()=>setQuick(true)}><Plus/>Aufgabe hinzufügen <kbd>Q</kbd></button>)}</div><AppShortcutRail view={view}/></div></main>
 {aiOpen&&<AIImport data={data} onClose={()=>setAIOpen(false)} onImport={importAI}/>}
 {aiUndo&&<div className="snackbar" role="status">{aiUndo.tasks.length} Aufgaben und {aiUndo.templates.length} Vorlagen importiert. <button onClick={undoAI}>Rückgängig</button><button aria-label="Importmeldung schließen" onClick={()=>setAIUndo(null)}>×</button></div>}
 {searchTemplate&&<TemplateEditor key={searchTemplate.id} template={searchTemplate}
  onSave={saveTemplateDefinition} onClose={()=>setSearchTemplate(undefined)}/>}
 {(editor||editorDraft)&&<TaskEditor task={editor} initialDraft={editorDraft} projects={data.projects} initialProject={view.kind==='project'?view.id:null} onClose={()=>{setEditor(undefined);setEditorDraft(undefined)}} onSave={saveEditor} onSaveAndMoveStep={editor?saveAndMoveStep:undefined} onSaveTemplate={saveTaskTemplate} onDelete={editor?()=>{if(confirm('Aufgabe wirklich löschen?')){commit({...data,tasks:data.tasks.filter(t=>t.id!==editor.id)});setEditor(undefined)}}:undefined}/>}
 {moveRequest&&data.tasks.some(task=>task.id===moveRequest.taskId)&&
  <MoveSubtaskDialog key={moveRequest.taskId+':'+moveRequest.stepId}
   source={data.tasks.find(task=>task.id===moveRequest.taskId)!}
   stepId={moveRequest.stepId} tasks={data.tasks}
   onTransfer={confirmMove} onClose={()=>setMoveRequest(null)}/>}
 {executionUndo&&<div className="snackbar calendar-execution-undo">
  „{executionUndo.title}“ {executionUndo.kind==='task'?'abgeschlossen':executionUndo.expectedComplete?'erledigt':'wieder geöffnet'}.
  <button type="button" onClick={undoMonthExecution}>Rückgängig</button>
  <button type="button" aria-label="Kalenderabschlussmeldung schließen" onClick={()=>setExecutionUndo(null)}>×</button>
 </div>}
 {calendarUndo&&<div className="snackbar calendar-undo">„{calendarUndo.title}“ neu eingeplant.
  <button type="button" onClick={undoCalendarMove}>Rückgängig</button>
  <button type="button" aria-label="Kalenderhinweis schließen" onClick={()=>setCalendarUndo(null)}>×</button>
 </div>}
 {moveUndo&&<div className="snackbar move-undo">„{moveUndo.title}“ verschoben.
  <button type="button" onClick={undoMove}>Rückgängig</button>
  <button type="button" aria-label="Verschiebungshinweis schließen" onClick={()=>setMoveUndo(null)}>×</button>
 </div>}
 {settings&&<DataSettings data={data} cloudController={cloudRef.current} cloudStatus={cloudStatus} reminderSettings={reminderSettings} onReminderChange={updateReminderSettings} onClose={()=>setSettings(false)} onImport={async file=>{try{const next=repo.parseImport(await file.text());if(confirm('Die aktuellen lokalen Daten vollständig durch diese Sicherung ersetzen?'))commit(next)}catch(e){alert((e as Error).message)}}}/>}
 {notice&&<div className="app-notice" role="status">{notice}<button aria-label="Hinweis schließen" onClick={()=>setNotice('')}>×</button></div>}
 {inboxRun&&<InboxProcessor ids={inboxRun} tasks={data.tasks} projects={data.projects} today={today}
  onSave={saveInboxTriage} onClose={()=>setInboxRun(null)}/>}
 {stepUndo&&<div className="snackbar step-undo">„{stepUndo.title}“ erledigt.
  <button type="button" onClick={undoStep}>Rückgängig</button>
  <button type="button" aria-label="Schrittmeldung schließen" onClick={()=>setStepUndo(null)}>×</button>
 </div>}
 {undo&&<div className="snackbar">Aufgabe abgeschlossen. <button onClick={()=>{commit(undoCompletion(data,undo));setUndo(null)}}>Rückgängig</button><button aria-label="Meldung schließen" onClick={()=>setUndo(null)}>×</button></div>}
 </div>
}
