import {beforeEach,describe,expect,it} from 'vitest';
import {fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import {emptyData} from './types';
import {STORAGE_KEY} from './repository';
describe('KI-Import in der App',()=>{
 beforeEach(()=>{localStorage.clear();location.hash=''});
 it('imports selected tasks additively and can undo the import',async()=>{
  localStorage.setItem(STORAGE_KEY,JSON.stringify({...emptyData(),tasks:[{id:'existing',title:'Vorhanden',description:'',projectId:null,priority:4,scheduledDate:null,deadlineDate:null,recurrence:null,completedAt:null,createdAt:'x',updatedAt:'x'}]}));
  const user=userEvent.setup();render(<App/>);
  await user.click(screen.getByRole('button',{name:'KI-Import'}));
  const dialog=screen.getByRole('dialog',{name:'KI-Schnellimport'});
  fireEvent.change(within(dialog).getByLabelText('JSON-Antwort'),{target:{value:JSON.stringify({version:1,tasks:[{title:'Import A',estimatedMinutes:30},{title:'Import B'}]})}});
  await user.click(within(dialog).getByRole('button',{name:'Aufgaben erkennen'}));
  await user.click(within(dialog).getByRole('checkbox',{name:'Aufgabe 2'}));
  await user.click(within(dialog).getByRole('button',{name:'1 Aufgaben importieren'}));
  const saved=()=>JSON.parse(localStorage.getItem(STORAGE_KEY)!);
  expect(saved().tasks.map((t:{title:string})=>t.title)).toEqual(['Vorhanden','Import A']);
  await user.click(screen.getByRole('button',{name:'Rückgängig'}));
  expect(saved().tasks.map((t:{title:string})=>t.title)).toEqual(['Vorhanden']);
 });
});
