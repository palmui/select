import test from 'node:test';
import assert from 'node:assert/strict';
import {
  availableTimeZones, canonicalTimeZone, timeZoneEntry, timeZoneEntries,
  timeZoneRow, timeZoneFilter, timeZoneGroups, parseTimeZoneOffset, formatTimeZoneOffset,
} from '../dist/index.js';

const summer = Date.UTC(2026, 6, 15, 12);

test('timezone enumeration supports hosts without Intl.supportedValuesOf', () => {
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'supportedValuesOf');
  try {
    Object.defineProperty(Intl, 'supportedValuesOf', { configurable: true, writable: true, value: undefined });
    const zones = availableTimeZones();
    assert.equal(zones[0], 'UTC');
    assert.equal(new Set(zones).size, zones.length);
    for (const id of ['Europe/London', 'America/New_York', 'Asia/Kathmandu', 'Australia/Sydney']) {
      assert.ok(zones.includes(id), id);
      assert.ok(canonicalTimeZone(id), id);
    }
  } finally {
    if (descriptor) Object.defineProperty(Intl, 'supportedValuesOf', descriptor);
    else delete Intl.supportedValuesOf;
  }
});

test('timezone aliases preserve requested values and search by localized names', () => {
  const entries = timeZoneEntries(['Asia/Calcutta', 'Asia/Kolkata', 'Europe/Kiev', 'Europe/Kyiv', 'invalid/zone'], 'ru-RU', false);
  assert.deepEqual(entries.map(entry => entry.canonical).sort(), ['Asia/Kolkata', 'Europe/Kyiv']);
  const kolkata = entries.find(entry => entry.canonical === 'Asia/Kolkata');
  const kyiv = entries.find(entry => entry.canonical === 'Europe/Kyiv');
  assert.equal(kolkata.id, 'Asia/Calcutta');
  assert.equal(kyiv.id, 'Europe/Kiev');
  const row = timeZoneRow(kolkata, summer, false);
  assert.equal(row.value, 'Asia/Calcutta');
  assert.equal(row.label, 'Калькутта');
  assert.equal(row.time, undefined);
  assert.equal(row.offset, 'UTC+05:30');
  assert.equal(timeZoneFilter(' КАЛЬКУТТА ')(row), true);
  assert.equal(timeZoneFilter('Asia/Kolkata')(row), true);
  assert.equal(timeZoneFilter('Киев')(row), false);
  assert.equal(timeZoneFilter('')(row), true);
});

test('localized time uses each explicit instant when reusing an entry', () => {
  const entry = timeZoneEntry('UTC', 'en-GB', true);
  assert.ok(entry);
  assert.equal(timeZoneRow(entry, Date.UTC(2026, 6, 15, 13, 7), false).time, '13:07');
  assert.equal(timeZoneRow(entry, Date.UTC(2026, 6, 16, 23, 4), false).time, '23:04');
});

test('offset groups combine zones with equal offsets and retain original values', () => {
  const entries = timeZoneEntries(['Asia/Tokyo', 'Asia/Seoul', 'Europe/London', 'UTC'], 'en', false);
  const rows = entries.map(entry => timeZoneRow(entry, summer, true));
  const groups = timeZoneGroups(rows, 'offset', 'en');
  assert.deepEqual(groups.map(group => group.label), ['UTC+00:00', 'UTC+01:00', 'UTC+09:00']);
  assert.deepEqual(groups[2].options.map(row => row.value).sort(), ['Asia/Seoul', 'Asia/Tokyo']);
  assert.ok(groups.flatMap(group => group.options).every(row => rows.includes(row)));
  assert.deepEqual(timeZoneGroups(rows, 'region', 'ru').map(group => group.label).sort(),
    ['Азия', 'Всемирное время', 'Европа'].sort());
  assert.deepEqual(timeZoneGroups([], 'offset', 'en'), []);
});

test('offset formatting and parsing preserve signed seconds and normalize rounded negative zero', () => {
  for (const [minutes, label] of [[0, 'UTC+00:00'], [-330, 'UTC−05:30'], [345, 'UTC+05:45'], [-0.5, 'UTC−00:00:30']]) {
    assert.equal(formatTimeZoneOffset(minutes), label);
    assert.equal(parseTimeZoneOffset(label), minutes);
  }
  assert.equal(formatTimeZoneOffset(-0.001), 'UTC+00:00');
  for (const invalid of [NaN, Infinity, -Infinity]) {
    assert.throws(() => formatTimeZoneOffset(invalid), RangeError);
  }
  for (const invalid of ['UTC+24', '+12:60', '+12:30:60', 'UTC--05', '+1:2', 'UTC+01:00 extra']) {
    assert.equal(parseTimeZoneOffset(invalid), undefined, invalid);
  }
});
