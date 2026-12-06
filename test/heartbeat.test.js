const test = require('node:test');
const assert = require('node:assert');
const secure = require('../src/secure');
const { EventEmitter } = require('node:events');
const { createServer } = require('../src/server');
const { createClient } = require('../src/client');
const { createPower } = require('../src/mac-power');
const { jsonChannel } = require('../src/lines');

const CONFIG = { password: 'secreto', macSide: 'left', mouseSpeed: 1, scrollSpeed: 1, invertScroll: false, edgeGraceMs: 0, modifiers: {}, serverHost: '127.0.0.1' };
const quiet = () => {};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeHelper() {
  const h = new EventEmitter();
  h.sent = [];
  h.send = (line) => h.sent.push(line);
  h.say = (line) => h.emit('line', line);
  return h;
}

function until(check, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (check()) return resolve();
      if (Date.now() - started > timeoutMs) return reject(new Error('tiempo agotado'));
      setTimeout(tick, 20);
    };
    tick();
  });
}

function rawMac(port, hello) {
  const socket = secure.connect({ port, host: '127.0.0.1', password: 'secreto' });
  socket.on('error', () => {});
  const send = jsonChannel(socket, () => {});
  socket.on('secureConnect', () => send({ t: 'hello', name: 'Mac', width: 100, height: 100, ...hello }));
  return socket;
}

test('la Mac se reconecta si la Windows deja de responder, como al despertar del reposo', async () => {
  let connections = 0;
  const silent = secure.createSecureServer('secreto', (socket) => {
    connections++;
    socket.on('error', () => {});
    const send = jsonChannel(socket, (msg) => {
      if (msg.t === 'hello') send({ t: 'welcome' });
    });
  });
  await new Promise((resolve) => silent.listen(0, '127.0.0.1', resolve));
  const logs = [];
  const mac = fakeHelper();
  const client = createClient({ ...CONFIG, port: silent.address().port }, mac, (m) => logs.push(m), { serverTimeoutMs: 200, retryMs: 50 });
  mac.say('READY 100 100');
  await until(() => connections >= 2);
  assert.ok(logs.some((l) => l.includes('Sin respuesta de la Windows')));
  client.stop();
  await new Promise((resolve) => silent.close(resolve));
});

test('la Windows suelta una Mac que dejo de responder', async () => {
  const win = fakeHelper();
  const logs = [];
  const server = createServer({ ...CONFIG, port: 0 }, win, (m) => logs.push(m), { heartbeatMs: 50, clientTimeoutMs: 200 });
  const port = await server.listen(0, '127.0.0.1');
  const socket = rawMac(port, { heartbeat: true });
  await until(() => win.sent.includes('EDGE none'));
  assert.ok(logs.some((l) => l.includes('Sin respuesta de Mac')));
  socket.destroy();
  await server.close();
});

test('una Mac con la version anterior no se desconecta por no responder al latido', async () => {
  const win = fakeHelper();
  const server = createServer({ ...CONFIG, port: 0 }, win, quiet, { heartbeatMs: 50, clientTimeoutMs: 200 });
  const port = await server.listen(0, '127.0.0.1');
  const socket = rawMac(port, {});
  await until(() => win.sent.includes('EDGE left'));
  await wait(400);
  assert.ok(!win.sent.includes('EDGE none'));
  socket.destroy();
  await server.close();
});

test('con el latido la conexion se mantiene y la Mac no se duerme mientras esta conectada', async () => {
  const calls = [];
  const power = { hold: () => calls.push('hold'), release: () => calls.push('release'), wakeDisplay: () => calls.push('wake') };
  const win = fakeHelper();
  const mac = fakeHelper();
  const logs = [];
  const server = createServer({ ...CONFIG, port: 0 }, win, quiet, { heartbeatMs: 50, clientTimeoutMs: 200 });
  const port = await server.listen(0, '127.0.0.1');
  const client = createClient({ ...CONFIG, port }, mac, (m) => logs.push(m), { power, serverTimeoutMs: 200 });
  mac.say('READY 100 100');
  await until(() => win.sent.includes('EDGE left'));
  await wait(600);
  assert.ok(!logs.some((l) => l.includes('Sin respuesta')));
  assert.ok(!win.sent.includes('EDGE none'));
  assert.deepStrictEqual(calls, ['hold']);
  win.say('ENTER 0.5');
  await until(() => calls.includes('wake'));
  client.stop();
  assert.strictEqual(calls.at(-1), 'release');
  await server.close();
});

test('caffeinate: uno solo mientras esta conectada, se suelta al desconectar y despierta la pantalla', () => {
  const runs = [];
  const run = (args) => {
    const child = new EventEmitter();
    child.kill = () => { child.killed = true; child.emit('exit'); };
    runs.push({ args, child });
    return child;
  };
  const power = createPower({ run });
  power.hold();
  power.hold();
  assert.strictEqual(runs.length, 1);
  assert.deepStrictEqual(runs[0].args, ['-i', '-w', String(process.pid)]);
  power.release();
  assert.ok(runs[0].child.killed);
  power.wakeDisplay();
  assert.deepStrictEqual(runs[1].args, ['-u', '-t', '2']);
  createPower({ keepAwake: false, run }).hold();
  assert.strictEqual(runs.length, 2);
});

test('la Mac sigue despierta aunque la Windows se apague, para poder reconectarse sola', async () => {
  const calls = [];
  const power = { hold: () => calls.push('hold'), release: () => calls.push('release'), wakeDisplay: () => {} };
  const win = fakeHelper();
  const server = createServer({ ...CONFIG, port: 0 }, win, quiet, { heartbeatMs: 50, clientTimeoutMs: 200 });
  const port = await server.listen(0, '127.0.0.1');
  const mac = fakeHelper();
  const client = createClient({ ...CONFIG, port }, mac, quiet, { power, retryMs: 50 });
  mac.say('READY 100 100');
  assert.deepStrictEqual(calls, ['hold']);          // despierta desde que arranca
  await until(() => win.sent.includes('EDGE left'));
  await server.close();                              // la Windows se apaga
  await wait(300);
  assert.ok(!calls.includes('release'), 'no debe soltar el "no dormir" al perder la conexion');
  client.stop();
  assert.strictEqual(calls.at(-1), 'release');
});

test('la Mac vuelve a intentar si la Windows acepta la conexion pero nunca termina de conectar', async () => {
  const net = require('node:net');
  let connections = 0;
  const open = [];
  const mute = net.createServer((socket) => { connections++; open.push(socket); socket.on('error', () => {}); });
  await new Promise((resolve) => mute.listen(0, '127.0.0.1', resolve));
  const logs = [];
  const mac = fakeHelper();
  const client = createClient({ ...CONFIG, port: mute.address().port }, mac, (m) => logs.push(m), { connectTimeoutMs: 200, retryMs: 50 });
  mac.say('READY 100 100');
  await until(() => connections >= 2);
  assert.ok(logs.some((l) => l.includes('no termino de conectar')));
  client.stop();
  open.forEach((s) => s.destroy());
  mute.close();
});

test('la Mac vuelve a intentar aunque el sistema nunca avise que la conexion se cerro', async () => {
  let connections = 0;
  const silent = secure.createSecureServer('secreto', (socket) => {
    connections++;
    socket.on('error', () => {});
    const send = jsonChannel(socket, (msg) => {
      if (msg.t === 'hello') send({ t: 'welcome' });
    });
  });
  await new Promise((resolve) => silent.listen(0, '127.0.0.1', resolve));
  // Simula lo que paso en la Mac: el socket se destruye pero 'close' no llega.
  const realConnect = secure.connect;
  secure.connect = (opts) => {
    const s = realConnect(opts);
    const emit = s.emit.bind(s);
    s.emit = (name, ...args) => (name === 'close' ? false : emit(name, ...args));
    return s;
  };
  const mac = fakeHelper();
  const client = createClient({ ...CONFIG, port: silent.address().port }, mac, quiet, { serverTimeoutMs: 200, retryMs: 50 });
  try {
    mac.say('READY 100 100');
    await until(() => connections >= 3);
  } finally {
    secure.connect = realConnect;
    client.stop();
    await new Promise((resolve) => silent.close(resolve));
  }
});
