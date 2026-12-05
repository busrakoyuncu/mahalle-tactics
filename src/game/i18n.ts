// English and Turkish. The player picks one on the welcome screen; it is remembered in this
// browser only (a convenience, so the game works without it).

export type Lang = "en" | "tr";
export type Text = Record<Lang, string>;

const KEY = "mahalle-tactics.lang";

function saved(): Lang | undefined {
  try {
    const value = localStorage.getItem(KEY);
    return value === "en" || value === "tr" ? value : undefined;
  } catch {
    return undefined;
  }
}

let current: Lang = saved() ?? "en";
const listeners = new Set<() => void>();

export const lang = {
  get(): Lang {
    return current;
  },
  chosen(): boolean {
    return saved() !== undefined;
  },
  set(next: Lang): void {
    current = next;
    document.documentElement.lang = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // private window or blocked storage: the choice lasts for this visit
    }
    for (const fn of listeners) fn();
  },
  onChange(fn: () => void): void {
    listeners.add(fn);
  },
};
document.documentElement.lang = current;

export const tx = (text: Text): string => text[current];

// UI strings. {n} style placeholders are filled by fmt().
const STRINGS = {
  round: { en: "Round", tr: "Tur" },
  planning: { en: "Planning", tr: "Hazırlık" },
  fight: { en: "Fight!", tr: "Kavga!" },
  result: { en: "Done", tr: "Bitti" },
  secondsLeft: { en: "{n} seconds left", tr: "{n} saniye kaldı" },
  synergies: { en: "Traits", tr: "Özellikler" },
  boardSubtitle: { en: "muhtarlık panosu", tr: "muhtarlık panosu" },
  noTraits: {
    en: "Put characters on the board to wake up their traits.",
    tr: "Özellikleri açmak için sahaya karakter koy.",
  },
  yourMahalle: { en: "Your mahalle", tr: "Mahallen" },
  flat: { en: "Flat {n}", tr: "Daire {n}" },
  you: { en: "You", tr: "Sen" },
  rivals: { en: "Rival mahalles", tr: "Rakip mahalleler" },
  nextFight: { en: "Your next fight", tr: "Sıradaki kavga" },
  out: { en: "out", tr: "elendi" },
  team: { en: "Team", tr: "Takım" },
  teamHint: { en: "on the board", tr: "sahada" },
  grow: { en: "Add a spot", tr: "Takıma yer aç" },
  growLabel: { en: "One more spot on the team for {n} lira", tr: "{n} liraya takımda bir yer daha" },
  newStock: { en: "Restock", tr: "Tezgâhı yenile" },
  newStockLabel: { en: "Restock the counter for {n} lira", tr: "{n} liraya tezgâhı yenile" },
  setAside: { en: "Set aside", tr: "Ayrıldı" },
  setAsideQ: { en: "Set aside?", tr: "Ayır?" },
  setAsideOn: { en: "Stop setting this stock aside", tr: "Bu malı ayırmayı bırak" },
  setAsideOff: { en: "Set this stock aside for next round", tr: "Bu malı sonraki tura ayır" },
  buy: { en: "Buy {name} for {n} lira", tr: "{name}: {n} lira" },
  bought: { en: "{name}, bought", tr: "{name}, alındı" },
  sold: { en: "Sold", tr: "Satıldı" },
  coachBuy: { en: "Buy a neighbour at the bakkal: click a card.", tr: "Bakkaldan bir komşu al: bir karta tıkla." },
  coachPlace: {
    en: "Drag them from their crate onto your half of the board.",
    tr: "Onu kasasından alıp sahada kendi tarafına sürükle.",
  },
  coachItem: {
    en: "Your chest has items: drag one onto a neighbour to make them stronger.",
    tr: "Sandığında eşya var: birini bir komşunun üstüne sürükle, onu güçlendir.",
  },
  coachTraits: {
    en: "Neighbours who share a trait make each other stronger. Point at a trait to see who has it.",
    tr: "Aynı özelliği paylaşan komşular birbirini güçlendirir. Kimde olduğunu görmek için bir özelliğin üstüne gel.",
  },
  coachReady: {
    en: "When you're set, press Ready! The fight also starts by itself when the tea glass is empty.",
    tr: "Hazır olunca Hazırım!'a bas. Çay bardağı boşalınca kavga kendiliğinden de başlar.",
  },
  coachReadyRelaxed: {
    en: "When you're set, press Ready! to start the fight.",
    tr: "Hazır olunca kavgayı başlatmak için Hazırım!'a bas.",
  },
  coachAfter: {
    en: "You're paid after every fight. Three copies of a neighbour become one ★2, much stronger.",
    tr: "Her kavgadan sonra para kazanırsın. Aynı komşudan üç tane, çok daha güçlü bir ★2 olur.",
  },
  coachSkip: { en: "Skip the tips", tr: "İpuçlarını geç" },
  coachOk: { en: "Got it", tr: "Tamam" },
  loadingTitle: { en: "Getting the mahalle ready…", tr: "Mahalle hazırlanıyor…" },
  loadingSub: { en: "The neighbours are on their way", tr: "Komşular yolda" },
  yours: { en: "Yours", tr: "Sende" },
  makesStar: { en: "Makes", tr: "Alırsan" },
  shopHave: {
    en: "You have {n} already. Three of a kind become one a star higher.",
    tr: "Sende {n} tane var. Üç aynı karakter birleşip bir yıldız yükselir.",
  },
  shopUp: {
    en: "You have {n}: buy this one and they become a ★{s}.",
    tr: "Sende {n} tane var: bunu alırsan birleşip ★{s} olurlar.",
  },
  ready: { en: "Ready!", tr: "Hazırım!" },
  readyLabel: { en: "Start the fight now", tr: "Kavgayı şimdi başlat" },
  sellHere: { en: "Sell for {n} lira", tr: "{n} liraya sat" },
  benchFull: { en: "The bench is full", tr: "Yedek kasalar dolu" },
  teamFull: {
    en: "The team is full: pull up a chair or swap someone out",
    tr: "Takım dolu: yer aç ya da birini değiştir",
  },
  notEnough: { en: "Not enough lira", tr: "Yeterli lira yok" },
  won: { en: "You won!", tr: "Kazandın!" },
  lost: { en: "You lost", tr: "Kaybettin" },
  draw: { en: "Time's up", tr: "Süre doldu" },
  hpLost: { en: "−{n} health", tr: "−{n} can" },
  police: { en: "The police came!", tr: "Polis geldi!" },
  overtime: { en: "Overtime!", tr: "Uzatma!" },
  overtimeNote: { en: "Blows land harder, healing halves", tr: "Darbeler sertleşiyor, iyileşme yarıya iniyor" },
  policeThreat: {
    en: "Time's up: the police broke it up, and it got away",
    tr: "Süre doldu: polis araya girdi, tehdit kaçtı",
  },
  policeNote: { en: "Both sides were taken away", tr: "İki taraf da karakolu boyladı" },
  hpWhy: {
    en: "1 + stage {stage} + {stars} stars they had left",
    tr: "1 + aşama {stage} + rakipte kalan {stars} yıldız",
  },
  threatWhy: { en: "2 + stage {stage}", tr: "2 + aşama {stage}" },
  difficulty: { en: "Rivals", tr: "Rakipler" },
  easy: { en: "Easy", tr: "Kolay" },
  normal: { en: "Normal", tr: "Normal" },
  hard: { en: "Hard", tr: "Zor" },
  easyTip: {
    en: "The rivals never add spots or restock: good for a first game",
    tr: "Rakipler yer açmaz, tezgâh yenilemez: ilk oyun için iyi",
  },
  normalTip: { en: "The rivals play carefully and build toward traits", tr: "Rakipler dikkatli oynar, özellik kurar" },
  hardTip: { en: "The rivals add every spot they can afford", tr: "Rakipler parası yettikçe yer açar" },
  clock: { en: "Clock", tr: "Saat" },
  clockOn: { en: "On", tr: "Var" },
  clockOff: { en: "Off", tr: "Yok" },
  clockOnTip: { en: "30 seconds to plan each round", tr: "Her turda hazırlık için 30 saniye" },
  clockOffTip: {
    en: "No clock: the fight starts when you press Ready",
    tr: "Saat yok: Hazırım'a basınca kavga başlar",
  },
  pause: { en: "Pause", tr: "Duraklat" },
  paused: { en: "Paused", tr: "Durdu" },
  resume: { en: "Resume", tr: "Devam et" },
  quit: { en: "Back to the menu", tr: "Ana menüye dön" },
  quitSure: { en: "Sure? You can carry on from the menu", tr: "Emin misin? Menüden devam edebilirsin" },
  carryOn: { en: "Carry on", tr: "Devam et" },
  carryOnSub: { en: "Round {stage}-{round} · {hp} health · {level}", tr: "Tur {stage}-{round} · {hp} can · {level}" },
  newGame: { en: "New game vs bots", tr: "Botlara karşı yeni oyun" },
  resumed: { en: "Carrying on from round {stage}-{round}", tr: "Kaldığın yerden devam: tur {stage}-{round}" },
  fightSpeed: { en: "Fight speed: {n}× (click to change)", tr: "Kavga hızı: {n}× (değiştirmek için tıkla)" },
  noClock: { en: "No clock: press Ready when you're ready", tr: "Saat yok: hazır olunca Hazırım'a bas" },
  growNudge: {
    en: "Add a spot: one more neighbour fights for you",
    tr: "Takıma yer aç: bir komşu daha senin için kavgaya girer",
  },
  crashTitle: { en: "Something broke", tr: "Bir şey bozuldu" },
  crashText: {
    en: "The game hit an error and stopped. Reloading starts a new game.",
    tr: "Oyun bir hataya takıldı ve durdu. Sayfayı yenileyince yeni oyun başlar.",
  },
  versus: { en: "vs {name}", tr: "Rakip: {name}" },
  income: { en: "+₺{n} income", tr: "+₺{n} gelir" },
  starUp: { en: "{name} ★{n}!", tr: "{name} ★{n}!" },
  gameOver: { en: "Your mahalle is out", tr: "Mahallen elendi" },
  place: { en: "You finished #{n}", tr: "{n}. oldun" },
  champion: { en: "Champion mahalle!", tr: "Şampiyon mahalle!" },
  championSub: { en: "Every rival mahalle has gone home.", tr: "Bütün rakip mahalleler evine döndü." },
  playAgain: { en: "Play again", tr: "Tekrar oyna" },
  toMenu: { en: "Main menu", tr: "Ana menü" },
  hintDrag: {
    en: "Buy characters at the bakkal, then drag them from the bench onto your half of the board.",
    tr: "Bakkaldan karakter al, sonra yedek kasadan sahada kendi tarafına sürükle.",
  },
  // welcome screen
  chooseLanguage: { en: "Choose your language", tr: "Dilini seç" },
  tagline: { en: "An auto battler of everyday neighbours", tr: "Komşularını diz, kavgayı izle" },
  playBot: { en: "Play vs bots", tr: "Botlara karşı oyna" },
  playBotSub: { en: "You and three rival mahalles, right now", tr: "Sen ve üç rakip mahalle, hemen şimdi" },
  playOnline: { en: "Play online", tr: "Çevrimiçi oyna" },
  coop: { en: "Two players, one screen", tr: "İki kişi, tek ekran" },
  coopSub: { en: "Take turns planning, then watch your fights", tr: "Sırayla takımını kur, sonra kavgaları izleyin" },
  coopNames: { en: "Your names", tr: "Adlarınız" },
  coopStart: { en: "Start", tr: "Başla" },
  playerOne: { en: "Player 1", tr: "Oyuncu 1" },
  playerTwo: { en: "Player 2", tr: "Oyuncu 2" },
  passTurn: { en: "Your turn to plan", tr: "Takımını kurma sırası sende" },
  passGo: { en: "I'm here", tr: "Buradayım" },
  passLast: { en: "Last round: −{hp} health · +₺{gold}", tr: "Geçen tur: −{hp} can · +₺{gold}" },
  hsWon: { en: "{name} won!", tr: "{name} kazandı!" },
  hsLost: { en: "{name} lost", tr: "{name} kaybetti" },
  hpLostBy: { en: "{name} −{n} health", tr: "{name} −{n} can" },
  knockedOut: { en: "{name} is out", tr: "{name} elendi" },
  hsChampion: { en: "{name} wins the mahalle!", tr: "Mahallenin şampiyonu: {name}!" },
  hsBotWins: { en: "{name} took the mahalle", tr: "Mahalleyi {name} aldı" },
  standings: { en: "Final order: {list}", tr: "Sıralama: {list}" },
  pickReward: { en: "Pick a reward next", tr: "Sırada ödül seçimi var" },
  rwWon: { en: "The threat is gone!", tr: "Tehdit savuşturuldu!" },
  rwLost: { en: "Something for your trouble", tr: "Teselli ödülü" },
  rwPick: { en: "Pick one of three", tr: "Üçünden birini seç" },
  rwFor: { en: "{name}, pick one of three", tr: "{name}, üçünden birini seç" },
  rwItems: { en: "{n} basic items", tr: "{n} temel eşya" },
  rwGold: { en: "Pocket money, right now", tr: "Hemen cebine harçlık" },
  rwNeighbour: { en: "Joins your bench (★1)", tr: "Yedek kasana gelir (★1)" },
  rwSpot: { en: "One more team spot", tr: "Takıma bir yer daha" },
  rwSpotText: { en: "One more neighbour fights", tr: "Bir komşu daha kavgaya girer" },
  rwHealth: { en: "+{n} health", tr: "+{n} can" },
  rwHealthText: { en: "The mahalle patches you up", tr: "Mahalle seni toparlar" },
  soon: { en: "soon", tr: "yakında" },
  chest: { en: "Chest", tr: "Sandık" },
  itemsWon: { en: "+{n} items", tr: "+{n} eşya" },
  threatRound: {
    en: "A threat to the mahalle: win items for your chest",
    tr: "Mahalleye tehdit: sandığına eşya kazan",
  },
  chestTip: {
    en: "Items won from the threats to the mahalle. Drag one onto a character to give it to them: up to three each, and two basic items make a finished one.",
    tr: "Mahalleye gelen tehditlerden kazanılan eşyalar. Birine vermek için karakterin üstüne sürükle: kişi başı en çok üç, iki temel eşya birleşip bir eşya olur.",
  },
  itemFull: { en: "No room: three items at most", tr: "Yer yok: en çok üç eşya" },
  chestFull: { en: "Chest full: no items this time", tr: "Sandık dolu: bu sefer eşya yok" },
  itemMade: { en: "{name} made!", tr: "{name} oldu!" },
  itemWouldMake: { en: "Together they make", tr: "Birleşince olur" },
  startItems: {
    en: "Your chest has {n} items: drag one onto a neighbour",
    tr: "Sandığında {n} eşya var: birini bir komşunun üstüne sürükle",
  },
  noWebglTitle: { en: "This browser can't draw the mahalle", tr: "Bu tarayıcı mahalleyi çizemiyor" },
  noWebglText: {
    en: "Mahalle Tactics needs WebGL (3D in the browser). Try an up-to-date Chrome, Firefox, Safari or Edge, and check that hardware acceleration is on.",
    tr: "Mahalle Tactics için WebGL (tarayıcıda 3D) gerekiyor. Güncel bir Chrome, Firefox, Safari ya da Edge dene ve donanım hızlandırmanın açık olduğundan emin ol.",
  },
  loadFailedTitle: { en: "The mahalle didn't load", tr: "Mahalle yüklenemedi" },
  loadFailedText: {
    en: "Part of the game couldn't be downloaded. Check your connection and try again.",
    tr: "Oyunun bir kısmı indirilemedi. Bağlantını kontrol edip yeniden dene.",
  },
  tryAgain: { en: "Try again", tr: "Yeniden dene" },
  smallScreen: {
    en: "Made for a computer screen for now: on a phone, turn it sideways, and some panels may not fit.",
    tr: "Şimdilik bilgisayar ekranı için yapıldı: telefonda yan çevir; bazı paneller sığmayabilir.",
  },
  cancel: { en: "Leave the queue", tr: "Sıradan çık" },
  howTitle: { en: "How to play", tr: "Nasıl oynanır" },
  how1: {
    en: "Buy neighbours at the bakkal and drag them onto your half of the board.",
    tr: "Bakkaldan komşu al, sahada kendi tarafına sürükle.",
  },
  how2: {
    en: "They fight on their own: basic attacks fill their mana, a full bar sets off their special.",
    tr: "Kendi kendilerine kavga ederler: saldırılar manayı doldurur, mana dolunca özel hareketlerini yaparlar.",
  },
  how3: {
    en: "Characters who share a trait make each other stronger. Three copies become a ★2.",
    tr: "Aynı özelliği paylaşanlar birbirini güçlendirir. Aynı komşudan üç tane ★2 olur.",
  },
  how4: {
    en: "Every fifth round (1-5, 2-5, …) a threat comes to the mahalle. Beat it for items; two on one neighbour make a stronger one.",
    tr: "Her beşinci turda (1-5, 2-5, …) mahalleye bir tehdit gelir. Yenersen eşya kazanırsın; aynı komşudaki iki eşya daha güçlü bir eşya olur.",
  },
  items: { en: "Items", tr: "Eşyalar" },
  itemsSub: { en: "Picked after threats; two make one", tr: "Tehditlerden sonra seçilir, ikisi birleşir" },
  itemsIntro: {
    en: "You start with two basic items in your chest. Every fifth round a threat comes to the mahalle: after it you pick one of three rewards (items, money, a neighbour, a team spot, health), better if you beat it. Drag an item onto a neighbour, or onto another basic item in your chest: two basic items make a finished item. Each neighbour holds up to three.",
    tr: "Oyuna sandığında iki temel eşyayla başlarsın. Her beşinci turda mahalleye bir tehdit gelir: ardından üç ödülden birini seçersin (eşya, para, komşu, takıma yer, can); yenersen ödüller daha iyidir. Eşyayı bir komşunun ya da sandıktaki başka bir temel eşyanın üstüne sürükle: iki temel eşya birleşip tamamlanmış bir eşya olur. Her komşu en çok üç eşya taşır.",
  },
  itemsTable: {
    en: "Each square is what the basic items of its row and column make. Pick one to read it.",
    tr: "Her kare, satırındaki ve sütunundaki temel eşyanın birleşimidir. Okumak için birine dokun.",
  },
  itemBasic: { en: "Basic item", tr: "Temel eşya" },
  itemFinished: { en: "Finished item", tr: "Tamamlanmış eşya" },
  itemMakes: { en: "With another basic item it makes:", tr: "Başka bir temel eşyayla şunları yapar:" },
  itemFrom: { en: "Made from", tr: "Tarifi" },
  language: { en: "Language", tr: "Dil" },
  odds: { en: "Shop odds at this team size", tr: "Bu takım büyüklüğünde bakkalda çıkma ihtimali" },
  winStreak: { en: "{n} wins in a row: +₺{g} a round", tr: "Üst üste {n} galibiyet: her tur +₺{g}" },
  lossStreak: { en: "{n} losses in a row: +₺{g} a round", tr: "Üst üste {n} yenilgi: her tur +₺{g}" },
  noStreak: { en: "No streak yet", tr: "Henüz seri yok" },
  plan: { en: "Plan", tr: "Plan" },
  planner: { en: "Team planner", tr: "Takım planı" },
  plannerHint: {
    en: "Pick the team you're aiming for. Their shop cards get a pin.",
    tr: "Hedeflediğin takımı seç. Bakkalda kartlarında raptiye çıkar.",
  },
  planEmpty: { en: "Empty spot", tr: "Boş yer" },
  clear: { en: "Clear", tr: "Temizle" },
  done: { en: "Done", tr: "Tamam" },
  neighbours: { en: "The neighbours", tr: "Mahalleli" },
  neighboursSub: { en: "All twenty, in 3D", tr: "Yirmi komşu, 3 boyutlu" },
  plannerSub: { en: "The team you're aiming for", tr: "Kurmak istediğin takım" },
  dragToTurn: { en: "Drag to turn", tr: "Sürükleyip çevir" },
  tipTeam: {
    en: "Characters on the board, out of how many your team can field. It grows by one every second round up to 7; spots 8 and 9 are bought.",
    tr: "Sahadaki karakterler ve takımının alabileceği sayı. Her iki turda bir artar, 7'ye kadar; 8. ve 9. yer satın alınır.",
  },
  tipPurse: {
    en: "Your money. Every ₺10 you keep pays ₺1 interest after a fight, up to ₺5.",
    tr: "Paran. Elinde tuttuğun her ₺10, kavgadan sonra ₺1 faiz getirir (en fazla ₺5).",
  },
  tipPlanClock: {
    en: "Planning time left. When the tea runs out, the fight starts.",
    tr: "Kalan hazırlık süresi. Çay bitince kavga başlar.",
  },
  tipFightClock: {
    en: "Fight time left. When it runs out, it's a draw and both sides lose health.",
    tr: "Kalan kavga süresi. Biterse berabere: iki taraf da can kaybeder.",
  },
  soundOff: { en: "Turn the sound off", tr: "Sesi kapat" },
  soundOn: { en: "Turn the sound on", tr: "Sesi aç" },
  music: { en: "Music", tr: "Müzik" },
  effects: { en: "Effects", tr: "Efektler" },
  inPlan: { en: "In your plan", tr: "Planında" },
  members: { en: "Characters", tr: "Karakterler" },
  lock: { en: "Hold", tr: "Ayır" },
  players: { en: "Players", tr: "Oyuncular" },
  statHealth: { en: "Health", tr: "Can" },
  statDamage: { en: "Attack damage", tr: "Saldırı gücü" },
  statSpeed: { en: "Attack speed", tr: "Saldırı hızı" },
  statMana: { en: "Mana: start / full", tr: "Mana: başlangıç / dolu" },
  statRange: { en: "Range", tr: "Menzil" },
  visit: { en: "See {name}'s board", tr: "{name} takımına bak" },
  visiting: { en: "Visiting {name}", tr: "{name} ziyaretindesin" },
  back: { en: "Back to my board", tr: "Kendi sahama dön" },
  level: { en: "Team size {n}", tr: "Takım büyüklüğü {n}" },
  report: { en: "Fight report", tr: "Kavga raporu" },
  dealt: { en: "Damage dealt", tr: "Verilen hasar" },
  taken: { en: "Damage taken", tr: "Alınan hasar" },
  healed: { en: "Healing and shields", tr: "İyileştirme ve kalkan" },
  spring: { en: "Spring in the mahalle", tr: "Mahallede bahar" },
  summer: { en: "Summer: the whole street is outside", tr: "Yaz: bütün sokak dışarıda" },
  autumn: { en: "Autumn: the plane tree is letting go", tr: "Sonbahar: çınar yapraklarını döküyor" },
  winter: { en: "Winter: snow on the mahalle", tr: "Kış: mahalleye kar yağıyor" },
  dusk: { en: "Evening: the lamps come on", tr: "Akşam oldu, lambalar yandı" },
  night: { en: "Night falls on the mahalle", tr: "Mahalleye gece indi" },
  dawn: { en: "Morning: the simit seller is out", tr: "Sabah oldu, simitçi çıktı" },
} satisfies Record<string, Text>;

export type StringId = keyof typeof STRINGS;

export function t(id: StringId, values: Record<string, string | number> = {}): string {
  return STRINGS[id][current].replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}
