# gps-ble-kit

A small test bench for a GPS device that talks Bluetooth, built before seeing the device.

- **Connect** to real hardware from Chrome (Android, Windows, Mac): lists services and characteristics, reads values, listens to notifications, sends text commands.
- **Decode** GPS data arriving as NMEA sentences, reassembled from small BLE packets, checksum-verified.
- **Reconnect** automatically with backoff when the device drops, and resubscribe.
- **Replay** a clearly labelled sample when no device is at hand.

```bash
npm test     # 10 parser tests (Node 20+, no dependencies)
npm start    # serves the page at http://localhost:3000
```

| File | What it does |
|---|---|
| `src/nmea.js` | NMEA parser, packet reassembly (`NmeaStream`), fix merging (`FixTracker`) |
| `src/ble.js` | Web Bluetooth helpers, known service names, reconnect with backoff |
| `src/sample.js` | Generates the sample walk and splits it into 20-byte packets |
| `tests/nmea.test.mjs` | Checksums, hemispheres, split packets, noise, memory cap, two-digit years |

Web Bluetooth needs HTTPS (Vercel provides it) and isn't available in iPhone browsers. The real app uses the native Bluetooth stack on both platforms; the parser logic carries over.

Deploy: `npm run deploy`, or import the repo in Vercel with the "Other" preset and no build command.
