# Forfatterindeks: dækningsrapport (version 3)

Dato: 2026-12-10. Gælder `src/data/curated-authors.json`, version 2 → version 3.

Undersøgelsen er et engangsstykke research. Scriptet er `scripts/author-survey.ts`, cachen ligger i `scripts/.cache/author-survey` (gitignored), og appens kode er ikke ændret.

## Metode

- **Lichess-endpoints** (offentlige, ingen token):
  - `GET /api/study/by/{bruger}`: en brugers Studies som ndjson. Samme kald som indekseringen bruger.
  - `GET /api/study/{id}.pgn?clocks=false&source=false`: en Study som PGN. Samme kald som indekseringen bruger.
- **Matchning:** Appens egen kode: `Indexer.toChapters` (parseChapters → buildTree → matchChapter). Et kapitel tæller som **tag-match**, når dets Opening-tag peger på et katalog-åbning (`matchVia === 'tags'`). ECO-kun-kapitler matches af træk og tælles separat i "alle"-kolonnerne.
- **Grænser:** Højst 150 Studies pr. bruger, som i appen (`INDEXER_MAX_STUDIES_PER_AUTHOR`). Pause på 1,5 sekund mellem kald (`INDEXER_DELAY_MS`). Ved 429 venter scriptet 65 sekunder; logfilerne viser ingen 429-svar.
- **Private Studies:** Lichess svarer 403 på Studies der ikke er offentlige. Scriptet cacher 403 og springer dem over.
- **Aktuelle:** En Study er aktuel, hvis den er opdateret inden for 24 måneder (fra 2026-12-10).
- **Kandidater:** 49 navne fra CyberShredders blogpost. Phil224 stod allerede på listen, så 48 blev analyseret. Alle 48 findes på Lichess. 41 har offentlige Studies, og 7 har kun private eller ingen Studies.

## Optagelseskrav og udvælgelse

Kravene fra opgaven:
1. Mindst 3 Studies med tag-match.
2. Mindst én hul-variant: en katalog-variant hvor indekset i dag har 0 eller 1 forfatter (tags).

Kravet om aktuelle Studies blev tilføjet som et ekstra krav: mindst én Study opdateret inden for 24 måneder.

Loftet er 30 forfattere, fordi `curatedList.test.ts` kræver det. Der er 14 pladser. Kvalificerede kandidater blev rangeret efter antal Studies med Opening-tag. Der kræves mindst 5 aktuelle Studies, så den rangering giver de 14 nedenfor. Det er et valg, ikke en objektiv grænse. Reserverne er listet nedenfor.

## Dækning før og efter

"Før" er den committede liste (16 forfattere). "Efter" er den nye liste (30 forfattere). Kolonnen "alle" tæller også træk-matches.

### Familier (featured)

| Område | Før: forfattere (tags) | Før: Studies (tags) | Før: forfattere (alle) | Efter: forfattere (tags) | Efter: Studies (tags) |
| --- | ---: | ---: | ---: | ---: | ---: |
| London System | 7 | 28 | 7 | 17 | 48 |
| Italian Game | 11 | 65 | 11 | 24 | 169 |
| Ruy Lopez | 10 | 52 | 10 | 21 | 193 |
| Queen's Gambit | 5 | 9 | 5 | 7 | 11 |
| English Opening | 10 | 70 | 10 | 24 | 181 |
| Scotch Game | 8 | 23 | 8 | 20 | 64 |
| Vienna Game | 6 | 10 | 6 | 16 | 48 |
| King's Gambit | 8 | 15 | 8 | 16 | 49 |
| Catalan Opening | 9 | 25 | 9 | 21 | 69 |
| Réti Opening | 5 | 5 | 5 | 14 | 28 |
| Bishop's Opening | 5 | 12 | 5 | 14 | 39 |
| Caro-Kann Defense | 14 | 74 | 14 | 28 | 194 |
| Sicilian Defense | 13 | 147 | 13 | 27 | 404 |
| French Defense | 11 | 78 | 11 | 25 | 223 |
| Scandinavian Defense | 6 | 20 | 6 | 15 | 66 |
| King's Indian Defense | 13 | 54 | 13 | 25 | 141 |
| Slav Defense | 10 | 34 | 10 | 20 | 96 |
| Queen's Gambit Declined | 10 | 84 | 10 | 22 | 229 |
| Nimzo-Indian Defense | 11 | 30 | 11 | 22 | 109 |
| Pirc Defense | 6 | 23 | 6 | 17 | 54 |
| Petrov's Defense | 7 | 30 | 7 | 17 | 73 |
| Dutch Defense | 8 | 36 | 8 | 15 | 72 |
| Grünfeld Defense | 10 | 15 | 10 | 21 | 61 |
| Alekhine Defense | 8 | 28 | 8 | 18 | 64 |
| Philidor Defense | 9 | 22 | 9 | 20 | 58 |

### Varianter (de fire områder)

| Område | Før: forfattere (tags) | Før: Studies (tags) | Før: forfattere (alle) | Efter: forfattere (tags) | Efter: Studies (tags) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sicilian: Najdorf | 9 | 26 | 9 | 21 | 86 |
| Sicilian: Dragon | 8 | 34 | 8 | 19 | 85 |
| Sicilian: Sveshnikov | 6 | 7 | 6 | 16 | 26 |
| Sicilian: Taimanov | 10 | 24 | 10 | 22 | 60 |
| Sicilian: Kan | 5 | 9 | 5 | 14 | 36 |
| Sicilian: Alapin | 11 | 32 | 11 | 21 | 57 |
| Sicilian: Rossolimo | 8 | 13 | 8 | 16 | 32 |
| Sicilian: Lukket siciliansk | 8 | 29 | 8 | 18 | 68 |
| Italiensk: Evans Gambit | 5 | 16 | 5 | 9 | 36 |
| Italiensk: Giuoco Pianissimo | 6 | 20 | 6 | 16 | 61 |
| Italiensk: To springere | 8 | 22 | 8 | 18 | 47 |
| Italiensk: Giuoco Piano | 4 | 18 | 4 | 12 | 53 |
| Spansk: Berlin | 8 | 21 | 8 | 16 | 73 |
| Spansk: Marshall | 4 | 6 | 4 | 10 | 21 |
| Spansk: Lukket | 6 | 21 | 6 | 15 | 80 |
| Spansk: Udveksling | 7 | 12 | 7 | 14 | 33 |
| London: Klassisk London | 7 | 28 | 7 | 17 | 48 |
| London: Accelerated London | 9 | 58 | 9 | 19 | 91 |
| London: Jobava London | 8 | 33 | 8 | 18 | 55 |
| London: Anti-London (sort) ⚠ | 0 | 0 | 0 | 0 | 0 |

**Varianter med 0 eller 1 forfatter før:** Kun **London: Anti-London (sort)**, med 0. Kataloget har ingen variant med det navn, så den kan ikke dækkes af en Study med Opening-tag.

De andre navngivne varianter havde før 4–11 forfattere.

## Optagne kandidater (14)

| Bruger | Studies med Opening-tag | Aktuelle (24 mdr.) | Eksempler på hul-varianter der dækkes |
| --- | ---: | ---: | --- |
| jomega | 142 | 150 | Vienna Max Lange Defense, French St. George Defense, Sicilian Four Knights |
| TheLastStyleBender | 59 | 41 | Owen Defense Matovinsky Gambit, Scotch Haxo Gambit, Modern Bishop Attack |
| eltenedor | 103 | 29 | London Poisoned Pawn, Bird Lasker Variation, Blumenfeld Countergambit Accepted |
| Craze | 104 | 19 | Barry Attack, Anderssen's Opening, Clemenz Opening |
| CheckRaiseMate | 86 | 17 | Tarrasch Schara Gambit, QGD Tarrasch Defense, Accelerated Meran |
| pd159 | 74 | 13 | Sicilian Morphy Gambit, Zukertort Old Indian Attack, Four Knights Scotch Variation |
| RebeccaHarris | 48 | 15 | Four Knights Naroditsky Variation, Zukertort Reversed Grünfeld, Vienna Mieses Variation |
| NoseKnowsAll | 34 | 26 | Caro-Kann Gurgenidze System, Tarrasch Rubinstein System, Rat Defense English Rat |
| Timur_Guriev_chess | 20 | 32 | English Anglo-Scandinavian Defense, Ponziani Caro Gambit, Sicilian Hyperaccelerated Pterodactyl |
| CkickyCheck | 18 | 23 | Center Game Normal Variation, Blumenfeld Countergambit Spielmann Variation |
| JThybo | 18 | 16 | Bishop's Paulsen Defense, Petrov's Paulsen Attack, Czech Defense |
| TonyRo | 24 | 7 | Zukertort Reversed Grünfeld, Grob Gambit, Zukertort Kingside Fianchetto |
| Molt7n | 23 | 9 | Sicilian Lasker-Dunne Attack, Sicilian Kronberger Variation, Scotch Benima Defense |
| LittleSoapBubble | 16 | 16 | King's Indian Attack with e6, Réti Reversed Blumenfeld Gambit |

Begrundelserne i `curated-authors.json` angiver antal Studies med Opening-tag og eksempler på åbninger. Alle topics er featured-familier, og de er de første 10 familier hver bruger dækker.

## Afviste kandidater

- **For få aktuelle Studies:** JoshSG (89 tag-Studies, nyeste 2024-11-30), GrittyWillis (29, nyeste 2024-11-30) og Plavit (4, nyeste 2024-11-14).
- **Ingen hul-variant:** ZantaWB (5 tag-Studies, men kun varianter med 2 eller flere forfattere).
- **Under 3 Studies med Opening-tag:** GingerGM (1), CoachDog (1), Remilia-Suika (1), Derrick1Rose (1), Poubelle (1), Northern05 (1), Aurghnost (2), Aric (2).
- **Ingen eksporterbare Studies (private eller tomme):** Gordima, JJPL03, BrandonKlarke, delta_horsey, MonkeyKing, Rjw69, ProjectNaoki.
- **Kvalificerede, men over loftet:** Reserver i prioriteret rækkefølge. Guy99 (12 tag-Studies, 11 aktuelle), Zig_Zag_Zug_Zwang (9, 15), Vlad_G92 (7, 5), LukicaBrk (6, 7), Best8meme (6, 12), febloh (6, 7), turbojerboa (4, 5). Ekskluderet for lav aktualitet: PArnaudov (54 tag-Studies, men kun 4 aktuelle), abotofabot (18, 3), Hierophantc4 (17, 3), LucienJaccon (19, 1), professormonte (15, 1), TheForkPower (13, 1), mysterie (3, 4), The_Inverse_Tangent (3, 2).
- **Allerede på listen:** Phil224.

## Huller der stadig er tilbage

1. **Anti-London for sort:** Ingen katalogvariant. Det kræver et andet datasæt, ikke flere forfattere.
2. **Queen's Gambit:** 7 forfattere, men kun 11 Studies med Opening-tag. Mange forfattere har Studies men få tags på dette område.
3. **Spansk Marshall og Italiensk Evans Gambit:** Henholdsvis 21 og 36 Studies efter. Begge har kun 10 og 9 forfattere.

Desuden findes der mange obskure katalog-varianter med 1 eller 0 forfattere (fx Sicilian Four Knights, Bird Sturm Gambit). De er ikke navngivet i rapporten, men kan ses i `scripts/.cache/author-survey/candidates.json`.

## Kilder

Kandidatnavnene stammer fra CyberShredders offentlige blogpost "Cool Lichess Studies List" på Lichess, og den er brugt til at finde forfattere. Intet indhold fra posten er kopieret.
