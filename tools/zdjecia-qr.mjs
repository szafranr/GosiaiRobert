import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Specyfikacja ISO/IEC 18004 dla poziomu korekcji M (15% uszkodzeń), wersje 1–10:
const VERSIONS_M = [
  null,
  { total: 26, ecPerBlock: 10, blocks: [16], align: [] },
  { total: 44, ecPerBlock: 16, blocks: [28], align: [6, 18] },
  { total: 70, ecPerBlock: 26, blocks: [44], align: [6, 22] },
  { total: 100, ecPerBlock: 18, blocks: [32, 32], align: [6, 26] },
  { total: 134, ecPerBlock: 24, blocks: [43, 43], align: [6, 30] },
  { total: 172, ecPerBlock: 16, blocks: [27, 27, 27, 27], align: [6, 34] },
  { total: 196, ecPerBlock: 18, blocks: [31, 31, 31, 31], align: [6, 22, 38] },
  { total: 242, ecPerBlock: 22, blocks: [38, 38, 39, 39], align: [6, 24, 42] },
  { total: 292, ecPerBlock: 22, blocks: [36, 36, 36, 37, 37], align: [6, 26, 46] },
  { total: 346, ecPerBlock: 26, blocks: [43, 43, 43, 43, 44], align: [6, 28, 50] }
];

const EXP = new Uint8Array(256);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
}

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : EXP[(LOG[a] + LOG[b]) % 255];
}

function rsDivisor(degree) {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data, divisor) {
  const result = new Uint8Array(divisor.length);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.copyWithin(0, 1);
    result[divisor.length - 1] = 0;
    for (let i = 0; i < divisor.length; i++) {
      result[i] ^= gfMul(divisor[i], factor);
    }
  }
  return result;
}

function pushBits(bits, value, count) {
  for (let i = count - 1; i >= 0; i--) {
    bits.push((value >>> i) & 1);
  }
}

function encodeDataCodewords(bytes) {
  for (let ver = 1; ver < VERSIONS_M.length; ver++) {
    const spec = VERSIONS_M[ver];
    const dataCapacityBytes = spec.blocks.reduce((a, b) => a + b, 0);
    const countBits = ver <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + bytes.length * 8;
    if (neededBits <= dataCapacityBytes * 8) {
      const bits = [];
      pushBits(bits, 0b0100, 4); // Tryb Byte
      pushBits(bits, bytes.length, countBits);
      for (const b of bytes) pushBits(bits, b, 8);

      const capacityBits = dataCapacityBytes * 8;
      pushBits(bits, 0, Math.min(4, capacityBits - bits.length));
      while (bits.length % 8 !== 0) bits.push(0);

      const dataBytes = new Uint8Array(dataCapacityBytes);
      for (let i = 0; i < bits.length / 8; i++) {
        let val = 0;
        for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
        dataBytes[i] = val;
      }
      const pads = [0xec, 0x11];
      for (let i = bits.length / 8, p = 0; i < dataCapacityBytes; i++, p ^= 1) {
        dataBytes[i] = pads[p];
      }
      return { version: ver, spec, dataBytes };
    }
  }
  throw new Error('Tekst adresu URL jest zbyt długi dla generatora QR (wersje 1–10).');
}

function interleaveCodewords(spec, dataBytes) {
  const divisor = rsDivisor(spec.ecPerBlock);
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const len of spec.blocks) {
    const block = dataBytes.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    ecBlocks.push(rsRemainder(block, divisor));
  }

  const out = [];
  const maxDataLen = Math.max(...spec.blocks);
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) out.push(block[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) out.push(ec[i]);
  }
  return out;
}

function buildBaseMatrix(version, spec) {
  const size = version * 4 + 17;
  const modules = new Uint8Array(size * size);
  const isFunc = new Uint8Array(size * size);

  function setFunc(x, y, dark) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y * size + x] = dark ? 1 : 0;
    isFunc[y * size + x] = 1;
  }

  function drawFinder(cx, cy) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunc(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  }

  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  for (let i = 0; i < size; i++) {
    if (!isFunc[6 * size + i]) setFunc(i, 6, i % 2 === 0);
    if (!isFunc[i * size + 6]) setFunc(6, i, i % 2 === 0);
  }

  for (const ay of spec.align) {
    for (const ax of spec.align) {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6)) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunc(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Rezerwacja pól informacji o formacie oraz stały ciemny moduł:
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      if (!isFunc[i * size + 8]) setFunc(8, i, false);
      if (!isFunc[8 * size + i]) setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(size - 1 - i, 8, false);
    if (i < 7) setFunc(8, size - 1 - i, false);
  }
  setFunc(8, size - 8, true);

  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  return { size, modules, isFunc };
}

function drawFormatBits(modules, size, mask) {
  // Poziom korekcji M ma znacznik 0b00:
  const data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;

  const bit = i => (bits >>> i) & 1;

  for (let i = 0; i <= 5; i++) modules[i * size + 8] = bit(i);
  modules[7 * size + 8] = bit(6);
  modules[8 * size + 8] = bit(7);
  modules[8 * size + 7] = bit(8);
  for (let i = 9; i < 15; i++) modules[8 * size + (14 - i)] = bit(i);

  for (let i = 0; i < 8; i++) modules[8 * size + (size - 1 - i)] = bit(i);
  for (let i = 8; i < 15; i++) modules[(size - 15 + i) * size + 8] = bit(i);
  modules[(size - 8) * size + 8] = 1;
}

function maskBit(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return false;
  }
}

function penaltyScore(modules, size) {
  let score = 0;

  // Reguła 1: ciągi >= 5 modułów tego samego koloru
  for (let y = 0; y < size; y++) {
    let runColor = modules[y * size];
    let runLen = 1;
    for (let x = 1; x < size; x++) {
      const c = modules[y * size + x];
      if (c === runColor) {
        runLen++;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = c;
        runLen = 1;
      }
    }
  }
  for (let x = 0; x < size; x++) {
    let runColor = modules[x];
    let runLen = 1;
    for (let y = 1; y < size; y++) {
      const c = modules[y * size + x];
      if (c === runColor) {
        runLen++;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = c;
        runLen = 1;
      }
    }
  }

  // Reguła 2: bloki 2x2
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = modules[y * size + x];
      if (c === modules[y * size + x + 1] &&
          c === modules[(y + 1) * size + x] &&
          c === modules[(y + 1) * size + x + 1]) {
        score += 3;
      }
    }
  }

  // Reguła 3: wzorce przypominające znaczniki narożne
  const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x <= size - 11; x++) {
      let m1 = true, m2 = true;
      for (let k = 0; k < 11; k++) {
        const v = modules[y * size + x + k];
        if (v !== p1[k]) m1 = false;
        if (v !== p2[k]) m2 = false;
      }
      if (m1 || m2) score += 40;
    }
  }
  for (let x = 0; x < size; x++) {
    for (let y = 0; y <= size - 11; y++) {
      let m1 = true, m2 = true;
      for (let k = 0; k < 11; k++) {
        const v = modules[(y + k) * size + x];
        if (v !== p1[k]) m1 = false;
        if (v !== p2[k]) m2 = false;
      }
      if (m1 || m2) score += 40;
    }
  }

  // Reguła 4: balans ciemnych i jasnych modułów
  let dark = 0;
  for (let i = 0; i < modules.length; i++) dark += modules[i];
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  if (k > 0) score += k * 10;

  return score;
}

function generateQrMatrix(text) {
  const utf8 = new TextEncoder().encode(text);
  const { version, spec, dataBytes } = encodeDataCodewords(utf8);
  const codewords = interleaveCodewords(spec, dataBytes);
  const allBits = [];
  for (const cw of codewords) pushBits(allBits, cw, 8);

  const base = buildBaseMatrix(version, spec);
  const { size, isFunc } = base;

  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunc[y * size + x] && bitIdx < allBits.length) {
          base.modules[y * size + x] = allBits[bitIdx++];
        }
      }
    }
  }

  let bestMask = 0;
  let bestScore = Infinity;
  let bestModules = null;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = new Uint8Array(base.modules);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!isFunc[y * size + x] && maskBit(mask, x, y)) {
          candidate[y * size + x] ^= 1;
        }
      }
    }
    drawFormatBits(candidate, size, mask);
    const score = penaltyScore(candidate, size);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  return { size, version, mask: bestMask, modules: bestModules };
}

function renderSvg({ size, modules }, darkColor = '#38312d', bgColor = '#ffffff') {
  const margin = 4;
  const viewSize = size + margin * 2;
  const parts = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y * size + x]) {
        parts.push(`M${x + margin},${y + margin}h1v1h-1z`);
      }
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="440" height="440" shape-rendering="crispEdges">`,
    `  <rect width="${viewSize}" height="${viewSize}" fill="${bgColor}"/>`,
    `  <path fill="${darkColor}" d="${parts.join('')}"/>`,
    `</svg>`,
    ``
  ].join('\n');
}

const args = process.argv.slice(2);
function getArg(name, fallback) {
  const idx = args.indexOf(name);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

const baseUrl = getArg('--url', 'https://gosiairobert.pl/zdjecia.html');
const key = getArg('--klucz', 'gr2027-9f4k2m8x');
const table = getArg('--stolik', '');
const defaultOut = fileURLToPath(
  new URL(table ? `../docs/qr-stolik-${table}.svg` : '../assets/img/qr-zdjecia.svg', import.meta.url)
);
const outPath = getArg('--wyjscie', defaultOut);

const targetUrl = new URL(baseUrl);
if (key) targetUrl.searchParams.set('k', key);
if (table) targetUrl.searchParams.set('stolik', table);

const qr = generateQrMatrix(targetUrl.toString());
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, renderSvg(qr), 'utf8');
console.log(`Wygenerowano kod QR (wersja ${qr.version}, ${qr.size}x${qr.size}) -> ${outPath}`);
console.log(`Zakodowany adres: ${targetUrl.toString()}`);
