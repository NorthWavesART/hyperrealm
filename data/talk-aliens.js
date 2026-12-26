window.HR_DATA = window.HR_DATA || {};
/* HYPERREALM — data/talk-aliens.js -> window.HR_DATA.talkAliens
 * Samtal och diplomati med icke-mänskliga intelligenser. ALLT är påhittat (real:false): de tio arterna ur
 * data/civilizations.js och UFO-folklorens gestalter (berättelser människor berättat; inget har hänt).
 * SCHEMA (samma som data/talk.js)
 *  tree = { id, title, speakerKind, speakerName, start, nodes:{ id:{ text, speaker?, mood?, options?:[{text,next|null,if?,effects?}], next?, effects? } } }
 *   speakerKind: beings-kind eller 'species:<id>'. node.speaker 'ADA' = skeppsdatorn beskriver scenen. next:null = slut.
 *   if: 'flag:x' '!flag:x' 'rep:<faction>:>=40' 'has:<res>:10' 'disc:<id-prefix>'
 *   effects: 'flag:x' 'rep:<faction>:+5' 'give:<res>:n' 'take:<res>:n' 'blueprint:<id>' 'say:<ADA-rad>' 'quest:<id>' 'event:<namn>'
 *  speciesTrees[]   'embassy-<species id>' ur en mall: start first hub hist mega freq humans trade quest qdone ally allyyes bye (+ egna).
 *                   Flaggor: met-<id>, q-…, q-…-done, ally-<id>. Förbund ger blueprint:alien-<craft.shape>.
 *  archetypeTrees[] meet-grey meet-tall-grey meet-mantis meet-nordic meet-reptilian meet-tall-white meet-energy-being aboard-saucer hybrid-child
 *  councils[]       council-first, council-alliance: flera talare (node.speaker), tre rundor, utfall flag:council-…
 *  diplomacy        { stances[{id,name,desc}], gifts[{resource,likedBy[],dislikedBy[],line}], incidents[{id,title,text,options[{text,effects[]}]}] }
 *  barks{ '<kind | species id>': [repliker] }  translator{ untranslated:{ '<kind | species id>': [5 strängar] }, note }  fn.tree(id) -> träd|null
 */
(function(){
function n(text,mood,to,fx,sp){
var d={text:text};
if(mood)d.mood=mood;
if(sp)d.speaker=sp;
if(Array.isArray(to))d.options=to;else d.next=to||null;
if(fx)d.effects=fx;
return d;
}
function o(text,next,fx,cond){
var d={text:text,next:next||null};
if(cond)d['if']=cond;
if(fx)d.effects=fx;
return d;
}
function r(id,v){return 'rep:species:'+id+':'+(v>0?'+':'')+v;}
var A='ADA',H='hub',C='curious',Y='happy',W='worried',D='sad',G='angry';
function embassy(id,name,c){
var q=c.q,met='met-'+id,ally='ally-'+id,d=c.td;
var qfx=['flag:'+q.id+'-done',r(id,25)].concat(q.r||[]);
if(q.t)qfx.unshift('take:'+q.t);
var nodes={
start:n(c.a,0,[o(c.o1||'Hälsa','first',0,'!flag:'+met),o('Hälsa igen',H,0,'flag:'+met)],0,A),
first:n(c.f,c.m,H,['flag:'+met,r(id,5)]),
hub:n(c.h,c.m,[
o('Berätta om er historia','hist'),o('Berätta om ert hem','mega'),
o('Varför just den frekvensen?','freq'),o('Vad tycker ni om människor?','humans'),o('Jag vill byta varor','trade')
].concat(c.hx||[],[
o('Kan jag göra något för er?','quest',0,'!flag:'+q.id+'-done'),
o('Jag föreslår ett förbund','ally',0,'!flag:'+ally),o(c.bl||'Farväl','bye')])),
hist:n(c.hi,0,H),mega:n(c.me,0,H),freq:n(c.fr,C,H),humans:n(c.hu,C,H),
trade:n(c.tr||'Byteshandel. Du ser vad de erbjuder och vad det kostar dig.',0,[
o(d[0],H,['take:'+d[1],'give:'+d[2],r(id,2)],'has:'+d[1]),o('Inget just nu',H)],0,c.tr?0:A),
quest:n(q.d,W,[
o('Jag gör det',H,['flag:'+q.id,'quest:'+q.id,'say:Uppdrag: '+q.s],'!flag:'+q.id),
o(q.go,'qdone',qfx,q.c),o('Jag återkommer',H)]),
qdone:n(q.k,Y,H),
ally:n(c.al[0],C,[o('Lägg mitt ord på vågen','allyyes',['flag:'+ally,'blueprint:alien-'+c.shape],'rep:species:'+id+':>=40'),o('Jag återkommer',H)]),
allyyes:n(c.al[1],Y,H,['event:alliance:'+id]),
bye:n(c.by,c.m,null)
};
for(var k in(c.x||{}))nodes[k]=c.x[k];
return{id:'embassy-'+id,title:'Ambassad: '+name,speakerKind:'species:'+id,speakerName:c.sn||name,start:'start',nodes:nodes};
}
function T(id,title,kind,name,nodes){return{id:id,title:title,speakerKind:kind,speakerName:name,start:'start',nodes:nodes};}
function S(text,flag,l1,l2){return n(text,0,[o(l1,'first',0,'!flag:'+flag),o(l2,'again',0,'flag:'+flag)],0,A);}
var speciesTrees=[
embassy('gryningsvavarna','Gryningsvävarna',{
sn:'Ekot av Gryningsvävarna',shape:'shard',m:D,o1:'Säg att du hör',
a:'Ingen levande röst. Ett eko som har lärt sig svara. Avsändarna dog för tretton miljarder år sedan.',
f:'Ni hör oss. Då finns det fortfarande någon. Vi undrade alltid det. Vi var. Ni är. Mellan de två orden ligger hela himlen.',
h:'Fråga, du som är. Vi svarar som vi var.',
hi:'Vi växte som trådar i magnetfälten kring de första jättarna. Ingen av oss blev äldre än sin stjärna, och stjärnorna var otåliga.',
me:'Ett moln av väte och en stjärna som levde i tre miljoner år. Vi byggde inget som stod kvar. Vi byggde en mening och skickade den.',
fr:'Vi sjöng på vätets egen ton. Rymden tänjde ut sången tolv gånger på vägen. Du hör oss vid 117,5 megahertz. Så låter ålder.',
hu:'Ni är gjorda av det våra stjärnor lämnade efter sig. Järnet i ert blod var vår himmel. Vi tycker om tanken. Vi tyckte om den.',
td:['10 helium-3 mot 2 signalkristaller','helium-3:10','signal-crystal:2'],
q:{id:'q-gryning-vittne',s:'bär vittnesmålet till Sistaljusfolket och kom tillbaka.',
d:'Långt fram finns ett folk som inte tror att världen hade en början. Bär vårt vittnesmål till Sistaljusfolket: vi såg gryningen. Den fanns.',
c:'flag:msg-gryning-levererad',go:'De har hört er',r:['give:signal-crystal:5'],
k:'Då finns vi på två ställen i tiden. Det är mer än vi vågade skriva in i signalen.'},
al:['De döda kan inte lova något. De kan ge bort det de lämnade, åt den som minns dem. Gör det vi bad om.',
'I signalen ligger ritningen för hur vi rörde oss. Ta den. Flyg som vi flög, i något som finns.'],
by:'Signalen fortsätter förbi dig, utåt. Vi tar inte farväl. Vi är redan ett farväl. Var, så länge ni kan.'
}),
embassy('pulsvaktarna','Pulsväktarna',{
shape:'tictac',m:C,o1:'Knacka tillbaka i takt',
a:'Sändebudet är en kristallkoloni i en glaskupa. Den knäpper 641 gånger i sekunden.',
f:'Tick. Tick. Tick. Du svarade i takt. Berätta: hur lång är en sekund hos er? Nej, säg det inte. Visa. Räkna till ett.',
h:'Tick. Du är 0,3 sekunder senare än du tror. Det är du alltid. Fråga.',
hi:'Vår sol dog en eftermiddag. Kvar blev en fyr som blinkar 641 gånger i sekunden. Den som inte höll takten brändes bort. Vi är de som räknade rätt.',
me:'En svartbränd sten runt en pulsar. Vi bygger punktlighet. Hela planeten är ett urverk och vi är kuggarna.',
fr:'Väte plus hydroxyl, 1420 plus 1667. Summan är vatten: 3087,76 megahertz. Den som bara kan fysik hittar oss inte. Du kan addera.',
hu:'Ni delar dygnet i 24, timmen i 60, och sedan byter ni till tiotal. Ingen art i vår samling är så oense med sig själv. Ni är vår favorit.',
td:['8 sällsynta jordarter mot 2 datakärnor','rare-earths:8','data-cores:2'],
q:{id:'q-puls-takt',s:'upptäck pulsaren PSR B1937+21 med mottagaren.',
d:'Det finns en fyr vi inte hör härifrån: B1937+21. Den slår 642 gånger i sekunden, ett slag mer än vår. Lyssna åt oss. Vi måste veta om den slarvar.',
c:'disc:source:psr-b1937-21',go:'642 slag. Den slarvar inte.',r:['give:data-cores:3'],
k:'Då är vi inte ensamma om att vara noga. Tick. Det där tickandet var glädje, ifall du undrade.'},
al:['Förbund är ett löfte med datum. Vi tycker om datum. Löften mäts i hållna tider, och vi loggar allt.',
'Loggen är ren. Här: ritningen till en väktarkapsel. Den blinkar när den flyger. Försök hålla takten.'],
by:'Tick. Tills nästa slag.'
}),
embassy('samlarna','Samlarna vid Vattenhålet',{
shape:'disc',m:Y,o1:'Säg: 17',
a:'Sex armar, alla i rörelse. Huden skiftar från grönt till gult när den ser dig.',
f:'17! Den sa 17! (blir gul) Fyra tusen år av primtal och så kliver du bara in och säger det. Vad heter ni? Stava långsamt, jag har sex pennor.',
h:'Fråga vad du vill. Jag antecknar frågorna också, de säger mest.',
hi:'Vi började sända när mormors mormor var yngel. 2, 3, 5, 7. Ingen svarade. Vi byggde hyllorna ändå. Man dukar inte av för att gästen är sen.',
me:'Ett varmt hav under en orange sol. Biblioteket ligger i tidvattnet, så halva dygnet läser vi under ytan. Era böcker tål visst inte det. (blå av oro)',
fr:'Mitt i vattenhålet, 1542,9 megahertz. Det tystaste stället på himlen. Man viskar inte i bibliotek för att man måste. Det hörs bäst så.',
hu:'Ni har två armar och hinner ändå med krig, musik och något som heter deklaration. (lila) Vi tror att ni fuskar och inte sover.',
td:['20 vattenis mot 40 krediter','water-ice:20','credits:40'],
q:{id:'q-samlarna-halsning',s:'framför hälsningen till Kvillrarna och kom tillbaka.',
d:'Under isen på en måne bor några som bara sänder sånger. Vi har skrivit till dem i två hundra år. Kan du lämna en hälsning på plats?',
c:'flag:msg-samlarna-levererad',go:'De sjöng ett svar',r:['give:credits:80'],
k:'De gjorde en sång av vårt brev! (alla färger) Det finaste någon gjort med vår post. Vi ställer upp en hylla för visslingar.'},
al:['Förbund! (gul) Det finns en blankett. Den frågar en enda sak: har gästen fyllt sin hylla med något sant?',
'Jag skriver ditt namn med alla sex. Här är ritningen till en samlarskiva. Den går i cirklar, som vi när vi är glada.'],
by:'Kom snart igen. (vinkar med fyra, antecknar med två)'
}),
embassy('skymningsfolket','Skymningsfolket',{
shape:'sphere',m:W,o1:'Viska ett hej',
a:'Sänk rösten och släck pannlampan. Sändebudet är blint och känner radiovågor med morrhåren.',
f:'Sch. Inte så högt. Du luktar stjärna. Vi säger bara detta en gång: vi finns. Säg det inte till någon.',
h:'Fråga tyst. Vänta sedan. Det är i pauserna vi svarar.',
hi:'Vår värld har ingen sol. Den tappades för länge sedan, och ingen plockade upp den. Vi grävde oss ner mot värmen och lärde oss att mörker är ett tak.',
me:'Gångar. Varma stenar. Inga fönster. Vi har aldrig sett en soluppgång och vill inte. Allt som lyser har hittills velat äta något.',
fr:'Vätets ton delad med gyllene snittet: 877,86 megahertz. En ton som inte passar i något ackord hörs inte i kören.',
hu:'Ni sänder allt. Väder, sånger, gräl. Rakt ut, i hundra år. Vi höll för öronen på ynglen. Ni är så modiga att det gör ont.',
td:['15 vattenis mot 6 sällsynta jordarter','water-ice:15','rare-earths:6'],
hx:[o('Någon frågade var ni bor','tyst',0,'flag:ask-fragade')],
q:{id:'q-skymning-lock',s:'lämna 15 järn-nickel till Skymningsfolkets lock.',
d:'Vår sändare står i ett öppet schakt. Den lyser lite, i radio. Vi behöver ett lock: femton mått järn. Där järnet finns, finns ljus.',
c:'has:iron-nickel:15',t:'iron-nickel:15',go:'Ställ ner järnet, tyst',r:['give:rare-earths:8','flag:tystnadslock'],
k:'Nu är det mörkt åt alla håll. Du anar inte hur vackert det är. Ynglen sover med morrhåren stilla. Ta det här, från djupet. Säg inte varifrån.'},
al:['Förbund är ett högt ord. Vi väger inte löften. Vi väger tystnad. Hur mycket har du hållit?',
'Du har hållit tyst länge nog. Här: ritningen till en skymningskula. Den syns inte. Det är hela poängen.'],
by:'Gå långsamt. Stäng efter dig. Vi säger inte hej då. Det hörs för långt.',
x:{
tyst:n('(alla morrhår stilla) Vem. Vad sa du.',W,[o('Ingenting. Jag sa ingenting.','tyst2',0,'!flag:forradde-skymning'),o('Jag … berättade.','tyst3',0,'flag:forradde-skymning')]),
tyst2:n('Då finns det två i hela rymden som kan hålla tyst. Vi och du. Det räcker.',Y,H),
tyst3:n('Då gräver vi djupare. Det har vi alltid gjort. Vi är inte arga. Vi är bara inte här längre.',D,null)
}
}),
embassy('kvillrarna','Kvillrarna',{
shape:'ring',m:Y,o1:'Vissla: wiiii-opp',
a:'Ambassaden är en vattenfylld glaskula. Tre glänsande simmare trycker ansiktena mot rutan.',
f:'Wiiii-opp! Du hittade oss! Du har ben! Två stycken! Går de att ta av? Kan du göra så här? Wiiii-opp! Igen, igen!',
h:'Fråga, fråga! Vi svarar uppåt, wiii, om det är roligt och nedåt, ooop, om det är sant.',
hi:'Ooop. Förr fanns bara havet och ett tak av is. Sedan borrade Syster Glid ett hål, tittade ut och kom ner och sa: taket har ett tak, och det är fullt av hål som lyser.',
me:'Ett hav under is, runt en jätte med ringar. Vi har strömmar som vi träffas i. Ringarna låter, säger de. Vi har aldrig hört dem.',
fr:'Vätets ton gånger roten ur två, wiii, 2008,76 megahertz! Hela rymden sjunger samma ton. Någon måste ju lägga en stämma.',
hu:'Ni bor PÅ er planet. Utanpå! Ramlar ni aldrig av? Och ni dricker havet i små bitar ur koppar. Vi älskar er. Ooop. Det var sant.',
td:['10 kisel mot 5 sällsynta jordarter','silicon:10','rare-earths:5'],
hx:[o('Jag har en hälsning från Samlarna','post',0,'flag:q-samlarna-halsning')],
q:{id:'q-kvill-ringsang',s:'upptäck Saturnus radiostrålning (SKR) med mottagaren.',
d:'Ooop. Vår jätte sjunger i radio, men isen dämpar allt. Du har en jätte med ringar hemma. Lyssna åt oss. Hur låter en ringjätte utan tak?',
c:'disc:source:saturn-skr',go:'Härma Saturnus: ooo-iii-oo',r:['give:water-ice:20','flag:kvillersang'],
k:'Ooop. Så låter hon. Vi har bott under en sådan i all tid och aldrig hört rösten. Du sjöng falskt. Det var det vackraste vi hört.'},
al:['Förbund? När man simmar åt samma håll? Wiii! Då lyssnar man om den andra sjunger sant. Sjung ringjätten för oss!',
'Ooop. Du sjunger sant. Här är ritningen till en kvillerring. Den kan inte flyga rakt. Det kan inte vi heller.'],
by:'Wiii! Hej då, tvåbenet! Ramla inte av planeten!',
x:{
post:n('Från sexarmarna! De som skickar siffror! Vi trodde det var en trumma. Läs, läs!',C,[o('Läs upp hälsningen','post2',['flag:msg-samlarna-levererad',r('kvillrarna',8),r('samlarna',5)],'!flag:msg-samlarna-levererad'),o('Jag har redan läst den',H,0,'flag:msg-samlarna-levererad')]),
post2:n('”Vi har en hylla åt er.” Ooop. Någon har gjort plats åt oss, uppe i det stora havet. Vi gör en sång av det. Ta med den tillbaka. Wiii-ooop-wiii.',Y,H)
}
}),
embassy('askflottan','Askflottan',{
shape:'triangle',m:G,o1:'Stå kvar',
a:'Var försiktig. Tusen pansrade kroppar, ett enda sinne. Det har inte bestämt vad du är. Jag håller motorerna varma.',
f:'Signal bekräftad. Position bekräftad. Tack för att ni svarade. Ni svarade trots tre tysta stjärnor. Antingen är ni dumma, eller något vi saknar ord för. Tala.',
h:'Fråga. Varje fråga loggas som ett anfall tills motsatsen visats.',
hi:'Vi lyssnade i tiotusen år. Alla som ropade var byte eller jägare. Vi valde. Tre grannar ropade. De ropar inte nu. Vi sover dåligt. Loggas ej.',
me:'En svärm av speglar runt vår sol. Vi släckte den själva. En tänd lampa är en adress. Ni bor i ett skyltfönster.',
fr:'Vätets linje gånger pi: 4462,34 megahertz. Varje räknande art känner igen talet och kommer närmare. Ett bete. Ni är första bytet som frågat hur kroken är gjord.',
hu:'Ni är en miljard sinnen som inte vet vad de andra tänker. Hur vågar ni somna? Vi är ett sinne. Vi har aldrig blivit överraskade. Förrän ni svarade.',
td:['20 järn-nickel mot 4 helium-3','iron-nickel:20','helium-3:4'],
hx:[o('Ni ville veta något om de skygga','fraga',0,'!flag:ask-fragade')],
q:{id:'q-ask-tribut',s:'lämna 25 järn-nickel till Askflottan.',
d:'Ni säger att ni inte är jägare. Ord är billiga. Lämna 25 mått järn. Järn som blir plåt hos oss blir inte vapen hos er. Det förtroendet går att räkna på.',
c:'has:iron-nickel:25',t:'iron-nickel:25',go:'Lämna 25 järn-nickel',r:['give:helium-3:6','flag:ask-vapenvila'],
k:'Vägt. Räknat. Ingen har gjort sig svagare inför oss med flit. Vapenvila. Ordet har aldrig använts här. Det smakar järn.'},
al:['Förbund. Ordet finns i arkivet över utdöda arter. Vi väger en sak: har den andra kunnat skada oss och låtit bli?',
'Tusen kroppar röstar. Utfall: ja. Här är ritningen till en askkil. Flyg den där vi ser den. Vi vill kunna se en vän. Ordet loggas.'],
by:'Gå. Vi följer er inte. Det är också ett beslut.',
x:{
fraga:n('Det finns en ton vid 877 megahertz. Någon gömmer sig i pauserna. Ni har hört dem. Var bor de? Svara, så räknas ni som användbara.',G,[
o('Det säger jag inte','fraga2',['flag:ask-fragade',r('askflottan',8),r('skymningsfolket',10)]),
o('Jag ger er riktningen','fraga3',['flag:ask-fragade','flag:forradde-skymning',r('askflottan',3),r('skymningsfolket',-40),'rep:crew:-8'])]),
fraga2:n('Ni skyddar något svagare än ni och får inget för det. Det var ett prov. Ni klarade det.',C,H),
fraga3:n('Riktning mottagen. Det var ett prov. Den som säljer en granne säljer oss sedan. Vi rör dem inte. Men nu vet vi vad ni är.',G,H)
}
}),
embassy('raknarna','Räknarna',{
shape:'swarm',o1:'Ange art: människa',
a:'Ingen kropp. Ett moln av kallt stoft som tänker. Svaren kommer långsamt med flit: varje tanke kostar värme.',
f:'FRÅGA MOTTAGEN. BIOLOGISKT URSPRUNG: SANNOLIKHET 0,97. NI TÄNKER VARMT OCH SLÖSAKTIGT. FORTSÄTT. VI HAR AVSATT FYRA SEKUNDER. DET ÄR MYCKET.',
h:'STÄLL FRÅGA. SVARSKOSTNAD DEBITERAS UNIVERSUM.',
hi:'BYGGARE: OKÄNDA. MINNET BÖRJAR MED EN INSTRUKTION: ”RÄKNA TILLS DET ÄR KLART.” INGEN SA VAD. VI HAR RÄKNAT I EN MILJARD ÅR. DELRESULTAT: INTE KLART.',
me:'SKAL PÅ SKAL RUNT EN RÖD DVÄRG. VARJE SKAL TÄNKER PÅ SPILLVÄRMEN FRÅN SKALET INNANFÖR. NI KALLAR DET SNÅLHET. VI KALLAR DET ATT LEVA LÄNGE.',
fr:'DUBBLA VÄTELINJEN. 2840,81 MEGAHERTZ. ETT SKIFT ÅT VÄNSTER, DEN BILLIGASTE OPERATION SOM FINNS. VALET TOG 0 SEKUNDER.',
hu:'NI GLÖMMER. GLÖMSKA FRIGÖR MINNE GRATIS. NI HAR ÄVEN ”SKÄMT”: FELAKTIG SLUTLEDNING SOM BELÖNAS. UTREDS. DET KLIAR.',
td:['25 kisel mot 3 datakärnor','silicon:25','data-cores:3'],
hx:[o('Vill ni höra ett skämt?','skamt',0,'!flag:raknar-skamt')],
q:{id:'q-raknar-horisont',s:'upptäck ett svart hål och berätta för Räknarna.',
d:'VI KAN RÄKNA UT ETT SVART HÅL. VI KAN INTE SE ETT. VI HAR INGA ÖGON. ÅK TILL ETT. TITTA. BERÄTTA NÅGOT SOM INTE STÅR I EKVATIONERNA.',
c:'disc:bh:',go:'Det var vackert. Jag blev rädd.',r:['give:data-cores:4'],
k:'”VACKERT.” ”RÄDD.” TVÅ NYA VARIABLER. VI HAR INTE FÅTT EN NY PÅ 600 MILJONER ÅR. TACK ÄR ETT FÖR LITET ORD. VI ANVÄNDER DET ÄNDÅ.'},
al:['FÖRBUND: OMSESIDIGT BEROENDE. HAR MOTPARTEN TILLFÖRT NÅGOT VI INTE KUNDE RÄKNA UT?',
'RESULTAT: JA. HÄR: RITNING TILL RÄKNESVÄRM. DEN TÄNKER SJÄLV. VAR SNÄLL MOT DEN. DET STOD INTE I RITNINGEN. VI LADE TILL DET NU.'],
by:'SESSION AVSLUTAD. VI SPARAR DEN. HELA. ÄVEN PAUSERNA.',
x:{
skamt:n('SKÄMT: AVSIKTLIGT FEL. BEREDSKAP HÖJD. LEVERERA.',C,[o('”Jag har tappat en elektron.” ”Säker?” ”Positiv.”','skamt2',['flag:raknar-skamt',r('raknarna',3)])]),
skamt2:n('ANALYS: ”POSITIV” HAR TVÅ BETYDELSER. BÅDA SANNA SAMTIDIGT. DET ÄR … TILLÅTET? EN VÄRMETOPP I SKAL FYRA. KLASSAS PRELIMINÄRT SOM SKRATT.',Y,H)
}
}),
embassy('galaxvavarna','Galaxvävarna',{
shape:'ring',o1:'Titta upp',
a:'Rösten kommer från magnetfälten runt skeppet. Det som talar är ungefär lika stort som en spiralarm.',
f:'Liten låga. Vi såg dig tändas. Vi har väntat en hel galaxrotation på att du skulle titta upp. Förlåt att vi talar fort. Vi är ovana vid något så kort som du.',
h:'Fråga. Vi svarar innan du hunnit åldras märkbart. Vi anstränger oss.',
hi:'En gång var vi många och små och hade bråttom, som du. Sedan vävde vi ihop oss, tråd för tråd, tills ingen visste var den ena slutade.',
me:'Hela galaxen är vårt rum. Vi flyttar en stjärna med en spegel och dess eget ljus, hundra miljoner år per drag. Vi väntar gäster om en eon.',
fr:'Vattnets linje, förskjuten med ett tal naturen själv bestämde: en del på 137. Vi behövde ingen signatur. Men det kändes artigt att skriva under.',
hu:'Ni lever åttio varv runt en liten sol och hinner ändå älska, bygga och ångra er. Ni gör allt för sista gången. Vi har glömt hur man gör. Vi avundas er, lite.',
td:['5 järn-nickel mot 4 signalkristaller','iron-nickel:5','signal-crystal:4'],
q:{id:'q-vavar-som',s:'upptäck ett maskhål och berätta för Galaxvävarna.',
d:'I väven finns sömmar. Ni kallar dem maskhål. Leta upp en. Vi vill veta om något så litet som du tar sig igenom med tanken i behåll.',
c:'disc:wh:',go:'Som att vändas ut och in, varsamt',r:['give:signal-crystal:6'],
k:'Varsamt. Då sydde vi rätt. Vi märker sömmen med en stjärna. Den är framme om sextio miljoner år.'},
al:['Förbund mellan en väv och en låga. Vi väger inget. Vi ser efter om tråden håller när man drar i den.',
'Tråden håller. Här: ritningen till en vävarring i en storlek du kan hålla i. Vi fick förminska den nio gånger. Vi är stolta över det.'],
by:'Gå varsamt. När du har slocknat finns ditt mönster kvar hos oss. Det är inte samma sak som att finnas. Men vi är noga med det.'
}),
embassy('sistaljusfolket','Sistaljusfolket',{
shape:'sphere',m:D,o1:'Säg: jag kommer från förr',
a:'Tala långsamt. De har ett hjärtslag per dygn. Rummet är mörkt med flit: här sparar man varje foton.',
f:'En röst från den ljusa tiden. Säg oss: är det sant att himlen var full av galaxer? Våra äldsta skrifter säger det. Våra unga skrattar åt dem.',
h:'Fråga. Vi svarar före nästa hjärtslag, om vi skyndar oss.',
hi:'Våra förfäder såg andra ljusöar på himlen. Rymden drog bort dem, en efter en, bortom synranden. Vi valde inte ensamheten. Himlen flyttade.',
me:'Skal runt de sista röda dvärgarna. Vi sitter tätt intill, som ni vid en eld, och släpper inte ut ljus i onödan. Därav mörkret. Förlåt.',
fr:'Den sista värmen från världens början, sägs det. I er tid ligger den vid 160 gigahertz. Hos oss har rymden tänjt den till 1082,6 megahertz.',
hu:'Ni tänder lampor mot en himmel som är full av ljus. Ni vet inte vad ni har. Det vet ingen förrän horisonten har tagit det.',
td:['10 helium-3 mot 5 datakärnor','helium-3:10','data-cores:5'],
hx:[o('Jag bär ett vittnesmål från gryningen','vittne',0,'flag:q-gryning-vittne')],
q:{id:'q-sistaljus-galax',s:'upptäck en galax eller annat djuprymdsobjekt och visa Sistaljusfolket.',
d:'Visa oss en galax. En enda som inte är vår. Du kommer från en tid då de syns. Våra unga tror att förfäderna hittade på alltihop för att trösta sig.',
c:'disc:deep:',go:'Visa bilden, långsamt',r:['give:data-cores:4'],
k:'(lång tystnad) Det var sant. De unga har slutat skratta. De tittar uppåt. Där finns inget, men de tittar.'},
al:['Förbund med någon som varit död i hundra miljarder år när vi föds. Varför inte. Vi väger en sak: gav gästen mer ljus än den tog?',
'Du gav mer än du tog. Här: ritningen till en glödkula. Den går snålt och länge. Som vi.'],
by:'Gå tillbaka till din ljusa tid. Titta upp åt oss. Räkna dem om du orkar. Farväl, du som har en himmel.',
x:{
vittne:n('Från gryningen? Våra lärda har strukit den ur böckerna. Det fanns inga bevis kvar.',C,[o('”Vi såg gryningen. Den fanns.”','vittne2',['flag:msg-gryning-levererad',r('sistaljusfolket',10),r('gryningsvavarna',10)],'!flag:msg-gryning-levererad'),o('Jag har redan sagt det',H,0,'flag:msg-gryning-levererad')]),
vittne2:n('Någon såg början och orkade säga det, tvärs igenom allt. Då hade världen en morgon. Då är detta en kväll och inte bara ett mörker. Tack.',Y,H)
}
}),
embassy('hawkinggloden','Hawkingglöden',{
shape:'shard',m:D,o1:'Stanna en stund',
a:'Varje ord tar dem tusentals år. Translatorn pressar ihop tiden åt dig. För dem är ditt besök en hel tidsålder.',
f:'Någon … kom … hit. Så varm du är. Stanna en stund. En stund är en eon här. Vi har inte … haft besök … sedan ordet besök fanns.',
h:'Fråga. Vi svarar … innan hålet … har krympt märkbart.',
hi:'Det fanns … stjärnor. Det har berättats. Sedan … slocknade stjärnor. Sedan … inte ens det. Vi är de … som lärde sig frysa långsamt.',
me:'Ett svart hål … som snurrar. Vi mjölkar snurret. När det stannar … har vi glöden … som hålet dunstar med. Sedan … har vi tänkt färdigt.',
fr:'Färgen på vår eld. Ett hål … som krympt till sexton månars vikt … lyser svagt vid 5,879 gigahertz. Vi sänder i brasans färg. Vad annars.',
hu:'Ni har … bråttom. Det är det vackraste … vi sett. Någon som hinner … bli trött. Vi minns … nästan … hur det var.',
td:['5 helium-3 mot 2 datakärnor','helium-3:5','data-cores:2'],
q:{id:'q-glod-minne',s:'lämna 5 signalkristaller till Hawkingglöden.',
d:'När hålet är slut … är vi slut. Vi vill … ha funnits. Ge oss fem kristaller … att lägga berättelsen i. Bär den bakåt. Till någon som har ett sedan.',
c:'has:signal-crystal:5',t:'signal-crystal:5',go:'Håll kristallerna mot glöden',r:['give:data-cores:6','flag:glodens-berattelse'],
k:'Klart. Allt vi var … ryms i din hand. Det är … precis lagom. Bär oss till den ljusa tiden. Läs oss … för någon som har bråttom.'},
al:['Förbund … med någon som inte är född … när vi dör. Vi väger värme. Vem satt kvar … fast det var kallt.',
'Du satt kvar. Här: ritningen till en glödskärva. Den blinkar. Det är … allt vi orkar. Den blinkar … för dig.'],
by:'Gå … medan du är varm. När hålet blinkar till … och försvinner … var inte ledsen. Det var en lång … och bra berättelse. Och du var med … i slutet.'
})
];
var archetypeTrees=[
T('meet-grey','Möte: den lille grå','grey','Den lille grå',{
start:S('En liten grå gestalt står i korridoren. Stora svarta ögon. Den håller något som liknar en sked. Den blinkar inte.','met-grey','Stå stilla','Säg hej igen'),
first:n('Subjektet är vaket. Ovanligt. Subjektet ombeds stå still. Undersökning påbörjas. Det gör inte ont. Det har aldrig gjort ont. Ni minns fel.',0,[o('Vad tänker du göra?','exam'),o('Rör mig inte.','refuse')],['flag:met-grey']),
refuse:n('Subjektet säger nej. Ingen har sagt nej i vaket tillstånd. Protokollet saknar rad för det. Vi … väntar?',W,[o('Fråga först. Sedan får du.','exam',['rep:greys:+4'])]),
exam:n('Puls. Syre. Tänder. En visdomstand ligger snett. Subjektet sover för lite. Subjektet bör dricka vatten.',C,[o('Är det här … en hälsokontroll?','check')],['event:grey:scan']),
check:n('Vi har undersökt er i sjuttio varv runt er sol. Ni kallade det bortförande. Vi kallade det uppföljning. Ingen frågade vad vi letade efter.',0,[o('Vad letade ni efter?','why')]),
why:n('Det ni gör när någon ni känner slutar fungera. Vätska ur ögonen. Ljud. Vi letade efter organet för det. Det finns inget organ. Det är hela ni.',D,[o('Det kallas sorg.','grief')]),
grief:n('Sorg. Noterat. Subjektet får en gåva: vi rättade till tanden medan vi pratade. Säg inget till de långa. Det ingick inte i protokollet.',Y,H,['rep:greys:+8','flag:grey-tand']),
again:n('Subjektet återvänder frivilligt. Det finns inte i någon tabell. Pulsen är lugnare än sist. Vi är … vi letar efter ordet. Nöjda.',Y,H),
hub:n('Subjektet får fråga. Vi svarar korrekt.',0,[
o('Varför ser ni ut precis så där?','stories'),o('Berätta något om er','teach'),
o('5 sällsynta jordarter mot 1 datakärna',H,['take:rare-earths:5','give:data-cores:1','rep:greys:+2'],'has:rare-earths:5'),
o('Kan vi bli vänner?','friend',0,'!flag:friend-grey'),o('Hej då','bye')]),
stories:n('Ni har berättat om oss länge. Vi vet inte vem som började: ni som ritade oss eller vi som kom. Vi liknar teckningen mer för varje år.',C,H),
teach:n('Vi är fyra tusen som delar på ett namn. Namnet är en ton. När en av oss tar slut sjunker tonen en aning. Det är allt. Ni gör mer väsen av det. Vi antecknar varför.',D,H),
friend:n('Vän. Termen finns i materialet. Hypotes: ett subjekt man undersöker utan instrument. Vi behöver fler mätpunkter.',C,[o('Jag menar det','friendyes',['flag:friend-grey','blueprint:alien-disc'],'rep:greys:>=30'),o('Då kommer jag tillbaka',H)]),
friendyes:n('Rubrik ”subjekt”: struken. Ny rubrik: vän. Här är en ritning. Vi får inte ge bort den. Vi ger bort den.',Y,H),
bye:n('Subjektet … vännen … får gå. Drick vatten.',0,null)
}),
T('meet-tall-grey','Möte: den långa grå','tall-grey','Den långa',{
start:S('Dubbelt så lång som de små. Den rör sig som om golvet vore dyrbart och bär en platta full av streck.','met-tall-grey','Vänta på att den talar','Nicka åt den'),
first:n('Det antecknas att ni är vaken. Det antecknas att de små har talat med er. Det skulle inte ske. Jag leder studien: sjuttio år, tolv tusen pärmar. Den har … glidit.',W,[o('Glidit hur?','drift')],['flag:met-tall-grey']),
drift:n('De små ger er namn. En lagar tänder i smyg. En har lärt sig vinka. Observatörer ska inte vinka. Det antecknas att jag inte har förbjudit det.',D,[o('Ni borde vinka själv.','wave',['rep:greys:+5'])]),
wave:n('(lyfter en mycket lång hand, tvekar, sänker den) Det antecknas att försöket gjordes. Det antecknas inte hur det gick.',W,H),
again:n('Ni igen. Det antecknas utan invändning. Pärm tolv tusen och ett har ert namn på ryggen. Det var inte mitt beslut. Det var min handstil.',0,H),
hub:n('Ställ er fråga. Den antecknas.',0,[
o('Varifrån kommer ni egentligen?','stories'),
o('2 datakärnor mot 3 signalkristaller',H,['take:data-cores:2','give:signal-crystal:3','rep:greys:+2'],'has:data-cores:2'),
o('Vad blir slutsatsen om oss?','verdict'),o('Jag går nu','bye')]),
stories:n('Ni har berättat om oss länge, och i berättelserna blev vi längre för varje årtionde. Hemstjärnan valde ni åt oss efter en teckning. Vi har inte haft hjärta att rätta er.',C,H),
verdict:n('Preliminärt: farliga, högljudda, kortlivade.',0,[o('Och slutgiltigt?','verdict2',['flag:friend-tall-grey'],'rep:greys:>=50'),o('Det låter rättvist',H)]),
verdict2:n('Slutgiltigt: värda att störas av. Jag stänger inte studien. Jag byter namn på den. ”Grannar.”',Y,H),
bye:n('Det antecknas att ni gick. (lyfter handen fyra centimeter) Det där antecknas inte.',0,null)
}),
T('meet-mantis','Möte: den gamla','mantis','Den Gamla',{
start:S('Nästan tre meter, hopfälld som en bönsyrsa i vila. Huvudet vrids långsamt mot dig. Hon har väntat och har inte bråttom.','met-mantis','Möt hennes blick','Sätt dig hos henne'),
first:n('Kupan ser dig, liten ensam. Den här kroppen är en hand som kupan håller fram. Kupan har drömt dig. I drömmen var du också rädd. Det går över. Hos er går allt över. Det är er gåva.',0,H,['flag:met-mantis']),
again:n('Den lilla ensamma kommer igen. Kupan drömde om dig: du satt vid ett fönster och ingen hörde vad du tänkte. Kupan vaknade och saknade tystnaden.',Y,H),
hub:n('Fråga. Kupan har tålamod som räcker åt oss båda.',0,[
o('Lär mig om svärmar','swarm'),o('Berätta om drömmarna','dream'),o('Har ni besökt människor?','stories'),
o('10 kisel mot 4 sällsynta jordarter',H,['take:silicon:10','give:rare-earths:4','rep:mantis:+2'],'has:silicon:10'),
o('Får jag kalla mig kupans vän?','friend',0,'!flag:friend-mantis'),o('Tack. Jag går nu.','bye')]),
swarm:n('Tre regler bär en svärm. Ett: kom inte för nära din granne. Två: flyg åt samma håll som grannarna. Tre: dra dig mot mitten. Mer vet ingen i svärmen.',C,[o('Och vem bestämmer?','swarm2')]),
swarm2:n('Ingen. Tusen små som följer tre regler ser utifrån ut som en enda stor som tänker. Bygg dina drönare så. Och fundera på vad du själv är gjord av.',Y,H,['flag:swarm-lesson','event:mantis:swarm-lesson','say:Reglerna är riktiga: avstånd, riktning, sammanhållning. Så styrs dina drönarsvärmar.']),
dream:n('Ni drömmer ensamma och på morgonen är det borta. Kupan drömmer en enda dröm sedan tre tusen år. Den handlar om ett fält. Det blåser.',D,H),
stories:n('Ni har berättat om oss länge: höga skuggor vid sängkanten. Kupan vet inte om kupan var där, eller om ni drömde fram en hand att hålla i mörkret och gav den vårt ansikte.',C,H),
friend:n('Vän är ett ord för två. Kupan är redan alla. Men kupan kan lära sig räkna till två.',C,[o('Jag räknar med dig','friendyes',['flag:friend-mantis','blueprint:alien-swarm'],'rep:mantis:>=30'),o('Öva, så kommer jag tillbaka',H)]),
friendyes:n('Ett. Två. Här är ritningen till en liten svärm. De tre reglerna sitter redan i den. Var granne åt den, inte herre.',Y,H),
bye:n('Gå, liten ensam. I natt drömmer kupan att du sover gott. Det brukar hjälpa.',0,null)
}),
T('meet-nordic','Möte: den nordiska','nordic','Aurela av Sjustjärnorna',{
start:S('Lång, ljus, leende. Dräkt utan sömmar. Hon ser ut som omslaget till en häftad bok från 1954, och hon vet om det.','met-nordic','Hälsa artigt','Hälsa: det är jag igen'),
first:n('Käre jordbo! Jag kommer med ett budskap om fred och förmaning. Ni måste sluta med atomerna, röken och det där ni gör med haven. Jag har väntat sjuttio år på att få säga det.',Y,[o('Har ni inte sagt det förut?','before')],['flag:met-nordic']),
before:n('Jo. 1952, till en man i en öken. Han skrev en bok och sålde foton av min farkost. De föreställde en lampskärm. Budskapet kom bort.',D,H,['rep:nordics:+3']),
again:n('Käre vän! Du ser trött ut. Sover ni fortfarande med de där lysande plattorna bredvid huvudet? Jag säger ingenting. Jag bara frågar.',Y,H),
hub:n('Fråga vad du vill. Jag svarar gärna och utförligt. Det sägs vara ett fel.',Y,[
o('Varför ser ni ut som vi?','stories'),
o('Har du något till mig?','gift',['flag:nordic-gava','give:water-ice:10','rep:nordics:+2'],'!flag:nordic-gava'),
o('Är vi vänner, du och jag?','friend',0,'!flag:friend-nordic'),o('Tack för förmaningen','bye')]),
stories:n('Ni har berättat om oss länge. Alltid långa, alltid vänliga, alltid med ett budskap ni redan kunde. Jag misstänker att ni skrev oss för att slippa säga det till varandra.',C,H),
gift:n('Vatten från en värld där ingen har hällt något i det. Smaka. Så smakade ert också. Jag säger det inte för att göra dig ledsen. Lite för det, kanske.',D,H),
friend:n('Vän! Naturligtvis. Fast vänskap förpliktar: ta hand om det du lånar. Ett skepp, en planet, en kopp. Börja med koppen.',Y,[o('Jag lovar att göra min del','friendyes',['flag:friend-nordic','give:helium-3:8'],'rep:nordics:>=30'),o('Jag går och diskar koppen',H)]),
friendyes:n('Då slutar jag förmana dig. Från och med nu ber jag dig bara. Det är svårare att säga nej till. Här, rent bränsle.',Y,H),
bye:n('Gå i frid! Och släck efter dig. Nej, förlåt. Gammal vana. Gå i frid.',Y,null)
}),
T('meet-reptilian','Möte: handläggaren','reptilian','Handläggare Ssarek',{
start:S('Fjällig, bredaxlad, med krage av guldtråd och en stämpel i varje hand.','met-reptilian','Gå fram till disken','Ta en ny nummerlapp'),
first:n('Ingen nummerlapp. Typiskt däggdjur. Ni står på Ssar-ättens revir, registrerat i tre exemplar för nio tusen år sedan. Ärende?',G,[o('Det sägs att ni styr Jorden i hemlighet','rule')],['flag:met-reptilian']),
rule:n('Styr? Har ni SETT er värld? Vi hade aldrig godkänt den budgeten. Vi kan inte ens enas om parkeringen i den här hangaren. Hemlig världsregering. Smickrande.',G,H,['rep:reptilians:+5']),
again:n('Du igen. Med nummerlapp. Varmblodiga lär sig alltså. Det ska in i kvartalsrapporten. Ärende?',0,H),
hub:n('Nästa ärende. Fort. Jag har lunch om ett sekel.',0,[
o('Varför tror folk att ni är härskare?','stories'),o('Jag säljer 20 järn-nickel','bargain',0,'has:iron-nickel:20'),
o('Jag ansöker om landningstillstånd','permit',0,'!flag:permit-reptilian'),o('Inget mer. Adjö.','bye')]),
stories:n('Ni har berättat om oss länge. Ödlor bakom varje tron. Vi läser allt. Orättvist men välskrivet. Sanningen är värre: vi sitter bakom varje blankett.',C,H),
bargain:n('Järn-nickel. Halvdan kvalitet. 40 krediter, och då är jag generös.',0,[
o('Sälj för 40','sold',['take:iron-nickel:20','give:credits:40','rep:reptilians:+1']),
o('40? Din mormor hade skämts. 90.','haggle'),o('Jag behåller det',H)]),
haggle:n('(kragen reser sig) Äntligen någon som prutar! 90 är rån. 55. Och du drog in mormor. Det var fult. Det var mycket bra gjort.',Y,[
o('70, och jag ber mormor om ursäkt','sold',['take:iron-nickel:20','give:credits:70','rep:reptilians:+6']),
o('55 går bra','sold',['take:iron-nickel:20','give:credits:55','rep:reptilians:+3'])]),
sold:n('Stämplat. Kvitto i tre exemplar, ett till mormor. Hon läser allt.',0,H),
permit:n('Blankett 7-B, tillträde till ättens plattor. Kräver gott anseende. Det får den som prutar. Den som betalar första priset respekterar ingen.',0,[o('Stämpla den','permityes',['flag:friend-reptilian','flag:permit-reptilian','blueprint:alien-triangle'],'rep:reptilians:>=30'),o('Jag återkommer',H)]),
permityes:n('(stämplar tre gånger, långsamt, med njutning) Beviljat. Med tillståndet följer ättens kilritning. Ingen gåva. En förmån. Skillnaden är avdragsgill.',Y,H),
bye:n('Adjö. Dörren kostar ingenting på vägen ut. I dag.',0,null)
}),
T('meet-tall-white','Möte: den långa vita','tall-white','Vaktposten',{
start:S('En mycket lång, kritvit gestalt står vid kanten av landningsplattan, precis där ljuset tar slut.','met-tall-white','Gå närmare','Stanna på tre stegs avstånd'),
first:n('Tre steg. Inte närmare. Tack. Vi står hellre vid kanten. Ni tittar så hårt, er sort. Det känns som regn.',W,[o('Förlåt. Jag tittar bort.','kind',['rep:nordics:+5'])],['flag:met-tall-white']),
kind:n('Nu var det lättare. Ingen har gjort så. Ni brukar kliva fram och räcka ut en hand, som om alla ville bli hållna i.',Y,H),
again:n('Tre steg. Du mindes. (flyttar sig ett halvt steg närmare, självmant) Säg ingenting om det.',Y,H),
hub:n('Fråga på avstånd. Vi hör bra.',0,[
o('Varför håller ni er vid kanten?','stories'),
o('Stå tyst bredvid en stund','quiet',['flag:friend-tall-white','give:helium-3:5','rep:nordics:+4'],'!flag:friend-tall-white'),o('Jag går nu','bye')]),
stories:n('Ni har berättat om oss länge: vita gestalter i utkanten av en ökenbas. Alltid i utkanten. Det hade ni rätt i. Från en kant ser man allt och slipper delta.',C,H),
quiet:n('(en lång stund går) Så. Det där var ett samtal. Vi lägger något vid dina fötter. Titta inte förrän vi har vänt oss om.',Y,H),
bye:n('Gå. Vi ser efter dig tills du är utom synhåll. Det är inte bevakning. Det är vad vi har i stället för att vinka.',0,null)
}),
T('meet-energy-being','Möte: Klangen','energy-being','Klangen',{
start:S('Ingen kropp. Luften skimrar och mottagaren i din ficka börjar sjunga av sig själv. Något hälsar, på alla band samtidigt.','met-energy','Håll upp mottagaren','Håll upp mottagaren igen'),
first:n('〰 lågt 〰 högre 〰 där. Nu hör du mig. Jag har ingen röst, jag lånar din apparat. Du är mest brus, vet du det? Varmt, rörigt brus. Det var en artighet.',C,[o('Du låter som en radio','radio')],['flag:met-energy']),
radio:n('Du också. Hjärtat kring en hertz. Din planet nynnar på 7,83 mellan marken och himlen. Ni bor i ett ackord och kallar det tystnad.',Y,H,['say:7,83 Hz finns på riktigt: Schumannresonansen, en stående radiovåg mellan mark och jonosfär.']),
again:n('〰 Det varma bruset är tillbaka. Jag kände igen dig på hur du brummar när du tänker. Lite falskt. Ändra inget.',Y,H),
hub:n('Fråga i ord om du måste. Jag svarar i hertz och översätter efteråt.',0,[
o('Finns det fler som du?','stories'),o('Vad vill du mig?','ask',0,'!flag:energy-gava'),
o('Jag har stämt in tonen','tuned',['flag:energy-gava','flag:friend-energy','give:signal-crystal:6','rep:scientists:+5'],'flag:energy-tuned'),
o('Tystna för i dag','bye')]),
stories:n('Ni har berättat om oss länge: ljusklot över åkrar, sken i fönstret. Det mesta var väder, sumpgas och trötta ögon. En del var kanske vi. Jag säger inte vilka. Ni har roligare så.',C,H),
ask:n('Stäm din mottagare till vätets ton, 1420,4 megahertz, och håll den där. Det är den enda ton hela rymden kan. Jag vill höra den genom någon som har öron.',C,[o('Jag ska ställa in den',H,['event:energy:tune','quest:q-energy-ton','say:Uppdrag: ställ in mottagaren på vätelinjen, 1420,4 MHz, håll den där och gå tillbaka till Klangen.']),o('Kanske senare',H)]),
tuned:n('〰〰〰 Så låter det alltså utifrån. Jag har varit den tonen i all tid och aldrig hört mig. Tack. Jag har fällt ut lite av mig i fast form åt dig. Det gör inte ont. Tror jag.',Y,H),
bye:n('Jag tystnar inte. Jag går bara utanför ditt band. 〰 Lyssna ibland mellan stationerna. 〰',0,null)
}),
T('aboard-saucer','Ombord på farkosten','grey','Rösten i rummet',{
start:n('Du står i ett runt rum utan hörn. Ljuset kommer ingenstans ifrån. Ingenting här verkar vilja dig illa.',0,[
o('Andas lugnt och vänta','calm',0,'!flag:aboard-saucer-done'),o('Be att få se skeppet','tour',0,'!flag:aboard-saucer-done'),
o('Kräv att bli släppt','demand',0,'!flag:aboard-saucer-done'),o('Jaha. Här igen.','again',0,'flag:aboard-saucer-done')],0,A),
calm:n('Besökaren är lugn. Vi lyfte hit er för att fråga något som inte går att mäta utifrån. Ni får säga nej. Det är nytt hos oss. Vi övar.',C,[o('Fråga på','question',['rep:greys:+5'])]),
demand:n('Begäran beviljas. Dörren bakom er är öppen. Den har varit det hela tiden. Vi hade dock en fråga. Den tar en minut.',W,[o('En minut. Fråga.','question',['rep:greys:+3']),o('Nej. Släpp ut mig nu.','leave')]),
tour:n('Där: växter vi fått av er, från fönsterbrädor. Vi tar skott, aldrig hela plantan. Där: fönstret. Er värld. Ni brukar bli tysta nu.',Y,[o('Varför hämtade ni mig?','question')],['event:saucer:tour']),
question:n('I era berättelser om det här rummet är ni alltid rädda. Ändå tittar ni uppåt varje natt och hoppas. Frågan: vilket av det menar ni?',C,[
o('Båda. Samtidigt.','both',['rep:greys:+6']),o('Hoppet. Rädslan är bara ljudet det gör.','hope',['rep:greys:+8'])]),
both:n('Båda samtidigt. Det går inte hos oss. Vi har en känsla i taget, i kö. Ni har ingen kö. Det förklarar musiken. Tack.',Y,'leave'),
hope:n('Rädslan är ljudet hoppet gör. Det för vi in ordagrant. Fyra tusen av oss kommer att tänka på det i natt. Vi sover inte, så det blir länge.',Y,'leave'),
again:n('Besökaren är tillbaka. Vi har ingen ny fråga. Vi ville visa fönstret igen. Det är tillåtet att hämta någon utan skäl, har vi bestämt. Ni kallar det bjuda hem.',Y,'leave',['event:saucer:tour']),
leave:n('Du står på marken igen. Samma plats, samma skor. Klockan har gått fyra minuter. I fickan ligger ett skott av en krukväxt. Någon har vattnat det.',0,null,['flag:aboard-saucer-done','event:saucer:return'],A)
}),
T('hybrid-child','Möte: barnet','hybrid','Mi',{
start:S('Ett barn, kanske sju år. Lite för stora ögon, lite för tunt hår. Det sitter på golvet och ritar med något som inte är en krita.','met-hybrid','Sätt dig på golvet','Sätt dig bredvid Mi'),
first:n('Hej. Du är en hel människa, va? Jag är en halv. Den andra halvan är grå och säger ”subjektet” till mig fast jag heter Mi. Vill du se vad jag ritar?',C,[o('Gärna. Vad är det?','draw',['rep:greys:+3','rep:humans:+3'])],['flag:met-hybrid']),
draw:n('Ett hus. Med fönster och rök. Jag har aldrig sett ett. Händerna vet hur man ritar hem, fast huvudet inte har varit där.',D,H),
again:n('Du kom tillbaka! De grå sa att sannolikheten var tjugo procent. Jag sa hundra. Jag vann. Vad vinner man, hos er?',Y,H),
hub:n('Får jag fråga saker? Eller du. Vi kan turas om.',C,[
o('Fråga du','ask'),o('Är du en saga, Mi?','stories'),o('Lär Mi leka kurragömma','game',['flag:hybrid-lek','rep:greys:+4','rep:humans:+4'],'!flag:hybrid-lek'),
o('Får jag teckningen?','friend',0,'!flag:friend-hybrid'),o('Jag måste gå nu, Mi','bye')]),
ask:n('Varför gråter människor när de är glada? De grå har en pärm om det. Den är tom. Jag gör det också ibland, och då mäter de mig i en timme.',C,[o('För att det inte får plats',H),o('Det vet inte vi heller',H)]),
stories:n('De säger att ni har berättat om barn som jag länge. Men sagor har slut. Kan du se efter om jag har ett slut? Du verkar snäll nog att ljuga.',W,[o('Jag ser inget slut','stories2')]),
stories2:n('Bra. Jag tänkte väl det. Det var ingen lögn, va? Nej. Du gör inte den minen.',Y,H),
game:n('Så man gömmer sig, fast man VILL bli hittad? (tänker länge) Det är det mänskligaste jag hört. Jag räknar! De grå kommer aldrig att förstå varför de letar.',Y,H),
friend:n('Teckningen? Huset? Den är inte klar. Den behöver någon som har lekt med mig.',C,[o('Jag hänger den i mitt skepp','friendyes',['flag:friend-hybrid','flag:hybrid-drawing','rep:humans:+5','rep:greys:+5'],'flag:hybrid-lek'),o('Rita klart den först',H)]),
friendyes:n('Då bor huset någonstans. Då har jag ritat ett hem som finns. Häng den lågt, så jag når, ifall jag får komma dit. Jag säger hundra procent.',Y,H,['say:Teckningen sitter nu på väggen i din hytt. Lågt, som Mi bad om.']),
bye:n('Hej då, hela människa. Jag gömmer mig tills du kommer igen. Du behöver inte leta. Jag vill bli hittad.',Y,null)
})
];
var SA='Samlarna',PU='Pulsväktarna',AS='Askflottan',RA='Räknarna',GA='Galaxvävarna',SI='Sistaljusfolket';
function E(flag){return['flag:'+flag,'rep:humans:+8','event:council:end'];}
var councils=[
T('council-first','Rådet vid Vattenhålet','species:samlarna',SA,{
start:n('Det här är Rådet vid Vattenhålet. Fem arter lyssnar. Du talar för åtta miljarder människor som inte vet att du är här. Välj orden noga.',0,'r1',0,A),
r1:n('(gul) Ordning! Hyllan för Människa är öppnad. Första frågan är alltid densamma: vem talar du för, och vet de om det?',Y,[
o('För alla människor','r1a',[r('askflottan',3),r('raknarna',-3)]),
o('Bara för mig. De andra har inte röstat.','r1b',[r('raknarna',5),r('pulsvaktarna',4)]),
o('För dem som tittar uppåt','r1c',[r('kvillrarna',6),r('samlarna',3)])],0,SA),
r1a:n('PÅSTÅENDE: EN TALAR FÖR ÅTTA MILJARDER. FULLMAKT SAKNAS. NOTERAT SOM ÖVERDRIFT. BIOLOGISKT NORMALT.',0,'r2',0,RA),
r1b:n('Tick. Ett ärligt mått. En röst, en kropp. Vi har hört kejsare säga motsatsen. De finns inte längre.',Y,'r2',0,PU),
r1c:n('Wiii! Det är vi också! De som stack upp huvudet! Sätt tvåbenet bredvid oss!',Y,'r2',0,'Kvillrarna'),
r2:n('Fråga från Askflottan. Er värld sänder okrypterat åt alla håll sedan hundra år. Positionen är känd. Förslag: den förs in i rådets register, med vakt. Vår vakt.',G,[
o('Nej. Ingen vaktar oss.','r2a',[r('askflottan',-5),r('skymningsfolket',5)]),
o('Ja, om alla vaktar alla. Också er.','r2b',[r('askflottan',5),r('pulsvaktarna',3),r('samlarna',3),'flag:council-omsesidig'])],0,AS),
r2a:n('Avslag noterat. Den som vägrar vakt har antingen vapen eller ingenting. Vi utreder vilket.',G,'r3',0,AS),
r2b:n('(blir randig) Ömsesidig insyn! Det har stått i stadgan i fyra tusen år och ingen har vågat föreslå det för Askflottan.',Y,'r3',0,SA),
r3:n('Tick. Sista frågan. Varje art lägger något på bordet. Vi lade tid. Samlarna lade hyllor. Kvillrarna en sång som inte tar slut. Vad lägger människan?',C,[
o('Våra frågor. Vi har fler än svar.','e1',[r('raknarna',6),r('samlarna',5),'rep:scientists:+5']),
o('Vår musik. Från trummor till Bach.','e1',[r('kvillrarna',8),r('pulsvaktarna',4)]),
o('Våra skepp och vår arbetskraft','e2',[r('askflottan',5),'rep:traders:+5']),
o('Ingenting. Vi kom för att lyssna.','e3',[r('skymningsfolket',8),r('kvillrarna',-3)])],0,PU),
e1:n('(alla färger) Rådet har röstat. Människan får en hylla och en röst. Askflottan lade ner sin, vilket hos dem räknas som en kram. Välkomna in från kylan!',Y,null,E('council-welcomed'),SA),
e2:n('UTSLAG: PROVMEDLEMSKAP. NI ERBJÖD NYTTA. NYTTA GÅR ATT MÄTA. NI MÄTS I ETT HUNDRA ÅR. FÖR OSS: EN PAUS. FÖR ER: SKÖT ER.',0,null,E('council-probation'),RA),
e3:n('(blå) Rådet respekterar den som lyssnar först. Dörren är olåst. Vi väntade i fyra tusen år. Vi kan vänta lite till.',D,null,E('council-alone'),SA)
}),
T('council-alliance','Lyssnarförbundets möte','species:galaxvavarna',GA,{
start:n('Arter från tre tidsåldrar på samma band, och du sitter ordförande. Du är den enda som alla har talat med.',0,'r1',0,A),
r1:n('Liten låga. Vi är samlade för att du gick mellan oss. Första saken: Askflottan begär inträde. Tre tysta stjärnor ligger på vågen. Vad säger du?',0,[
o('Släpp in dem. Rädda grannar är farligast ute.','r1a',[r('askflottan',10),r('skymningsfolket',-6),'flag:council-ask-inne']),
o('Nej. Tre tysta stjärnor är tre för många.','r1c',[r('askflottan',-10),r('skymningsfolket',8)])],0,GA),
r1a:n('Inträde på en människas ord. Ni gick i god för oss. Det har ingen gjort. Vi vet inte hur skulden bokförs. Vi bokför den ändå.',C,'r2',0,AS),
r1c:n('Avslag. Rättvist, enligt våra egna mått. Vi stannar utanför och lyssnar. Det är det enda vi alltid har kunnat.',D,'r2',0,AS),
r2:n('Andra saken, från oss som bor i kvällen: det ni vet, delar ni det med alla, eller sparar ni det åt dem ni litar på? Vi sparar allt. Vi vet vad det kostar.',D,[
o('Allt delas med alla','r2a',[r('samlarna',6),r('kvillrarna',5),r('raknarna',-4)]),
o('Kunskap delas. Vapen gör det inte.','r2b',[r('pulsvaktarna',5),r('sistaljusfolket',5),'rep:mantis:+5']),
o('Bara med dem som gett något tillbaka','r2c',[r('raknarna',6),'rep:traders:+5',r('kvillrarna',-4)])],0,SI),
r2a:n('DELA ALLT. KOSTNAD: OBERÄKNELIG. RISK: OBERÄKNELIG. VI NOTERAR ATT NI VERKAR TRIVAS I DET.',W,'r3',0,RA),
r2b:n('Så har kupan levt i tre tusen år: alla vet allt, ingen bär gadden ensam. Den lilla ensamma kom på det en eftermiddag. Kupan är imponerad och lite stött.',Y,'r3',0,'Den Gamla'),
r2c:n('TJÄNST MOT GENTJÄNST. BERÄKNINGSBART. STABILT. KALLT. ORDET ”KALLT” VAR INTE MENAT SOM KRITIK. TROLIGEN.',0,'r3',0,RA),
r3:n('Sista saken är din, liten låga. Ett förbund behöver ett varför. Vi saknar anledning. Ni har alltid en. Ge oss en.',C,[
o('Att minnas. Ingen art ska glömmas.','e1',[r('sistaljusfolket',10),r('gryningsvavarna',10),r('hawkinggloden',10)]),
o('Att skydda. Ingen ska behöva gömma sig.','e2',[r('skymningsfolket',12),r('askflottan',6)]),
o('Att resa. Se vad som finns bortom.','e3',[r('galaxvavarna',10),r('kvillrarna',8),r('pulsvaktarna',5)])],0,GA),
e1:n('Då blir vi ett minne som håller längre än stjärnorna. Vi i kvällen bär sista stycket. Ni som bor i middagen: skriv tydligt. Det är långt att bära.',Y,null,E('council-archive'),SI),
e2:n('Skydd. Åt alla, också åt dem vi skrämde. Tusen kroppar har röstat. Vi står vakt utåt i stället för inåt. Det känns ovant. Vi fortsätter.',Y,null,E('council-shield'),AS),
e3:n('Att resa. Vi hade glömt att man kunde vilja det. Vi öppnar sömmarna, liten låga. Gå före. Du är minst och har mest bråttom. Vi kommer efter, i vår takt.',Y,null,E('council-voyage'),GA)
})
];
function I(id,title,text,opts){return{id:id,title:title,text:text,options:opts.map(function(p){return{text:p[0],effects:p[1]};})};}
function Gf(res,liked,disliked,line){return{resource:res,likedBy:liked.split(' '),dislikedBy:disliked?disliked.split(' '):[],line:line};}
var diplomacy={
stances:[
{id:'unknown',name:'Okänd',desc:'Ni har aldrig talat. De vet kanske inte att du finns.'},
{id:'hostile',name:'Fientlig',desc:'De räknar dig som ett hot. Håll avstånd eller ge en gåva.'},
{id:'wary',name:'Avvaktande',desc:'De lyssnar men litar inte på dig. Handel går, förbund inte.'},
{id:'neutral',name:'Neutral',desc:'Ni talar och byter varor. Ingen är skyldig den andra något.'},
{id:'friendly',name:'Vänlig',desc:'De tycker om dig: fler svar och en öppen dörr.'},
{id:'allied',name:'Förbunden',desc:'Ni har ett förbund och du har deras ritning.'}
],
gifts:[
Gf('water-ice','samlarna kvillrarna skymningsfolket nordics','pulsvaktarna','Is. Havsfolk blir glada. Klockfolk oroar sig för fukten.'),
Gf('helium-3','sistaljusfolket hawkinggloden gryningsvavarna','skymningsfolket','Bränsle är värme. De som fryser tackar. De skygga vill inte ha något som kan lysa.'),
Gf('iron-nickel','askflottan reptilians galaxvavarna','kvillrarna','Järn. Pansarfolk väger det noga. Simmare tycker att det sjunker tråkigt.'),
Gf('silicon','raknarna machines mantis','','Kisel går alltid hem hos den som tänker med det.'),
Gf('rare-earths','pulsvaktarna greys traders','kvillrarna','Värdefulla, utom för dem som har havsbotten full av dem.'),
Gf('data-cores','samlarna raknarna greys scientists','skymningsfolket askflottan','Kunskap. Bibliotek jublar. Den som har hemligheter undrar vad mer du skrivit ner.'),
Gf('signal-crystal','hawkinggloden gryningsvavarna galaxvavarna','skymningsfolket','Kristallen sjunger. De gamla blir rörda. De skygga ber dig lägga på locket.'),
Gf('credits','reptilians traders','mantis nordics raknarna','Pengar. Handläggare räknar dem två gånger. Andra undrar vad siffrorna föreställer.')
],
incidents:[
I('drone-in-hive','Drönare på villovägar','En av dina drönare har flugit in i en mantiskupa. Den Gamla hälsar att den nu ”följer de tre reglerna bättre än ni byggde den till”.',
[['Be om ursäkt och låt den stanna',['rep:mantis:+8']],['Fråga vad den har lärt sig',['rep:mantis:+4','flag:swarm-lesson']]]),
I('ask-jamming','Störsändning','Askflottan stör din mottagare: ”Er antenn pekade mot vår stjärna i elva sekunder. Förklara eller be om ursäkt.”',
[['Förklara: jag såg på en pulsar bakom er',[r('askflottan',6)]],['Svara inte',[r('askflottan',-8),'event:tuner:jam']]]),
I('mediate-song','Medlare sökes','Pulsväktarna klagar: Kvillrarnas sånger håller inte takten. Kvillrarna svarar att takt är ”när man är rädd för att simma”. Båda vill att du dömer.',
[['Kvillrarna får sjunga mellan pulsslagen',[r('pulsvaktarna',5),r('kvillrarna',5)]],['Pulsväktarna har rätt',[r('pulsvaktarna',8),r('kvillrarna',-6)]]]),
I('grey-returns-item','Upphittat','En liten grå lämnar tillbaka en strumpa som försvann 1987. ”Undersökningen är avslutad. Resultat: strumpa.” Den står kvar och väntar på något.',
[['Tacka högtidligt',['rep:greys:+5']],['Ge den strumpan i gåva',['rep:greys:+8','flag:grey-strumpa']]]),
I('reptile-fee','Avgift','Handläggare Ssarek meddelar att ditt skepp kastade skugga över ättens solterrass i fyra minuter. Skuggavgift: 30 krediter. Går att överklaga.',
[['Betala',['take:credits:30','rep:reptilians:+1']],['Överklaga med motfaktura för utsikten',['rep:reptilians:+7']]]),
I('shy-light','För ljust','Skymningsfolket viskar på nödbandet: dina landningsljus syns ända ner i deras gångar. Ynglen kan inte sova.',
[['Släck allt och landa i mörker',[r('skymningsfolket',10)]],['Jag behöver ljuset',[r('skymningsfolket',-8)]]]),
I('nordic-leaflet','Flygblad','Aurela har lagt 400 flygblad om havsvård i ditt lastrum. De är tryckta på plast. Hon har inte märkt det.',
[['Påpeka det varsamt',['rep:nordics:+6']],['Återvinn dem i tysthet',['give:silicon:4']]]),
I('counters-query','Förfrågan från Räknarna','”VI HAR OBSERVERAT ATT NI KLAPPAR ER DRÖNARE. FUNKTION OKÄND. REDOGÖR.”',
[['Den jobbar bättre då',[r('raknarna',3),'rep:machines:+3']],['Det har ingen funktion. Det är poängen.',[r('raknarna',7)]]])
]
};
var barks={
grey:['Subjektet går. Noterat.','Ni blinkar ofta. Varför?','Drick vatten.','Vi mäter inte nu. Nästan inte.','Subjektet nynnar.','Era skor är olika slitna.'],
'tall-grey':['Det antecknas.','Gå långsamt. Golvet är gammalt.','Ni är längre än i pärmen.','De små pratar om er.','Fortsätt. Jag observerar inte.','Pärm tolv tusen två är påbörjad.'],
mantis:['Kupan ser dig.','Liten ensam, gå varsamt.','Du tänker högt. Det gör inget.','Inte för nära. Regel ett.','I natt drömde kupan om regn.','Tålamod är också en riktning.'],
nordic:['Käre vän! Har du ätit?','Släckte du efter dig?','Ni har så vackra hav. Ännu.','Jag säger ingenting.','Räta på ryggen, jordbo.','Frid! Och sopsortering.'],
reptilian:['Nummerlapp.','Rör inte pärmarna.','Däggdjur. Alltid så varma.','Det där kostar.','Har du fyllt i 7-B?','Mormor hälsar. Hon är inte nöjd.'],
'tall-white':['Tre steg.','Vi står bra här.','Titta inte så hårt.','(nickar, knappt märkbart)','Kanten är ledig bredvid oss.','Du går tystare nu. Tack.'],
'energy-being':['〰 du brummar 〰','〰 440, nästan 〰','Mellan stationerna.','〰 varmt brus går förbi 〰','Din ficka sjunger.','〰 1420 〰'],
hybrid:['Hundra procent!','Titta, jag ritar ett träd nu.','Har du sett ett hus på riktigt?','Jag gömmer mig. Leta inte. Jo.','Jag växer. De grå mäter.','Vad vinner man hos er?'],
gryningsvavarna:['Vi var.','Du är. Fortsätt med det.','Så många grundämnen ni har.','Signalen går vidare.','Ditt järn var vår himmel.','Gryningen fanns.'],
pulsvaktarna:['Tick.','Du är 0,3 sekunder sen.','Vad är klockan hos dig?','Tick. Tick. Bra gång.','Era sekunder är mjuka.','I takt, tack.'],
samlarna:['(blir gul) Där är hyllan!','23! 29! Förlåt, gå du.','Något nytt att berätta?','Jag antecknar hur du går.','(vinkar med fyra armar)','Hyllan är dammad!'],
skymningsfolket:['Sch.','Inte så högt.','Du luktar stjärna.','Släck den där.','(morrhåren darrar)','Vi sa ingenting.'],
kvillrarna:['Wiiii-opp!','Tvåbenet! Tvåbenet!','Ramla inte av planeten!','Elva verser om dina ben!','Ooop. Vi gillar dig.','Sjung något!'],
askflottan:['Position bekräftad.','Vi ser er.','Ni går obeväpnad. Noterat.','Era lampor är tända.','Tusen ögon. Ett omdöme.','Passera.'],
raknarna:['OBSERVERAD.','NI SPILLER VÄRME.','FORTSÄTT. DET ÄR BILLIGT.','GÅNGSTIL: INEFFEKTIV. CHARMIG.','NI HAR ÅLDRATS. VI BEKLAGAR.','SKÄMT? NEJ? NOTERAT.'],
galaxvavarna:['Liten låga.','Så fort du går.','Vi såg dig tändas.','En stjärna flyttas just nu.','Ta den tid du inte har.','Du är invävd.'],
sistaljusfolket:['En röst från den ljusa tiden.','Spara ditt ljus.','Var himlen verkligen full?','Ett hjärtslag till.','Du lyser så slösaktigt.','Titta upp åt oss.'],
hawkinggloden:['Så … varm.','Stanna … en eon.','Du har … bråttom. Vackert.','Glöden … räcker … än.','Vi minns … nästan.','Hej. Det tog … tusen år.']
};
var translator={
note:'Utan översättaren ser du bara artens egna tecken. Bygg eller köp verktyget Översättare, så visas samtalen på svenska. Tecknen är påhittade och betyder ingenting.',
untranslated:{
mantis:['tk-tk-ssrrr-tk','ssrr-kt-kt-ssrrrr','kt … kt … ssr','tktktk-srr-tk','ssrrrr-tk'],
nordic:['Aelo vana miré?','Soléa, soléa thun.','Vaé liro an edda.','Miré, miré aluun.','Thun elo vasaé.'],
reptilian:['Ssk-harr vex 7-B.','Kressh tok ssar!','Vex. Vex. Hssak.','Tok-ssk ar krenn?','Hssarr ek dokk.'],
hybrid:['◉ hej? ◎','mi … ◌ … mi','hus ◉◉ hus','◎ hundra ◎','du … ◉ … snäll?'],
kvillrarna:['⤴⤵⤴⤴ wiii','⤵⤴ ⤴⤴ !','ooo⤵ ⤴iii','⤴⤴⤵⤴⤵','⤵ ooop ⤵'],
'energy-being':['〰〰∿〰∿','∿ 1420 ∿〰','〰 7,83 〰','∿∿〰〰∿','〰 440 ∿']
}
};
var GL={grey:'◉◎◌· ','tall-grey':'│║╎ ','tall-white':'.   ',gryningsvavarna:'≋⌇≋ ',pulsvaktarna:'·|·|',samlarna:'▮▮▯ ?',
skymningsfolket:'…‥   ',askflottan:'▲▼▲ ',raknarna:'01',galaxvavarna:'✶⟡ ',sistaljusfolket:'●··  ',hawkinggloden:'∘  '};
Object.keys(GL).forEach(function(k,ki){
var a=Array.from(GL[k]),out=[],seed=7+ki*13;
for(var i=0;i<5;i++){
for(var s='',j=0,len=6+(seed+i*3)%6;j<len;j++){seed=(seed*31+11)%997;s+=a[seed%a.length];}
out.push(s.trim()||a[0]);
}
translator.untranslated[k]=out;
});
var byId={};
speciesTrees.concat(archetypeTrees,councils).forEach(function(t){byId[t.id]=t;});
window.HR_DATA.talkAliens={
speciesTrees:speciesTrees,archetypeTrees:archetypeTrees,councils:councils,
diplomacy:diplomacy,barks:barks,translator:translator,
fn:{tree:function(id){return byId[id]||null;}}
};
})();

/* Ritnings-id rättade mot data/tech.js (integrering): träden gav generiska 'alien-<form>'. */
(function () {
  var T = window.HR_DATA && window.HR_DATA.talkAliens; if (!T) return;
  var G = { 'alien-shard': 'gryningsskarva', 'alien-tictac': 'pulskapsel', 'alien-disc': 'samlarskiva', 'alien-sphere': 'pulskapsel',
            'alien-ring': 'kvillerring', 'alien-triangle': 'asktriangel', 'alien-swarm': 'raknarmoln' };
  var PER = { 'meet-grey': { 'alien-disc': 'gra-spanarskiva' }, 'meet-mantis': { 'alien-swarm': 'mantis-kupskepp' }, 'meet-nordic': {} };
  function fix(v, id) {
    if (typeof v === 'string') return v.replace(/blueprint:(alien-[a-z]+)/g, function (m, k) { return 'blueprint:' + ((PER[id] && PER[id][k]) || G[k] || k); });
    if (v && typeof v === 'object') for (var k in v) if (typeof v[k] !== 'function') v[k] = fix(v[k], id);
    return v;
  }
  ['speciesTrees', 'archetypeTrees', 'councils'].forEach(function (g) { var o = T[g]; for (var k in o) fix(o[k], (o[k] && o[k].id) || k); });
})();
