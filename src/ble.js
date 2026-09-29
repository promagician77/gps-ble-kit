// Web Bluetooth helpers. The real app uses the native iOS/Android Bluetooth stack,
// but the GATT concepts (services, characteristics, notifications) are identical.

const base = (short) => `0000${short}-0000-1000-8000-00805f9b34fb`;

export const NAMES = {
  [base('180a')]: 'Device Information',
  [base('180f')]: 'Battery',
  [base('1819')]: 'Location and Navigation',
  [base('2a19')]: 'Battery Level',
  [base('2a24')]: 'Model Number',
  [base('2a25')]: 'Serial Number',
  [base('2a26')]: 'Firmware Revision',
  [base('2a27')]: 'Hardware Revision',
  [base('2a29')]: 'Manufacturer Name',
  [base('2a67')]: 'Location and Speed',
  [base('2a6a')]: 'LN Feature',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e': 'Nordic UART (serial over BLE)',
  '6e400002-b5a3-f393-e0a9-e50e24dcca9e': 'UART RX (app -> device)',
  '6e400003-b5a3-f393-e0a9-e50e24dcca9e': 'UART TX (device -> app)',
  '0000ffe0-0000-1000-8000-00805f9b34fb': 'HM-10 style serial',
  '0000ffe1-0000-1000-8000-00805f9b34fb': 'HM-10 serial data',
};

// Web Bluetooth only exposes services listed up front, so these cover the common
// ways GPS hardware talks over BLE. A custom UUID can be added on the page.
export const DEFAULT_SERVICES = [
  'device_information', 'battery_service', 'location_and_navigation',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e', '0000ffe0-0000-1000-8000-00805f9b34fb',
];

export const nameOf = (uuid) => NAMES[uuid.toLowerCase()] || null;

export function props(ch) {
  const p = ch.properties;
  return ['read', 'write', 'writeWithoutResponse', 'notify', 'indicate'].filter((k) => p[k]);
}

export function decode(uuid, dataView) {
  const bytes = new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const printable = bytes.length > 0 && [...bytes].filter((b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127)).length / bytes.length > 0.9;
  let meaning = null;
  if (uuid === base('2a19') && bytes.length) meaning = `${bytes[0]}% battery`;
  else if (/^0000(2a2[4-9]|2a2a)/.test(uuid) && printable) meaning = text.trim();
  return { bytes, hex, text, printable, meaning };
}

// Reconnects with backoff when the device drops (out of range, power save).
// The real app does the same natively, and resubscribes to notifications.
export function autoReconnect(device, { onState, onReconnected, tries = 5 } = {}) {
  let enabled = true;
  device.addEventListener('gattserverdisconnected', async () => {
    if (!enabled) return;
    for (let i = 0; i < tries && enabled; i++) {
      const wait = 1000 * 2 ** i;
      onState?.(`Disconnected. Retrying in ${wait / 1000}s (attempt ${i + 1} of ${tries})`);
      await new Promise((r) => setTimeout(r, wait));
      try {
        const server = await device.gatt.connect();
        onState?.('Reconnected');
        await onReconnected?.(server);
        return;
      } catch { /* try again */ }
    }
    onState?.('Gave up reconnecting. Bring the device closer and connect again.');
  });
  return { stop() { enabled = false; } };
}
