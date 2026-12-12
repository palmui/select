import test from 'node:test';
import assert from 'node:assert/strict';
import { countrySearchKeywords, searchCountryOptions, normalizeLocationSearch, availableTimeZones, canonicalTimeZone, timeZoneEntry, timeZoneEntries, timeZoneRow, timeZoneFilter, timeZoneGroups, parseTimeZoneOffset, formatTimeZoneOffset } from '../dist/index.js';

test('country matching uses English aliases, accent folding, exact ISO codes and calling-code prefixes',()=>{
 const rows=Object.freeze([{code:'KH',name:'Камбоджа',callingCode:'+855'},{code:'CA',name:'Канада',callingCode:'+1'},{code:'GB',name:'Великобритания',callingCode:'+44'},{code:'US',name:'США',callingCode:'+1'},{code:'CI',name:'Côte d’Ivoire',callingCode:'+225'}].map(raw=>Object.freeze({raw:Object.freeze({...raw,keywords:countrySearchKeywords(raw.name,raw.code)})})));
 const search=q=>searchCountryOptions(q,rows,item=>item.raw).map(item=>item.raw.code);
 assert.deepEqual(search('united kingdom'),['GB']);
 assert.deepEqual(search('cote'),['CI']);
 assert.deepEqual(search('1'),['CA','US']);
 assert.deepEqual(search('+44'),['GB']);
 // Cambodia matches the English prefix "ca" and precedes Canada in the
 // input. Exact ISO matching must promote Canada without dropping the other match.
 const matches=searchCountryOptions('CA',rows,item=>item.raw);
 assert.deepEqual(matches,[rows[1],rows[0]]);
 assert.equal(matches[0],rows[1]);assert.equal(matches[1],rows[0]);
 assert.deepEqual(rows.map(item=>item.raw.code),['KH','CA','GB','US','CI']);
 assert.deepEqual(search(''),['KH','CA','GB','US','CI']);
 assert.deepEqual(search('+999'),[]);
 assert.equal(normalizeLocationSearch('  CAFÉ − '),'cafe -');
});

test('country search matches the supplied localized name independently of English aliases', () => {
 const rows = Object.freeze([
  {code:'DE',name:'Германия',callingCode:'+49'},
  {code:'ES',name:'Испания',callingCode:'+34'},
 ].map(row => Object.freeze({...row,keywords:countrySearchKeywords(row.name,row.code)})));
 assert.deepEqual(searchCountryOptions(' ГЕРМАНИЯ ',rows,row=>row),[rows[0]]);
});

test('timezone aliases are canonicalized and invalid zones are skipped without changing submitted IDs',()=>{
 const entries=timeZoneEntries(['UTC','Etc/UTC','Asia/Calcutta','Asia/Kolkata','invalid/zone'],'en',false);
 assert.equal(entries.length,2);
 assert.equal(canonicalTimeZone('Asia/Calcutta'),'Asia/Kolkata');
 assert.equal(canonicalTimeZone('invalid/zone'),undefined);
 assert.ok(availableTimeZones().includes('UTC'));
 assert.equal(new Set(availableTimeZones()).size,availableTimeZones().length);
 const entry=entries.find(x=>x.canonical==='Asia/Kolkata');
 assert.equal(entry.id,'Asia/Calcutta');
 assert.equal(timeZoneEntry('UTC','not_a_locale',false).city,'UTC');
});

test('time zone offsets reflect DST and fractional-hour zones at the selected instant',()=>{
 const winter=Date.UTC(2026,0,15,12),summer=Date.UTC(2026,6,15,12);
 const london=timeZoneEntry('Europe/London','en',true),ny=timeZoneEntry('America/New_York','en',false),ktm=timeZoneEntry('Asia/Kathmandu','en',false);
 assert.equal(timeZoneRow(london,winter,true).minutes,0);
 assert.equal(timeZoneRow(london,summer,true).offset,'UTC+01:00');
 assert.equal(timeZoneRow(ny,winter,true).offset,'UTC−05:00');
 assert.equal(timeZoneRow(ny,summer,true).offset,'UTC−04:00');
 const row=timeZoneRow(ktm,summer,true);
 assert.equal(row.minutes,345);assert.equal(row.offset,'UTC+05:45');
 assert.ok(timeZoneFilter('+5:45')(row));assert.ok(timeZoneFilter('Asia/Katmandu')(row));
 assert.equal(timeZoneFilter('UTC')(row),false);
 assert.ok(timeZoneRow(london,summer,true).time);
});

test('offset parsing keeps historical second-level precision and rejects malformed offsets',()=>{
 assert.equal(parseTimeZoneOffset('GMT'),0);
 assert.equal(parseTimeZoneOffset('UTC−05:30'),-330);
 assert.equal(parseTimeZoneOffset('+0530'),330);
 assert.equal(parseTimeZoneOffset('GMT+00:09:21'),9.35);
 assert.equal(formatTimeZoneOffset(9.35),'UTC+00:09:21');
 assert.equal(formatTimeZoneOffset(-0),'UTC+00:00');
 for(const invalid of ['+24:00','+03:60','+01:00:60','junk']) assert.equal(parseTimeZoneOffset(invalid),undefined);
});

test('time zone grouping sorts numeric offsets rather than strings and retains source rows',()=>{
 const stamp=Date.UTC(2026,0,1),rows=timeZoneEntries(['Asia/Kathmandu','UTC','America/New_York'],'en',false).map(entry=>timeZoneRow(entry,stamp,true));
 const groups=timeZoneGroups(rows,'offset','en');
 assert.deepEqual(groups.map(x=>x.label),['UTC−05:00','UTC+00:00','UTC+05:45']);
 assert.deepEqual(groups.map(group=>group.options.map(row=>row.value)),[['America/New_York'],['UTC'],['Asia/Kathmandu']]);
 for(const group of groups)assert.equal(group.options[0],rows.find(row=>row.value===group.options[0].value));
 const regions=timeZoneGroups(rows,'region','ru');
 assert.deepEqual(Object.fromEntries(regions.map(group=>[group.label,group.options.map(row=>row.value)])),{
  'Азия':['Asia/Kathmandu'],'Америка':['America/New_York'],'Всемирное время':['UTC'],
 });
});
