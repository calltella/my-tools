/**
 * Self-contained cron expression parser, Japanese explainer, and timezone-aware next-run calculator.
 * Supports standard 5-field (min hour dom month dow) and optional 6-field (sec min hour dom month dow)
 * cron expressions plus @yearly/@annually/@monthly/@weekly/@daily/@midnight/@hourly macros.
 */
(function (root) {
  'use strict';

  const MACROS = {
    '@yearly': '0 0 1 1 *',
    '@annually': '0 0 1 1 *',
    '@monthly': '0 0 1 * *',
    '@weekly': '0 0 * * 0',
    '@daily': '0 0 * * *',
    '@midnight': '0 0 * * *',
    '@hourly': '0 * * * *',
  };

  const MONTH_NAMES = {
    JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
    JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
  };

  const DOW_NAMES = {
    SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
  };

  const DOW_JA = ['日', '月', '火', '水', '木', '金', '土'];

  const FIELD_SPECS_5 = [
    { key: 'minute', label: '分', min: 0, max: 59, aliases: null },
    { key: 'hour', label: '時', min: 0, max: 23, aliases: null },
    { key: 'dom', label: '日', min: 1, max: 31, aliases: null },
    { key: 'month', label: '月', min: 1, max: 12, aliases: MONTH_NAMES },
    { key: 'dow', label: '曜日', min: 0, max: 7, aliases: DOW_NAMES, isDow: true },
  ];

  const FIELD_SPECS_6 = [
    { key: 'second', label: '秒', min: 0, max: 59, aliases: null },
    ...FIELD_SPECS_5,
  ];

  function parseValue(token, spec) {
    const upper = token.toUpperCase();
    if (spec.aliases && Object.prototype.hasOwnProperty.call(spec.aliases, upper)) {
      return spec.aliases[upper];
    }
    if (!/^\d+$/.test(token)) {
      throw new Error(`「${spec.label}」の値「${token}」を解釈できません。`);
    }
    const n = Number(token);
    if (n < spec.min || n > spec.max) {
      const rangeText = spec.isDow ? '0〜7（0と7は日曜）' : `${spec.min}〜${spec.max}`;
      throw new Error(`「${spec.label}」の値 ${n} は範囲外です（許可範囲: ${rangeText}）。`);
    }
    return n;
  }

  function normalizeDow(val, isDow) {
    return isDow && val === 7 ? 0 : val;
  }

  function parseField(raw, spec) {
    const expr = raw.trim();
    if (!expr) {
      throw new Error(`「${spec.label}」が空です。`);
    }

    const isWildcard = expr === '*' || expr === '?';
    const values = new Set();
    const parts = expr.split(',');

    for (const part of parts) {
      if (!part) {
        throw new Error(`「${spec.label}」に空の要素が含まれています（余分なカンマを確認してください）。`);
      }

      const slashParts = part.split('/');
      if (slashParts.length > 2) {
        throw new Error(`「${spec.label}」のステップ指定「${part}」が不正です。`);
      }

      const base = slashParts[0];
      let step = 1;
      if (slashParts.length === 2) {
        if (!/^\d+$/.test(slashParts[1]) || Number(slashParts[1]) <= 0) {
          throw new Error(`「${spec.label}」のステップ値「${slashParts[1]}」は1以上の整数にしてください。`);
        }
        step = Number(slashParts[1]);
      }

      let start;
      let end;
      const maxVal = spec.isDow ? 6 : spec.max;

      if (base === '*' || base === '?') {
        start = spec.min;
        end = maxVal;
      } else if (base.includes('-')) {
        const rangeParts = base.split('-');
        if (rangeParts.length !== 2 || !rangeParts[0] || !rangeParts[1]) {
          throw new Error(`「${spec.label}」の範囲指定「${base}」が不正です。`);
        }
        start = parseValue(rangeParts[0], spec);
        end = parseValue(rangeParts[1], spec);
        if (spec.isDow) {
          // Allow MON-SUN (1-7) and 5-7 etc.
          if (start === 7) start = 0;
          if (end === 0 && start > 0 && rangeParts[1].toUpperCase() === 'SUN') {
            end = 7;
          }
        }
        if (start > end) {
          throw new Error(`「${spec.label}」の範囲「${base}」は開始値 <= 終了値にしてください。`);
        }
      } else {
        start = parseValue(base, spec);
        if (slashParts.length === 2) {
          // e.g. "5/15" means starting at 5 every 15 until max
          if (spec.isDow && start === 7) start = 0;
          end = maxVal;
        } else {
          end = start;
        }
      }

      for (let v = start; v <= end; v += step) {
        values.add(normalizeDow(v, spec.isDow));
      }
    }

    const sorted = [...values].sort((a, b) => a - b);
    const fullCount = (spec.isDow ? 7 : spec.max - spec.min + 1);
    return {
      key: spec.key,
      label: spec.label,
      raw: expr,
      values: sorted,
      set: values,
      isWildcard,
      isEvery: sorted.length === fullCount,
    };
  }

  function parse(input) {
    const trimmed = String(input || '').trim();
    if (!trimmed) {
      throw new Error('cron式を入力してください。');
    }

    const lower = trimmed.toLowerCase();
    let expanded = trimmed;
    let macro = null;
    if (Object.prototype.hasOwnProperty.call(MACROS, lower)) {
      macro = lower;
      expanded = MACROS[lower];
    }

    const tokens = expanded.split(/\s+/);
    if (tokens.length !== 5 && tokens.length !== 6) {
      throw new Error(
        `フィールド数が ${tokens.length} 個です。標準の5フィールド（分 時 日 月 曜日）または秒付きの6フィールド（秒 分 時 日 月 曜日）で入力してください。`
      );
    }

    const hasSeconds = tokens.length === 6;
    const specs = hasSeconds ? FIELD_SPECS_6 : FIELD_SPECS_5;
    const fields = {};
    const fieldList = [];

    for (let i = 0; i < specs.length; i++) {
      const parsed = parseField(tokens[i], specs[i]);
      fields[specs[i].key] = parsed;
      fieldList.push(parsed);
    }

    if (!hasSeconds) {
      fields.second = {
        key: 'second',
        label: '秒',
        raw: '0',
        values: [0],
        set: new Set([0]),
        isWildcard: false,
        isEvery: false,
      };
    }

    return {
      input: trimmed,
      expanded,
      macro,
      hasSeconds,
      fields,
      fieldList,
    };
  }

  function describeField(field) {
    const { key, raw, values, isEvery } = field;
    const fmtVal = (v) => {
      if (key === 'dow') return `${DOW_JA[v]}曜`;
      if (key === 'month') return `${v}月`;
      if (key === 'dom') return `${v}日`;
      if (key === 'hour') return `${v}時`;
      if (key === 'minute') return `${v}分`;
      if (key === 'second') return `${v}秒`;
      return String(v);
    };

    if (isEvery) {
      const everyLabel = {
        second: '毎秒',
        minute: '毎分',
        hour: '毎時',
        dom: '毎日',
        month: '毎月',
        dow: 'すべての曜日',
      };
      return everyLabel[key] || 'すべて';
    }

    // Simple step like */5
    const stepAll = raw.match(/^\*\/(\d+)$/);
    if (stepAll) {
      const n = Number(stepAll[1]);
      const unit = { second: '秒', minute: '分', hour: '時間', dom: '日', month: 'ヶ月', dow: '日' }[key];
      return `${n}${unit}ごと（${values.slice(0, 5).map(fmtVal).join('・')}${values.length > 5 ? '…' : ''}）`;
    }

    // Contiguous range check
    if (values.length >= 3) {
      let contiguous = true;
      for (let i = 1; i < values.length; i++) {
        if (values[i] !== values[i - 1] + 1) {
          contiguous = false;
          break;
        }
      }
      if (contiguous) {
        if (key === 'dow' && values[0] === 1 && values[values.length - 1] === 5) {
          return '平日（月曜〜金曜）';
        }
        return `${fmtVal(values[0])}〜${fmtVal(values[values.length - 1])}`;
      }
    }

    if (values.length <= 6) {
      return values.map(fmtVal).join('・');
    }
    return `${values.slice(0, 4).map(fmtVal).join('・')} など全${values.length}件`;
  }

  function formatCompactList(values, formatter) {
    if (values.length === 1) return formatter(values[0]);
    let contiguous = values.length >= 3;
    for (let i = 1; i < values.length && contiguous; i++) {
      if (values[i] !== values[i - 1] + 1) contiguous = false;
    }
    if (contiguous) {
      return `${formatter(values[0])}〜${formatter(values[values.length - 1])}`;
    }
    return values.map(formatter).join('・');
  }

  function explain(parsed) {
    const { fields, hasSeconds } = parsed;
    const { second, minute, hour, dom, month, dow } = fields;

    const parts = [];

    // Month
    if (!month.isEvery) {
      const mStep = month.raw.match(/^\*\/(\d+)$/);
      if (mStep) parts.push(`${mStep[1]}ヶ月ごと`);
      else parts.push(`${formatCompactList(month.values, (v) => `${v}月`)}の`);
    }

    // Day of month & Day of week
    const domRestricted = !dom.isWildcard && !dom.isEvery;
    const dowRestricted = !dow.isWildcard && !dow.isEvery;

    const domPhrase = () => {
      const step = dom.raw.match(/^\*\/(\d+)$/);
      if (step) return `${step[1]}日ごと`;
      return `${month.isEvery ? '毎月' : ''}${formatCompactList(dom.values, (v) => `${v}日`)}`;
    };

    const dowPhrase = () => {
      const v = dow.values;
      if (v.length === 5 && v[0] === 1 && v[4] === 5) return '平日（月〜金）';
      if (v.length === 2 && v[0] === 0 && v[1] === 6) return '週末（土・日）';
      return `毎週${formatCompactList(v, (d) => `${DOW_JA[d]}曜`)}`;
    };

    let hasOrNote = false;
    if (domRestricted && dowRestricted) {
      parts.push(`（${domPhrase()} または ${dowPhrase()}）`);
      hasOrNote = true;
    } else if (domRestricted) {
      parts.push(domPhrase());
    } else if (dowRestricted) {
      parts.push(dowPhrase());
    } else if (month.isEvery) {
      // Only say 毎日 when hour is not every-hour or minute is specific
      if (!hour.isEvery) {
        parts.push('毎日');
      }
    }

    // Time (hour / minute / second)
    const pad2 = (n) => String(n).padStart(2, '0');
    const secStep = hasSeconds && second.raw.match(/^\*\/(\d+)$/);
    const minStep = minute.raw.match(/^\*\/(\d+)$/);
    const hourStep = hour.raw.match(/^\*\/(\d+)$/);

    if (hasSeconds && second.isEvery && minute.isEvery && hour.isEvery) {
      parts.push('毎秒');
    } else if (secStep && minute.isEvery && hour.isEvery) {
      parts.push(`${secStep[1]}秒ごと`);
    } else if (!hasSeconds && minute.isEvery && hour.isEvery) {
      parts.push('毎分');
    } else if (minStep && hour.isEvery) {
      parts.push(`${minStep[1]}分ごと` + (hasSeconds && !second.isEvery ? `（${formatCompactList(second.values, (v) => `${v}秒`)}）` : ''));
    } else if (hour.isEvery) {
      const mText = minute.isEvery ? '毎分' : formatCompactList(minute.values, (v) => `${v}分`);
      const sText = hasSeconds && !(second.values.length === 1 && second.values[0] === 0)
        ? (second.isEvery ? '毎秒' : formatCompactList(second.values, (v) => `${v}秒`))
        : '';
      parts.push(`毎時${mText}${sText}`);
    } else if (hourStep) {
      const mText = minute.isEvery ? '毎分' : formatCompactList(minute.values, (v) => `${v}分`);
      parts.push(`${hourStep[1]}時間ごとの${mText}`);
    } else if (hour.values.length === 1 && minute.values.length === 1 && (!hasSeconds || second.values.length === 1)) {
      const timeStr = hasSeconds
        ? `${pad2(hour.values[0])}:${pad2(minute.values[0])}:${pad2(second.values[0])}`
        : `${pad2(hour.values[0])}:${pad2(minute.values[0])}`;
      parts.push(timeStr);
    } else {
      const hText = formatCompactList(hour.values, (v) => `${v}時`);
      const mText = minute.isEvery
        ? '毎分'
        : minStep
          ? `${minStep[1]}分ごと`
          : formatCompactList(minute.values, (v) => `${v}分`);
      const sText = hasSeconds && !(second.values.length === 1 && second.values[0] === 0)
        ? (second.isEvery ? '毎秒' : formatCompactList(second.values, (v) => `${v}秒`))
        : '';
      parts.push(`${hText}の${mText}${sText}`);
    }

    const summary = parts.join(' ').replace(/の /g, 'の') + ' に実行';
    const note = hasOrNote
      ? '※ 標準cron仕様により、「日」と「曜日」の両方を指定した場合は「いずれか一方を満たす日（OR条件）」に実行されます。'
      : '';

    return {
      summary,
      note,
      fields: parsed.fieldList.map((f) => ({
        key: f.key,
        label: f.label,
        raw: f.raw,
        description: describeField(f),
      })),
    };
  }

  // Extract wall-clock components in a given IANA timezone
  const formatterCache = new Map();
  function getPartsInTz(date, timeZone) {
    let fmt = formatterCache.get(timeZone);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        weekday: 'short',
        hourCycle: 'h23',
      });
      formatterCache.set(timeZone, fmt);
    }
    const parts = fmt.formatToParts(date);
    const out = {};
    for (const p of parts) {
      if (p.type !== 'literal') out[p.type] = p.value;
    }
    const wdMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const hourNum = Number(out.hour);
    return {
      year: Number(out.year),
      month: Number(out.month),
      day: Number(out.day),
      hour: hourNum === 24 ? 0 : hourNum,
      minute: Number(out.minute),
      second: Number(out.second),
      dow: wdMap[out.weekday],
    };
  }

  // Convert wall-clock (y,m,d,H,M,S) in timeZone to UTC Date (handles DST cleanly)
  function zonedWallToDate(y, m, d, H, M, S, timeZone) {
    const targetUtcMs = Date.UTC(y, m - 1, d, H, M, S);
    let guess = new Date(targetUtcMs);
    for (let i = 0; i < 3; i++) {
      const p = getPartsInTz(guess, timeZone);
      const actualUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      const diff = targetUtcMs - actualUtcMs;
      if (diff === 0) break;
      guess = new Date(guess.getTime() + diff);
    }
    return guess;
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function dayMatches(parsed, year, month, day) {
    const { dom, dow } = parsed.fields;
    const domMatch = dom.set.has(day);
    const dowVal = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const dowMatch = dow.set.has(dowVal);

    const domRestricted = !dom.isWildcard && !dom.isEvery;
    const dowRestricted = !dow.isWildcard && !dow.isEvery;
    if (domRestricted && dowRestricted) {
      return domMatch || dowMatch;
    }
    return domMatch && dowMatch;
  }

  function nextInSorted(sorted, current) {
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i] >= current) return sorted[i];
    }
    return -1;
  }

  function getNextRuns(parsed, count, options) {
    const opts = options || {};
    const timeZone = opts.timeZone || 'Asia/Tokyo';
    const fromDate = opts.fromDate instanceof Date ? opts.fromDate : new Date();
    const limit = Math.max(1, Math.min(100, count || 10));

    const { second, minute, hour, month } = parsed.fields;
    const startMs = Math.floor(fromDate.getTime() / 1000) * 1000 + 1000;
    const init = getPartsInTz(new Date(startMs), timeZone);

    let y = init.year;
    let mo = init.month;
    let d = init.day;
    let H = init.hour;
    let M = init.minute;
    let S = parsed.hasSeconds ? init.second : 0;

    if (!parsed.hasSeconds && init.second > 0) {
      M += 1;
      S = 0;
    }

    const maxYear = init.year + 8; // Covers leap years & 29 Feb + day-of-week combos
    const results = [];
    let guard = 0;

    function normalizeCarry() {
      if (S >= 60) {
        M += Math.floor(S / 60);
        S %= 60;
      }
      if (M >= 60) {
        H += Math.floor(M / 60);
        M %= 60;
      }
      if (H >= 24) {
        d += Math.floor(H / 24);
        H %= 24;
      }
      while (mo > 12) {
        y += 1;
        mo -= 12;
      }
      while (d > daysInMonth(y, mo)) {
        d -= daysInMonth(y, mo);
        mo += 1;
        if (mo > 12) {
          mo = 1;
          y += 1;
        }
      }
    }

    while (results.length < limit && y <= maxYear && guard < 200000) {
      guard++;
      normalizeCarry();
      if (y > maxYear) break;

      // 1. Month
      if (!month.set.has(mo)) {
        const nextMo = nextInSorted(month.values, mo);
        if (nextMo === -1) {
          y += 1;
          mo = month.values[0];
        } else {
          mo = nextMo;
        }
        d = 1;
        H = hour.values[0];
        M = minute.values[0];
        S = second.values[0];
        continue;
      }

      // 2. Day (DOM / DOW)
      if (!dayMatches(parsed, y, mo, d)) {
        d += 1;
        H = hour.values[0];
        M = minute.values[0];
        S = second.values[0];
        continue;
      }

      // 3. Hour
      if (!hour.set.has(H)) {
        const nextH = nextInSorted(hour.values, H);
        if (nextH === -1) {
          d += 1;
          H = hour.values[0];
        } else {
          H = nextH;
        }
        M = minute.values[0];
        S = second.values[0];
        continue;
      }

      // 4. Minute
      if (!minute.set.has(M)) {
        const nextM = nextInSorted(minute.values, M);
        if (nextM === -1) {
          H += 1;
          M = minute.values[0];
        } else {
          M = nextM;
        }
        S = second.values[0];
        continue;
      }

      // 5. Second
      if (!second.set.has(S)) {
        const nextS = nextInSorted(second.values, S);
        if (nextS === -1) {
          M += 1;
          S = second.values[0];
        } else {
          S = nextS;
        }
        continue;
      }

      const candidate = zonedWallToDate(y, mo, d, H, M, S, timeZone);
      const check = getPartsInTz(candidate, timeZone);

      // Verify candidate matches (skips nonexistent DST spring-forward times) and is strictly after fromDate
      if (
        candidate.getTime() > fromDate.getTime() &&
        check.year === y &&
        check.month === mo &&
        check.day === d &&
        check.hour === H &&
        check.minute === M &&
        check.second === S
      ) {
        if (results.length === 0 || results[results.length - 1].getTime() !== candidate.getTime()) {
          results.push(candidate);
        }
      }

      // Advance to next candidate
      if (parsed.hasSeconds) {
        S += 1;
      } else {
        M += 1;
        S = 0;
      }
    }

    return results;
  }

  const api = { parse, explain, getNextRuns, MACROS, DOW_JA };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.CronTool = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
