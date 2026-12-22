const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createClient } = require('../src/client');
const secure = require('../src/secure');
const { commandFor } = require('../src/helper');
const { linuxCommand } = require('../src/linux');
const { windowsToMac } = require('../src/keymap');

test('selección de ayudantes sin ejecutarlos', () => {
  assert.equal(commandFor('linux')[0], 'python3');
  assert.equal(commandFor('mac')[0], 'osascript');
  assert.equal(commandFor('windows')[0], 'powershell.exe');
});

test('posiciones físicas, modificadores por defecto y teclas extendidas', () => {
  for (const [scan, extended, expected] of [
    [30, false, 38], [29, false, 37], [29, true, 105], [91, true, 133],
    [56, true, 108], [75, true, 113], [75, false, 83], [86, false, 94],
  ]) {
    const code = windowsToMac({ scan, extended });
    assert.equal(linuxCommand({ t: 'key', code, d: false }), `KEY ${expected} U`);
  }
  assert.equal(linuxCommand({ t: 'key', code: 999, d: true }), null);
  assert.equal(linuxCommand({ t: 'btn', b: 'L\nQUIT', d: true }), null);
  assert.equal(linuxCommand({ t: 'move', x: '0\nQUIT', y: 2 }), null);
});

test('cliente Linux en memoria: saludo, control, latido y desconexión', () => {
  const helper = new EventEmitter();
  const socket = new EventEmitter();
  const writes = [], lines = [];
  helper.send = line => lines.push(line);
  socket.write = line => writes.push(JSON.parse(line));
  socket.setKeepAlive = socket.setNoDelay = socket.destroy = () => {};
  const original = secure.connect;
  const config = { serverHost: 'example.invalid', port: 24810, password: 'test' };
  secure.connect = options => {
    assert.deepEqual(options, { host: config.serverHost, port: config.port, password: config.password });
    return socket;
  };
  const client = createClient(config, helper, () => {}, { linux: true });
  try {
    helper.emit('line', 'READY 800 600');
    socket.emit('secureConnect');
    assert.deepEqual(writes[0], { t: 'hello', name: require('node:os').hostname(),
      width: 800, height: 600, heartbeat: true });
    const key = { t: 'key', code: 0, d: true };
    for (const msg of [null, { t: 'enter' }, key, { t: 'welcome' }, key, { t: 'ping' },
      { t: 'enter' }, key, { t: 'move', x: 5, y: 8 }, { t: 'btn', b: 'R', d: true },
      { t: 'wheel', dy: -2, dx: 1 }, { t: 'leave' }, key, { t: 'enter' }, key]) {
      socket.emit('data', JSON.stringify(msg) + '\n');
    }
    socket.emit('close');
    assert.deepEqual(writes[1], { t: 'pong' });
    assert.deepEqual(lines, ['KEY 38 D', 'MOVE 5 8', 'BTN R D', 'WHEEL -2 1', 'RESET', 'KEY 38 D', 'RESET']);
  } finally {
    client.stop();
    secure.connect = original;
  }
});
