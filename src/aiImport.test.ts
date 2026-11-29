import {describe,it,expect} from 'vitest';
import {emptyData} from './types';
import {parseAIImport,prepareAITask,aiDuplicate,aiWarnings,aiMinutes,undoAIImport,buildAIPrompt} from './aiImport';
import {makeTemplate} from './checklists';
describe('KI-Import',()=>{
 const data=emptyData(),now=new Date('2026-11-29T15:00:00Z');
 it('parses fenced JSON and separates dates',()=>{const r=parseAIImport('```json\n{"version":1,"tasks":[{"title":"X","scheduledDate":"2026-11-30","deadlineDate":"2026-12-03","estimatedMinutes":90}]}\n```');expect(prepareAITask(r[0],data,now)).toMatchObject({title:'X',scheduledDate:'2026-11-30',deadlineDate:'2026-12-03',estimatedMinutes:90,priority:4})});
 it('rejects invalid inputs',()=>{expect(()=>parseAIImport('oops')).toThrow();expect(()=>prepareAITask({title:'X',project:'missing'},data)).toThrow();expect(()=>prepareAITask({title:'X',deadlineDate:'2026-02-30'},data)).toThrow();expect(()=>prepareAITask({title:'X',estimatedMinutes:-1},data)).toThrow()});
 it('applies event template with variables and time estimates',()=>{const t=makeTemplate('KA {Fach}','','Korrigieren – 2 Tage danach'.split('\n'),now,'event',{stepEstimatesMinutes:[30]});const d={...data,templates:[t]};const task=prepareAITask({template:t.name,variables:{Fach:'Mathe'},eventDate:'2026-12-03'},d,now);expect(task.title).toBe('KA Mathe');expect(task.subtasks?.[0]).toMatchObject({title:'Korrigieren',plannedDate:'2026-12-05',estimatedMinutes:30});expect(aiMinutes(task)).toBe(30);expect(JSON.parse(JSON.stringify(task))).toEqual(task);expect(buildAIPrompt(d,now)).toContain(t.name)});
 it('warns and undoes only unchanged imports',()=>{const a=prepareAITask({title:'A'},data,now),b=prepareAITask({title:'B',scheduledDate:'2026-12-05',deadlineDate:'2026-12-04'},data,now);expect(aiDuplicate(a,[a])).toBe(true);expect(aiWarnings(b)).toHaveLength(1);const changed={...b,title:'Changed'};expect(undoAIImport({...data,tasks:[a,changed]},[a,b]).tasks).toEqual([changed])});
 it('supports recurrence and steps',()=>{const t=prepareAITask({title:'X',recurrence:{kind:'weekdays',weekdays:[5]},subtasks:[{title:'Y',estimatedMinutes:20}]},data,now);expect(t.scheduledDate).toBe('2026-12-04');expect(t.subtasks?.[0].estimatedMinutes).toBe(20)});
});
