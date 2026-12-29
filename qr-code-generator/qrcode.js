/**
 * Self-contained ISO/IEC 18004 QR Code Generator (Versions 1-40, EC levels L/M/Q/H).
 * Supports UTF-8 byte mode, numeric mode, and alphanumeric mode with automatic
 * smallest-version selection and 8-mask penalty optimization.
 */
(function (root) {
  'use strict';

  const EC_LEVELS = {
    L: { ordinal: 0, formatBits: 1 },
    M: { ordinal: 1, formatBits: 0 },
    Q: { ordinal: 2, formatBits: 3 },
    H: { ordinal: 3, formatBits: 2 },
  };

  // Error correction codewords per block for [ecOrdinal][version] (versions 1..40)
  const ECC_CODEWORDS_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30], // L
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28], // M
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30], // Q
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30], // H
  ];

  // Number of error correction blocks for [ecOrdinal][version] (versions 1..40)
  const NUM_ERROR_CORRECTION_BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25], // L
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49], // M
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68], // Q
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81], // H
  ];

  const ALPHANUMERIC_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

  function appendBits(val, len, bb) {
    for (let i = len - 1; i >= 0; i--) {
      bb.push((val >>> i) & 1);
    }
  }

  function getBit(x, i) {
    return ((x >>> i) & 1) !== 0;
  }

  function getNumRawDataModules(ver) {
    let result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) {
        result -= 36;
      }
    }
    return result;
  }

  function getNumDataCodewords(ver, ecLevel) {
    const ord = ecLevel.ordinal;
    return (
      Math.floor(getNumRawDataModules(ver) / 8) -
      ECC_CODEWORDS_PER_BLOCK[ord][ver] * NUM_ERROR_CORRECTION_BLOCKS[ord][ver]
    );
  }

  function getAlignmentPatternPositions(ver) {
    if (ver === 1) return [];
    const numAlign = Math.floor(ver / 7) + 2;
    const step =
      ver === 32
        ? 26
        : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
    const result = [6];
    for (let pos = ver * 4 + 10; result.length < numAlign; pos -= step) {
      result.splice(1, 0, pos);
    }
    return result;
  }

  function reedSolomonMultiply(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }

  function reedSolomonComputeDivisor(degree) {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < result.length; j++) {
        result[j] = reedSolomonMultiply(result[j], root);
        if (j + 1 < result.length) {
          result[j] ^= result[j + 1];
        }
      }
      root = reedSolomonMultiply(root, 0x02);
    }
    return result;
  }

  function reedSolomonComputeRemainder(data, divisor) {
    const result = new Array(divisor.length).fill(0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      for (let i = 0; i < divisor.length; i++) {
        result[i] ^= reedSolomonMultiply(divisor[i], factor);
      }
    }
    return result;
  }

  function makeSegment(text) {
    if (/^[0-9]*$/.test(text)) {
      const bits = [];
      let i = 0;
      while (i + 3 <= text.length) {
        appendBits(parseInt(text.slice(i, i + 3), 10), 10, bits);
        i += 3;
      }
      const rem = text.length - i;
      if (rem > 0) {
        appendBits(parseInt(text.slice(i), 10), rem * 3 + 1, bits);
      }
      return {
        modeBits: 0x1,
        charCountBits: [10, 12, 14],
        numChars: text.length,
        bits,
      };
    }

    let isAlnum = true;
    for (let i = 0; i < text.length; i++) {
      if (ALPHANUMERIC_CHARSET.indexOf(text[i]) === -1) {
        isAlnum = false;
        break;
      }
    }
    if (isAlnum) {
      const bits = [];
      let i = 0;
      while (i + 2 <= text.length) {
        const val =
          ALPHANUMERIC_CHARSET.indexOf(text[i]) * 45 +
          ALPHANUMERIC_CHARSET.indexOf(text[i + 1]);
        appendBits(val, 11, bits);
        i += 2;
      }
      if (i < text.length) {
        appendBits(ALPHANUMERIC_CHARSET.indexOf(text[i]), 6, bits);
      }
      return {
        modeBits: 0x2,
        charCountBits: [9, 11, 13],
        numChars: text.length,
        bits,
      };
    }

    const bytes = new TextEncoder().encode(text);
    const bits = [];
    for (const b of bytes) {
      appendBits(b, 8, bits);
    }
    return {
      modeBits: 0x4,
      charCountBits: [8, 16, 16],
      numChars: bytes.length,
      bits,
    };
  }

  function getCharCountBitLength(segment, ver) {
    return segment.charCountBits[ver <= 9 ? 0 : ver <= 26 ? 1 : 2];
  }

  function getSegmentTotalBits(segment, ver) {
    const ccBits = getCharCountBitLength(segment, ver);
    if (segment.numChars >= 1 << ccBits) return Infinity;
    return 4 + ccBits + segment.bits.length;
  }

  function addEccAndInterleave(data, ver, ecLevel) {
    const ord = ecLevel.ordinal;
    const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ord][ver];
    const blockEccLen = ECC_CODEWORDS_PER_BLOCK[ord][ver];
    const rawCodewords = Math.floor(getNumRawDataModules(ver) / 8);
    const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
    const shortBlockLen = Math.floor(rawCodewords / numBlocks);

    const blocks = [];
    const rsDiv = reedSolomonComputeDivisor(blockEccLen);
    let k = 0;
    for (let i = 0; i < numBlocks; i++) {
      const datLen = shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1);
      const dat = data.slice(k, k + datLen);
      k += datLen;
      const ecc = reedSolomonComputeRemainder(dat, rsDiv);
      if (i < numShortBlocks) {
        dat.push(0);
      }
      blocks.push(dat.concat(ecc));
    }

    const result = [];
    for (let i = 0; i < blocks[0].length; i++) {
      for (let j = 0; j < blocks.length; j++) {
        if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) {
          result.push(blocks[j][i]);
        }
      }
    }
    return result;
  }

  function buildMatrix(version, ecLevel, codewords) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));

    function setFunctionModule(x, y, isDark) {
      modules[y][x] = isDark;
      isFunction[y][x] = true;
    }

    function drawFinderPattern(x, y) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          const xx = x + dx;
          const yy = y + dy;
          if (0 <= xx && xx < size && 0 <= yy && yy < size) {
            setFunctionModule(xx, yy, dist !== 2 && dist !== 4);
          }
        }
      }
    }

    function drawAlignmentPattern(x, y) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunctionModule(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }

    function drawFormatBits(mask) {
      const data = (ecLevel.formatBits << 3) | mask;
      let rem = data;
      for (let i = 0; i < 10; i++) {
        rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      }
      const bits = ((data << 10) | rem) ^ 0x5412;

      for (let i = 0; i <= 5; i++) setFunctionModule(8, i, getBit(bits, i));
      setFunctionModule(8, 7, getBit(bits, 6));
      setFunctionModule(8, 8, getBit(bits, 7));
      setFunctionModule(7, 8, getBit(bits, 8));
      for (let i = 9; i < 15; i++) setFunctionModule(14 - i, 8, getBit(bits, i));

      for (let i = 0; i < 8; i++) setFunctionModule(size - 1 - i, 8, getBit(bits, i));
      for (let i = 8; i < 15; i++) setFunctionModule(8, size - 15 + i, getBit(bits, i));
      setFunctionModule(8, size - 8, true);
    }

    function drawVersionBits() {
      if (version < 7) return;
      let rem = version;
      for (let i = 0; i < 12; i++) {
        rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      }
      const bits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = getBit(bits, i);
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunctionModule(a, b, bit);
        setFunctionModule(b, a, bit);
      }
    }

    // Timing patterns
    for (let i = 0; i < size; i++) {
      setFunctionModule(6, i, i % 2 === 0);
      setFunctionModule(i, 6, i % 2 === 0);
    }

    // Finder patterns
    drawFinderPattern(3, 3);
    drawFinderPattern(size - 4, 3);
    drawFinderPattern(3, size - 4);

    // Alignment patterns
    const alignPos = getAlignmentPatternPositions(version);
    const numAlign = alignPos.length;
    for (let i = 0; i < numAlign; i++) {
      for (let j = 0; j < numAlign; j++) {
        if (
          !(
            (i === 0 && j === 0) ||
            (i === 0 && j === numAlign - 1) ||
            (i === numAlign - 1 && j === 0)
          )
        ) {
          drawAlignmentPattern(alignPos[i], alignPos[j]);
        }
      }
    }

    // Reserve format & version areas
    drawFormatBits(0);
    drawVersionBits();

    // Draw data codewords
    let bitIdx = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!isFunction[y][x] && bitIdx < codewords.length * 8) {
            modules[y][x] = getBit(codewords[bitIdx >>> 3], 7 - (bitIdx & 7));
            bitIdx++;
          }
        }
      }
    }

    function applyMask(mask) {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (isFunction[y][x]) continue;
          let invert = false;
          switch (mask) {
            case 0: invert = (x + y) % 2 === 0; break;
            case 1: invert = y % 2 === 0; break;
            case 2: invert = x % 3 === 0; break;
            case 3: invert = (x + y) % 3 === 0; break;
            case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
            case 5: invert = ((x * y) % 2) + ((x * y) % 3) === 0; break;
            case 6: invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
            case 7: invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          }
          if (invert) {
            modules[y][x] = !modules[y][x];
          }
        }
      }
    }

    function finderPenaltyCountPatterns(runHistory) {
      const n = runHistory[1];
      const core =
        n > 0 &&
        runHistory[2] === n &&
        runHistory[3] === n * 3 &&
        runHistory[4] === n &&
        runHistory[5] === n;
      return (
        (core && runHistory[0] >= n * 4 && runHistory[6] >= n ? 1 : 0) +
        (core && runHistory[6] >= n * 4 && runHistory[0] >= n ? 1 : 0)
      );
    }

    function finderPenaltyAddHistory(currentRunLength, runHistory) {
      if (runHistory[0] === 0) currentRunLength += size;
      runHistory.pop();
      runHistory.unshift(currentRunLength);
    }

    function finderPenaltyTerminateAndCount(currentRunColor, currentRunLength, runHistory) {
      if (currentRunColor) {
        finderPenaltyAddHistory(currentRunLength, runHistory);
        currentRunLength = 0;
      }
      currentRunLength += size;
      finderPenaltyAddHistory(currentRunLength, runHistory);
      return finderPenaltyCountPatterns(runHistory);
    }

    function getPenaltyScore() {
      let result = 0;

      // Adjacent modules in row having same color & finder-like patterns
      for (let y = 0; y < size; y++) {
        let runColor = false;
        let runX = 0;
        const runHistory = [0, 0, 0, 0, 0, 0, 0];
        for (let x = 0; x < size; x++) {
          if (modules[y][x] === runColor) {
            runX++;
            if (runX === 5) result += 3;
            else if (runX > 5) result++;
          } else {
            finderPenaltyAddHistory(runX, runHistory);
            if (!runColor) result += finderPenaltyCountPatterns(runHistory) * 40;
            runColor = modules[y][x];
            runX = 1;
          }
        }
        result += finderPenaltyTerminateAndCount(runColor, runX, runHistory) * 40;
      }

      // Adjacent modules in column having same color & finder-like patterns
      for (let x = 0; x < size; x++) {
        let runColor = false;
        let runY = 0;
        const runHistory = [0, 0, 0, 0, 0, 0, 0];
        for (let y = 0; y < size; y++) {
          if (modules[y][x] === runColor) {
            runY++;
            if (runY === 5) result += 3;
            else if (runY > 5) result++;
          } else {
            finderPenaltyAddHistory(runY, runHistory);
            if (!runColor) result += finderPenaltyCountPatterns(runHistory) * 40;
            runColor = modules[y][x];
            runY = 1;
          }
        }
        result += finderPenaltyTerminateAndCount(runColor, runY, runHistory) * 40;
      }

      // 2x2 blocks of same color
      for (let y = 0; y < size - 1; y++) {
        for (let x = 0; x < size - 1; x++) {
          const c = modules[y][x];
          if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) {
            result += 3;
          }
        }
      }

      // Balance of dark and light modules
      let dark = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (modules[y][x]) dark++;
        }
      }
      const total = size * size;
      const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
      result += k * 10;

      return result;
    }

    // Choose best mask (0..7)
    let bestMask = 0;
    let minPenalty = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m);
      drawFormatBits(m);
      const penalty = getPenaltyScore();
      if (penalty < minPenalty) {
        minPenalty = penalty;
        bestMask = m;
      }
      applyMask(m);
    }

    applyMask(bestMask);
    drawFormatBits(bestMask);

    return {
      version,
      size,
      mask: bestMask,
      ecLevel: Object.keys(EC_LEVELS)[ecLevel.ordinal],
      modules,
      getModule(x, y) {
        return 0 <= x && x < size && 0 <= y && y < size && modules[y][x];
      },
    };
  }

  function encode(text, ecLevelKey) {
    if (typeof text !== 'string' || text.length === 0) {
      throw new Error('入力が空です。');
    }
    const ecLevel = EC_LEVELS[(ecLevelKey || 'M').toUpperCase()];
    if (!ecLevel) {
      throw new Error('誤り訂正レベルが不正です。');
    }

    const segment = makeSegment(text);
    let version = -1;
    let dataUsedBits = 0;
    for (let v = 1; v <= 40; v++) {
      const capBits = getNumDataCodewords(v, ecLevel) * 8;
      const used = getSegmentTotalBits(segment, v);
      if (used <= capBits) {
        version = v;
        dataUsedBits = used;
        break;
      }
    }
    if (version === -1) {
      throw new Error('データ量が大きすぎてQRコードに収まりません。文字数を減らすか誤り訂正レベルを下げてください。');
    }

    const bb = [];
    appendBits(segment.modeBits, 4, bb);
    appendBits(segment.numChars, getCharCountBitLength(segment, version), bb);
    for (const bit of segment.bits) {
      bb.push(bit);
    }

    const dataCapacityBits = getNumDataCodewords(version, ecLevel) * 8;
    // Terminator (up to 4 zero bits)
    appendBits(0, Math.min(4, dataCapacityBits - bb.length), bb);
    // Pad to byte boundary
    appendBits(0, (8 - (bb.length % 8)) % 8, bb);
    // Pad bytes 0xEC, 0x11
    for (let padByte = 0xec; bb.length < dataCapacityBits; padByte ^= 0xec ^ 0x11) {
      appendBits(padByte, 8, bb);
    }

    const dataCodewords = new Array(bb.length / 8).fill(0);
    for (let i = 0; i < bb.length; i++) {
      dataCodewords[i >>> 3] |= bb[i] << (7 - (i & 7));
    }

    const allCodewords = addEccAndInterleave(dataCodewords, version, ecLevel);
    const qr = buildMatrix(version, ecLevel, allCodewords);
    qr.byteLength = new TextEncoder().encode(text).length;
    qr.dataUsedBits = dataUsedBits;
    return qr;
  }

  function toSvgString(qr, options) {
    const opts = options || {};
    const margin = Number.isFinite(opts.margin) ? Math.max(0, Math.floor(opts.margin)) : 4;
    const sizePx = Number.isFinite(opts.size) ? Math.max(64, Math.floor(opts.size)) : 320;
    const fg = opts.fg || '#000000';
    const bg = opts.bg || '#ffffff';
    const dim = qr.size + margin * 2;
    const parts = [];
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        if (qr.getModule(x, y)) {
          parts.push(`M${x + margin},${y + margin}h1v1h-1z`);
        }
      }
    }
    return (
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges">\n` +
      `<rect width="100%" height="100%" fill="${bg}"/>\n` +
      `<path d="${parts.join('')}" fill="${fg}"/>\n` +
      `</svg>\n`
    );
  }

  function drawToCanvas(qr, canvas, options) {
    const opts = options || {};
    const margin = Number.isFinite(opts.margin) ? Math.max(0, Math.floor(opts.margin)) : 4;
    const sizePx = Number.isFinite(opts.size) ? Math.max(64, Math.floor(opts.size)) : 320;
    const fg = opts.fg || '#000000';
    const bg = opts.bg || '#ffffff';
    const dim = qr.size + margin * 2;

    canvas.width = sizePx;
    canvas.height = sizePx;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvasコンテキストを取得できませんでした。');

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, sizePx, sizePx);

    const scale = sizePx / dim;
    ctx.fillStyle = fg;
    for (let y = 0; y < qr.size; y++) {
      const y0 = Math.floor((y + margin) * scale);
      const y1 = Math.floor((y + margin + 1) * scale);
      const h = Math.max(1, y1 - y0);
      for (let x = 0; x < qr.size; x++) {
        if (qr.getModule(x, y)) {
          const x0 = Math.floor((x + margin) * scale);
          const x1 = Math.floor((x + margin + 1) * scale);
          ctx.fillRect(x0, y0, Math.max(1, x1 - x0), h);
        }
      }
    }
  }

  const api = { encode, toSvgString, drawToCanvas };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.QRCodeGen = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
