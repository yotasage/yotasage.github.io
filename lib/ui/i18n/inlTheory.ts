// L14a: the INL & DNL analyser's theory (components/Inl/Theory.tsx), part 1: the section's own words, the topic names
// and the topics INL and DNL, every visit counts, runs and drift, and bit weights. Part 2 is inlTheory2.ts. English and
// Norwegian together; every claim and its source is in docs/inl-dnl/claims.md.
export const en = {
  'inl.th.intro': 'How the INL, DNL and error bars on this page are worked out, and where the methods come from. Numbers in brackets are the sources, listed at the end.',
  'inl.th.contents': 'Topics',
  'inl.th.refs': 'References',
  'inl.th.cl': 'cl.',
  'inl.th.eq': 'eq.',
  'inl.th.topic.lines': 'INL and DNL, the LSB and the lines',
  'inl.th.topic.pooling': 'Every visit counts, and the error bars',
  'inl.th.topic.runs': 'Runs and drift',
  'inl.th.topic.bits': 'Bit weights and major carries',
  'inl.th.topic.allan': 'Averaging time and the Allan deviation',
  'inl.th.topic.adc': 'ADC tests: histograms and steps',
  'inl.th.topic.fullscale': 'The assumed full scale',

  'inl.th.lines.p1': 'A DAC turns each code k into an output level V[k]. An ADC works the other way: its transition level T[k] is the input at which the output code changes from k − 1 to k ({fig:dacAdc}). This page measures a DAC’s levels with a meter; for an ADC it finds the transition levels from a histogram or a stepped input (see ADC tests).',
  'inl.th.lines.p2': 'The LSB is one step of the ideal converter, taken from a straight line through the levels. There are three lines: the terminal-based line through the first and the last code (the “end-point” line of datasheets), the independently based line fitted by least squares (“best fit”), and the ideal line from the bits and the full scale. IEEE 1241 means the independently based line unless it says otherwise. TI calls the end-point line the usual definition, as it can be checked more directly. The tool shows the end-point line first, as datasheets do, and always gives both in the table. {fig:lines} shows both lines on the same levels.',
  'inl.th.lines.p3': 'DNL is how far a step is from one LSB. INL is how far a level is from the line ({fig:anatomy}). Both are in LSB. With the terminal-based line, the INL is the running sum of the DNL.',
  'inl.th.lines.p4': 'Each gets one figure: the largest |DNL| and the largest |INL|. The tool also gives the RMS DNL and the INL in % of full scale. Move one level in {fig:sum} to see how each of them changes.',
  'inl.th.lines.p5': 'Offset error is the level at code 0 against the ideal one. Gain error is the measured span against the ideal span, once the offset is taken away. Both need the ideal line ({fig:offsetGain}), so they are shown when the full scale is typed or assumed. INL and DNL against a measured line leave offset and gain out.',
  'inl.th.lines.p6': 'A DNL below −1 LSB is a step that goes the wrong way: the converter is not monotonic at that code ({fig:nonMono}). TI notes that a DNL beyond 1 LSB can make a converter non-monotonic. IEEE 1241 calls a converter whose output falls as its input rises “monotonic, inverting”. The N side of a differential DAC is one, so the tool says so rather than calling it an error.',
  'inl.th.lines.p7': 'IEEE 1658 is the standard for DACs. It could not be read for this tool, so the DAC words here follow IEEE 1241 and TI’s note.',

  'inl.th.pooling.p1': 'A staircase often visits a code more than once: on every run, and sometimes going up and coming down. A code’s level is the mean of all its settled readings over every visit ({fig:visits}), so nothing measured is thrown away. The results of each run stay beside it.',
  'inl.th.pooling.p2': 'Readings close in time are not independent. The variance of the mean of n correlated readings is σ²/n_eff, with an effective number of readings n_eff below n, and the usual sample variance comes out too small for such data.',
  'inl.th.pooling.p3': 'On the 6-bit DAC this tool was built with, the readings hardly correlate from one to the next (ρ₁ ≈ 0.02). Yet the means of blocks of 10, 30 and 100 readings scatter 1.16, 1.26 and 1.52 times more than white noise would: there is slow noise that one lag does not see. So the standard error of a visit comes from batch means, the spread of the means of blocks of about √n readings ({fig:blocks}).',
  'inl.th.pooling.p4': 'Between runs the levels moved far more than that: 5 to 150 times a visit’s standard error. So every error bar also carries a run-to-run term, measured on the codes visited two or more times: the spread of their visit means, less what their own noise explains. The 95 % intervals use Student’s t with the Welch–Satterthwaite degrees of freedom. For a step between two codes, the DNL, the runs’ changes are pooled over the steps that switch the same bits, and the interval counts every size of change that so few runs leave open. On simulated DACs like this one, these bars held the true INL 92–96 % of the time; bars without the run-to-run term held it only 12 % of the time with two runs ({fig:runTerm}).',

  'inl.th.runs.p1': 'A run is one pass of the staircase, up or down, full or partial ({fig:visits}). Runs at a different pace are kept apart as their own dwell class. Results are also worked out run by run, so you can see whether the runs agree.',
  'inl.th.runs.p2': 'Runs are combined in one of two ways. Pooled (the default) uses every visit as it is. Normalised per run first fits each run onto its own line, which takes away each run’s offset and gain drift, and then averages ({fig:normalise}).',
  'inl.th.runs.p3': 'The drift model goes one step further. It fits every visit with a level per code plus an offset o(t) and a gain g(t) that change slowly with time. Their polynomial degrees are chosen by how well the model predicts each visit when that visit is left out. The levels L are then the transfer at the middle of the measurement ({fig:drift}).',
  'inl.th.runs.p4': 'Drift is not always offset and gain. On the measured DAC, the lower half of the codes moved by about −0.85 mV against the upper half between runs: the top bit’s weight changed. Normalising per run cannot remove that; fitting the run difference with bit weights shows it ({fig:topBit}; see Bit weights).',

  'inl.th.bits.p1': 'In a binary DAC each bit adds its own weight. If the bits simply add up, every level is the sum of the weights of the bits that are on, plus a rest r(k) that the sum does not explain ({fig:weights}). Least squares over all measured codes gives the weights; their errors in LSB are w_i/Q − 2^i.',
  'inl.th.bits.p2': 'At a major carry, such as 31 → 32, every lower bit turns off and the next bit turns on. The step is then the new bit’s weight less all the lower ones, so their errors add up. That is why the largest DNL is often at mid-scale ({fig:carry}).',
  'inl.th.bits.p3': 'On the measured 6-bit DAC the largest step error is the carry 31 → 32 (DNL about −0.21 LSB), and the six weights explain the INL to within about 3 % (a rest of 1.7·10⁻³ LSB RMS against 0.058 LSB RMS of INL). A segmented DAC turns its top bits into equal segments, with one weight per segment; you type how many bits are segmented.',
};

export const nb: Record<keyof typeof en, string> = {
  'inl.th.intro': 'Hvordan INL, DNL og feilstolpene på denne siden regnes ut, og hvor metodene kommer fra. Tall i hakeparentes er kildene, listet til slutt.',
  'inl.th.contents': 'Emner',
  'inl.th.refs': 'Kilder',
  'inl.th.cl': 'pkt.',
  'inl.th.eq': 'lign.',
  'inl.th.topic.lines': 'INL og DNL, LSB og linjene',
  'inl.th.topic.pooling': 'Hvert besøk teller, og feilstolpene',
  'inl.th.topic.runs': 'Runder og drift',
  'inl.th.topic.bits': 'Bitvekter og store mente',
  'inl.th.topic.allan': 'Midlingstid og Allan-avviket',
  'inl.th.topic.adc': 'ADC-tester: histogrammer og trinn',
  'inl.th.topic.fullscale': 'Antatt fullt utslag',

  'inl.th.lines.p1': 'En DAC gjør hver kode k om til et utgangsnivå V[k]. En ADC virker motsatt vei: overgangsnivået T[k] er inngangen der utgangskoden skifter fra k − 1 til k ({fig:dacAdc}). Denne siden måler nivåene til en DAC med et multimeter; for en ADC finner den overgangsnivåene fra et histogram eller en inngang i trinn (se ADC-tester).',
  'inl.th.lines.p2': 'LSB er ett trinn i den ideelle omformeren, tatt fra en rett linje gjennom nivåene. Det finnes tre linjer: den endepunktbaserte linjen gjennom første og siste kode («endepunkt»-linjen i datablad), den uavhengig baserte linjen tilpasset med minste kvadraters metode («beste tilpasning»), og den ideelle linjen fra antall bit og fullt utslag. IEEE 1241 mener den uavhengig baserte linjen når ikke annet er sagt. TI kaller endepunktlinjen den vanlige definisjonen, fordi den kan sjekkes mer direkte. Verktøyet viser endepunktlinjen først, slik datablad gjør, og gir alltid begge i tabellen. {fig:lines} viser begge linjene på de samme nivåene.',
  'inl.th.lines.p3': 'DNL er hvor langt et trinn er fra én LSB. INL er hvor langt et nivå er fra linjen ({fig:anatomy}). Begge er i LSB. Med den endepunktbaserte linjen er INL den løpende summen av DNL.',
  'inl.th.lines.p4': 'Hver får ett tall: største |DNL| og største |INL|. Verktøyet gir også RMS-DNL og INL i % av fullt utslag. Flytt ett nivå i {fig:sum} for å se hvordan hvert av dem endrer seg.',
  'inl.th.lines.p5': 'Nullpunktsfeil er nivået ved kode 0 mot det ideelle. Forsterkningsfeil er det målte spennet mot det ideelle spennet, etter at nullpunktet er trukket fra. Begge trenger den ideelle linjen ({fig:offsetGain}), så de vises når fullt utslag er skrevet inn eller antatt. INL og DNL mot en målt linje holder nullpunkt og forsterkning utenfor.',
  'inl.th.lines.p6': 'En DNL under −1 LSB er et trinn som går feil vei: omformeren er ikke monoton ved den koden ({fig:nonMono}). TI påpeker at en DNL utover 1 LSB kan gjøre en omformer ikke-monoton. IEEE 1241 kaller en omformer der utgangen faller når inngangen stiger, «monoton, inverterende». N-siden av en differensiell DAC er en slik, så verktøyet sier det i stedet for å kalle det en feil.',
  'inl.th.lines.p7': 'IEEE 1658 er standarden for DAC-er. Den kunne ikke leses for dette verktøyet, så DAC-ordene her følger IEEE 1241 og TIs notat.',

  'inl.th.pooling.p1': 'En trapp besøker ofte en kode mer enn én gang: i hver runde, og noen ganger både på vei opp og ned. Nivået til en kode er middelet av alle de innsvingte avlesningene over alle besøk ({fig:visits}), så ingenting som er målt, kastes. Resultatene for hver runde står ved siden av.',
  'inl.th.pooling.p2': 'Avlesninger tett i tid er ikke uavhengige. Variansen til middelet av n korrelerte avlesninger er σ²/n_eff, med et effektivt antall avlesninger n_eff under n, og den vanlige utvalgsvariansen blir for liten for slike data.',
  'inl.th.pooling.p3': 'På 6-bits DAC-en dette verktøyet ble laget med, korrelerer avlesningene knapt fra den ene til den neste (ρ₁ ≈ 0,02). Likevel spriker middelet av blokker på 10, 30 og 100 avlesninger 1,16, 1,26 og 1,52 ganger mer enn hvit støy skulle gi: det finnes langsom støy som ett etterslep ikke ser. Derfor kommer standardfeilen til et besøk fra blokkmiddel, spredningen av middelet over blokker på omtrent √n avlesninger ({fig:blocks}).',
  'inl.th.pooling.p4': 'Mellom rundene flyttet nivåene seg langt mer enn det: 5 til 150 ganger standardfeilen til et besøk. Derfor bærer hver feilstolpe også et ledd fra runde til runde, målt på kodene som er besøkt to eller flere ganger: spredningen av besøksmiddelene, minus det deres egen støy forklarer. 95 %-intervallene bruker Students t med Welch–Satterthwaite-frihetsgrader. For et trinn mellom to koder, DNL-en, slås rundenes endringer sammen over trinnene som veksler de samme bitene, og intervallet regner med hver størrelse på endringen som så få runder lar stå åpen. På simulerte DAC-er som denne dekket disse stolpene den sanne INL-en 92–96 % av gangene; stolper uten leddet fra runde til runde dekket den bare 12 % av gangene med to runder ({fig:runTerm}).',

  'inl.th.runs.p1': 'En runde er én gang gjennom trappen, opp eller ned, hel eller delvis ({fig:visits}). Runder i et annet tempo holdes for seg som en egen klasse. Resultatene regnes også ut runde for runde, så du ser om rundene er enige.',
  'inl.th.runs.p2': 'Rundene slås sammen på én av to måter. Samlet (standard) bruker hvert besøk som det er. Normalisert per runde tilpasser først hver runde til sin egen linje, som fjerner rundens drift i nullpunkt og forsterkning, og tar så middelet ({fig:normalise}).',
  'inl.th.runs.p3': 'Driftmodellen går ett steg videre. Den tilpasser hvert besøk med ett nivå per kode pluss et nullpunkt o(t) og en forsterkning g(t) som endrer seg langsomt over tid. Gradene til polynomene velges etter hvor godt modellen forutsier hvert besøk når det besøket er utelatt. Nivåene L er da overføringen midt i målingen ({fig:drift}).',
  'inl.th.runs.p4': 'Drift er ikke alltid nullpunkt og forsterkning. På den målte DAC-en flyttet den nedre halvdelen av kodene seg omtrent −0,85 mV mot den øvre halvdelen mellom rundene: vekten til den øverste biten endret seg. Normalisering per runde kan ikke fjerne det; å tilpasse forskjellen mellom rundene med bitvekter viser det ({fig:topBit}; se Bitvekter).',

  'inl.th.bits.p1': 'I en binær DAC legger hver bit til sin egen vekt. Hvis bitene bare summeres, er hvert nivå summen av vektene til bitene som er på, pluss en rest r(k) som summen ikke forklarer ({fig:weights}). Minste kvadraters metode over alle målte koder gir vektene; feilene deres i LSB er w_i/Q − 2^i.',
  'inl.th.bits.p2': 'Ved en stor mente, som 31 → 32, slås alle lavere bit av og den neste biten på. Trinnet blir da vekten til den nye biten minus alle de lavere, så feilene deres legges sammen. Derfor ligger den største DNL-en ofte midt på skalaen ({fig:carry}).',
  'inl.th.bits.p3': 'På den målte 6-bits DAC-en er den største trinnfeilen menten 31 → 32 (DNL omtrent −0,21 LSB), og de seks vektene forklarer INL-en til omtrent 3 % (en rest på 1,7·10⁻³ LSB RMS mot 0,058 LSB RMS INL). En segmentert DAC gjør de øverste bitene om til like segmenter, med én vekt per segment; du skriver inn hvor mange bit som er segmentert.',
};
