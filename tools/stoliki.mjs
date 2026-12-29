import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../assets/uklad_stolikow.json', import.meta.url);
const target = new URL('../assets/js/przydzial.js', import.meta.url);
const { osoby, stoly } = JSON.parse(readFileSync(source, 'utf8').replace(/^\uFEFF/, ''));
const people = new Map(osoby.map(person => [person.id, person.imie_nazwisko]));
if (!people.size || people.size !== osoby.length) throw Error('Sprawdź identyfikatory osób.');

const salt = randomBytes(16).toString('hex');
const iterations = 600000;
const entries = new Map();
for (const table of stoly) {
  // Nie publikuj dowolnych etykiet z planu, mogą zawierać nazwiska.
  if (!/^(Stół prezydialny|Stolik [0-9]+)$/.test(table.nazwa)) throw Error('Niestandardowa nazwa stołu.');
  for (const id of table.miejsca) {
    if (!id) continue;
    if (!people.has(id)) throw Error('Nieznana osoba lub powtórzone miejsce.');
    const name = people.get(id).normalize('NFD').replace(/\p{M}/gu, '')
      .toLowerCase().replaceAll('ł', 'l').trim().replace(/\s+/g, ' ');
    if (!name.includes(' ')) throw Error('Potrzebne jest imię i nazwisko.');
    const key = pbkdf2Sync(name, salt, iterations, 32, 'sha256').toString('hex');
    if (entries.has(key)) throw Error('Niejednoznaczne imię i nazwisko.');
    entries.set(key, table.nazwa);
    people.delete(id);
  }
}
if (people.size) throw Error('Nie wszystkie osoby mają miejsca.');
const data = { salt, iterations, tables: Object.fromEntries([...entries].sort()) };
writeFileSync(target, 'const przydzial = ' + JSON.stringify(data, null, 2) + ';\n');
console.log('Liczba przypisanych miejsc:', entries.size);
