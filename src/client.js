// Cliente: se ejecuta en la Mac o Linux/X11. Recibe el raton y el teclado de la Windows.
const os = require('node:os');
const { jsonChannel } = require('./lines');
const secure = require('./secure');
const { NO_POWER } = require('./mac-power');

/**
 * @param {object} config
 * @param {object} helper  ayudante local (send(linea), eventos 'line')
 */
function createClient(config, helper, log = console.log, { linux = false, power = NO_POWER, serverTimeoutMs = 5000, retryMs = 2000, connectTimeoutMs = 8000 } = {}) {
  const command = linux && require('./linux').linuxCommand;
  const machine = linux ? 'Linux' : 'la Mac';
  let controlling = false;
  let screen = null;
  let socket = null;
  let stopped = false;
  let retry = null;
  let welcomed = false;
  let lastSeen = 0;
  let startedAt = 0;       // cuando empezo el intento de conexion actual
  // Direccion de la Windows: la fija de config.json, o la que anuncia en la red.
  const fixedHost = config.serverHost && config.serverHost !== 'auto' ? config.serverHost : null;
  let found = null;        // { host, port } del ultimo aviso recibido
  let current = null;      // a donde se esta conectando ahora
  let lastProblem = '';
  const target = () => found || (fixedHost ? { host: fixedHost, port: config.port } : null);
  const problem = (text) => {
    if (text === lastProblem) return;
    lastProblem = text;
    log(text);
  };

  // Cierra la conexion y programa el siguiente intento. No espera al evento
  // 'close': si el sistema no lo llegara a emitir (por ejemplo tras un reposo),
  // la Mac se quedaria sin volver a intentarlo nunca.
  const drop = (me) => {
    if (socket === me) socket = null;
    welcomed = false;
    controlling = false;
    helper.send('RESET');
    me.destroy();
    if (stopped || retry || socket) return;
    retry = setTimeout(connect, retryMs);
  };

  const watchdog = setInterval(() => {
    if (!socket) return;
    const now = Date.now();
    if (welcomed && now - lastSeen > serverTimeoutMs) {
      log('Sin respuesta de la Windows: reconectando...');
      drop(socket);
    } else if (!welcomed && now - startedAt > connectTimeoutMs) {
      problem(`La Windows no termino de conectar en ${current.host}:${current.port}: reintentando...`);
      drop(socket);
    }
  }, Math.min(1000, serverTimeoutMs, connectTimeoutMs));

  const toHelper = (msg) => {
    if (linux) {
      if (!welcomed && msg.t !== 'welcome') return;
      if (msg.t === 'enter') controlling = true;
      else if (msg.t === 'leave') controlling = false;
      else if (msg.t !== 'welcome') {
        const line = controlling && command(msg);
        if (line) helper.send(line);
        return;
      }
    }
    switch (msg.t) {
      case 'move': helper.send(`MOVE ${msg.x} ${msg.y}`); break;
      case 'btn': helper.send(`BTN ${msg.b} ${msg.d ? 'D' : 'U'}`); break;
      case 'wheel': helper.send(`WHEEL ${msg.dy} ${msg.dx}`); break;
      case 'key': helper.send(`KEY ${msg.code} ${msg.d ? 'D' : 'U'}`); break;
      case 'leave': helper.send('RESET'); log('<- control devuelto a Windows'); break;
      case 'enter': power.wakeDisplay(); log('-> recibiendo el control'); break;
      case 'welcome':
        welcomed = true;
        lastProblem = '';
        log(`Conectado a la Windows (${current.host}:${current.port}), conexion cifrada.`);
        break;
    }
  };

  const connect = () => {
    retry = null;
    if (stopped || socket) return;
    current = target();
    if (!current) {
      problem('Buscando la Windows en la red...');
      retry = setTimeout(connect, retryMs);
      return;
    }
    const me = secure.connect({ host: current.host, port: current.port, password: config.password });
    socket = me;
    startedAt = Date.now();
    me.setNoDelay(true);
    const send = jsonChannel(me, (msg) => {
      if (linux && (socket !== me || stopped || !msg || typeof msg !== 'object')) return;
      lastSeen = Date.now();
      if (msg.t === 'ping') send({ t: 'pong' });
      else toHelper(msg);
    });
    me.on('secureConnect', () => {
      me.setKeepAlive(true, 2000);
      send({ t: 'hello', name: os.hostname(), width: screen.width, height: screen.height, heartbeat: true });
    });
    me.on('error', (err) => {
      if (/SSL|TLS|alert|handshake/i.test(`${err.code} ${err.message}`)) {
        problem('La Windows rechazo la conexion cifrada: revisa que la clave sea la misma en las dos (y que las dos tengan la version nueva).');
      } else if (['ECONNREFUSED', 'EHOSTUNREACH', 'ETIMEDOUT', 'ENETUNREACH', 'EHOSTDOWN'].includes(err.code)) {
        problem(`La Windows no responde en ${current.host}:${current.port}. ${fixedHost && !found ? 'Revisa la IP o pon "serverHost": "auto".' : 'Esperando...'}`);
      }
    });
    me.on('close', () => {
      if (socket === me) drop(me);
    });
  };

  helper.on('line', (line) => {
    const p = line.split(' ');
    if (p[0] === 'READY' && !screen) {
      screen = { width: Number(p[1]), height: Number(p[2]) };
      // La Mac no entra en reposo mientras ControlMause corre, aunque la Windows se
      // apague o reinicie: si se durmiera, sin teclado propio nadie podria despertarla
      // y no volveria a conectarse sola.
      power.hold();
      log(`Pantalla de ${machine}: ${screen.width}x${screen.height}. ${fixedHost ? `Conectando con ${fixedHost}...` : 'Buscando la Windows en la red...'}`);
      connect();
    } else if (p[0] === 'NOACCESS') {
      log(`Falta el permiso de Accesibilidad: activalo en Ajustes del Sistema > Privacidad y seguridad > Accesibilidad (en segundo plano es para "node": ${process.execPath}).`);
    }
  });

  return {
    /** La Windows se anuncio en la red. */
    found(host, port) {
      const changed = !found || found.host !== host || found.port !== port;
      found = { host, port };
      if (!changed) return;
      log(`Windows encontrada en la red: ${host}:${port}.`);
      // Si estamos conectados a otra direccion que no responde, cambiamos ya.
      if (screen && !welcomed) {
        if (socket) drop(socket);
        else { clearTimeout(retry); connect(); }
      }
    },
    stop() {
      stopped = true;
      clearTimeout(retry);
      clearInterval(watchdog);
      power.release();
      if (socket) socket.destroy();
    },
  };
}

module.exports = { createClient };

if (require.main === module) {
  const { loadConfig } = require('./config');
  const { startHelper } = require('./helper');
  const config = loadConfig();
  const { waitForLock } = require('./single-instance');
  const linux = process.platform === 'linux';
  const kind = linux ? 'linux' : 'mac';
  const machine = linux ? 'Linux' : 'Mac';
  let running = null;
  let stopping = false;
  const stop = () => {
    stopping = true;
    if (running) { running.client.stop(); running.helper.stop(); }
    setTimeout(() => process.exit(0), 200);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  waitForLock(config.port + 1, { onBusy: () => console.log(`Ya hay otro ControlMause abierto en esta ${machine}: este espera a que se cierre.`) })
    .then(() => {
      if (linux && stopping) return;
      const helper = startHelper(kind);
      if (linux) helper.on('error', (err) => {
        console.error(`No se pudo ejecutar el ayudante Linux con python3: ${err.message}`);
        process.exit(1);
      });
      helper.on('exit', (code) => {
        if (linux && stopping) return;
        console.log(`El ayudante de ${machine} termino (codigo ${code}).`);
        process.exit(1);
      });
      const { createPower } = require('./mac-power');
      const power = linux ? NO_POWER : createPower({ keepAwake: config.keepMacAwake !== false });
      const client = createClient(config, helper, console.log, { power, linux });
      const { createFinder } = require('./discovery');
      createFinder({ password: config.password, discoveryPort: config.discoveryPort, onFound: client.found, log: console.log });
      running = { helper, client };
    })
    .catch((err) => {
      console.error(`No se pudo comprobar si hay otro ControlMause abierto: ${err.message}`);
      process.exit(1);
    });
}
