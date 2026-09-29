import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSentence, NmeaStream, FixTracker, checksum } from '../src/nmea.js';
import { sampleSentences, toBlePackets } from '../src/sample.js';

// Standard reference sentences from the NMEA documentation examples.
const GGA = '$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47';
const RMC = '$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A';

test('checksum matches the reference sentences', () => {
  assert.equal(checksum(GGA.slice(1, GGA.indexOf('*'))), '47');
  assert.equal(checksum(RMC.slice(1, RMC.indexOf('*'))), '6A');
});

test('GGA: position, satellites, altitude', () => {
  const s = parseSentence(GGA);
  assert.equal(s.lat, 48.1173);
  assert.equal(s.lon, 11.5166667);
  assert.equal(s.satellites, 8);
  assert.equal(s.altitudeM, 545.4);
  assert.equal(s.fix, true);
});

test('RMC: speed in km/h, course, date', () => {
  const s = parseSentence(RMC);
  assert.equal(s.speedKmh, 41.5);
  assert.equal(s.courseDeg, 84.4);
  assert.equal(s.date, '1994-03-23');
  assert.equal(s.fix, true);
});

test('a current two-digit year reads as 20xx', () => {
  const body = 'GPRMC,120000,A,4807.038,N,01131.000,E,0.0,0.0,290926,,,A';
  assert.equal(parseSentence(`$${body}*${checksum(body)}`).date, '2026-09-29');
});

test('a corrupted byte is caught by the checksum', () => {
  const bad = GGA.replace('4807.038', '4807.039');
  assert.equal(parseSentence(bad).type, 'bad-checksum');
});

test('southern and western hemispheres are negative', () => {
  const body = 'GPGGA,000000,3345.000,S,07030.000,W,1,05,1.0,10.0,M,0.0,M,,';
  const s = parseSentence(`$${body}*${checksum(body)}`);
  assert.equal(s.lat, -33.75);
  assert.equal(s.lon, -70.5);
});

test('sentences split across 20-byte BLE packets are reassembled', () => {
  const got = [];
  const stream = new NmeaStream((s) => got.push(s));
  const sentences = sampleSentences(10);
  for (const p of toBlePackets(sentences, 20)) stream.push(p);
  assert.equal(got.length, sentences.length);
  assert.equal(stream.stats.badChecksum, 0);
});

test('noise and half sentences are dropped, not crashed on', () => {
  const got = [];
  const stream = new NmeaStream((s) => got.push(s));
  stream.push('garbage\r\n$GPGGA,12');
  stream.push('\r\n' + GGA + '\r\n');
  assert.equal(got.length, 1);
  assert.equal(stream.stats.dropped, 1);
});

test('a device that never sends a newline cannot fill memory', () => {
  const stream = new NmeaStream(() => {}, { maxBuffer: 100 });
  for (let i = 0; i < 20; i++) stream.push('$GPGGA,1234567890');
  assert.ok(stream.buf.length <= 100);
});

test('no-fix sentences are ignored for the trail', () => {
  const t = new FixTracker();
  for (const line of sampleSentences(10)) t.update(parseSentence(line));
  assert.equal(t.trail.length, 7); // first 3 samples have no fix
  assert.ok(t.current.satellites >= 7);
});
