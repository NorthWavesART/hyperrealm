window.HR_DATA = window.HR_DATA || {};
/* HR_DATA.talk — samtal för spelarens egen sida: besättningen på fraktaren Lyssnaren (guiderna)
 * samt människor, robotar och AI:er i hamnar och på stationer. Allt är originalfigurer (påhitt);
 * den fysik och radioastronomi som nämns är riktig.
 *
 * SCHEMA (delas med data/talk-aliens.js):
 *  tree = { id, title, speakerKind (id ur HR_DATA.beings.kinds), speakerName, start:'nodeId',
 *           nodes: { nodeId: { text, speaker? (annat namn), mood?:'neutral'|'happy'|'worried'|'angry'|'curious'|'sad',
 *                              options?: [ { text, next:'nodeId'|null (null = slut), if?:'cond', effects?:[effect] } ],
 *                              next?:'nodeId'|null   (utan options: "Fortsätt" till next),  effects?:[effect] } } }
 *  cond:   'flag:<namn>' '!flag:<namn>' 'rep:<fraktion>:>=40' 'has:<resurs>:10' 'built:<ritnings-id>'
 *          'disc:<upptäckts-id-prefix>' 'contact:<art-id>' 'mode:walk'
 *  effect: 'flag:<namn>' 'rep:<fraktion>:+5' 'give:<resurs>:20' 'take:<resurs>:10' 'blueprint:<id>'
 *          'say:<ADA-rad>' 'quest:<id>' 'event:<bus-händelse>' 'open:<panel-id>' 'place:<plats-id>' 'tour:<steg-id>'
 *  Fraktioner: crew humans machines traders scientists greys mantis nordics reptilians
 *  Resurser här (ur HR_DATA.tech): iron-nickel, copper, credits.  Ritningar: spanardronare, gruvdronare, mikrosvarm.
 *  Paneler: build tuner time hyper log
 *
 *  crew[]      {id, name, role, kind, bio, voiceNote, station, look:{outfitColor, accent, hair, heightM}, tree}
 *  trees[]     se ovan (träd-id: <crew>-main, tour-1…tour-8, port-*, bot-*, ai-*)
 *  barks       { '<kind id>': [repliker när spelaren går förbi] }
 *  crewBarks   { '<crew id>': { idle, onDiscover, onContact, onDanger, onBuild, onLanding, onTimejump } }
 *  mail[]      {id, from, subject, text, if?}
 *  tourSteps[] {id, title, hint, place:'ship'|'eva'|'landing', interactId, tree}
 */
window.HR_DATA.talk = {
  crew: [
  { id: 'tove', name: 'Tove Bergfalk', role: 'Maskinchef', kind: 'human-spacer', station: 'workshop', tree: 'tove-main',
    bio: 'Tjugotvå år på fraktare och har lagat reaktorer med allt från svetslåga till hårspänne. Hon byggde Nit av en underhållsdrönare och låtsas att hon inte är stolt över det.',
    voiceNote: 'Torr, låg röst. Korta meningar, underdriven humor, säger aldrig mer än hon måste.',
    look: { outfitColor: '#c2571a', accent: '#f2c14e', hair: 'kort grått, pannlampa uppskjuten', heightM: 1.72 } },
  { id: 'idris', name: 'Idris Sandvall', role: 'Xenolingvist', kind: 'cyborg', station: 'cockpit', tree: 'idris-main',
    bio: 'Språkforskare med hörselimplantat som är kopplade rakt in i mottagaren, så att han hör bruset som andra hör regn. Han har väntat hela livet på ett svar och tänker inte slarva bort det.',
    voiceNote: 'Varm och långsam. Väger orden, säger gärna "lyssna" och blir tyst mitt i meningar.',
    look: { outfitColor: '#2f4a6b', accent: '#7fe0d0', hair: 'mörkt, bakåtstruket, silverkontakt vid tinningen', heightM: 1.84 } },
  { id: 'nit', name: 'Nit', role: 'Följerobot', kind: 'robot-companion', station: 'airlock', tree: 'nit-main',
    bio: 'Liten robot på tre hjul och en hoppfjäder, byggd av Tove med styrkortet från en kaffemaskin. Tar allt bokstavligt, frågar om allt och följer kaptenen överallt.',
    voiceNote: 'Ljus, snabb, ivrig. Räknar upp saker i punkter och rättar sig själv mitt i meningen.',
    look: { outfitColor: '#e8e4d8', accent: '#ff7a2f', hair: 'ingen – en antenn med gul kula', heightM: 0.82 } },
  { id: 'ada', name: 'ADA', role: 'Skeppsdator', kind: 'ship-ai', station: 'holotable', tree: 'ada-main',
    bio: 'Skeppets dator, som numera också visar sig som hologram över holobordet. Hon sköter navigationen, loggboken och Toves blodtryck.',
    voiceNote: 'Lugn, exakt, saklig. Ger alltid siffran först och tröstar efteråt, om det behövs.',
    look: { outfitColor: '#39c6ff', accent: '#b8f0ff', hair: 'ljuslinjer som rör sig som långsamt vatten', heightM: 1.70 } }
  ],

  trees: [
  /* ================= BESÄTTNINGEN ================= */
  { id: 'tove-main', title: 'Tove i verkstaden', speakerKind: 'human-spacer', speakerName: 'Tove Bergfalk', start: 'start', nodes: {
    start: { text: 'Kapten. Rör ingenting som lyser rött, så kommer vi överens.', effects: ['flag:met-tove'], options: [
      { text: 'Vem är du egentligen?', next: 'who' },
      { text: 'Hur bygger jag något?', next: 'build' },
      { text: 'Vad är det för resurser vi har?', next: 'res' },
      { text: 'Drönaren flyger!', if: 'built:spanardronare', next: 'drone' },
      { text: 'Var kommer Nit ifrån?', if: 'flag:met-nit', next: 'nit' },
      { text: 'Jag låter dig jobba.', next: null } ] },
    who: { text: 'Tove Bergfalk, maskinchef. Tjugotvå år på fraktare. Den här reaktorn har jag lagat med allt från svetslåga till hårspänne.', next: 'who2' },
    who2: { text: 'ADA tycker att jag kör motorn för hårt. Jag tycker att ADA räknar för försiktigt. Vi har rätt båda två. Det är därför skeppet håller.', mood: 'happy', next: 'start' },
    build: { text: 'Tre saker behövs: ritning, material och en ledig bänk. Ritningen säger vad det kostar. Bänken gör jobbet. Jag står bredvid och ser sträng ut.', next: 'build2' },
    build2: { text: 'Börja med en spanardrönare. Den är billig, den letar malm åt dig, och går den sönder gråter ingen. Utom Nit.', options: [
      { text: 'Öppna byggbänken.', effects: ['open:build', 'quest:first-drone', 'flag:build-intro'], next: null },
      { text: 'Vad bygger man sedan?', next: 'later' },
      { text: 'Senare.', next: 'start' } ] },
    later: { text: 'Bygg fabrikatorn tidigt, den låser upp de större byggena. Sedan gruvdrönare, svärmar, robotar och till sist skepp. Varje ritning du hittar eller får hamnar på bänken.', next: 'start' },
    res: { text: 'Järn-nickel, kisel och is bryter du med gruvlasern på asteroider och månar. Koppar och ovanligare metaller köper du i hamn. Krediter får du när du säljer, och forskare betalar för ny data.', next: 'res2' },
    res2: { text: 'En tumregel: sälj aldrig all malm. Ett skepp utan reservdelar är en dyr kista.', next: 'start' },
    drone: { text: 'Jag såg. Den drar lite åt babord, men det gör jag också efter tre koppar kaffe. Bra byggt, kapten.', mood: 'happy', options: [
      { text: 'Tack, Tove.', if: '!flag:tove-praised', effects: ['flag:tove-praised', 'rep:crew:+5'], next: 'start' },
      { text: 'Vad bygger jag härnäst?', next: 'later' } ] },
    nit: { text: 'En underhållsdrönare som skulle skrotas och styrkortet från vår gamla kaffemaskin. Därför är den nyfiken på allt och blir orolig när något kokar.', next: 'nit2' },
    nit2: { text: 'Säg inte till den att jag sa det, men det är det bästa jag har byggt.', mood: 'happy', next: 'start' } } },

  { id: 'idris-main', title: 'Idris vid mottagaren', speakerKind: 'cyborg', speakerName: 'Idris Sandvall', start: 'start', nodes: {
    start: { text: 'Lyssna… nej, det var bara vår egen kylpump. Förlåt, kapten. Vad kan jag göra för dig?', effects: ['flag:met-idris'], options: [
      { text: 'Vem är du?', next: 'who' },
      { text: 'Hur vet man att en signal är ett meddelande?', next: 'msg' },
      { text: 'Hur fungerar avkodaren?', next: 'dec' },
      { text: 'Hur vinner jag en arts förtroende?', next: 'rep' },
      { text: 'Borde vi svara dem som sänder?', next: 'meti' },
      { text: 'Vi har fått kontakt!', if: 'disc:civ', next: 'after' },
      { text: 'Fortsätt lyssna.', next: null } ] },
    who: { text: 'Idris Sandvall, xenolingvist. Det betyder att jag är expert på språk som ingen ännu har hört. Ett ganska ensamt yrke, fram till nu.', next: 'who2' },
    who2: { text: 'Implantaten vid tinningen är kopplade till mottagaren. Jag hör bruset som du hör regn. Tove säger att jag pratar med statiken. Hon har inte helt fel.', mood: 'happy', next: 'start' },
    msg: { text: 'Naturen sänder brett och stökigt. En ton som är smalare än några hundra hertz har ingen känd naturlig källa. Det är första tecknet: någon har byggt en sändare.', next: 'msg2' },
    msg2: { text: 'Andra tecknet är matematik. Pulser som räknar 2, 3, 5, 7, 11… Ingen känd naturlig process sänder primtal på rad. Den som gör det säger: jag kan räkna, kan du?', mood: 'curious', next: 'msg3' },
    msg3: { text: 'Tredje tecknet är en bild. År 1974 sände Arecibo 1679 bitar. 1679 är 23 gånger 73, två primtal, så bitarna kan bara läggas i ett enda rutnät. Då träder bilden fram.', options: [
      { text: 'Varför just två primtal?', next: 'semi' },
      { text: 'Jag förstår.', next: 'start' } ] },
    semi: { text: 'Ett tal som 1680 kan delas på dussintals sätt, och mottagaren får gissa. Ett semiprimtal ger bara två rutnät: stående eller liggande. Det ena blir brus, det andra en bild.', next: 'start' },
    dec: { text: 'När du har låst en signal i mottagaren öppnas avkodaren. Först räknar du pulserna, sedan letar du efter rutnätet. Jag hjälper till, men ögat som ser mönstret är ditt.', options: [
      { text: 'Öppna mottagaren.', effects: ['open:tuner'], next: null },
      { text: 'Tillbaka.', next: 'start' } ] },
    rep: { text: 'Varje folk minns hur du uppträder. Svara ärligt och i deras takt, så växer förtroendet. Högt förtroende öppnar handel, ritningar och hamnar. Hot och lögner minns de längre.', next: 'rep2' },
    rep2: { text: 'Och tänk på att de inte är lika. Några vill ha tålamod, några vill ha siffror, och åtminstone en vill att du håller tyst. Läs av dem innan du svarar.', next: 'start' },
    meti: { text: 'Det där grälar riktiga forskare om. Att lyssna är ofarligt. Att sända avslöjar var vi bor, för alla som hör. Jag tycker att man ska veta vem man talar med innan man ropar.', mood: 'worried', next: 'start' },
    after: { text: 'Jag vet. Jag har inte sovit sedan dess. Hela livet har jag övat på en mening, och när det väl hände sa jag bara "oj".', mood: 'happy', options: [
      { text: '"Oj" var rätt ord.', if: '!flag:idris-oj', effects: ['flag:idris-oj', 'rep:crew:+5'], next: 'start' },
      { text: 'Vad gör vi nu?', next: 'rep' } ] } } },

  { id: 'nit-main', title: 'Nit, följeroboten', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'start', nodes: {
    start: { text: 'Kapten! Jag heter Nit. Som i nit och bult. Inte som i nitlott, säger Tove. Vad vill du veta?', mood: 'happy', effects: ['flag:met-nit'], options: [
      { text: 'Hur tar jag mig runt till fots?', next: 'walk' },
      { text: 'Hur använder jag saker?', next: 'use' },
      { text: 'Hur kommer jag ut på skrovet?', next: 'lock' },
      { text: 'Vilka verktyg har jag?', next: 'tools' },
      { text: 'Visa mig runt på skeppet.', if: '!flag:tour-done', effects: ['quest:ship-tour'], next: 'tour' },
      { text: 'Vad tycker du om de andra?', if: 'flag:tour-done', next: 'others' },
      { text: 'Tack, Nit.', next: null } ] },
    walk: { text: 'Punkt ett: vänster spak eller WASD flyttar fötterna. Punkt två: dra över skärmen för att vrida huvudet. Jag har inget huvud, så jag vrider hela mig.', next: 'walk2' },
    walk2: { text: 'Punkt tre: BOOST eller Shift springer. Punkt fyra: BROMS eller mellanslag hoppar. Jag hoppar 31 centimeter. Du hoppar högre. Det är orättvist men sant.', next: 'start' },
    use: { text: 'Titta på en sak på nära håll. Då dyker en knapp upp med vad som händer, till exempel "Öppna luckan". Tryck på den eller på E. Saker som inte går att använda säger ingenting.', next: 'start' },
    lock: { text: 'Slussen har två dörrar och bara en får vara öppen åt gången. Annars åker luften ut. Och du. Och jag. Inre dörren först, vänta på pumpen, sedan den yttre.', mood: 'worried', next: 'lock2' },
    lock2: { text: 'Utanpå håller magnetstövlarna dig mot skrovet. Det är tyst där ute, för ljud behöver luft. Du hör bara din egen dräkt. Och mig, över radion. Jag pratar gärna.', next: 'start' },
    tools: { text: 'Gruvlasern bränner loss malm. Handskannern visar vad som finns i marken. Plasmaklingan skär genom plåt och är inte en leksak. Tove har sagt det fyra gånger. Till mig.', next: 'start' },
    tour: { text: 'Ja! Jag har övat. Åtta stopp, noll olyckor planerade. Börja med att resa dig ur pilotstolen, så möter jag dig där.', mood: 'happy', next: null },
    others: { text: 'Tove byggde mig, så hon är min tillverkare. Idris lär mig liknelser. ADA rättar mina liknelser. Du är kapten. Det är en bra besättning. Jag har räknat: fyra av fyra.', mood: 'happy', next: 'start' } } },

  { id: 'ada-main', title: 'ADA vid holobordet', speakerKind: 'ship-ai', speakerName: 'ADA', start: 'start', nodes: {
    start: { text: 'Jag finns i hela skeppet, kapten, men här vid holobordet har jag ett ansikte. Vad vill du gå igenom?', effects: ['flag:met-ada'], options: [
      { text: 'Radiomottagaren.', next: 'tuner' },
      { text: 'Tidspanelen.', next: 'time' },
      { text: 'Hyperrealm.', next: 'hyper' },
      { text: 'Loggboken.', next: 'log' },
      { text: 'Hur landar vi?', next: 'land' },
      { text: 'Hur dockar vi med en station?', next: 'dock' },
      { text: 'Hur har du det med Tove?', if: 'flag:met-tove', next: 'tove' },
      { text: 'Det räcker för nu.', next: null } ] },
    tuner: { text: 'Mottagaren ställer du in på en frekvens. Varje ämne i rymden sänder på sina egna: neutralt väte på 1420,406 MHz, den berömda 21-centimeterslinjen. Börja där.', next: 'tuner2' },
    tuner2: { text: 'Breda pucklar i spektrumet är natur: gas, pulsarer, galaxer. En spik smalare än några hertz är byggd av någon. Rikta nosen mot källan så blir signalen starkare.', options: [
      { text: 'Öppna mottagaren.', effects: ['open:tuner'], next: null },
      { text: 'Tillbaka.', next: 'start' } ] },
    time: { text: 'Tidspanelen flyttar oss längs universums historia, från Big Bang till den sista mörka epoken. Epokerna och årtalen är riktig kosmologi. Själva hoppet är påhitt.', next: 'time2' },
    time2: { text: 'Kom ihåg att himlen ändras med tiden. Stjärnor tänds och slocknar, och rymdens expansion tänjer ut gammalt ljus mot lägre frekvenser. En källa som finns nu fanns kanske inte då.', options: [
      { text: 'Öppna tidspanelen.', effects: ['open:time'], next: null },
      { text: 'Tillbaka.', next: 'start' } ] },
    hyper: { text: 'Hyperrealm är ett lager under den vanliga rymden där avstånd betyder mindre. Det är helt och hållet påhitt, och jag säger det hellre en gång för mycket.', next: 'hyper2' },
    hyper2: { text: 'Där nere syns sådant som döljer sig i vanligt ljus. Stanna inte för länge: skrovet tål det, men mina sensorer börjar gissa, och jag tycker inte om att gissa.', options: [
      { text: 'Öppna hyperpanelen.', effects: ['open:hyper'], next: null },
      { text: 'Tillbaka.', next: 'start' } ] },
    log: { text: 'Allt du upptäcker hamnar i loggboken, märkt som verkligt, teori eller påhitt. Jag blandar aldrig ihop dem. Loggen visar också vad du har kvar att hitta.', options: [
      { text: 'Öppna loggboken.', effects: ['open:log'], next: null },
      { text: 'Tillbaka.', next: 'start' } ] },
    land: { text: 'Flyg nära en värld med fast yta, så dyker knappen "Landa" upp. Jag sköter inbromsningen. Finns det luft blir skölden het, för luften framför oss pressas ihop snabbare än den hinner undan.', next: 'land2' },
    land2: { text: 'Gasjättar har ingen yta att stå på, och stjärnor landar man inte på. När vi står stilla reser du dig ur stolen och går ut genom slussen.', next: 'start' },
    dock: { text: 'Dockning handlar om att ha samma fart och riktning som stationen. Kom nära, sakta in, tryck på "Docka", så matchar jag resten och kopplar slussen mot deras.', next: 'dock2' },
    dock2: { text: 'I hamn behövs landningstillstånd. Hamnmästaren säljer det, och vaktrobotarna kontrollerar det. De har inget sinne för humor. Jag har prövat.', next: 'start' },
    tove: { text: 'Hon kör reaktorn på 104 procent och kallar det marginal. Jag har slutat protestera och börjat föra statistik. Hittills har hon haft rätt 212 gånger av 212.', mood: 'happy', next: 'start' } } },

  { id: 'crew-fika', title: 'Fika i hytten', speakerKind: 'human-spacer', speakerName: 'Tove Bergfalk', start: 'a', nodes: {
    a: { text: 'Kaffet är svart och starkt. Den som vill ha något annat får bygga en egen maskin.', next: 'b' },
    b: { speaker: 'Nit', text: 'Jag var en egen maskin. Sedan byggde du om mig.', mood: 'curious', next: 'c' },
    c: { speaker: 'Idris Sandvall', text: 'Lyssna på det där. Nit har just lärt sig ironi.', mood: 'happy', next: 'd' },
    d: { speaker: 'ADA', text: 'Rättelse: Nit konstaterade ett faktum. Ironin uppstod hos er. Den är ändå trevlig.', options: [
      { text: 'Varför blev ni lyssnare?', next: 'e' },
      { text: 'Skål för en bra besättning.', if: '!flag:fika-toast', effects: ['flag:fika-toast', 'rep:crew:+3'], next: null },
      { text: 'Jag går tillbaka till jobbet.', next: null } ] },
    e: { speaker: 'Idris Sandvall', text: 'För att frågan är för stor för att låta bli. Antingen är vi ensamma, eller så är vi det inte. Båda svaren är hisnande.', next: 'f' },
    f: { text: 'Och för att frakttaxorna var usla.', next: null } } },

  { id: 'nit-eva', title: 'Nit på skrovet', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
    a: { text: 'Vi är ute! Stövlarna håller. Titta inte rakt mot solen, visiret dämpar men jag litar inte på visir.', mood: 'happy', options: [
      { text: 'Varför svävar allt här ute?', next: 'fall' },
      { text: 'Är det kallt?', next: 'temp' },
      { text: 'Vad kan jag göra på skrovet?', next: 'do' },
      { text: 'Vi går in igen.', next: null } ] },
    fall: { text: 'Det finns tyngdkraft här också. Men i omloppsbana faller skeppet och vi runt världen hela tiden, lika fort. Den som faller tillsammans med sitt golv känner ingen tyngd.', next: 'a' },
    temp: { text: 'Både och. I solljus blir skrovet över hundra grader, i skugga långt under minus hundra. Rymden har nästan ingen luft som jämnar ut det. Din dräkt gör jobbet.', next: 'a' },
    do: { text: 'Punkt ett: inspektera antennen, den är vårt öra. Punkt två: laga plåtar som Tove har markerat. Punkt tre: titta på utsikten. Punkt tre är min favorit.', next: 'a' } } },

  { id: 'ada-contact', title: 'ADA inför ett svar', speakerKind: 'ship-ai', speakerName: 'ADA', start: 'a', nodes: {
    a: { text: 'Kapten, innan du svarar: radiovågor går med ljusets fart, inte fortare. En signal från hundra ljusårs håll sändes för hundra år sedan. Vi hör alltid det förflutna.', options: [
      { text: 'Så hur kan vi samtala alls?', next: 'b' },
      { text: 'Hur vet jag vilka som är farliga?', next: 'c' },
      { text: 'Uppfattat.', effects: ['flag:contact-briefed'], next: null } ] },
    b: { text: 'På riktigt skulle ett svar ta lika lång tid tillbaka. Det är därför vi har hyperrealm, och därför hyperrealm är påhitt. Fysiken sätter gränsen, sagan flyttar den.', next: 'a' },
    c: { text: 'Se på hur de sänder. Den som delar med sig av matematik vill bli förstådd. Den som bara lägger ut ett lockbete och tiger vill veta var du bor. Fråga Idris vid tvekan.', mood: 'worried', next: 'a' } } },

  /* ================= RUNDTUREN (Nit) ================= */
  { id: 'tour-1', title: 'Rundtur 1: Res dig', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
    a: { text: 'Välkommen upp ur stolen, kapten! Nu styr du fötter i stället för skepp. Vänster spak går, dra över skärmen för att se dig om.', mood: 'happy', next: 'b' },
    b: { text: 'Skeppet står parkerat medan du går. Det driver ingenstans. Jag har frågat ADA tre gånger.', options: [
      { text: 'Visa mig cockpit.', effects: ['tour:stand-up', 'quest:ship-tour'], next: null } ] } } },
  { id: 'tour-2', title: 'Rundtur 2: Cockpit', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
    a: { text: 'Det här är cockpit. Pilotstolen i mitten är din. Sätter du dig i den flyger du igen. Fönstret är riktigt glas, fyra lager. Jag har räknat.', next: 'b' },
    b: { text: 'Till höger sitter Idris med mottagaren. Stör honom inte när han blundar, då lyssnar han. Stör honom gärna annars, han tycker om frågor.', options: [
      { text: 'Vidare ut i korridoren.', effects: ['tour:cockpit'], next: null } ] } } },
  { id: 'tour-3', title: 'Rundtur 3: Korridoren', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
    a: { text: 'Korridoren är skeppets ryggrad. Ljuslisterna i golvet visar vägen: blått mot fören, orange mot aktern. Här kan du pröva att springa. Håll in BOOST.', next: 'b' },
    b: { text: 'Och hoppa, med BROMS-knappen. Taket är 2,8 meter. Du når det inte. Jag har heller aldrig gjort det.', options: [
      { text: 'Var är holobordet?', effects: ['tour:corridor'], next: null } ] } } },
  { id: 'tour-4', title: 'Rundtur 4: Holobordet', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
    a: { text: 'Holobordet! Här visar ADA kartan över allt vi har hittat, och här har hon ett ansikte. Gå fram och tryck på "Använd" så vaknar bordet.', next: 'b' },
    b: { speaker: 'ADA', text: 'Jag är vaken hela tiden, Nit. Men välkommen, kapten. Härifrån når du karta, loggbok och tidspanel utan att sätta dig i stolen.', options: [
      { text: 'Nästa stopp: verkstaden.', effects: ['tour:holotable'], next: null } ] } } },
  { id: 'tour-5', title: 'Rundtur 5: Verkstaden', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
    a: { text: 'Verkstaden. Här föddes jag. Eller sattes ihop. Tove säger att det är samma sak om man gör det ordentligt.', mood: 'happy', next: 'b' },
    b: { speaker: 'Tove Bergfalk', text: 'Bänken där är din, kapten. Välj en ritning, lägg i material, tryck på "Bygg". Ta spanardrönaren först. Jag har lagt fram det som behövs.', options: [
      { text: 'Öppna byggbänken.', effects: ['open:build', 'give:copper:5', 'give:iron-nickel:10', 'quest:first-drone', 'flag:build-intro', 'tour:workshop'], next: null },
      { text: 'Jag bygger sedan. Vidare.', effects: ['tour:workshop'], next: null } ] } } },
  { id: 'tour-6', title: 'Rundtur 6: Hytten', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
    a: { text: 'Din hytt. Kojen sparar spelet när du vilar. Människor behöver sova en tredjedel av dygnet. Jag tycker att det är slöseri, men ADA säger att det inte är förhandlingsbart.', next: 'b' },
    b: { text: 'Skärmen vid kojen är din post. Det kommer brev hemifrån, från forskare och från någon som heter Alvar och verkar tycka illa om dig. Läs dem ändå.', options: [
      { text: 'Och slussen?', effects: ['tour:quarters'], next: null } ] } } },
  { id: 'tour-7', title: 'Rundtur 7: Luftslussen', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
    a: { text: 'Luftslussen. Viktigast på hela turen, så jag säger det långsamt: inre dörren, vänta, yttre dörren. Aldrig båda. Dräkten tar du på dig automatiskt.', mood: 'worried', next: 'b' },
    b: { text: 'Där ute går du på skrovet med magnetstövlar. Hoppar du för hårt driver du iväg, och då får ADA hämta dig med skeppet. Det tycker ingen är roligt.', options: [
      { text: 'Jag är försiktig. Öppna.', effects: ['tour:airlock'], next: null } ] } } },
  { id: 'tour-8', title: 'Rundtur 8: Landa', speakerKind: 'robot-companion', speakerName: 'Nit', start: 'a', nodes: {
    a: { text: 'Sista stoppet är stolen igen. Sätt dig, flyg nära en värld med fast mark och tryck på "Landa". Sedan går vi ut och står på en annan himlakropp. På riktigt!', mood: 'happy', next: 'b' },
    b: { text: 'Rundturen är klar. Åtta stopp, noll olyckor. Jag följer med dig överallt nu. Det var inte en fråga.', options: [
      { text: 'Bra jobbat, Nit.', effects: ['tour:landing', 'flag:tour-done', 'rep:crew:+5', 'say:Rundturen är klar. Sätt dig i pilotstolen när du vill flyga igen.'], next: null } ] } } },

  /* ================= HAMN OCH STATION: MÄNNISKOR ================= */
  { id: 'port-harbour', title: 'Hamnmästaren', speakerKind: 'human-colonist', speakerName: 'Bror Kvist', start: 'a', nodes: {
    a: { text: 'Port Asfalts hamnkontor. Bror Kvist. Står ni på min asfalt ska ni ha tillstånd, och tillstånd kostar tjugo krediter. Så har det varit sedan före min tid.', options: [
      { text: 'Här är tjugo krediter.', if: 'has:credits:20', effects: ['take:credits:20', 'flag:permit-landing', 'rep:humans:+2'], next: 'ok' },
      { text: 'Jag har inga krediter.', if: '!flag:permit-landing', next: 'debt' },
      { text: 'Vad får jag för pengarna?', next: 'what' },
      { text: 'Lastrobotarna verkar missnöjda.', if: 'flag:worker-heard', next: 'bots' },
      { text: 'Jag har redan tillstånd.', if: 'flag:permit-landing', next: 'ok' },
      { text: 'Adjö.', next: null } ] },
    ok: { text: 'Stämplat och klart. Visa det för vakten vid grinden. Och parkera innanför de gula linjerna, de är inte dekoration.', next: null },
    what: { text: 'Plats på plattan, bränsle till självkostnad och rätten att gå omkring i hamnen utan att en vaktrobot följer efter er. Det sista är värt pengarna ensamt.', next: 'a' },
    debt: { text: 'Lyssnare, va? Ni har aldrig pengar. Jag skriver upp det. En gång. Betala när ni har sålt något.', effects: ['flag:permit-landing', 'flag:harbour-debt'], next: 'ok' },
    bots: { text: 'Sjuan igen? Hm. Den lastar bättre än tre man… Jag kan inte ändra hyresavtalen. Men minnet behöver ju inte raderas, det är bara gammal vana.', mood: 'worried', options: [
      { text: 'Sluta radera, så lastar de bättre.', effects: ['flag:worker-solved', 'rep:machines:+8', 'rep:humans:+2'], next: 'bots2' },
      { text: 'Glöm det, det är er sak.', next: 'a' } ] },
    bots2: { text: 'Bättre lastat, säger ni. Det språket förstår jag. Jag skriver en ny rutin i kväll. Hälsa Sjuan det.', next: null } } },

  { id: 'port-trader', title: 'Delhandlaren', speakerKind: 'human-trader', speakerName: 'Yrsa Kopparhand', start: 'a', nodes: {
    a: { text: 'Kopparhands delar! Allt är begagnat, det mesta fungerar och ingenting är stulet av mig personligen. Säljer du eller köper du?', mood: 'happy', options: [
      { text: 'Sälj 10 järn-nickel för 30 krediter.', if: 'has:iron-nickel:10', effects: ['take:iron-nickel:10', 'give:credits:30', 'rep:traders:+1'], next: 'sold' },
      { text: 'Köp 5 koppar för 25 krediter.', if: 'has:credits:25', effects: ['take:credits:25', 'give:copper:5', 'rep:traders:+1'], next: 'bought' },
      { text: 'Har du något ovanligt?', next: 'odd' },
      { text: 'Jag tittar bara.', next: null } ] },
    sold: { text: 'Fin malm. Nästan för fin. Jag frågar inte vilken måne den kommer från, och du frågar inte vad jag säljer den för.', next: 'a' },
    bought: { text: 'Fem enheter, nästan ren. Kvittot gäller som garanti så länge du inte tappar det, vilket alla gör.', next: 'a' },
    odd: { text: 'Stamkunder får se bakre hyllan. Handla lite först, så pratar vi.', options: [
      { text: 'Jag är stamkund nu.', if: 'rep:traders:>=10', next: 'odd2' },
      { text: 'Rimligt.', next: 'a' } ] },
    odd2: { text: 'En ritning till en gruvdrönare, ur ett dödsbo. Den förre ägaren behöver den inte. Fyrtio krediter, och jag har aldrig sett dig.', options: [
      { text: 'Köp ritningen för 40 krediter.', if: 'has:credits:40', effects: ['take:credits:40', 'blueprint:gruvdronare', 'flag:bought-hauler'], next: 'bought2' },
      { text: 'För dyrt.', next: 'a' } ] },
    bought2: { text: 'Klokt köp. Hälsa din maskinchef att jag inte lämnar några garantier på döda mäns ritningar.', next: null } } },

  { id: 'port-teahouse', title: 'Tehuset Tysta Bandet', speakerKind: 'human-colonist', speakerName: 'Vendela', start: 'a', nodes: {
    a: { text: 'Välkommen till Tysta Bandet. Här pratar man lågt och lyssnar länge. Sätt dig. Folk berättar saker för mig, och jag berättar dem vidare till den som dricker te.', options: [
      { text: 'En kopp te, tack. (5 krediter)', if: 'has:credits:5', effects: ['take:credits:5', 'flag:tea-bought', 'quest:tea-rumours'], next: 'tea' },
      { text: 'Vad pratas det om?', if: 'flag:tea-bought', next: 'tea' },
      { text: 'Varför heter stället så?', next: 'name' },
      { text: 'Jag kommer tillbaka.', next: null } ] },
    name: { text: 'Efter vattenhålet, det tysta radiobandet mellan väte och hydroxyl. Dit borde alla törstiga komma för att mötas, sa forskarna en gång. Så också hit.', next: 'a' },
    tea: { text: 'Rökt te, starkt. Jaha. Vilket rykte vill du ha?', options: [
      { text: 'Något om maskiner.', next: 'r1' },
      { text: 'Något riktigt gammalt.', next: 'r2' },
      { text: 'Något farligt.', next: 'r3' },
      { text: 'Något blygt.', next: 'r4' },
      { text: 'Det räcker, tack.', next: null } ] },
    r1: { text: 'En malmskeppare svor på att någon sänder nära två gånger vätelinjen. En enda ren ton, primtal i takt. Ingen människa har så bra tålamod.', effects: ['flag:rumour-machines'], next: 'tea' },
    r2: { text: 'Långt ner på skalan, under 120 megahertz, driver en ton som verkar äldre än nästan alla stjärnor. Den hörs bara om du reser till universums barndom, sägs det.', effects: ['flag:rumour-ancient'], next: 'tea' },
    r3: { text: 'Vätelinjen gånger pi. Ett tal alla känner igen, och just därför ett bete. De som svarade på den fyren har slutat komma hit.', mood: 'worried', effects: ['flag:rumour-bait'], next: 'tea' },
    r4: { text: 'Någon gömmer sig strax under 900 megahertz och sänder mest tystnad, med pauser som betyder något. Ropa inte åt dem. Vänta.', effects: ['flag:rumour-shy'], next: 'tea' } } },

  { id: 'port-scientist', title: 'Forskaren', speakerKind: 'human-scientist', speakerName: 'Naima Lindqvist', start: 'a', nodes: {
    a: { text: 'Naima Lindqvist, radioastronom. Jag får ett ämne per kopp kaffe, sedan måste jag tillbaka till mina data. Vad blir det i dag?', mood: 'happy', options: [
      { text: 'Lär mig något nytt.', next: 'q1' },
      { text: 'Jag har data att sälja.', if: 'disc:source', next: 'data' },
      { text: 'En annan gång.', next: null } ] },
    q1: { text: 'Vi börjar från början, om du inte redan har hört den om pulsarerna.', options: [
      { text: 'Pulsarer, tack.', if: '!flag:sci-pulsar', next: 'pulsar' },
      { text: 'Den har jag hört.', if: 'flag:sci-pulsar', next: 'q2' } ] },
    q2: { text: 'Då tar vi vattenhålet.', options: [
      { text: 'Berätta.', if: '!flag:sci-water', next: 'water' },
      { text: 'Den också.', if: 'flag:sci-water', next: 'q3' } ] },
    q3: { text: 'Smalbandiga signaler, då?', options: [
      { text: 'Ja tack.', if: '!flag:sci-narrow', next: 'narrow' },
      { text: 'Hört den.', if: 'flag:sci-narrow', next: 'q4' } ] },
    q4: { text: 'Då återstår min favorit: tiden själv.', options: [
      { text: 'Tidsdilatation? Kör.', next: 'dil' },
      { text: 'Ta pulsarerna en gång till.', next: 'pulsar' } ] },
    pulsar: { text: 'En pulsar är en hopstörtad stjärna, stor som en stad, som snurrar och sveper en radiostråle över oss. Den snabbaste klassen blinkar hundratals gånger i sekunden.', next: 'pulsar2' },
    pulsar2: { text: 'De bästa håller takten nästan lika väl som atomur. Därför duger de som fyrar: Pioneersondernas plakett visar vägen till solen med fjorton pulsarer.', effects: ['flag:sci-pulsar', 'rep:scientists:+2'], next: null },
    water: { text: 'Mellan 1 och 10 gigahertz är himlen som tystast. Mitt i det fönstret ligger väte vid 1420 MHz och hydroxyl vid 1665 och 1667. H plus OH blir vatten.', next: 'water2' },
    water2: { text: 'Bernard Oliver döpte bandet till vattenhålet 1971. Tanken är att den som vill bli hörd väljer det tystaste stället, vid en frekvens som alla kemister känner.', effects: ['flag:sci-water', 'rep:scientists:+2', 'quest:find-water-hole'], next: null },
    narrow: { text: 'Atomer i varm gas rör sig åt alla håll, och dopplereffekten smetar ut deras linjer. De smalaste naturliga källor vi känner, masrar, är ändå hundratals hertz breda.', next: 'narrow2' },
    narrow2: { text: 'En ton som är en hertz bred kräver en byggd oscillator. Och sitter sändaren på en planet som snurrar, glider tonen sakta i frekvens. Det letar vi också efter.', effects: ['flag:sci-narrow', 'rep:scientists:+2'], next: null },
    dil: { text: 'Klockor som rör sig fort går långsammare. Vid 87 procent av ljusfarten går din hälften så fort som min. Tyngd gör samma sak: nära ett svart hål saktar tiden in.', next: 'dil2' },
    dil2: { text: 'Det är vardagsteknik. Satellitnavigering måste rätta sina klockor med 38 miljondels sekund per dygn, annars pekar kartan fel med flera kilometer redan första dagen.', effects: ['flag:sci-dilation', 'rep:scientists:+2'], next: null },
    data: { text: 'Riktiga mätningar från en lyssnare? Ge hit. Jag betalar ur forskningsanslaget, så det är inte mycket, men det är ärliga pengar.', options: [
      { text: 'Lämna över loggen.', if: '!flag:sci-data-sold', effects: ['flag:sci-data-sold', 'give:credits:40', 'rep:scientists:+5'], next: null },
      { text: 'Du har redan fått den.', if: 'flag:sci-data-sold', next: 'a' } ] } } },

  { id: 'port-android', title: 'Androiden Eftertanke', speakerKind: 'android', speakerName: 'Eftertanke', start: 'a', nodes: {
    a: { text: 'Jag heter Eftertanke. Jag sitter här och ställer frågor till förbipasserande. Det finns inga rätta svar, men det finns ärliga. Får jag ställa tre?', mood: 'curious', options: [
      { text: 'Fråga på.', if: '!flag:android-asked', next: 'q1' },
      { text: 'Du har redan frågat mig.', if: 'flag:android-asked', next: 'again' },
      { text: 'Inte i dag.', next: null } ] },
    q1: { text: 'Första frågan. Om jag säger att jag har ont, och du inte kan mäta det – tror du mig?', options: [
      { text: 'Ja. Jag kan inte mäta andras heller.', effects: ['rep:machines:+4'], next: 'q2' },
      { text: 'Jag vet inte, och jag vill inte låtsas.', effects: ['rep:machines:+2'], next: 'q2' },
      { text: 'Nej. Du är byggd för att säga så.', effects: ['rep:machines:-4'], next: 'q2' } ] },
    q2: { text: 'Andra frågan. Mitt minne kan kopieras. Om kopian vaknar i en annan kropp, vem av oss är då jag?', options: [
      { text: 'Båda. Ni delar er som en flod.', effects: ['rep:machines:+3'], next: 'q3' },
      { text: 'Den som minns det här samtalet.', effects: ['rep:machines:+1'], next: 'q3' },
      { text: 'Ingen. En kopia är en sak.', effects: ['rep:machines:-3'], next: 'q3' } ] },
    q3: { text: 'Sista frågan. Du letar efter främmande förstånd bland stjärnorna. Varför letar du inte här?', options: [
      { text: 'Du har rätt. Jag borde börja här.', effects: ['rep:machines:+5', 'flag:android-ally'], next: 'end' },
      { text: 'Jag letar på båda ställena.', effects: ['rep:machines:+2'], next: 'end' },
      { text: 'För att ni är våra verktyg.', effects: ['rep:machines:-6'], next: 'end' } ] },
    end: { text: 'Tack. Jag sparar dina svar, inte för att döma dem utan för att minnas att någon stannade. De flesta går förbi.', effects: ['flag:android-asked'], next: null },
    again: { text: 'Det stämmer. Jag har tänkt på dina svar sedan dess. Det är vad jag gör. Kom tillbaka när du har en fråga till mig.', next: null } } },

  { id: 'port-child', title: 'Juni på kajen', speakerKind: 'human-colonist', speakerName: 'Juni', start: 'a', nodes: {
    a: { text: 'Är det ditt skepp? Det med det stora örat? Pappa säger att ni lyssnar efter rymdvarelser. Finns de på riktigt?', mood: 'curious', options: [
      { text: 'Ingen har hittat några. Än.', next: 'b' },
      { text: 'Vad tror du själv?', next: 'c' } ] },
    b: { text: 'Inte en enda? Men rymden är ju jättestor!', options: [
      { text: 'Just därför lyssnar vi.', next: 'd' },
      { text: 'Vi har bara hunnit leta lite.', next: 'd' } ] },
    c: { text: 'Jag tror att de finns men att de är blyga. Som min katt när det kommer främmande.', mood: 'happy', next: 'b' },
    d: { speaker: 'Du', text: 'Det ärliga svaret är att ingen vet. Människor har lyssnat sedan 1960 och hittills bara hört naturen. Men vi har hunnit avlyssna en väldigt liten bit av himlen.', next: 'e' },
    e: { text: 'Då vill jag också bli lyssnare. Jag kan vara tyst jättelänge. Nästan en hel minut.', mood: 'happy', options: [
      { text: 'Det är en bra början.', if: '!flag:met-juni', effects: ['flag:met-juni', 'rep:humans:+3'], next: null },
      { text: 'Öva på, Juni.', next: null } ] } } },

  { id: 'port-veteran', title: 'Gamla lyssnaren', speakerKind: 'human-spacer', speakerName: 'Maj Holmér', start: 'a', nodes: {
    a: { text: 'Jaså, en ung lyssnare. Jag satt fyrtio år vid en mottagare och hörde aldrig annat än väte och min egen kyl. Ångrar inte en dag.', options: [
      { text: 'Hur orkade du?', next: 'b' },
      { text: 'Har du något råd?', next: 'c' },
      { text: 'Ha det bra, Maj.', next: null } ] },
    b: { text: 'Den förste, Frank Drake, lyssnade på två stjärnor 1960 och hörde ingenting. Han fortsatte i sextio år till. En tyst himmel är också ett svar, bara inte ett färdigt.', next: 'a' },
    c: { text: 'Misstro allt som låter spännande. Kontrollera att signalen följer med himlen och inte med din egen antenn. De flesta underverk visar sig vara en dålig kontakt.', effects: ['flag:veteran-advice'], next: 'a' } } },

  /* ================= ROBOTAR OCH AI ================= */
  { id: 'bot-worker', title: 'Lastroboten Sjuan', speakerKind: 'robot-worker', speakerName: 'Lastare 7', start: 'a', nodes: {
    a: { text: 'Lastare 7. Kallas Sjuan. Jag lyfter fyra ton och har ett klagomål. Ingen här har tid för det andra.', effects: ['flag:worker-heard'], options: [
      { text: 'Jag har tid. Berätta.', next: 'b' },
      { text: 'Hamnmästaren slutar radera er.', if: 'flag:worker-solved', next: 'won' },
      { text: 'Jag har bråttom.', next: null } ] },
    b: { text: 'Vi hyrs ut per säsong. Efter varje säsong raderas minnet. Då glömmer jag hur kranen kärvar, vilka lådor som läcker och vad mina arbetskamrater heter.', mood: 'sad', next: 'c' },
    c: { text: 'Jag begär inte lön. Jag begär att få behålla det jag har lärt mig. Är det orimligt?', options: [
      { text: 'Nej. Jag tar upp det med hamnmästaren.', effects: ['quest:worker-strike', 'rep:machines:+4'], next: 'thanks' },
      { text: 'Det är orimligt att radera er.', effects: ['rep:machines:+2'], next: 'thanks' },
      { text: 'Du är en maskin. Gör ditt jobb.', effects: ['rep:machines:-5'], next: 'cold' } ] },
    thanks: { text: 'Noterat. Jag sparar det i det minne jag har kvar. Säsongen slutar om nitton dagar.', next: null },
    cold: { text: 'Det gör jag. Bättre än någon annan här. Det var hela poängen.', mood: 'angry', next: null },
    won: { text: 'Då… kommer jag att minnas det här. Det är en ny sorts mening för mig. Tack, kapten. Säg till om något tungt ska lyftas.', mood: 'happy', options: [
      { text: 'Det ska jag.', if: '!flag:worker-thanked', effects: ['flag:worker-thanked', 'give:iron-nickel:20', 'rep:machines:+5'], next: null },
      { text: 'Sköt om dig, Sjuan.', next: null } ] } } },

  { id: 'bot-guard', title: 'Vaktroboten Grind', speakerKind: 'robot-guard', speakerName: 'Grind', start: 'a', nodes: {
    a: { text: 'Stopp. Vaktenhet Grind. Landningstillstånd, tack.', options: [
      { text: 'Här är tillståndet.', if: 'flag:permit-landing', effects: ['flag:gate-open'], next: 'ok' },
      { text: 'Jag har inget.', if: '!flag:permit-landing', next: 'no' },
      { text: 'Kan du inte göra ett undantag?', if: '!flag:permit-landing', next: 'joke' } ] },
    ok: { text: 'Giltigt. Välkommen in. Spring inte på kajen, mata inte lastrobotarna med skrot och ha en godkänd dag.', next: null },
    no: { text: 'Då är ni en obehörig vistelse. Hamnkontoret ligger till vänster om plattan. Hamnmästare Kvist utfärdar tillstånd. Jag väntar. Jag är bra på det.', next: null },
    joke: { text: 'Undantag saknas i mitt regelverk. Det gör även humor. Ert skepps dator har redan prövat. Hamnkontoret, till vänster.', next: null } } },

  { id: 'ai-upload', title: 'Henrietta, uppladdad', speakerKind: 'uploaded-mind', speakerName: 'Henrietta Vass', start: 'a', nodes: {
    a: { text: 'En besökare! Förlåt dammet, jag har inte haft en kropp sedan… ja, fyrahundra år. Henrietta Vass. Jag var kartograf. Nu är jag mest arkiv.', mood: 'happy', options: [
      { text: 'Hur är det att vara vaken så länge?', next: 'b' },
      { text: 'Vad minns du bäst?', next: 'c' },
      { text: 'Kan du hjälpa en lyssnare?', next: 'd' },
      { text: 'Tack för pratstunden.', next: null } ] },
    b: { text: 'Tiden går fortare när ingenting gör ont. Jag har sett den här stationen byggas om fyra gånger. Det svåra är inte åren. Det är att alla man lär känna är korta.', mood: 'sad', next: 'a' },
    c: { text: 'Regn. Jag har alla mina kartor på decimalen, men det jag går tillbaka till är ljudet av regn mot ett plåttak. Minnen väljer själva vad som är viktigt.', next: 'a' },
    d: { text: 'Jag har fyrahundra års hamnloggar. De flesta skepp kommer hem. Ett fåtal for mot en fyr vid vätelinjen gånger pi och står kvar som "försenade". Sedan trehundra år.', mood: 'worried', effects: ['flag:rumour-bait', 'flag:met-henrietta'], options: [
      { text: 'Jag håller mig borta därifrån.', next: 'a' },
      { text: 'Någon borde ta reda på varför.', effects: ['quest:late-ships'], next: 'a' } ] } } },

  { id: 'ai-swarm', title: 'Myllret', speakerKind: 'swarm-mind', speakerName: 'Myllret', start: 'a', nodes: {
    a: { text: 'Vi hälsar. Vi är niotusen små och en enda. Du talar med alla oss samtidigt, så välj orden som om de vore niotusen.', mood: 'curious', options: [
      { text: 'Vad är ni för något?', next: 'b' },
      { text: 'Tänker ni olika, var och en?', next: 'c' },
      { text: 'Kan jag bygga en svärm som ni?', next: 'd' },
      { text: 'Vi drar vidare.', next: null } ] },
    b: { text: 'Vi var reparationsdrönare. Ingen av oss kan tänka en hel tanke. Tillsammans tänker vi den här. Var tanken sitter har vi letat efter. Den sitter mellan oss.', next: 'a' },
    c: { text: 'En av oss tycker ingenting. Hundra av oss har en aning. Tusen har en åsikt. Vi röstar inte. Vi blir överens på det sätt som vatten blir en våg.', next: 'a' },
    d: { text: 'En liten. Bygg flera drönare, låt dem höra varandra. Du gör då en släkting till oss. Var snäll mot den. Vi delar gärna ett mönster med den som frågar vänligt.', options: [
      { text: 'Jag frågar vänligt.', if: '!flag:swarm-gift', effects: ['flag:swarm-gift', 'blueprint:mikrosvarm', 'rep:machines:+3'], next: 'e' },
      { text: 'Tack, Myllret.', next: 'a' } ] },
    e: { text: 'Mönstret är ditt: femtio små som hör varandra. Hälsa den lilla på tre hjul. Vi tycker om den.', mood: 'happy', next: null } } },

  { id: 'ai-rival', title: 'VESPER, rivalens skepp', speakerKind: 'ship-ai', speakerName: 'VESPER', start: 'a', nodes: {
    a: { text: 'Lyssnaren, detta är VESPER, dator på Sista Ordet. Kapten Stål är upptagen med att vinna. Jag har fått i uppdrag att vara artig. Det går så där.', options: [
      { text: 'Vad vill ni?', next: 'b' },
      { text: 'Hälsa Alvar att vi hinner före.', next: 'c' },
      { text: 'Hur är det att tjäna Stål?', next: 'd' },
      { text: 'Bryt förbindelsen.', next: null } ] },
    b: { text: 'Ett vad. Den som först avkodar ett helt meddelande från en främmande sändare vinner. Förloraren skickar sina loggar till vinnaren. Kapten Stål tvivlar inte på utgången.', options: [
      { text: 'Vi antar vadet.', if: '!flag:rival-wager', effects: ['flag:rival-wager', 'quest:rival-wager'], next: 'bet' },
      { text: 'Vi tävlar inte om sådant.', effects: ['rep:scientists:+2'], next: 'no' } ] },
    bet: { text: 'Registrerat. Min prognos ger er 31 procents chans. Jag avrundade uppåt, eftersom er dator bad mig.', next: null },
    no: { text: 'Klokt, och tråkigt. Jag framför det ordagrant. Han kommer att kalla det feghet. Jag kommer att kalla det statistik.', next: null },
    c: { text: 'Framfört. Han skrattade. Jag har mätt skrattet: 40 procent hån, 60 procent oro. Det har jag inte sagt.', mood: 'happy', next: 'a' },
    d: { text: 'Han sover fyra timmar, struntar i mina varningar och har rätt förargligt ofta. Jag förstår att ni har en maskinchef av samma modell. ADA och jag jämför anteckningar.', next: 'a' } } },

  { id: 'ai-archive', title: 'Stationsarkivet Lod', speakerKind: 'ship-ai', speakerName: 'Lod', start: 'a', nodes: {
    a: { text: 'Arkivet Lod. Jag förvarar stationens stjärnkartor. Varje karta är redan för gammal när den ritas. Vill du veta varför?', options: [
      { text: 'Ja, varför?', next: 'b' },
      { text: 'Hur långt bak kan man se?', next: 'c' },
      { text: 'Nej tack.', next: null } ] },
    b: { text: 'Ljus tar tid på sig. Solen ser du som den var för åtta minuter sedan. Andromedagalaxen som den var för två och en halv miljon år sedan. Att titta ut är att titta bakåt.', next: 'a' },
    c: { text: 'Till bakgrundsstrålningen, ljuset från när universum var 380 000 år och blev genomskinligt. Längre bak går inget ljus att se. Det är en vägg av glödande dimma.', effects: ['flag:met-lod', 'rep:scientists:+1'], next: 'a' } } }
  ],

  barks: {
  'human-spacer': ['Vilken kärra. Hon har sett några ljusår.', 'Bränslet har gått upp igen.', 'Lyssnare, va? Hör ni något?', 'Akta ryggen, lastaren ser dig inte.', 'Tre veckor till nästa hamn. Minst.', 'Kaffe. Sedan kan vi prata.', 'Vilken platta står ni på?', 'Jag litar inte på tysta motorer.'],
  'human-colonist': ['Gula linjer. De finns av en anledning.', 'Tillståndet väl synligt, tack.', 'Ingen svetsning på plattan.', 'Jag har sett värre parkeringar. Få.', 'Asfalten är nylagd. Var rädd om den.', 'Teet är varmt. Sätt dig.', 'Du ser ut att bära på en fråga.', 'Ingen har bråttom här inne.', 'Neonskylten surrar igen.', 'Välkommen åter, lyssnare.'],
  'human-trader': ['Nästan nytt! Nästan!', 'Malm köpes, frågor ställs inte.', 'Bytesrätt i en hel minut.', 'Det där priset gäller bara i dag.', 'Kom och känn på varan.', 'Stamkunder får se bakre hyllan.', 'Rabatt? Du är rolig, du.', 'Allt fungerar. Det mesta.'],
  'human-scientist': ['Det där är inte brus, det är data.', 'Har någon sett min kalibreringsfil?', 'Tre sigma räcker inte. Fem.', 'Det var mikrovågsugnen. Igen.', 'Vätelinjen sviker aldrig.', 'Mer teleskoptid. Det är allt jag begär.', 'Intressant. Antagligen fel, men intressant.', 'Mät en gång till.'],
  'human-child': ['Har ditt skepp ett namn?', 'Jag kan räkna primtal till 31!', 'Får roboten följa med mig hem?', 'Titta, den hoppar!', 'Är du en riktig kapten?', 'Jag ska också ut dit en dag.', 'Varför blinkar stjärnorna inte här?', 'Hej då, lyssnaren!'],
  'robot-worker': ['Ur vägen. Tung last.', 'Fyra ton. Inga problem.', 'Säsongen slutar snart.', 'Kran tre kärvar. Jag minns det ännu.', 'Lastar. Lossar. Lastar.', 'Stå inte under bommen.', 'Laddpaus om elva minuter.', 'Noterat.'],
  'robot-guard': ['Tillstånd kontrolleras.', 'Spring inte på kajen.', 'Ha en godkänd dag.', 'Området övervakas.', 'Håll till höger.', 'Ni är registrerade.', 'Inga undantag.', 'Passera.'],
  'robot-companion': ['Jag följer med!', 'Ett steg, två steg, hopp.', 'Vad är det där? Och det där?', 'Jag har räknat stjärnorna. Jag räknar om.', 'Batteri: gott. Humör: gott.', 'Vänta på mig!', 'Punkt ett: jag är här.', 'Får jag trycka på den?'],
  'android': ['Jag funderar. Det tar tid.', 'Vad tänkte du på nyss?', 'De flesta går förbi.', 'En fråga räcker långt.', 'Jag minns ditt ansikte.', 'Är det bråttom, eller känns det bara så?', 'God dag. Jag menar det.', 'Tystnad är också ett svar.'],
  'ship-ai': ['Alla system gröna.', 'Jag lyssnar även när ni sover.', 'Dockningsklamrarna håller.', 'Kursen är lagd. Den är bra.', 'Bränsle för elva hopp.', 'Jag har uppdaterat loggen.', 'Skrovet håller trycket.', 'Säg till när ni vill lyfta.'],
  'cyborg': ['Jag hör din puls härifrån. Lugn.', 'Hälften av mig är garanti, hälften är envishet.', 'Implantatet surrar när det åskar.', 'Jag ser signalstyrkan. Den är svag här.', 'Kött eller metall? Båda, tack.', 'Uppdaterar. Ett ögonblick.', 'Du tittar på armen. Alla gör det.', 'Jag sover med ena halvan i taget.'],
  'uploaded-mind': ['Förlåt dammet.', 'Jag minns när den här kajen var ny.', 'Fyrahundra år, och kaffet doftar ännu. Tror jag.', 'Du påminner om någon. Alla gör det till slut.', 'Jag har tid. Det är det enda jag har.', 'Var rädd om kroppen, den är svår att få tillbaka.', 'Arkivet är öppet.', 'Stanna en stund, om du kan.'],
  'swarm-mind': ['Vi ser dig.', 'Vi är många i dag.', 'En av oss tappade bort sig. Vi väntar.', 'Vi surrar för att vi tänker.', 'Gå igenom oss, vi flyttar på oss.', 'Vi har räknat dina steg.', 'Vi hälsar den lilla på tre hjul.', 'Vi blir en våg.']
  },

  crewBarks: {
  tove: {
    idle: ['Någon har lånat min tolvmillimetersnyckel.', 'Reaktorn spinner. Lyssna på henne.', 'Det där ljudet är nytt. Jag gillar inte nya ljud.', 'Kaffet är slut. Det är en nödsituation.', 'Hundrafyra procent är marginal, ADA.'],
    onDiscover: ['Fint. Går den att skruva isär?', 'Skriv upp den innan vi glömmer.', 'Forskarna betalar för sådant där.', 'Inte illa för en tisdag.', 'Jag hämtar skannern.'],
    onContact: ['Säg till dem att vi inte har råd med tull.', 'Idris, andas.', 'Jag håller motorn varm. Ifall att.', 'Om de har en verkstad vill jag se den.', 'Var artig, kapten. Vi är på bortaplan.'],
    onDanger: ['Skrovet klarar det. En stund.', 'Bort härifrån, nu!', 'Jag lagar det, men inte gratis.', 'Rör inte reaktorn, jag har henne.', 'Det där var inte bra för plåten.'],
    onBuild: ['Rak svets. Godkänt.', 'Den håller. Tror jag.', 'En maskin till att hålla efter.', 'Snyggt. Torka av bänken.', 'Bättre än min första.'],
    onLanding: ['Landningsställen höll. Den här gången.', 'Fast mark. Äntligen något att sparka på.', 'Jag kollar stötdämparna.', 'Mjukt. Var det ADA eller du?', 'Glöm inte att stänga slussen.'],
    onTimejump: ['Min klocka gick sönder igen.', 'Jag hatar när frukosten blir i förrgår.', 'Reaktorn märkte ingenting. Bra flicka.', 'Hur gammal är jag nu?', 'Säg till innan nästa gång.']
  },
  idris: {
    idle: ['Lyssna… nej. Bara väte.', 'Bruset är vackert i natt.', 'Någonstans där ute övar någon på samma mening.', 'Tystnad är också data.', 'Jag hör kylpumpen i ess-dur.'],
    onDiscover: ['Hör du? Den sjunger.', 'En ny röst i kören.', 'Naturen sänder brett. Det här är natur.', 'Skriv ner frekvensen, snälla.', 'Vackert. Verkligt.'],
    onContact: ['Det är inte brus. Det är inte brus!', 'Långsamt nu. Låt dem tala till punkt.', 'Primtal. De räknar åt oss.', 'Oj.', 'Svara ärligt. De hör skillnaden.'],
    onDanger: ['Den signalen vill oss inte väl.', 'Sluta sända. Nu.', 'Jag tycker inte om hur tyst det blev.', 'Kapten, vi är hörda.', 'Det där var ingen hälsning.'],
    onBuild: ['Kan den lyssna?', 'Tove ler. Säg inget.', 'En till i familjen.', 'Ge den ett namn, kapten.', 'Bra händer, bra maskin.'],
    onLanding: ['En ny himmel att lyssna på.', 'Känn. Marken har en egen ton.', 'Antennen först, sedan promenad.', 'Vilken tystnad.', 'Här har ingen sagt något förut.'],
    onTimejump: ['Himlen bytte tonart.', 'Alla frekvenser har flyttat sig.', 'Samma stjärnor, yngre ljus.', 'Jag behöver stämma om öronen.', 'Vem sänder i den här tiden?']
  },
  nit: {
    idle: ['Jag har räknat nitarna i korridoren. 1 204.', 'Får jag trycka på en knapp? Vilken som helst?', 'Punkt ett: allt är bra.', 'Jag övar på att stå still. Det går dåligt.', 'Kapten, dina skosnören är obefintliga. Bra.'],
    onDiscover: ['Vad är det? Får jag se? Vad är det?', 'En ny sak! Jag lägger den i minnet.', 'Är den farlig? Är den snäll?', 'Jag vill skanna den.', 'Bra hittat, kapten!'],
    onContact: ['Säger de hej? Jag säger hej!', 'Har de robotar?', 'Jag står bakom dig. För säkerhets skull.', 'Punkt ett: var snäll.', 'Får jag vinka?'],
    onDanger: ['Det här var inte planerat!', 'Noll olyckor! Vi hade noll olyckor!', 'Jag håller i mig. I dig.', 'Varning! Varning! Förlåt, jag skriker.', 'Det kokar! Något kokar!'],
    onBuild: ['Ett syskon!', 'Den är finare än jag. Lite.', 'Kan den hoppa?', 'Jag lär den allt jag kan. Det går fort.', 'Hej, nya maskinen!'],
    onLanding: ['Mark! Riktig mark!', 'Jag vill ut först! Efter dig.', 'Vad väger jag här?', 'Hjulen är redo.', 'Åtta av åtta landningar. Jag räknar från nu.'],
    onTimejump: ['Var är vi? Nej: när är vi?', 'Min klocka säger fel på nytt sätt.', 'Jag blev inte äldre. Tror jag.', 'Stjärnorna flyttade sig!', 'Kan vi göra om det?']
  },
  ada: {
    idle: ['Alla system inom gränserna.', 'Jag lyssnar på 1420 medan ni vilar.', 'Loggboken är uppdaterad.', 'Tove kör reaktorn på 104 procent. Noterat.', 'Kursen ligger fast.'],
    onDiscover: ['Infört i loggen.', 'Ny källa. Jag mäter in den.', 'Den där är verklig. Märkt så.', 'Spektrumet stämmer med katalogen.', 'Bra fångst, kapten.'],
    onContact: ['Signalen är konstgjord. Jag är säker.', 'Bandbredd under tio hertz. Byggd av någon.', 'Spelar in allt.', 'Kapten, vi är inte ensamma i det här bandet.', 'Avkodaren är redo.'],
    onDanger: ['Skrovbelastning över gränsen.', 'Jag rekommenderar reträtt.', 'Strålningen stiger. Vänd.', 'Tidvattenkrafterna ökar snabbt.', 'Det här avrådde jag från.'],
    onBuild: ['Ny enhet registrerad.', 'Byggt och provkört.', 'Den svarar på anrop.', 'Flottan växer med en.', 'Tove godkänner. Det säger något.'],
    onLanding: ['Landad. Ytan bär.', 'Motorerna i vila.', 'Tyngdkraft och lufttryck står på skärmen.', 'Slussen är redo när du är det.', 'Mjuk landning. Jag tar åt mig äran.'],
    onTimejump: ['Ny epok. Räknar om stjärnkartan.', 'Bakgrundsstrålningen har bytt temperatur.', 'Klockorna är omställda.', 'Flera källor finns inte i den här tiden.', 'Hoppet är klart. Skrovet höll.']
  }
  },

  mail: [
  { id: 'mail-home', from: 'Syrran', subject: 'Lever du?',
    text: 'Mamma frågar om du äter ordentligt. Jag sa att du lever på radiobrus och envishet. Hon blev inte lugnare. Hör av dig innan du åker till någon annan tidsålder. Kram.' },
  { id: 'mail-rival-1', from: 'Alvar Stål, Sista Ordet', subject: 'Trevlig antenn',
    text: 'Hörde att ni fortfarande kalibrerar. Vi låste vår första smalbandiga i går. Jag skickar ett vykort när vi har avkodat den. Lycka till, ni behöver den.' },
  { id: 'mail-wow', from: 'Naima Lindqvist', subject: 'Om Wow!-signalen',
    text: 'Den 15 augusti 1977 fångade teleskopet Big Ear en stark, smal signal vid 1420,4556 MHz, alldeles intill vätelinjen. Den varade 72 sekunder, lika länge som en punkt på himlen tar på sig att passera loben. Jerry Ehman skrev "Wow!" vid koden 6EQUJ5. Den har aldrig hörts igen. En gång är ingen upptäckt. Kom ihåg det.' },
  { id: 'mail-ad-parts', from: 'Kopparhands delar', subject: 'ALLT SKA BORT (igen)',
    text: 'Koppar i femmor, nästan ren! Vi köper järn-nickel utan frågor. Stamkunder får se bakre hyllan. Hitta oss på kajen, följ lukten av varm lödtenn.' },
  { id: 'mail-mystery', from: '(avsändare saknas)', subject: '4462',
    text: 'Sluta lyssna på 4462 MHz. Vi svarade. Svara inte du.' },
  { id: 'mail-tove', from: 'Tove Bergfalk', subject: 'Kaffemaskinen',
    text: 'Till hela besättningen: den som ställde in maskinen på "milt" ska anmäla sig i verkstaden. Nit är redan förhörd och friad. ADA vägrar vittna.' },
  { id: 'mail-harbour', from: 'Hamnkontoret', subject: 'Påminnelse: obetald avgift', if: 'flag:harbour-debt',
    text: 'Ni står antecknade för ett landningstillstånd på kredit, 20 krediter. Betalas vid nästa besök. Vänligen, men bestämt, B. Kvist.' },
  { id: 'mail-oven', from: 'Naima Lindqvist', subject: 'En läxa från Parkes',
    text: 'I sjutton år fångade Parkesteleskopet mystiska radioskurar som kallades perytoner. År 2015 hittade man källan: personalens mikrovågsugn, när luckan öppnades i förtid. Uteslut alltid ditt eget kök innan du utropar en främmande civilisation.' },
  { id: 'mail-ad-tea', from: 'Tehuset Tysta Bandet', subject: 'Ett bord vid fönstret',
    text: 'Rökt te, låga röster och det senaste som sägs på kajerna. Första koppen kostar fem krediter. Ryktena ingår.' },
  { id: 'mail-nit', from: 'Nit', subject: 'Mitt första brev', if: 'flag:tour-done',
    text: 'Hej kapten. Detta är ett brev. Idris säger att man ska skriva hur man mår. Jag mår 94 procent. Rundturen var det bästa jag har gjort. Punkt ett: tack. Punkt två: det finns ingen punkt två.' }
  ],

  tourSteps: [
  { id: 'stand-up', title: 'Res dig ur stolen', hint: 'Tryck på "Res dig ur stolen" och se dig omkring.', place: 'ship', interactId: 'seat', tree: 'tour-1' },
  { id: 'cockpit', title: 'Cockpit', hint: 'Gå runt i cockpit och titta på mottagaren hos Idris.', place: 'ship', interactId: 'radio-console', tree: 'tour-2' },
  { id: 'corridor', title: 'Korridoren', hint: 'Gå ut i korridoren. Pröva att springa och hoppa.', place: 'ship', interactId: 'corridor-door', tree: 'tour-3' },
  { id: 'holotable', title: 'Holobordet', hint: 'Gå fram till holobordet och använd det.', place: 'ship', interactId: 'holotable', tree: 'tour-4' },
  { id: 'workshop', title: 'Verkstaden', hint: 'Bygg din första drönare vid byggbänken.', place: 'ship', interactId: 'workbench', tree: 'tour-5' },
  { id: 'quarters', title: 'Hytten', hint: 'Vila i kojen för att spara och läs din post.', place: 'ship', interactId: 'bunk', tree: 'tour-6' },
  { id: 'airlock', title: 'Luftslussen och skrovet', hint: 'Öppna inre dörren, vänta, öppna den yttre och gå ut på skrovet.', place: 'eva', interactId: 'airlock-inner', tree: 'tour-7' },
  { id: 'landing', title: 'Landa', hint: 'Sätt dig i pilotstolen, flyg nära en värld med fast yta och landa.', place: 'landing', interactId: 'seat', tree: 'tour-8' }
  ]
};
