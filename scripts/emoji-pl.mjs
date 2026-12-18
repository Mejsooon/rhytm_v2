// Jednorazowy generator src/features/pages/emoji-pl.json (zakładka „Emoji” okna ikon).
// Paczka emojibase-data ma 52 MB, więc nie jest zależnością. Nowe emoji:
//   npm pack emojibase-data && tar xzf emojibase-data-*.tgz && node scripts/emoji-pl.mjs package
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PACZKA = process.argv[2]
const json = (sciezka) => JSON.parse(readFileSync(join(PACZKA, sciezka), 'utf8'))
// Nowszych emoji nie ma jeszcze w czcionkach systemów (pusty kwadrat)
const NAJNOWSZA_WERSJA = 16

// Grupy, ich kolejność i popularne emoji na początku każdej z nich są z makiety CMIconPicker; „Ludzie” i „Flagi” dokładamy
const makieta = readFileSync('docs/design/mockups/CMIconPicker.dc.html', 'utf8')
const EMO = JSON.parse(/const EMO = (\[.*\]);/.exec(makieta)[1])
const zMakiety = new Map(EMO.flatMap(([grupa, lista], i) => lista.map(([znak, slowa], j) => [znak, { grupa, slowa, kolejnosc: i * 100 + j - 10_000 }])))

const PODGRUPY = { clothing: 'Dom i ubrania', household: 'Dom i ubrania', time: 'Przedmioty', 'sky-weather': 'Natura', event: 'Przedmioty', 'arts-crafts': 'Przedmioty', 'person-sport': 'Sport i podróże' }
const GRUPY = {
  'smileys-emotion': 'Buźki i symbole', symbols: 'Buźki i symbole', 'people-body': 'Ludzie', 'animals-nature': 'Natura', 'food-drink': 'Jedzenie',
  'travel-places': 'Sport i podróże', activities: 'Sport i podróże', objects: 'Przedmioty', flags: 'Flagi',
}

const { groups, subgroups } = json('meta/groups.json')
const wynik = new Map([...EMO.map(([grupa]) => grupa), 'Ludzie', 'Flagi'].map((grupa) => [grupa, []]))
for (const e of json('pl/data.json')) {
  const grupa = zMakiety.get(e.emoji)?.grupa ?? PODGRUPY[subgroups[e.subgroup]] ?? GRUPY[groups[e.group]]
  // Bez grupy: litery flag i same odcienie skóry
  if (!grupa || e.version > NAJNOWSZA_WERSJA) continue
  const slowa = new Set([...(zMakiety.get(e.emoji)?.slowa.split(' ') ?? []), ...(e.tags ?? [])].filter((s) => !e.label.includes(s)))
  // 24 tarcze zegara na koniec grupy
  wynik.get(grupa).push({ kolejnosc: zMakiety.get(e.emoji)?.kolejnosc ?? e.order + (subgroups[e.subgroup] === 'time' ? 10_000 : 0), wpis: [e.emoji, e.label, [...slowa].join(' ')] })
}

const zrodlo = `emojibase-data ${json('package.json').version} (pl), licencja MIT, Copyright (c) Miles Johnson, https://github.com/milesj/emojibase/blob/master/LICENSE`
const linie = [...wynik].map(([nazwa, lista]) => `    { "name": ${JSON.stringify(nazwa)}, "emoji": [\n${lista.sort((a, b) => a.kolejnosc - b.kolejnosc).map((x) => `      ${JSON.stringify(x.wpis)}`).join(',\n')}\n    ] }`)
writeFileSync('src/features/pages/emoji-pl.json', `{\n  "source": ${JSON.stringify(zrodlo)},\n  "groups": [\n${linie.join(',\n')}\n  ]\n}\n`)
console.log([...wynik].map(([nazwa, lista]) => `${nazwa}: ${lista.length}`).join(', '))
console.log('Z makiety brakuje:', [...zMakiety.keys()].filter((z) => ![...wynik.values()].flat().some((x) => x.wpis[0] === z)))
