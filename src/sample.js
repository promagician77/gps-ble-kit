import { withChecksum } from './nmea.js';

// A made-up short walk, turned into valid GGA + RMC sentences.
// Used only for the "no device at hand" replay, and clearly labelled as such.
function nmeaCoord(dec, isLat) {
  const hemi = isLat ? (dec >= 0 ? 'N' : 'S') : (dec >= 0 ? 'E' : 'W');
  const a = Math.abs(dec);
  const deg = Math.floor(a);
  const min = ((a - deg) * 60).toFixed(4).padStart(7, '0');
  return [`${String(deg).padStart(isLat ? 2 : 3, '0')}${min}`, hemi];
}

export function sampleSentences(n = 40) {
  const out = [];
  const lat0 = 38.7139, lon0 = -9.1394; // arbitrary starting point
  for (let i = 0; i < n; i++) {
    const t = i / n * Math.PI * 2;
    const lat = lat0 + 0.0012 * Math.sin(t);
    const lon = lon0 + 0.0018 * Math.sin(t) * Math.cos(t) + 0.0006 * i / n;
    const [la, ns] = nmeaCoord(lat, true);
    const [lo, ew] = nmeaCoord(lon, false);
    const s = 12 * 3600 + i;
    const time = `${String(Math.floor(s / 3600)).padStart(2, '0')}${String(Math.floor(s / 60) % 60).padStart(2, '0')}${String(s % 60).padStart(2, '0')}.00`;
    const fix = i >= 3; // first few sentences have no fix yet, like a real cold start
    out.push(withChecksum(`GPGGA,${time},${fix ? la : ''},${fix ? ns : ''},${fix ? lo : ''},${fix ? ew : ''},${fix ? 1 : 0},${fix ? 7 + (i % 4) : 3},${fix ? '0.9' : '99.9'},${fix ? '42.' + (i % 10) : ''},M,50.1,M,,`));
    out.push(withChecksum(`GPRMC,${time},${fix ? 'A' : 'V'},${fix ? la : ''},${fix ? ns : ''},${fix ? lo : ''},${fix ? ew : ''},${fix ? (2.1 + (i % 3) * 0.3).toFixed(1) : ''},${fix ? (i * 9 % 360).toFixed(1) : ''},290926,,,A`));
  }
  return out;
}

// Splits the text into 20-byte chunks, the way a small BLE packet would.
export function toBlePackets(sentences, size = 20) {
  const text = sentences.map((s) => s + '\r\n').join('');
  const packets = [];
  for (let i = 0; i < text.length; i += size) packets.push(text.slice(i, i + size));
  return packets;
}
