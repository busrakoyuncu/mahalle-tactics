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
  noTraits: { en: "Put characters on the board to wake up their traits.", tr: "Özellikleri uyandırmak için tahtaya karakter koy." },
  yourMahalle: { en: "Your mahalle", tr: "Mahallen" },
  flat: { en: "Flat {n}", tr: "Daire {n}" },
  you: { en: "You", tr: "Sen" },
  rivals: { en: "Rival mahalles", tr: "Rakip mahalleler" },
  nextFight: { en: "Your next fight", tr: "Sıradaki kavga" },
  out: { en: "out", tr: "elendi" },
  team: { en: "Team", tr: "Takım" },
  teamHint: { en: "on the board", tr: "tahtada" },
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
  ready: { en: "Ready!", tr: "Hazırım!" },
  readyLabel: { en: "Start the fight now", tr: "Kavgayı şimdi başlat" },
  sellHere: { en: "Sell for {n} lira", tr: "{n} liraya sat" },
  benchFull: { en: "The bench is full", tr: "Bank dolu" },
  teamFull: { en: "The team is full: pull up a chair or swap someone out", tr: "Takım dolu: sandalye çek ya da birini değiştir" },
  notEnough: { en: "Not enough lira", tr: "Yeterli lira yok" },
  won: { en: "You won!", tr: "Kazandın!" },
  lost: { en: "You lost", tr: "Kaybettin" },
  draw: { en: "Time's up", tr: "Süre doldu" },
  hpLost: { en: "−{n} health", tr: "−{n} can" },
  versus: { en: "vs {name}", tr: "{name} ile" },
  income: { en: "+₺{n} income", tr: "+₺{n} gelir" },
  starUp: { en: "{name} ★{n}!", tr: "{name} ★{n}!" },
  gameOver: { en: "Your mahalle is out", tr: "Mahallen elendi" },
  place: { en: "You finished #{n}", tr: "{n}. oldun" },
  champion: { en: "Champion mahalle!", tr: "Şampiyon mahalle!" },
  championSub: { en: "Every rival mahalle has gone home.", tr: "Bütün rakip mahalleler evine döndü." },
  playAgain: { en: "Play again", tr: "Tekrar oyna" },
  toMenu: { en: "Main menu", tr: "Ana menü" },
  hintDrag: { en: "Buy characters at the bakkal, then drag them from the bench onto your half of the board.", tr: "Bakkaldan karakter al, sonra banktan tahtanın senin yarına sürükle." },
  // welcome screen
  chooseLanguage: { en: "Choose your language", tr: "Dilini seç" },
  tagline: { en: "An auto battler of everyday neighbours", tr: "Mahallenin gündelik kahramanlarıyla otomatik savaş" },
  playBot: { en: "Play vs bots", tr: "Botlara karşı oyna" },
  playBotSub: { en: "You and three rival mahalles, right now", tr: "Sen ve üç rakip mahalle, hemen şimdi" },
  playOnline: { en: "Play online", tr: "Çevrimiçi oyna" },
  coop: { en: "Co-op with a friend", tr: "Arkadaşınla birlikte" },
  soon: { en: "soon", tr: "yakında" },
  chest: { en: "Chest", tr: "Çeyiz sandığı" },
  itemsWon: { en: "+{n} items", tr: "+{n} eşya" },
  threatRound: { en: "A threat to the mahalle: win items for your chest", tr: "Mahalleye tehdit: sandığına eşya kazan" },
  chestTip: {
    en: "Items won from the threats to the mahalle. Drag one onto a character to give it to them: up to three each, and two basic items make a finished one.",
    tr: "Mahalleye gelen tehditlerden kazanılan eşyalar. Birine vermek için karakterin üstüne sürükle: kişi başı en çok üç, iki temel eşya birleşip bir eşya olur.",
  },
  itemFull: { en: "No room: three items at most", tr: "Yer yok: en çok üç eşya" },
  chestFull: { en: "Chest full: no items this time", tr: "Sandık dolu: bu sefer eşya yok" },
  itemNotInFight: { en: "Characters in a fight can't take items", tr: "Kavgadaki karakterlere eşya verilemez" },
  itemMade: { en: "{name} made!", tr: "{name} oldu!" },
  startItems: { en: "Your chest has {n} items: drag one onto a neighbour", tr: "Sandığında {n} eşya var: birini bir komşunun üstüne sürükle" },
  noWebglTitle: { en: "This browser can't draw the mahalle", tr: "Bu tarayıcı mahalleyi çizemiyor" },
  noWebglText: {
    en: "Mahalle Tactics needs WebGL (3D in the browser). Try an up-to-date Chrome, Firefox, Safari or Edge, and check that hardware acceleration is on.",
    tr: "Mahalle Tactics için WebGL (tarayıcıda 3D) gerekiyor. Güncel bir Chrome, Firefox, Safari ya da Edge dene ve donanım hızlandırmanın açık olduğundan emin ol.",
  },
  loadFailedTitle: { en: "The mahalle didn't load", tr: "Mahalle yüklenemedi" },
  loadFailedText: { en: "Part of the game couldn't be downloaded. Check your connection and try again.", tr: "Oyunun bir kısmı indirilemedi. Bağlantını kontrol edip yeniden dene." },
  tryAgain: { en: "Try again", tr: "Yeniden dene" },
  smallScreen: {
    en: "Made for a computer screen for now: on a phone, turn it sideways, and some panels may not fit.",
    tr: "Şimdilik bilgisayar ekranı için yapıldı: telefonda yan çevir; bazı paneller sığmayabilir.",
  },
  cancel: { en: "Leave the queue", tr: "Sıradan çık" },
  howTitle: { en: "How to play", tr: "Nasıl oynanır" },
  how1: { en: "Buy neighbours at the bakkal and drag them onto your half of the board.", tr: "Bakkaldan komşu al, tahtanın senin yarına sürükle." },
  how2: { en: "They fight on their own: basic attacks fill their mana, a full bar sets off their special.", tr: "Kendi kendilerine kavga ederler: saldırılar manayı doldurur, dolunca özel hareket gelir." },
  how3: { en: "Characters who share a trait make each other stronger. Three copies become a ★2.", tr: "Aynı özelliği paylaşanlar birbirini güçlendirir. Üç kopya bir ★2 olur." },
  how4: {
    en: "Every fifth round (1-5, 2-5, …) a threat comes to the mahalle. Beat it for items; two on one neighbour make a stronger one.",
    tr: "Her beşinci turda (1-5, 2-5, …) mahalleye bir tehdit gelir. Yenersen eşya kazanırsın; aynı komşudaki iki eşya daha güçlü bir eşya olur.",
  },
  items: { en: "Items", tr: "Eşyalar" },
  itemsSub: { en: "Won from threats; two make one", tr: "Tehditlerden kazanılır, ikisi birleşir" },
  itemsIntro: {
    en: "You start with two basic items in your chest. Every fifth round a threat comes to the mahalle: beat it and two more drop in; lose and you still get one. Drag an item onto a neighbour: two basic items on the same neighbour become a finished item. Each neighbour holds up to three.",
    tr: "Oyuna sandığında iki temel eşyayla başlarsın. Her beşinci turda mahalleye bir tehdit gelir: yenersen iki eşya daha düşer; kaybetsen de bir tane alırsın. Eşyayı bir komşunun üstüne sürükle: aynı komşudaki iki temel eşya birleşip tamamlanmış bir eşya olur. Her komşu en çok üç eşya taşır.",
  },
  itemsTable: { en: "Each square is what the basic items of its row and column make. Pick one to read it.", tr: "Her kare, satırındaki ve sütunundaki temel eşyanın birleşimidir. Okumak için birine dokun." },
  itemBasic: { en: "Basic item", tr: "Temel eşya" },
  itemFinished: { en: "Finished item", tr: "Tamamlanmış eşya" },
  itemMakes: { en: "With another basic item it makes:", tr: "Başka bir temel eşyayla şunları yapar:" },
  itemFrom: { en: "Made from", tr: "Tarifi" },
  language: { en: "Language", tr: "Dil" },
  odds: { en: "Shop odds at this team size", tr: "Bu takım büyüklüğünde dükkân şansları" },
  winStreak: { en: "{n} wins in a row: +₺{g} a round", tr: "{n} galibiyet üst üste: turda +₺{g}" },
  lossStreak: { en: "{n} losses in a row: +₺{g} a round", tr: "{n} yenilgi üst üste: turda +₺{g}" },
  noStreak: { en: "No streak yet", tr: "Henüz seri yok" },
  plan: { en: "Plan", tr: "Plan" },
  planner: { en: "Team planner", tr: "Takım planı" },
  plannerHint: { en: "Pick the team you're aiming for. Their shop cards get a pin.", tr: "Hedeflediğin takımı seç. Dükkânda kartlarına iğne takılır." },
  planEmpty: { en: "Empty spot", tr: "Boş yer" },
  clear: { en: "Clear", tr: "Temizle" },
  done: { en: "Done", tr: "Tamam" },
  neighbours: { en: "The neighbours", tr: "Mahalleli" },
  neighboursSub: { en: "All twenty, in 3D", tr: "Yirmi komşu, 3 boyutlu" },
  plannerSub: { en: "The team you're aiming for", tr: "Kurmak istediğin takım" },
  dragToTurn: { en: "Drag to turn", tr: "Sürükleyip çevir" },
  tipTeam: { en: "Characters on the board, out of how many your team can field. It grows by one every second round up to 7; spots 8 and 9 are bought.", tr: "Tahtadaki karakterler ve takımının alabileceği sayı. Her iki turda bir artar, 7'ye kadar; 8. ve 9. yer satın alınır." },
  tipPurse: { en: "Your money. Every ₺10 you keep pays ₺1 interest after a fight, up to ₺5.", tr: "Paran. Elinde tuttuğun her ₺10, kavgadan sonra ₺1 faiz getirir (en fazla ₺5)." },
  tipPlanClock: { en: "Planning time left. When the tea runs out, the fight starts.", tr: "Kalan hazırlık süresi. Çay bitince kavga başlar." },
  tipFightClock: { en: "Fight time left. When it runs out, it's a draw and both sides lose health.", tr: "Kalan kavga süresi. Biterse berabere: iki taraf da can kaybeder." },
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
  visit: { en: "See {name}'s board", tr: "{name} tahtasına bak" },
  visiting: { en: "Visiting {name}", tr: "{name} ziyaretindesin" },
  back: { en: "Back to my board", tr: "Kendi tahtama dön" },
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
