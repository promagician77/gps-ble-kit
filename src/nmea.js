// NMEA 0183 parsing for GPS data arriving over Bluetooth.
// Works in the browser and in Node (tests), no dependencies.

export function checksum(body) {
  let c = 0;
  for (let i = 0; i < body.length; i++) c ^= body.charCodeAt(i);
  return c.toString(16).toUpperCase().padStart(2, '0');
}

export function withChecksum(body) {
  return `$${body}*${checksum(body)}`;
}

// "4916.45" + "N" -> 49.274166..., "12311.12" + "W" -> -123.18533...
function toDecimal(value, hemi) {
  if (!value) return null;
  const dot = value.indexOf('.');
  const degLen = dot > 4 ? 3 : 2;
  const deg = Number(value.slice(0, degLen));
  const min = Number(value.slice(degLen));
  let d = deg + min / 60;
  if (hemi === 'S' || hemi === 'W') d = -d;
  return Math.round(d * 1e7) / 1e7;
}

// NMEA dates use two-digit years. 80-99 means 1980s-1990s (old logs), anything else is 20xx.
function yearOf(yy) {
  const n = Number(yy);
  return n >= 80 ? 1900 + n : 2000 + n;
}

function hhmmss(t) {
  return t ? `${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)} UTC` : null;
}

// Returns null for anything that isn't a well-formed sentence with a matching checksum.
export function parseSentence(line) {
  const m = /^\$([A-Z0-9,.\-*\s]*?)\*([0-9A-F]{2})\s*$/i.exec(line.trim());
  if (!m) return null;
  const body = m[1];
  if (checksum(body) !== m[2].toUpperCase()) return { type: 'bad-checksum', raw: line };
  const f = body.split(',');
  const talker = f[0].slice(0, 2);
  const type = f[0].slice(2);

  if (type === 'GGA') {
    const quality = Number(f[6] || 0);
    return {
      type, talker,
      time: hhmmss(f[1]),
      lat: toDecimal(f[2], f[3]),
      lon: toDecimal(f[4], f[5]),
      fix: quality > 0,
      quality,
      satellites: Number(f[7] || 0),
      hdop: f[8] ? Number(f[8]) : null,
      altitudeM: f[9] ? Number(f[9]) : null,
    };
  }
  if (type === 'RMC') {
    return {
      type, talker,
      time: hhmmss(f[1]),
      fix: f[2] === 'A',
      lat: toDecimal(f[3], f[4]),
      lon: toDecimal(f[5], f[6]),
      speedKmh: f[7] ? Math.round(Number(f[7]) * 1.852 * 10) / 10 : null,
      courseDeg: f[8] ? Number(f[8]) : null,
      date: f[9] ? `${yearOf(f[9].slice(4, 6))}-${f[9].slice(2, 4)}-${f[9].slice(0, 2)}` : null,
    };
  }
  return { type, talker, raw: line };
}

// Bluetooth LE sends small packets (often 20 bytes), so one sentence usually
// arrives in several pieces, and one packet can hold the end of one sentence
// and the start of the next. This buffers until a full line is available.
export class NmeaStream {
  constructor(onSentence, { maxBuffer = 2048 } = {}) {
    this.buf = '';
    this.onSentence = onSentence;
    this.maxBuffer = maxBuffer;
    this.stats = { sentences: 0, badChecksum: 0, dropped: 0 };
  }
  push(text) {
    this.buf += text;
    let i;
    while ((i = this.buf.search(/\r?\n/)) !== -1) {
      const line = this.buf.slice(0, i);
      this.buf = this.buf.slice(this.buf[i] === '\r' ? i + 2 : i + 1);
      const start = line.lastIndexOf('$');
      if (start === -1) continue;
      const parsed = parseSentence(line.slice(start));
      if (!parsed) { this.stats.dropped++; continue; }
      if (parsed.type === 'bad-checksum') { this.stats.badChecksum++; continue; }
      this.stats.sentences++;
      this.onSentence(parsed);
    }
    // A device that never sends a newline shouldn't grow memory forever.
    if (this.buf.length > this.maxBuffer) { this.buf = ''; this.stats.dropped++; }
  }
}

// Merges GGA (satellites, altitude) and RMC (speed, date) into one position.
export class FixTracker {
  constructor() { this.current = {}; this.trail = []; }
  update(s) {
    if (s.type !== 'GGA' && s.type !== 'RMC') return null;
    const { type, talker, raw, ...fields } = s;
    Object.assign(this.current, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null)));
    if (s.fix && s.lat != null && s.lon != null) {
      const last = this.trail.at(-1);
      if (!last || last[0] !== s.lat || last[1] !== s.lon) this.trail.push([s.lat, s.lon]);
      if (this.trail.length > 500) this.trail.shift();
    }
    return this.current;
  }
}
