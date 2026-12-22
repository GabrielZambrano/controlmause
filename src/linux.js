const { windowsToMac } = require('./keymap');

// Invertir el mapa físico del servidor con sus modificadores predeterminados.
// XKB evdev usa el código Linux + 8. Las teclas E0 tienen números propios.
const keys = new Map();
function register(scan, extended, evdev) {
  const code = windowsToMac({ scan, extended });
  if (code !== null) keys.set(code, evdev + 8);
}
for (let scan = 1; scan <= 0x58; scan++) register(scan, false, scan);
for (let i = 0; i < 8; i++) register(0x64 + i, false, 183 + i);
const extendedKeys = {
  0x1c: 96, 0x1d: 97, 0x35: 98, 0x38: 100,
  0x47: 102, 0x48: 103, 0x49: 104, 0x4b: 105, 0x4d: 106,
  0x4f: 107, 0x50: 108, 0x51: 109, 0x52: 110, 0x53: 111,
  0x20: 113, 0x2e: 114, 0x30: 115, 0x5b: 125, 0x5c: 126,
};
for (const [scan, evdev] of Object.entries(extendedKeys)) register(Number(scan), true, evdev);

// Validar antes de serializar al protocolo de líneas del ayudante.
function linuxCommand(msg) {
  const { t, x, y, dx, dy, b, d, code } = msg;
  const state = d ? 'D' : 'U';
  if (t === 'move' && Number.isSafeInteger(x) && Number.isSafeInteger(y)) return `MOVE ${x} ${y}`;
  if (t === 'wheel' && Number.isSafeInteger(dy) && Number.isSafeInteger(dx)) return `WHEEL ${dy} ${dx}`;
  if (typeof d !== 'boolean') return null;
  if (t === 'btn' && ['L', 'M', 'R'].includes(b)) return `BTN ${b} ${state}`;
  if (t === 'key' && keys.has(code)) return `KEY ${keys.get(code)} ${state}`;
  return null;
}

module.exports = { linuxCommand };
