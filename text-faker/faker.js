/**
 * Self-contained Japanese & English Text Faker engine.
 * Generates structured fake records (JSON/CSV/TSV/SQL) and realistic dummy text
 * (Japanese dummy prose & Latin Lorem Ipsum) with optional deterministic seeding.
 * Uses only safe RFC 2606 example domains and synthetic phone numbers.
 */
(function (root) {
  'use strict';

  // Mulberry32 PRNG for optional reproducible seed generation
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createRng(seedStr) {
    if (seedStr != null && String(seedStr).trim() !== '') {
      let a = hashSeed(String(seedStr).trim()) || 1;
      return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      return function () {
        crypto.getRandomValues(buf);
        return buf[0] / 4294967296;
      };
    }
    return Math.random;
  }

  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }
  function randInt(rng, min, max) {
    return min + Math.floor(rng() * (max - min + 1));
  }
  function pad(n, len) {
    return String(n).padStart(len, '0');
  }

  const JA_LAST = [
    ['佐藤', 'サトウ', 'sato'], ['鈴木', 'スズキ', 'suzuki'], ['高橋', 'タカハシ', 'takahashi'],
    ['田中', 'タナカ', 'tanaka'], ['伊藤', 'イトウ', 'ito'], ['渡辺', 'ワタナベ', 'watanabe'],
    ['山本', 'ヤマモト', 'yamamoto'], ['中村', 'ナカムラ', 'nakamura'], ['小林', 'コバヤシ', 'kobayashi'],
    ['加藤', 'カトウ', 'kato'], ['吉田', 'ヨシダ', 'yoshida'], ['山田', 'ヤマダ', 'yamada'],
    ['佐々木', 'ササキ', 'sasaki'], ['山口', 'ヤマグチ', 'yamaguchi'], ['松本', 'マツモト', 'matsumoto'],
    ['井上', 'イノウエ', 'inoue'], ['木村', 'キムラ', 'kimura'], ['林', 'ハヤシ', 'hayashi'],
    ['斎藤', 'サイトウ', 'saito'], ['清水', 'シミズ', 'shimizu'], ['山崎', 'ヤマザキ', 'yamazaki'],
    ['森', 'モリ', 'mori'], ['池田', 'イケダ', 'ikeda'], ['橋本', 'ハシモト', 'hashimoto'],
    ['阿部', 'アベ', 'abe'], ['石川', 'イシカワ', 'ishikawa'], ['中島', 'ナカジマ', 'nakajima'],
    ['前田', 'マエダ', 'maeda'], ['藤田', 'フジタ', 'fujita'], ['小川', 'オガワ', 'ogawa'],
  ];

  const JA_FIRST = [
    ['陽翔', 'ハルト', 'haruto'], ['蓮', 'レン', 'ren'], ['湊', 'ミナト', 'minato'],
    ['蒼', 'アオイ', 'aoi'], ['悠真', 'ユウマ', 'yuma'], ['大翔', 'ヒロト', 'hiroto'],
    ['健太', 'ケンタ', 'kenta'], ['翔太', 'ショウタ', 'shota'], ['拓海', 'タクミ', 'takumi'],
    ['直樹', 'ナオキ', 'naoki'], ['陽葵', 'ヒマリ', 'himari'], ['凛', 'リン', 'rin'],
    ['結菜', 'ユイナ', 'yuina'], ['芽依', 'メイ', 'mei'], ['紬', 'ツムギ', 'tsumugi'],
    ['さくら', 'サクラ', 'sakura'], ['美咲', 'ミサキ', 'misaki'], ['彩花', 'アヤカ', 'ayaka'],
    ['結衣', 'ユイ', 'yui'], ['真由', 'マユ', 'mayu'], ['智也', 'トモヤ', 'tomoya'],
    ['亮介', 'リョウスケ', 'ryosuke'], ['千尋', 'チヒロ', 'chihiro'], ['七海', 'ナナミ', 'nanami'],
  ];

  const JA_PREFS = [
    ['東京都', ['港区', '渋谷区', '新宿区', '千代田区', '世田谷区', '目黒区'], '1'],
    ['神奈川県', ['横浜市西区', '川崎市中原区', '鎌倉市', '藤沢市'], '2'],
    ['大阪府', ['大阪市北区', '大阪市中央区', '吹田市', '豊中市'], '5'],
    ['愛知県', ['名古屋市中区', '名古屋市千種区', '岡崎市', '豊田市'], '4'],
    ['北海道', ['札幌市中央区', '札幌市北区', '函館市', '旭川市'], '0'],
    ['福岡県', ['福岡市博多区', '福岡市中央区', '北九州市小倉北区'], '8'],
    ['京都府', ['京都市中京区', '京都市下京区', '宇治市'], '6'],
    ['宮城県', ['仙台市青葉区', '仙台市泉区', '名取市'], '9'],
    ['広島県', ['広島市中区', '広島市南区', '福山市'], '7'],
    ['千葉県', ['千葉市美浜区', '船橋市', '柏市'], '2'],
  ];

  const JA_TOWNS = [
    '青葉町', '緑ヶ丘', '桜台', '若葉台', '光が丘', '富士見', '朝日町', '松風町',
    '南台', '東雲', '白銀町', '水無瀬', '星見町', '紅葉台',
  ];

  const JA_COMP_PREFIX = [
    '株式会社', '合同会社',
  ];
  const JA_COMP_CORE = [
    'アーク', 'ネクスト', 'ミライ', 'ソラリス', 'クラウド', 'ブルーライン', 'リーフ',
    'デジタルワークス', 'クレスト', 'ハーモニー', 'ノヴァ', 'クロス', 'フロンティア', 'ライトハウス',
  ];
  const JA_COMP_SUFFIX = [
    'テクノロジーズ', 'システムズ', 'ソリューションズ', 'ラボ', 'デザイン', '商事', '企画', '産業',
  ];

  const JA_BIOS = [
    'Webアプリの設計と開発を中心に活動しています。シンプルなUIづくりが好きです。',
    'データ分析と業務自動化に取り組んでいます。休日はコーヒーを淹れて過ごします。',
    'プロダクトの品質管理とテスト設計を担当。分かりやすいドキュメントを心がけています。',
    'クラウド基盤の構築と運用を行っています。新しいツールの検証が趣味です。',
    'デザインシステムの整備とフロントエンド実装を担当しています。',
    'チーム開発の生産性向上とコードレビュー文化づくりに注力しています。',
    'モバイル向けサービスの企画・改善を担当。ユーザーインタビューを大切にしています。',
    'バックエンドAPIの設計とパフォーマンス改善を行っています。',
  ];

  const EN_FIRST = [
    'Liam', 'Noah', 'Oliver', 'Elijah', 'James', 'Lucas', 'Henry', 'Daniel', 'Ethan', 'Owen',
    'Emma', 'Olivia', 'Ava', 'Sophia', 'Mia', 'Amelia', 'Harper', 'Evelyn', 'Chloe', 'Grace',
  ];
  const EN_LAST = [
    'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Miller', 'Davis', 'Wilson', 'Taylor', 'Clark',
    'Lewis', 'Walker', 'Hall', 'Allen', 'Young', 'King', 'Wright', 'Scott', 'Green', 'Baker',
  ];
  const EN_CITIES = [
    ['San Francisco', 'CA', '941'], ['New York', 'NY', '100'], ['Seattle', 'WA', '981'],
    ['Austin', 'TX', '787'], ['Chicago', 'IL', '606'], ['Boston', 'MA', '021'],
    ['Denver', 'CO', '802'], ['Portland', 'OR', '972'],
  ];
  const EN_STREETS = [
    'Oak St', 'Maple Ave', 'Cedar Rd', 'Pine Blvd', 'Elm Way', 'Sunset Dr', 'Park Ln', 'River Rd',
  ];
  const EN_COMP_A = [
    'Northstar', 'Clearview', 'Brightpath', 'Redwood', 'Bluewave', 'Peakline', 'Silverleaf', 'Harbor',
  ];
  const EN_COMP_B = [
    'Labs', 'Systems', 'Technologies', 'Works', 'Studio', 'Solutions', 'Digital', 'Group',
  ];
  const EN_BIOS = [
    'Building reliable web tools and clean user interfaces.',
    'Focused on developer productivity, automation, and testing.',
    'Designing accessible products and scalable design systems.',
    'Working on cloud infrastructure and distributed backend services.',
    'Interested in typography, data visualization, and open standards.',
  ];

  const SAFE_DOMAINS_JA = ['example.jp', 'example.com', 'example.ne.jp', 'example.org'];
  const SAFE_DOMAINS_EN = ['example.com', 'example.org', 'example.net'];

  const JA_SENTENCES = [
    'これはレイアウトや文字組みを確認するために生成されたダミーテキストです。',
    '画面幅やフォントサイズを変えたときの折り返し位置や行間のバランスを検証できます。',
    '実際のデータが入る前のモックアップ作成や、入力フォームの文字数テストに活用してください。',
    '見出しと本文のコントラストや余白の広さは、文章の読みやすさに大きく影響します。',
    'スマートフォンとパソコンの両方で無理なく読める長さに調整することが大切です。',
    'すべての処理はブラウザ内だけで完結するため、検証用の文章をすぐに何度でも作り直せます。',
    'リストやカード UI に流し込んだ際の見え方を確認し、意図しないはみ出しを防ぎましょう。',
    '数値や記号が混ざる場合でも、行の高さが揃っていると全体がすっきりと見えます。',
    '長文と短文を組み合わせてテストすることで、実運用に近い表示イメージを把握できます。',
    '必要に応じて段落数や文字数を変更し、デザイン確認やテストデータ作成にお役立てください。',
  ];

  const LOREM_SENTENCES = [
    'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
    'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
    'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.',
    'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.',
    'Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium.',
    'Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, sed quia consequuntur magni dolores eos.',
    'Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit.',
    'Quis autem vel eum iure reprehenderit qui in ea voluptate velit esse quam nihil molestiae consequatur.',
    'At vero eos et accusamus et iusto odio dignissimos ducimus qui blanditiis praesentium voluptatum deleniti atque.',
    'Et harum quidem rerum facilis est et expedita distinctio nam libero tempore cum soluta nobis est eligendi optio.',
  ];

  const FIELD_DEFS = [
    { key: 'name', labelJa: '氏名', labelEn: 'Name', defaultOn: true },
    { key: 'kana', labelJa: 'ふりがな', labelEn: 'Kana', defaultOn: true },
    { key: 'email', labelJa: 'メールアドレス', labelEn: 'Email', defaultOn: true },
    { key: 'phone', labelJa: '電話番号', labelEn: 'Phone', defaultOn: true },
    { key: 'zip', labelJa: '郵便番号', labelEn: 'Zip', defaultOn: false },
    { key: 'address', labelJa: '住所', labelEn: 'Address', defaultOn: true },
    { key: 'company', labelJa: '会社名', labelEn: 'Company', defaultOn: false },
    { key: 'username', labelJa: 'ユーザー名', labelEn: 'Username', defaultOn: false },
    { key: 'birthdate', labelJa: '生年月日', labelEn: 'Birthdate', defaultOn: false },
    { key: 'uuid', labelJa: 'UUID', labelEn: 'UUID', defaultOn: false },
    { key: 'url', labelJa: 'URL', labelEn: 'URL', defaultOn: false },
    { key: 'bio', labelJa: 'ひとこと', labelEn: 'Bio', defaultOn: false },
  ];

  function makeUuid(rng) {
    const hex = '0123456789abcdef';
    let out = '';
    for (let i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) {
        out += '-';
      } else if (i === 14) {
        out += '4';
      } else if (i === 19) {
        out += hex[(Math.floor(rng() * 16) & 0x3) | 0x8];
      } else {
        out += hex[Math.floor(rng() * 16)];
      }
    }
    return out;
  }

  function makeBirthdate(rng) {
    const y = randInt(rng, 1960, 2005);
    const m = randInt(rng, 1, 12);
    const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const d = randInt(rng, 1, maxDay);
    return `${y}-${pad(m, 2)}-${pad(d, 2)}`;
  }

  function generateRecord(rng, locale) {
    if (locale === 'en') {
      const first = pick(rng, EN_FIRST);
      const last = pick(rng, EN_LAST);
      const num = randInt(rng, 10, 999);
      const user = `${first.toLowerCase()}.${last.toLowerCase()}${num}`;
      const domain = pick(rng, SAFE_DOMAINS_EN);
      const city = pick(rng, EN_CITIES);
      const zip = `${city[2]}${pad(randInt(rng, 1, 99), 2)}`;
      const streetNo = randInt(rng, 100, 9899);
      return {
        name: `${first} ${last}`,
        kana: `${first} ${last}`,
        email: `${user}@${domain}`,
        phone: `+1-${randInt(rng, 201, 899)}-555-${pad(randInt(rng, 100, 199), 4)}`,
        zip,
        address: `${streetNo} ${pick(rng, EN_STREETS)}, ${city[0]}, ${city[1]} ${zip}`,
        company: `${pick(rng, EN_COMP_A)} ${pick(rng, EN_COMP_B)}`,
        username: `${first.toLowerCase()}_${last.toLowerCase()}${randInt(rng, 1, 99)}`,
        birthdate: makeBirthdate(rng),
        uuid: makeUuid(rng),
        url: `https://${domain}/users/${first.toLowerCase()}-${num}`,
        bio: pick(rng, EN_BIOS),
      };
    }

    const last = pick(rng, JA_LAST);
    const first = pick(rng, JA_FIRST);
    const num = randInt(rng, 10, 999);
    const domain = pick(rng, SAFE_DOMAINS_JA);
    const pref = pick(rng, JA_PREFS);
    const city = pick(rng, pref[1]);
    const zip = `${pref[2]}${pad(randInt(rng, 0, 99), 2)}-${pad(randInt(rng, 1, 9999), 4)}`;
    const town = pick(rng, JA_TOWNS);
    const chome = `${randInt(rng, 1, 5)}-${randInt(rng, 1, 24)}-${randInt(rng, 1, 18)}`;
    // Safe synthetic 090/080/070-0000-xxxx style dummy range
    const phonePrefix = pick(rng, ['090', '080', '070']);
    const phone = `${phonePrefix}-0000-${pad(randInt(rng, 1, 9999), 4)}`;

    return {
      name: `${last[0]} ${first[0]}`,
      kana: `${last[1]} ${first[1]}`,
      email: `${first[2]}.${last[2]}${num}@${domain}`,
      phone,
      zip,
      address: `${pref[0]}${city}${town}${chome}`,
      company: `${pick(rng, JA_COMP_PREFIX)}${pick(rng, JA_COMP_CORE)}${pick(rng, JA_COMP_SUFFIX)}`,
      username: `${last[2]}_${first[2]}${randInt(rng, 1, 99)}`,
      birthdate: makeBirthdate(rng),
      uuid: makeUuid(rng),
      url: `https://${domain}/${last[2]}-${num}`,
      bio: pick(rng, JA_BIOS),
    };
  }

  function generateRecords(options) {
    const opts = options || {};
    const locale = opts.locale === 'en' ? 'en' : 'ja';
    const count = Math.max(1, Math.min(500, Math.floor(Number(opts.count) || 5)));
    const selectedFields = Array.isArray(opts.fields) && opts.fields.length
      ? opts.fields
      : FIELD_DEFS.filter((f) => f.defaultOn).map((f) => f.key);

    const rng = createRng(opts.seed);
    const records = [];
    for (let i = 0; i < count; i++) {
      const full = generateRecord(rng, locale);
      const picked = {};
      for (const key of selectedFields) {
        if (Object.prototype.hasOwnProperty.call(full, key)) {
          picked[key] = full[key];
        }
      }
      records.push(picked);
    }
    return records;
  }

  function csvEscape(val) {
    const s = String(val == null ? '' : val);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function formatRecords(records, format, tableName) {
    if (!records.length) return '';
    const keys = Object.keys(records[0]);

    if (format === 'json') {
      return JSON.stringify(records, null, 2);
    }
    if (format === 'csv') {
      const lines = [keys.map(csvEscape).join(',')];
      for (const r of records) {
        lines.push(keys.map((k) => csvEscape(r[k])).join(','));
      }
      return lines.join('\n');
    }
    if (format === 'tsv') {
      const lines = [keys.join('\t')];
      for (const r of records) {
        lines.push(keys.map((k) => String(r[k] == null ? '' : r[k]).replace(/[\t\r\n]+/g, ' ')).join('\t'));
      }
      return lines.join('\n');
    }
    if (format === 'sql') {
      const tbl = (tableName || 'users').replace(/[^a-zA-Z0-9_]/g, '') || 'users';
      const cols = keys.join(', ');
      return records
        .map((r) => {
          const vals = keys
            .map((k) => `'${String(r[k] == null ? '' : r[k]).replace(/'/g, "''")}'`)
            .join(', ');
          return `INSERT INTO ${tbl} (${cols}) VALUES (${vals});`;
        })
        .join('\n');
    }
    return JSON.stringify(records, null, 2);
  }

  function generateText(options) {
    const opts = options || {};
    const lang = opts.lang === 'lorem' ? 'lorem' : 'ja';
    const unit = opts.unit || 'paragraphs'; // paragraphs | sentences | chars
    const amount = Math.max(1, Math.min(20000, Math.floor(Number(opts.amount) || 3)));
    const rng = createRng(opts.seed);
    const pool = lang === 'lorem' ? LOREM_SENTENCES : JA_SENTENCES;
    const sep = lang === 'lorem' ? ' ' : '';

    function nextSentence(idx) {
      if (idx === 0 && lang === 'lorem') return pool[0];
      return pick(rng, pool);
    }

    if (unit === 'sentences') {
      const count = Math.min(amount, 200);
      const list = [];
      for (let i = 0; i < count; i++) list.push(nextSentence(i));
      return list.join(sep);
    }

    if (unit === 'chars') {
      const target = Math.min(amount, 20000);
      let out = '';
      let i = 0;
      while (out.length < target) {
        const s = nextSentence(i++);
        out += (out && sep ? sep : '') + s;
      }
      if (out.length > target) {
        out = out.slice(0, target);
        if (lang === 'ja' && target >= 2 && !/[。、！？]$/.test(out)) {
          out = out.slice(0, target - 1) + '。';
        }
      }
      return out;
    }

    // paragraphs
    const pCount = Math.min(amount, 50);
    const paras = [];
    let sIdx = 0;
    for (let p = 0; p < pCount; p++) {
      const nSent = randInt(rng, 3, 5);
      const sentences = [];
      for (let j = 0; j < nSent; j++) {
        sentences.push(nextSentence(sIdx++));
      }
      paras.push(sentences.join(sep));
    }
    return paras.join('\n\n');
  }

  const api = { FIELD_DEFS, generateRecords, formatRecords, generateText };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.TextFaker = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
