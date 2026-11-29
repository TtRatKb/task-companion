import {describe,it,expect} from 'vitest';
import {emptyData} from './types';
import {parseAIImportBatch,prepareAITemplate,prepareAITask,aiTemplateDuplicate,undoAITemplates,buildAIPrompt} from './aiImport';
const now=new Date('2026-11-29T15:00:00Z');
const raw={name:'KA {Fach}',anchorKind:'event',steps:[{title:'Vorbereiten',estimatedMinutes:30,relative:{amount:2,unit:'weeks',direction:'before'}},{title:'Korrigieren {Klasse}',estimatedMinutes:60,relative:{amount:3,unit:'days',direction:'after'}},{title:'Schreiben',relative:{amount:0,unit:'days',direction:'on'}}]};
describe('KI-Vorlagenimport',()=>{
 it('allows templates only and old tasks-only payloads',()=>{expect(parseAIImportBatch(JSON.stringify({version:1,templates:[raw]})).tasks).toEqual([]);expect(parseAIImportBatch('{"version":1,"tasks":[{"title":"X"}]}').templates).toEqual([])});
 it('creates reusable template and resolves before, on and after an event',()=>{const template=prepareAITemplate(raw,now);const data={...emptyData(),templates:[template]};expect(template.stepEstimatesMinutes).toEqual([30,60,null]);const t=prepareAITask({template:raw.name,variables:{Fach:'Mathe',Klasse:'5b'},eventDate:'2026-12-15'},data,now);expect(t.title).toBe('KA Mathe');expect(t.subtasks?.map(s=>[s.title,s.plannedDate])).toEqual([['Vorbereiten','2026-12-01'],['Korrigieren 5b','2026-12-18'],['Schreiben','2026-12-15']]);expect(buildAIPrompt(data,now)).toContain('templates')});
 it('rejects invalid offsets and fixed calendar dates',()=>{expect(()=>prepareAITemplate({...raw,steps:[{title:'X',relative:{amount:-1,unit:'days',direction:'after'}}]})).toThrow();expect(()=>prepareAITemplate({...raw,steps:[{title:'X',plannedDate:'2026-12-01'}]})).toThrow()});
 it('detects duplicate names and only undoes unchanged templates',()=>{const t=prepareAITemplate(raw,now),u=prepareAITemplate({...raw,name:'Other'},now),changed={...u,description:'Edited'};expect(aiTemplateDuplicate(t,[t])).toBe(true);expect(undoAITemplates({...emptyData(),templates:[t,changed]},[t,u]).templates).toEqual([changed])});
});
