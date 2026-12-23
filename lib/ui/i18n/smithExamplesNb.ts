// The Norwegian words of smithExamples.ts (loaded only when Norwegian is chosen).
import type { en } from './smithExamples';

export const nb: Record<keyof typeof en, string> = {
  // E1: reading-a-match
  'sm.exm.reading-a-match.title': 'Lese av |Γ|, VSWR og returtap',
  'sm.exm.reading-a-match.intro': 'En 75 Ω-last på en 50 Ω-referanse. Hvor langt fra tilpasning er den, målt i de tre tallene ingeniører bruker?',
  'sm.exm.reading-a-match.s0.do': 'Les av |Γ| for lasten fra avlesningen, eller som punktets avstand fra sentrum.',
  'sm.exm.reading-a-match.s0.hint': 'Γ = (z − 1)/(z + 1) med z = 75/50 = 1.5.',
  'sm.exm.reading-a-match.s1.do': 'Les av VSWR.',
  'sm.exm.reading-a-match.s1.hint': 'VSWR = (1 + |Γ|)/(1 − |Γ|); en reell last over Z0 ligger på aksen ved r = VSWR.',
  'sm.exm.reading-a-match.s2.do': 'Les av returtapet.',
  'sm.exm.reading-a-match.s2.hint': 'RL = −20 log₁₀|Γ|.',
  'sm.exm.reading-a-match.s3.do': 'Sett lastens R til 25 Ω.',
  'sm.exm.reading-a-match.s3.hint': 'feltet Last R over kretsstripen.',
  'sm.exm.reading-a-match.s4.do': 'Les av VSWR nå.',
  'sm.exm.reading-a-match.s4.hint': 'Γ = (0.5 − 1)/(0.5 + 1) = −1/3.',

  // E2: reading-a-point
  'sm.exm.reading-a-point.title': 'Lese av Γ for en kompleks last',
  'sm.exm.reading-a-point.intro': 'Startkretsens last uten komponenter: en motstand med litt induktans i serie. Les av hvor den ligger.',
  'sm.exm.reading-a-point.s0.do': 'Les av |Γ|.',
  'sm.exm.reading-a-point.s0.hint': 'z = 25/50 + j25/50 = 0.5 + j0.5.',
  'sm.exm.reading-a-point.s1.do': 'Les av vinkelen til Γ fra randskalaen eller avlesningen.',
  'sm.exm.reading-a-point.s1.hint': 'vinkelen måles fra den høyre halvdelen av aksen, mot klokken.',
  'sm.exm.reading-a-point.s2.do': 'Les av VSWR.',
  'sm.exm.reading-a-point.s2.hint': 'følg punktets |Γ|-sirkel til den høyre halvdelen av aksen og les av r der.',
  'sm.exm.reading-a-point.s3.do': 'Les av returtapet.',
  'sm.exm.reading-a-point.s3.hint': '−20 log₁₀|Γ|.',

  // E3: admittance
  'sm.exm.admittance.title': 'Samme last som admittans: Y og ZY',
  'sm.exm.admittance.intro': 'Parallellkomponenter legger til admittans, så en parallellkomponent leses på Y-rutenettet. Les denne lasten som y = g + jb.',
  'sm.exm.admittance.s0.do': 'Bytt rutenettet til Y eller ZY.',
  'sm.exm.admittance.s0.hint': 'Z / Y / ZY-bryteren ved diagrammet.',
  'sm.exm.admittance.s1.do': 'Les av g, den normaliserte konduktansen.',
  'sm.exm.admittance.s1.hint': 'hver g-sirkel tangerer kortslutningen ved Γ = −1; finn den som går gjennom L.',
  'sm.exm.admittance.s2.do': 'Les av b, den normaliserte susceptansen.',
  'sm.exm.admittance.s2.hint': 'på Y-rutenettet ligger negativ b i øvre halvdel.',

  // E4: series-or-shunt
  'sm.exm.series-or-shunt.title': 'Serie mot parallell: én L på to måter',
  'sm.exm.series-or-shunt.intro': 'Samme spole flytter punktet ulikt i serie og i parallell. Prøv den på begge måter og sammenlign.',
  'sm.exm.series-or-shunt.s0.do': 'Legg til en serie-L og skriv L = 39.79 nH i kortet dens.',
  'sm.exm.series-or-shunt.s0.hint': 'x = ωL/Z0 = 2π·100 MHz·39.79 nH/50 Ω = 0.5.',
  'sm.exm.series-or-shunt.s1.do': 'Les av x ved node 1, enden av buen.',
  'sm.exm.series-or-shunt.s1.hint': 'en seriekomponent beholder r = 0.5: punktet går med klokken oppover r-sirkelen sin.',
  'sm.exm.series-or-shunt.s2.do': 'Fjern den og legg til en parallell-L med samme 39.79 nH.',
  'sm.exm.series-or-shunt.s2.hint': 'i parallell legger den til b = −Z0/(ωL) = −2 til lastens y = 2.',
  'sm.exm.series-or-shunt.s3.do': 'Les av x ved node 1 nå.',
  'sm.exm.series-or-shunt.s3.hint': 'y = 2 − j2, og z = 1/y.',

  // E5: one-shunt-part
  'sm.exm.one-shunt-part.title': 'Én parallellkomponent for en last på g = 1',
  'sm.exm.one-shunt-part.intro': 'E3 fant denne lasten på g = 1-sirkelen. Da når én parallellkomponent sentrum: den flytter punktet langs g.',
  'sm.exm.one-shunt-part.s0.do': 'Bytt til Y- eller ZY-rutenettet og finn lasten på g = 1.',
  'sm.exm.one-shunt-part.s0.hint': 'y = 1 − j1 (E3).',
  'sm.exm.one-shunt-part.s1.do': 'Legg til en parallell-C.',
  'sm.exm.one-shunt-part.s1.hint': 'en parallell-C legger til +jb: med klokken langs g-sirkelen sin, nedover.',
  'sm.exm.one-shunt-part.s2.do': 'Juster den slik at inngangen havner i sentrum.',
  'sm.exm.one-shunt-part.s2.hint': 'b må kansellere −1: C = b/(ωZ0) med b = 1.',

  // E6: l-match-up
  'sm.exm.l-match-up.title': 'L-tilpasning fra 25 Ω opp til 50 Ω, begge løsninger',
  'sm.exm.l-match-up.intro': 'En last under Z0 tar en seriekomponent først, inn på g = 1-sirkelen, deretter en parallellkomponent langs g = 1 til sentrum. Det finnes to måter.',
  'sm.exm.l-match-up.s0.do': 'Legg til en serie-L og dra den til node 1 ligger på g = 1-sirkelen (ZY-rutenettet viser den).',
  'sm.exm.l-match-up.s0.hint': 'r = 0.5-sirkelen treffer g = 1 ved x = ±0.5; spolen tar den øvre.',
  'sm.exm.l-match-up.s1.do': 'Legg til en parallell-C ved kildeenden og før inngangen til sentrum.',
  'sm.exm.l-match-up.s1.hint': 'node 1 har y = 1 − j1, så kondensatoren legger til b = +1.',
  'sm.exm.l-match-up.s2.do': 'Nå den andre løsningen: en serie-C, deretter en parallell-L.',
  'sm.exm.l-match-up.s2.hint': 'gå ned til x = −0.5 i stedet; da blir y = 1 + j1.',

  // E7: l-match-down
  'sm.exm.l-match-down.title': 'L-tilpasning fra 100 Ω ned til 50 Ω, begge løsninger',
  'sm.exm.l-match-down.intro': 'En last over Z0 tar parallellkomponenten først, inn på r = 1-sirkelen, deretter en seriekomponent langs r = 1.',
  'sm.exm.l-match-down.s0.do': 'Legg til en parallell-C og dra den til node 1 ligger på r = 1-sirkelen.',
  'sm.exm.l-match-down.s0.hint': 'lastens y = 0.5; g = 0.5-sirkelen treffer r = 1 ved b = ±0.5.',
  'sm.exm.l-match-down.s1.do': 'Legg til en serie-L ved kildeenden og før inngangen til sentrum.',
  'sm.exm.l-match-down.s1.hint': 'node 1 har z = 1 − j1, så spolen legger til x = +1.',
  'sm.exm.l-match-down.s2.do': 'Den andre løsningen: en parallell-L, deretter en serie-C.',
  'sm.exm.l-match-down.s2.hint': 'ta b = −0.5; da blir z = 1 + j1.',

  // E8: l-match-none
  'sm.exm.l-match-none.title': 'Når en L-tilpasning ikke har noen løsning',
  'sm.exm.l-match-none.intro': 'De samme to komponentene som i E7, men i motsatt rekkefølge. Løseren blir bedt om begge verdiene; les svaret, og rett opp rekkefølgen.',
  'sm.exm.l-match-none.s0.do': 'Les meldingen i Løser-panelet og se på de to sirklene i diagrammet.',
  'sm.exm.l-match-none.s0.hint': 'seriekomponenten flytter 100 Ω-punktet langs r = 2, en sirkel til høyre for Γr = 1/3; g = 1 ligger til venstre for 0.',
  'sm.exm.l-match-none.s1.do': 'Flytt serie-L til kildeenden (← på kortet, eller Alt + ← på brikken).',
  'sm.exm.l-match-none.s1.hint': 'hver komponent virker på det som ligger på lastsiden av den, så rekkefølgen betyr noe.',
  'sm.exm.l-match-none.s2.do': 'Bruk en av løserens løsninger.',
  'sm.exm.l-match-none.s2.hint': 'markeringene fulgte med komponentene; E7 har tallene.',

  // E9: line-turns
  'sm.exm.line-turns.title': 'En linje dreier lasten',
  'sm.exm.line-turns.intro': 'En linje med Z0 endrer ikke hvor godt lasten er tilpasset; den dreier punktet rundt sentrum. Se Z endre seg mens |Γ| forblir lik.',
  'sm.exm.line-turns.s0.do': 'Legg til en linje; den starter som λ/8 med Zc = Z0.',
  'sm.exm.line-turns.s0.hint': 'λ/8 dreier Γ med 2βℓ = 90° med klokken.',
  'sm.exm.line-turns.s1.do': 'Les av |Γ| ved node 1.',
  'sm.exm.line-turns.s1.hint': 'en linje med Z0 holder punktet på sirkelen rundt sentrum.',
  'sm.exm.line-turns.s2.do': 'Forleng linjen til node 1 ligger på aksen til høyre for sentrum.',
  'sm.exm.line-turns.s2.hint': 'lasten ligger ved 116.6°, så Γ må dreies 116.6° med klokken: ℓ = 116.6°/720° λ.',
  'sm.exm.line-turns.s3.do': 'Les av inngangens R i ohm.',
  'sm.exm.line-turns.s3.hint': 'på den høyre halvdelen av aksen er r = VSWR.',
  'sm.exm.line-turns.s4.do': 'Forleng den videre til aksen til venstre for sentrum.',
  'sm.exm.line-turns.s4.hint': 'λ/4 ekstra dreier en halv omdreining.',

  // E10: quarter-wave
  'sm.exm.quarter-wave.title': 'En λ/4-transformator for 100 Ω',
  'sm.exm.quarter-wave.intro': 'En kvartbølgelinje med en annen impedans Zt tilpasser en reell last ved f0. Finn Zt.',
  'sm.exm.quarter-wave.s0.do': 'Legg til en λ/4-transformator; den starter med Zt = Z0.',
  'sm.exm.quarter-wave.s0.hint': 'en λ/4 med Z0 inverterer: z_in = 1/z_L.',
  'sm.exm.quarter-wave.s1.do': 'Sett Zt slik at inngangen havner i sentrum.',
  'sm.exm.quarter-wave.s1.hint': 'Z_in = Zt²/Z_L må bli 50 Ω.',

  // E11: line-and-quarter-wave
  'sm.exm.line-and-quarter-wave.title': 'En kompleks last: linje, deretter λ/4',
  'sm.exm.line-and-quarter-wave.intro': 'En λ/4-transformator krever en reell last. En linje dreier først denne lasten inn på aksen, der den er reell (E9).',
  'sm.exm.line-and-quarter-wave.s0.do': 'Legg til en linje og forleng den til node 1 ligger på aksen.',
  'sm.exm.line-and-quarter-wave.s0.hint': 'E9: 0.1619 λ til høyre halvdel, 0.4119 λ til venstre.',
  'sm.exm.line-and-quarter-wave.s1.do': 'Legg til en λ/4 ved kildeenden og sett Zt for å tilpasse.',
  'sm.exm.line-and-quarter-wave.s1.hint': 'Zt = √(Z0·R) der R er linjens reelle inngang.',
  'sm.exm.line-and-quarter-wave.s2.do': 'Nå den andre løsningen: linjen til den andre kryssingen, og Zt på nytt.',
  'sm.exm.line-and-quarter-wave.s2.hint': 'en kvart bølgelengde mer eller mindre.',

  // E12: open-stub
  'sm.exm.open-stub.title': 'Enkel åpen stub, begge løsninger',
  'sm.exm.open-stub.intro': 'En linje dreier lasten inn på g = 1-sirkelen; en parallell-stub der kansellerer b. To steder på sirkelen fungerer.',
  'sm.exm.open-stub.s0.do': 'Legg til en linje og forleng den til node 1 ligger på g = 1.',
  'sm.exm.open-stub.s0.hint': 'punktet dreier på |Γ| = 1/3-sirkelen sin og møter g = 1 der Γr = −|Γ|² = −1/9.',
  'sm.exm.open-stub.s1.do': 'Legg til en åpen stub ved kildeenden og sett lengden for å tilpasse.',
  'sm.exm.open-stub.s1.hint': 'node 1 har y = 1 ± j0.707: stubben legger til motsatt b.',
  'sm.exm.open-stub.s2.do': 'Den andre løsningen.',
  'sm.exm.open-stub.s2.hint': 'den andre kryssingen med g = 1.',

  // E13: short-stub
  'sm.exm.short-stub.title': 'Enkel kortsluttet stub, begge løsninger',
  'sm.exm.short-stub.intro': 'Samme konstruksjon med en kortsluttet stub og en last som ikke er reell.',
  'sm.exm.short-stub.s0.do': 'Legg til en linje og forleng den til node 1 ligger på g = 1.',
  'sm.exm.short-stub.s0.hint': 'lasten er ved |Γ| = 0.593, −46.8°; drei med klokken.',
  'sm.exm.short-stub.s1.do': 'Legg til en kortsluttet stub ved kildeenden og sett lengden for å tilpasse.',
  'sm.exm.short-stub.s1.hint': 'en kortsluttet stub legger til b = −cot θ; kortere enn λ/4 virker den som en spole.',
  'sm.exm.short-stub.s2.do': 'Den andre løsningen.',
  'sm.exm.short-stub.s2.hint': 'den andre kryssingen med g = 1.',

  // E14: three-part-ladder
  'sm.exm.three-part-ladder.title': 'En trekomponents stige fra 10 Ω',
  'sm.exm.three-part-ladder.intro': 'Tre komponenter, parallell-C, serie-L, parallell-C (et pi-ledd), gått gjennom node for node. Den første C-en velges fritt; de to andre følger som i en L-tilpasning.',
  'sm.exm.three-part-ladder.s0.do': 'Legg til en parallell-C på 159.2 pF.',
  'sm.exm.three-part-ladder.s0.hint': 'lastens y = 5; b = ωC·Z0 = 5 gir y = 5 + j5.',
  'sm.exm.three-part-ladder.s1.do': 'Legg til en serie-L ved kildeenden og dra den til node 2 ligger på g = 1.',
  'sm.exm.three-part-ladder.s1.hint': 'r = 0.1-sirkelen møter g = 1 ved x = ±0.3; spolen går fra −0.1 opp til +0.3.',
  'sm.exm.three-part-ladder.s2.do': 'Legg til en parallell-C ved kildeenden og tilpass.',
  'sm.exm.three-part-ladder.s2.hint': 'node 2 har y = 1 − j3.',
  'sm.exm.three-part-ladder.s3.do': 'Les av Q for node 2 i nodetabellen.',
  'sm.exm.three-part-ladder.s3.hint': 'Q = |x|/r ved noden.',

  // E15: e24-values
  'sm.exm.e24-values.title': 'Tilpasning med E24-verdier: hva avrunding koster',
  'sm.exm.e24-values.intro': 'Eksakte verdier finnes ikke på hyllen. Rund av E6-tilpasningen til E24-komponenter og se hva det koster.',
  'sm.exm.e24-values.s0.do': 'Sett L til 39 nH, nærmeste E24-verdi.',
  'sm.exm.e24-values.s0.hint': 'skriv den inn, eller dra med Fest på: Fest bruker hver types liste, E24 som standard.',
  'sm.exm.e24-values.s1.do': 'Sett C til 33 pF.',
  'sm.exm.e24-values.s1.hint': '31.83 pF ligger mellom 30 og 33 pF.',
  'sm.exm.e24-values.s2.do': 'Les av |Γ| ved inngangen.',
  'sm.exm.e24-values.s2.hint': 'variantene i Løser-panelet viser de samme parene.',
  'sm.exm.e24-values.s3.do': 'Prøv paret lenger unna, 43 nH og 30 pF, og les av |Γ|.',
  'sm.exm.e24-values.s3.hint': 'begge verdiene avviker nå den andre veien.',

  // E16: sub-ghz-load
  'sm.exm.sub-ghz-load.title': 'En sub-GHz-last: 20 − j35 Ω ved 868 MHz',
  'sm.exm.sub-ghz-load.intro': 'En oppdiktet last, lav i motstand og kapasitiv, ved en sub-GHz-frekvens (et eksempel, ikke en målt antenne). Tilpass den med to komponenter som løseren finner, og rund av til E24.',
  'sm.exm.sub-ghz-load.s0.do': 'Les av |Γ| for lasten.',
  'sm.exm.sub-ghz-load.s0.hint': 'z = 0.4 − j0.7.',
  'sm.exm.sub-ghz-load.s1.do': 'Legg til en serie-L og deretter en parallell-C ved kildeenden, merk begge som «Løs for» og bruk løsningen med disse typene.',
  'sm.exm.sub-ghz-load.s1.hint': 'r = 0.4-sirkelen møter g = 1 ved x = ±0.49; fra −0.7 legger L til 0.7 + 0.49 = 1.19.',
  'sm.exm.sub-ghz-load.s2.do': 'Rund av til E24: 11 nH og 4.3 pF.',
  'sm.exm.sub-ghz-load.s2.hint': 'variantene under løsningen.',
  'sm.exm.sub-ghz-load.s3.do': 'Les av |Γ| ved inngangen.',
  'sm.exm.sub-ghz-load.s3.hint': 'prøv deretter 10 nH, den andre naboen.',
};
