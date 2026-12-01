// Proves del lector de calendaris. S'executen amb: node --test proves/
// Fan servir la zona Europe/Madrid, com un ordinador de casa.
process.env.TZ = 'Europe/Madrid';
const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { llegeixICS, esdevenimentsEntre, revisaAdreca, explicaError } = await import('../lib/agenda.js');

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:mates@escola
DTSTART;TZID=Europe/Madrid:20260914T090000
DTEND;TZID=Europe/Madrid:20260914T100000
RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270622T215959Z
EXDATE;TZID=Europe/Madrid:20261207T090000
SUMMARY:Mates · 2n A
LOCATION:Aula 2
END:VEVENT
BEGIN:VEVENT
UID:mates@escola
RECURRENCE-ID;TZID=Europe/Madrid:20261204T090000
DTSTART;TZID=Europe/Madrid:20261204T113000
DTEND;TZID=Europe/Madrid:20261204T123000
SUMMARY:Mates · 2n A (canvi d'hora)
END:VEVENT
BEGIN:VEVENT
UID:reunio@escola
DTSTART:20261202T160000Z
DTEND:20261202T170000Z
SUMMARY:Reunió de cicle
END:VEVENT
BEGIN:VEVENT
UID:sortida@escola
DTSTART;VALUE=DATE:20261203
DTEND;VALUE=DATE:20261204
SUMMARY:Sortida al Puigsacalm
END:VEVENT
BEGIN:VEVENT
UID:anul@escola
DTSTART;TZID=Europe/Madrid:20261202T120000
DTEND;TZID=Europe/Madrid:20261202T130000
STATUS:CANCELLED
SUMMARY:Anul·lat
END:VEVENT
BEGIN:VEVENT
UID:guardia@escola
DTSTART;TZID=Europe/Madrid:20261020T080000
DURATION:PT30M
RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4
SUMMARY:Guàrdia de pati\\, porta nord
END:VEVENT
BEGIN:VEVENT
UID:claustre@escola
DTSTART;TZID=Europe/Madrid:20260902T170000
DTEND;TZID=Europe/Madrid:20260902T183000
RRULE:FREQ=MONTHLY;BYDAY=1WE
SUMMARY:Claustre
END:VEVENT
END:VCALENDAR`;

const evs = llegeixICS(ICS);
const h = (t) => new Date(t).toLocaleString('ca-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const setmana = esdevenimentsEntre(evs, new Date(2026, 10, 30).getTime(), new Date(2026, 11, 8).getTime(), 'Escola')
  .sort((a, b) => a.inici - b.inici);

test('classe setmanal: dl, dc i dv a les 9, amb el canvi d’hora i el festiu respectats', () => {
  const mates = setmana.filter((e) => e.titol.startsWith('Mates')).map((e) => `${h(e.inici)} ${e.titol}`);
  assert.deepEqual(mates, [
    `${h(new Date(2026, 10, 30, 9).getTime())} Mates · 2n A`,
    `${h(new Date(2026, 11, 2, 9).getTime())} Mates · 2n A`,
    `${h(new Date(2026, 11, 4, 11, 30).getTime())} Mates · 2n A (canvi d'hora)`,
  ]); // el dilluns 7 és festiu (EXDATE) i el divendres 4 es fa a les 11:30
});

test('hora en UTC passa a hora local (17:00 a l’hivern)', () => {
  const r = setmana.find((e) => e.titol === 'Reunió de cicle');
  assert.equal(new Date(r.inici).getHours(), 17);
});

test('dia sencer i cancel·lats', () => {
  const s = setmana.find((e) => e.titol === 'Sortida al Puigsacalm');
  assert.ok(s.diaSencer);
  assert.equal(s.fi - s.inici, 86400e3);
  assert.ok(!setmana.some((e) => e.titol === 'Anul·lat'));
});

test('COUNT, INTERVAL, DURATION i canvi d’hora d’octubre: sempre a les 8:00', () => {
  const g = esdevenimentsEntre(evs, new Date(2026, 9, 1).getTime(), new Date(2027, 0, 31).getTime()).filter((e) => e.titol.startsWith('Guàrdia'));
  assert.equal(g.length, 4);
  assert.ok(g.every((e) => new Date(e.inici).getHours() === 8 && e.fi - e.inici === 30 * 60e3));
  assert.equal(g[0].titol, 'Guàrdia de pati, porta nord');
});

test('mensual: el primer dimecres de cada mes', () => {
  const c = esdevenimentsEntre(evs, new Date(2026, 11, 1).getTime(), new Date(2027, 1, 28).getTime()).filter((e) => e.titol === 'Claustre');
  assert.deepEqual(c.map((e) => new Date(e.inici).getDate()), [2, 6, 3]); // 2 des, 6 gen, 3 feb
});

test('errors d’adreça que expliquen què fer', () => {
  assert.match(revisaAdreca('https://calendar.google.com/calendar/embed?src=pol%40gmail.com'), /no la iCal/);
  assert.match(revisaAdreca('https://calendar.google.com/calendar/u/0?cid=cG9s'), /no la iCal/);
  assert.match(revisaAdreca('calendar.google.com/x'), /https:\/\//);
  assert.equal(revisaAdreca('https://calendar.google.com/calendar/ical/pol%40gmail.com/private-abc/basic.ics'), null);
  assert.match(explicaError('https://calendar.google.com/calendar/ical/pol%40gmail.com/public/basic.ics', 404), /adreça pública/);
  assert.match(explicaError('https://calendar.google.com/calendar/ical/pol%40gmail.com/private-abc/basic.ics', 404), /secreta no existeix/);
});
