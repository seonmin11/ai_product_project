// 브랜드 이름을 한 가지 표기로 맞춰요. 예: "ETUDE", "에뛰드하우스" → "에뛰드" (DB에는 한글 표기로 저장해요)
// 서버(api/)와 브라우저가 같이 써요.
import { isEn, tr } from './i18n.js';

// 한 줄에 하나: 저장하는 이름 | 영어 이름 | 같은 브랜드의 다른 표기들
const KOREAN = `에뛰드|ETUDE|에뛰드하우스|Etude House
롬앤|rom&nd|롬앤드|romand
라곰|LAGOM
라운드랩|ROUND LAB
넘버즈인|numbuzin
더샘|the SAEM
마몽드|Mamonde
바닐라코|BANILA CO
브링그린|Bring Green
비온드|BEYOND
삐아|BBIA
식물나라|Shingmulnara
씨케이디|CKD
아누아|Anua
아렌시아|ARENCIA
앰플엔|AMPLE:N
정샘물|JUNG SAEM MOOL|정샘물뷰티
컬러그램|colorgram
코스노리|COSNORI
클라뷰|KLAVUU
투쿨포스쿨|too cool for school
푸드어홀릭|FOODAHOLIC
동국제약|Dongkook Pharmaceutical
메디힐|MEDIHEAL
라네즈|LANEIGE
코스알엑스|COSRX
조선미녀|Beauty of Joseon
구달|goodal
바이오던스|Biodance
메디큐브|medicube
에르보리앙|Erborian
네이처리퍼블릭|NATURE REPUBLIC|네이처 리퍼블릭
스킨1004|SKIN1004
설화수|Sulwhasoo
빌리프|belif
한스킨|HANSKIN
이니스프리|innisfree
쿤달|KUNDAL
토니모리|TONYMOLY
홀리카홀리카|Holika Holika
딘토|Dinto
퓨리토|PURITO|Purito Seoul
이즈앤트리|Isntree
아비브|Abib
토리든|Torriden
미즌|MIZON
스킨푸드|SKINFOOD
어퓨|A'PIEU
믹순|mixsoon
더페이스샵|THE FACE SHOP
일리윤|ILLIYOON
닥터자르트|Dr.Jart+
아임프롬|I'm from
클레어스|Klairs|디어클레어스|Dear Klairs
헤이미쉬|heimish
미샤|MISSHA
듀이트리|DEWYTREE
하루하루원더|Haruharu Wonder
스킨79|SKIN79
메이크프렘|make p:rem
댕기머리|Daeng Gi Meo Ri
티르티르|TIRTIR
브이티|VT Cosmetics|VT
클리오|CLIO
페리페라|peripera
헤라|HERA
아이오페|IOPE
한율|HANYUL
려|Ryo
미쟝센|mise en scène
닥터지|Dr.G
센텔리안24|Centellian24
에스트라|AESTURA
웨이크메이크|WAKEMAKE
퓌|fwee
라카|Laka
에스네이처|S.NATURE
파파레시피|Papa Recipe
썸바이미|SOME BY MI
메리앤메이|Mary&May
편강율|Pyunkang Yul`;
// 해외 브랜드의 한글 이름은 앱의 Open Beauty Facts 제품 정보(ODbL 1.0)에 붙인 번역과 같아요
const GLOBAL = `로레알|L'Oreal|L'Oréal
로레알 파리|L'Oreal Paris|L'Oréal Paris
니베아|NIVEA
니베아 맨|NIVEA Men
니베아 선|NIVEA Sun
바이오더마|Bioderma
아벤느|Avene|Eau Thermale Avène
클라랑스|Clarins
세타필|Cetaphil
스트라이덱스|Stridex
불독|Bulldog
부르조아|Bourjois
마에사|Maesa
레 코스메티크|Les Cosmetiques
레 코스메티크 디자인 파리|Les Cosmetiques Design Paris
세라비|CeraVe
크리니크|Clinique
샤넬|CHANEL
맥|MAC|M.A.C
닉스|NYX|NYX Professional Makeup
라로슈포제|La Roche-Posay
뉴트로지나|Neutrogena
아비노|Aveeno
유세린|Eucerin
비쉬|Vichy
유리아주|Uriage
눅스|Nuxe
꼬달리|Caudalie
록시땅|L'Occitane|L'Occitane en Provence
이브 로쉐|Yves Rocher|이브로쉐
가르니에|Garnier
메이블린|Maybelline|Maybelline New York|메이블린 뉴욕
레브론|Revlon
림멜|Rimmel
세포라|Sephora
카트리스|Catrice
키코 밀라노|KIKO Milano|KIKO
시세이도|Shiseido
비오레|Biore
디올|Dior
겔랑|Guerlain
입생로랑|Yves Saint Laurent|YSL
디오디너리|The Ordinary
더바디샵|The Body Shop
도브|Dove
바세린|Vaseline
팬틴|Pantene
헤드앤숄더|Head & Shoulders
허벌에센스|Herbal Essences
트레제메|TRESemme
팜올리브|Palmolive
사넥스|Sanex
믹사|Mixa
발레아|Balea
이사나|Isana
코스미아|Cosmia
시엔|Cien
액스|AXE
유니레버|Unilever
벨레다|Weleda
라베라|Lavera
클로란|Klorane
무스텔라|Mustela
세바메드|sebamed
듀크레이|Ducray
아더마|A-Derma
멜비타|Melvita
로고나|Logona
닥터 브로너스|Dr. Bronner's
아로마존|Aroma-Zone
르 쁘띠 마르세유|Le Petit Marseillais
르 쁘띠 올리비에|Le Petit Olivier
러브 뷰티 앤 플래닛|Love Beauty and Planet
배스앤바디웍스|Bath & Body Works
리추얼스|Rituals
케라스타즈|Kerastase
슈바르츠코프|Schwarzkopf
웰라|Wella
존 프리다|John Frieda
존슨앤드존슨|Johnson & Johnson
팔머스|Palmer's
크나이프|Kneipp
렉소나|Rexona
라벨로|Labello
샐리 한센|Sally Hansen
캘빈클라인|Calvin Klein
빅토리아 시크릿|Victoria's Secret`;

const nfc = (s) => String(s ?? '').normalize('NFC');
// 비교용 열쇠: 대소문자, 띄어쓰기, 기호, 악센트(è)를 무시해요
export const brandKey = (s) => nfc(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const known = new Map(); // 저장하는 이름 → { en, keys }
const byKey = new Map(); // 열쇠 → 저장하는 이름
function add(ko, en, others = []) {
  const keys = [...new Set([ko, en, ...others].map(brandKey).filter(Boolean))].filter((k) => !byKey.has(k));
  if (!keys.includes(brandKey(ko))) return;
  known.set(ko, { en, keys });
  for (const k of keys) byKey.set(k, ko);
}
for (const line of `${KOREAN}\n${GLOBAL}`.split('\n')) { const [ko, en, ...others] = line.split('|'); add(ko, en, others); }
export const BRAND_NAMES = [...known.keys()];

// 둘러보기 제품에서 알게 된 한글·영어 이름 짝. 영어 화면에서 영어 이름으로 보여 주는 데 써요
export function learnBrands(rows) {
  for (const r of rows || []) if (r.brand_ko && r.brand_en) add(nfc(r.brand_ko).trim(), nfc(r.brand_en).trim());
}

export const cleanBrand = (s) => (typeof s === 'string' ? nfc(s).replace(/\s+/g, ' ').trim().slice(0, 40).trim() : '');
// 같은 브랜드면 한 가지 표기로 바꿔요. mine: 내 제품에 이미 있는 브랜드들. 모르는 브랜드는 적은 그대로 둬요
export function canonicalBrand(s, mine = []) {
  const b = cleanBrand(s), key = brandKey(b);
  if (!key) return b;
  return byKey.get(key) || mine.find((m) => m && brandKey(m) === key) || b;
}
const keysOf = (brand) => known.get(canonicalBrand(brand))?.keys || [brandKey(brand)].filter(Boolean);
// 화면에 보여 줄 브랜드 이름. 영어 화면에서는 영어 이름을 알면 영어로 보여요
export const brandLabel = (brand, en = isEn) => (!brand ? '' : (en && known.get(canonicalBrand(brand))?.en) || brand);
// 둘러보기 제품의 브랜드: 한글이 먼저, 없으면 원문 (원문이 글자 그대로 'null'인 자료가 있어서 빼요)
export function catalogBrand(p, mine) {
  const original = /^null$/i.test(p.brand_original || '') ? '' : p.brand_original;
  return canonicalBrand(p.brand_ko || original || '', mine);
}

// ---------- 제품명에 들어 있는 브랜드 ----------
const isWord = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
// chars의 i번째부터 열쇠와 같은 글자가 이어지고 낱말이 거기서 끝나면 끝 위치, 아니면 -1
function matchAt(chars, i, key) {
  let got = '';
  for (let j = i; j < chars.length; j++) {
    got += brandKey(chars[j]);
    if (!key.startsWith(got)) return -1;
    if (got === key) return isWord(chars[j + 1]) ? -1 : j + 1;
  }
  return -1;
}
// 제품명에서 브랜드를 빼요. 앞에 있는 브랜드와, 뒤에 한 번 더 적힌 영어 브랜드가 대상이에요. (화면용. DB 값은 바꾸지 않아요)
export function stripBrand(name, brand) {
  const keys = keysOf(brand).sort((a, b) => b.length - a.length);
  let s = nfc(name).trim();
  if (!keys.length) return s;
  for (let again = true; again;) {
    again = false;
    const chars = [...s];
    for (const k of keys) {
      const end = matchAt(chars, 0, k);
      if (end > 0) { s = chars.slice(end).join('').replace(/^[\s\-–—·:|/,)\]]+/, ''); again = !!s; break; }
    }
  }
  const latin = keys.filter((k) => k.length >= 4 && /^[a-z0-9]+$/.test(k));
  const chars = [...s];
  for (let i = 1; i < chars.length; i++) {
    if (!isWord(chars[i]) || isWord(chars[i - 1])) continue;
    const end = Math.max(...latin.map((k) => matchAt(chars, i, k)), -1);
    if (end > 0) chars.splice(i, end - i);
  }
  return chars.join('').replace(/\(\s*\)|\[\s*\]/g, '').replace(/\s+/g, ' ').trim();
}
// 등록·수정 화면의 제품명 칸에 넣을 이름
export const nameOnly = (p) => (p.product_name ? (p.brand && stripBrand(p.product_name, p.brand)) || p.product_name : '');
// 브랜드와 이름을 따로 보여 줄 때. 제품명이 브랜드뿐이면 브랜드 줄을 비워서 두 번 나오지 않게 해요
export function nameParts(p, en = isEn) {
  if (!p.product_name) return { brand: brandLabel(p.brand, en), name: p.category ? tr(p.category) : '' };
  const only = !!p.brand && !stripBrand(p.product_name, p.brand);
  return { brand: only ? '' : brandLabel(p.brand, en), name: nameOnly(p) };
}
// 한 줄로 보여 줄 때: "브랜드 제품명"
export const fullName = (p, en = isEn) => { const { brand, name } = nameParts(p, en); return [brand, name].filter(Boolean).join(' '); };

// ---------- 추천과 검색 ----------
// 입력한 글자와 맞는 브랜드 (한글·영어 모두 찾아요). 내 제품의 브랜드가 먼저, 그다음 앞글자가 맞는 것
export function suggestBrands(text, mine = [], limit = 4) {
  const q = brandKey(text);
  const own = [...new Set(mine.filter(Boolean).map((b) => canonicalBrand(b, mine)))];
  if (!q) return own.slice(0, limit);
  const score = (b) => { const keys = keysOf(b); return keys.some((k) => k.startsWith(q)) ? 0 : q.length > 1 && keys.some((k) => k.includes(q)) ? 1 : 9; };
  return [...new Set([...own, ...BRAND_NAMES])].map((b, i) => ({ b, i, s: score(b) - (own.includes(b) ? 0.5 : 0) }))
    .filter((x) => x.s < 2).sort((x, y) => x.s - y.s || x.i - y.i).slice(0, limit).map((x) => x.b);
}
// 내 화장품 검색: 브랜드의 한글·영어 이름, "브랜드 제품명"으로 이어 적은 것도 찾아요
export function brandMatches(p, text) {
  const q = brandKey(text);
  if (!q || !p.brand) return false;
  const name = brandKey(nameOnly(p));
  return keysOf(p.brand).some((k) => (k + name).includes(q));
}
