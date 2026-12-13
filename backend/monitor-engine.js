const { exec } = require('child_process');
const dns = require('dns').promises;
const Net = require('net');
const tls = require('tls');
const axios = require('axios');
const mqtt = require('mqtt');
const Modbus = require('jsmodbus');
const pluginManager = require('./plugin-manager');

// Helper to measure elapsed time in ms
function getDuration(start) {
  const diff = process.hrtime(start);
  return Math.round((diff[0] * 1e9 + diff[1]) / 1e6);
}

/**
 * Query SSL certificate details from a host
 */
function getSslDetails(hostname, port = 443, timeout = 5000) {
  return new Promise((resolve) => {
    let socket;
    const timer = setTimeout(() => {
      if (socket) socket.destroy();
      resolve({ valid: false, message: 'SSL check timed out' });
    }, timeout);

    try {
      socket = tls.connect({
        host: hostname,
        port: parseInt(port, 10) || 443,
        servername: hostname, // SNI support
        rejectUnauthorized: false // Allow checking even if self-signed/expired
      }, () => {
        clearTimeout(timer);
        const cert = socket.getPeerCertificate();
        socket.destroy();

        if (!cert || Object.keys(cert).length === 0) {
          resolve({ valid: false, message: 'No certificate returned' });
          return;
        }

        const validTo = new Date(cert.valid_to);
        const validFrom = new Date(cert.valid_from);
        const now = Date.now();
        const daysRemaining = Math.round((validTo.getTime() - now) / (1000 * 60 * 60 * 24));
        const valid = now >= validFrom.getTime() && now <= validTo.getTime();

        resolve({
          valid,
          daysRemaining,
          validTo: validTo.toISOString(),
          issuer: cert.issuer ? (cert.issuer.CN || cert.issuer.O || 'Unknown') : 'Unknown'
        });
      });

      socket.on('error', (err) => {
        clearTimeout(timer);
        if (socket) socket.destroy();
        resolve({ valid: false, message: err.message || 'SSL connection failed' });
      });
    } catch (err) {
      clearTimeout(timer);
      resolve({ valid: false, message: err.message || 'SSL setup failed' });
    }
  });
}

/**
 * Execute HTTP/HTTPS check
 */
async function checkHttp(config) {
  const start = process.hrtime();
  const url = config.url;
  const timeout = parseInt(config.timeout, 10) || 5000;
  const method = config.method || 'GET';
  const expectedStatus = parseInt(config.expectedStatus, 10) || 200;
  
  const headers = {
    'User-Agent': 'NetOptix-Uptime-Monitor/1.0'
  };

  // Custom HTTP headers parsing
  if (config.headers) {
    try {
      const parsed = typeof config.headers === 'string' ? JSON.parse(config.headers) : config.headers;
      Object.assign(headers, parsed);
    } catch (err) {
      console.warn('Failed to parse custom HTTP headers:', err.message);
    }
  }

  const reqConfig = {
    url,
    method,
    timeout,
    headers,
    validateStatus: () => true // Allow any status code, we will check it manually
  };

  // Custom body parsing for write methods
  if (config.body && ['POST', 'PUT', 'PATCH'].includes(method.toUpperCase())) {
    try {
      reqConfig.data = typeof config.body === 'string' ? JSON.parse(config.body) : config.body;
    } catch (e) {
      reqConfig.data = config.body; // Fallback to raw string
    }
  }

  try {
    const response = await axios(reqConfig);
    const latency = getDuration(start);
    
    let isUp = response.status === expectedStatus;
    let failMsg = `HTTP ${response.status} (Expected: ${expectedStatus})`;

    // Keyword Match Check
    if (isUp && config.keyword) {
      const respText = typeof response.data === 'object' ? JSON.stringify(response.data) : String(response.data);
      if (!respText.includes(config.keyword)) {
        isUp = false;
        failMsg = `HTTP ${response.status} OK, but keyword "${config.keyword}" not found in response`;
      }
    }

    // RegEx Match Check
    if (isUp && config.regex) {
      const respText = typeof response.data === 'object' ? JSON.stringify(response.data) : String(response.data);
      try {
        const re = new RegExp(config.regex);
        if (!re.test(respText)) {
          isUp = false;
          failMsg = `HTTP ${response.status} OK, but response does not match regex /${config.regex}/`;
        }
      } catch (err) {
        isUp = false;
        failMsg = `Invalid regex matcher: ${err.message}`;
      }
    }

    // SSL Cert Expiry Checks
    let sslInfo = null;
    if (url.startsWith('https:')) {
      try {
        const parsedUrl = new URL(url);
        sslInfo = await getSslDetails(parsedUrl.hostname, parsedUrl.port || 443, timeout);
      } catch (e) {
        console.warn('SSL verification check error:', e.message);
      }
    }

    if (isUp) {
      return {
        status: 'up',
        latency,
        message: `HTTP ${response.status} - OK`,
        sslInfo
      };
    } else {
      return {
        status: 'down',
        latency,
        message: failMsg,
        sslInfo
      };
    }
  } catch (err) {
    const latency = getDuration(start);
    let sslInfo = null;
    if (url && url.startsWith('https:')) {
      try {
        const parsedUrl = new URL(url);
        sslInfo = await getSslDetails(parsedUrl.hostname, parsedUrl.port || 443, timeout);
      } catch (e) {}
    }
    return {
      status: 'down',
      latency,
      message: err.message || 'HTTP Request Failed',
      sslInfo
    };
  }
}

/**
 * Execute Ping (ICMP) check with 4-packet sweeps and loss/jitter metrics
 */
async function checkPing(config) {
  const start = process.hrtime();
  const host = config.host;
  const timeout = parseInt(config.timeout, 10) || 2000;
  
  return new Promise((resolve) => {
    // Windows ping command: -n 4 (4 packets), -w (timeout per packet in ms)
    const cmd = `ping -n 4 -w ${timeout} "${host}"`;
    
    exec(cmd, (error, stdout, stderr) => {
      const lower = stdout.toLowerCase();
      
      // Extract times
      const times = [];
      const timeRegex = /time[=<]([\d\.]+)\s*ms/gi;
      let match;
      while ((match = timeRegex.exec(stdout)) !== null) {
        times.push(parseFloat(match[1]));
      }

      // Parse packet loss
      let lossPct = 100;
      const lossMatch = lower.match(/(\d+)%\s*loss/i);
      if (lossMatch) {
        lossPct = parseInt(lossMatch[1], 10);
      } else if (times.length > 0) {
        lossPct = Math.round((4 - times.length) / 4 * 100);
      }

      // Calculate latency (average of successful ping times)
      let avgTime = 0;
      if (times.length > 0) {
        avgTime = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
      } else {
        avgTime = getDuration(start);
      }

      // Calculate jitter (average variance between consecutive ping times)
      let jitter = 0;
      if (times.length > 1) {
        let sumDiff = 0;
        for (let i = 0; i < times.length - 1; i++) {
          sumDiff += Math.abs(times[i+1] - times[i]);
        }
        jitter = Math.round((sumDiff / (times.length - 1)) * 10) / 10;
      }

      const isDown = lossPct === 100 || (lower.includes('unreachable') && times.length === 0);
      
      if (isDown) {
        let errMsg = 'Ping Timed Out / 100% Packet Loss';
        if (lower.includes('unreachable')) {
          errMsg = 'Destination Host Unreachable';
        }
        resolve({
          status: 'down',
          latency: avgTime,
          message: errMsg,
          pingStats: { packetLoss: 100, jitter: 0 }
        });
      } else {
        resolve({
          status: 'up',
          latency: avgTime,
          message: `Ping Success (Loss: ${lossPct}%, Jitter: ${jitter}ms)`,
          pingStats: { packetLoss: lossPct, jitter }
        });
      }
    });
  });
}

/**
 * Execute general TCP port check
 */
async function checkTcp(config) {
  const start = process.hrtime();
  const host = config.host;
  const port = parseInt(config.port, 10);
  const timeout = parseInt(config.timeout, 10) || 5000;
  
  if (!host || isNaN(port)) {
    return {
      status: 'down',
      latency: 0,
      message: 'Invalid host or port configuration'
    };
  }
  
  return new Promise((resolve) => {
    const socket = new Net.Socket();
    let resolved = false;
    
    socket.setTimeout(timeout);
    
    socket.connect(port, host, () => {
      resolved = true;
      const latency = getDuration(start);
      socket.destroy();
      resolve({
        status: 'up',
        latency,
        message: `TCP Connection on port ${port} Successful`
      });
    });
    
    socket.on('error', (err) => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve({
        status: 'down',
        latency: getDuration(start),
        message: `TCP Connection Failed: ${err.message}`
      });
    });
    
    socket.on('timeout', () => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve({
        status: 'down',
        latency: getDuration(start),
        message: 'TCP Connection Timed Out'
      });
    });
  });
}

/**
 * Execute MQTT broker connection check
 */
async function checkMqtt(config) {
  const start = process.hrtime();
  const brokerUrl = config.brokerUrl || 'mqtt://localhost';
  const username = config.username || undefined;
  const password = config.password || undefined;
  const timeout = parseInt(config.timeout, 10) || 5000;
  
  return new Promise((resolve) => {
    let resolved = false;
    
    const client = mqtt.connect(brokerUrl, {
      username,
      password,
      connectTimeout: timeout,
      reconnectPeriod: 0 // Do not try to reconnect if it fails
    });
    
    const timeoutTimer = setTimeout(() => {
      if (resolved) return;
      resolved = true;
      client.end(true);
      resolve({
        status: 'down',
        latency: getDuration(start),
        message: 'MQTT Connection Timed Out'
      });
    }, timeout);
    
    client.on('connect', () => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeoutTimer);
      const latency = getDuration(start);
      client.end(true);
      resolve({
        status: 'up',
        latency,
        message: 'MQTT Connection Successful'
      });
    });
    
    client.on('error', (err) => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeoutTimer);
      client.end(true);
      resolve({
        status: 'down',
        latency: getDuration(start),
        message: `MQTT Connection Error: ${err.message}`
      });
    });
  });
}

/**
 * Execute Modbus TCP check with register value boundaries check
 */
async function checkModbus(config) {
  const start = process.hrtime();
  const host = config.host;
  const port = parseInt(config.port, 10) || 502;
  const unitId = parseInt(config.unitId, 10) || 1;
  const timeout = parseInt(config.timeout, 10) || 5000;
  const readRegister = config.readRegister !== undefined ? parseInt(config.readRegister, 10) : null;
  
  return new Promise((resolve) => {
    const socket = new Net.Socket();
    const client = new Modbus.client.TCP(socket, unitId);
    let resolved = false;
    
    socket.setTimeout(timeout);
    
    socket.connect({ host, port }, async () => {
      if (readRegister !== null && !isNaN(readRegister)) {
        try {
          // Attempt to read 1 holding register
          const res = await client.readHoldingRegisters(readRegister, 1);
          resolved = true;
          const latency = getDuration(start);
          socket.destroy();

          const val = res.response.body.values[0];
          
          let inRange = true;
          let alarmMsg = '';

          const minVal = config.modbusMin !== undefined && config.modbusMin !== '' ? parseFloat(config.modbusMin) : null;
          const maxVal = config.modbusMax !== undefined && config.modbusMax !== '' ? parseFloat(config.modbusMax) : null;

          if (minVal !== null && val < minVal) {
            inRange = false;
            alarmMsg = `Value ${val} is below minimum safe threshold of ${minVal}`;
          }
          if (maxVal !== null && val > maxVal) {
            inRange = false;
            alarmMsg = `Value ${val} is above maximum safe threshold of ${maxVal}`;
          }

          if (!inRange) {
            resolve({
              status: 'down',
              latency,
              message: `Modbus Alarm - ${alarmMsg}`,
              modbusVal: val
            });
          } else {
            resolve({
              status: 'up',
              latency,
              message: `Modbus TCP UP - Read Register ${readRegister}: ${val}`,
              modbusVal: val
            });
          }
        } catch (err) {
          resolved = true;
          const latency = getDuration(start);
          socket.destroy();
          resolve({
            status: 'down',
            latency,
            message: `Modbus Connection OK, Register Read Failed: ${err.message}`
          });
        }
      } else {
        // Just verify connection is open
        resolved = true;
        const latency = getDuration(start);
        socket.destroy();
        resolve({
          status: 'up',
          latency,
          message: 'Modbus TCP Port Connection Successful'
        });
      }
    });
    
    socket.on('error', (err) => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve({
        status: 'down',
        latency: getDuration(start),
        message: `Modbus TCP Connection Failed: ${err.message}`
      });
    });
    
    socket.on('timeout', () => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve({
        status: 'down',
        latency: getDuration(start),
        message: 'Modbus TCP Connection Timed Out'
      });
    });
  });
}

/**
 * Execute Ethernet/IP TCP check
 */
async function checkEthernetIp(config) {
  const host = config.host;
  const port = parseInt(config.port, 10) || 44818; // Default EtherNet/IP port
  const timeout = parseInt(config.timeout, 10) || 5000;
  
  return checkTcp({ host, port, timeout });
}

/**
 * Execute a check using a dynamic plugin
 */
async function checkPlugin(type, config) {
  const start = process.hrtime();
  try {
    const plugin = pluginManager.getPlugin(type);
    if (!plugin) {
      return {
        status: 'down',
        latency: 0,
        message: `Plugin for protocol type '${type}' not found or failed to load`
      };
    }
    
    // Call the plugin check function
    const result = await plugin.check(config);
    const latency = getDuration(start);
    
    return {
      status: result.status || 'down',
      latency: result.latency !== undefined ? result.latency : latency,
      message: result.message || 'Plugin execution completed'
    };
  } catch (err) {
    const latency = getDuration(start);
    return {
      status: 'down',
      latency,
      message: `Plugin Execution Error: ${err.message}`
    };
  }
}

/**
 * Main dispatcher to route to correct checker
 */
async function executeCheck(monitor) {
  const config = monitor.config || {};
  
  switch (monitor.type.toLowerCase()) {
    case 'http':
    case 'https':
      return checkHttp(config);
      
    case 'ping':
      return checkPing(config);
      
    case 'tcp':
      return checkTcp(config);
      
    case 'mqtt':
      return checkMqtt(config);
      
    case 'modbus':
      return checkModbus(config);
      
    case 'ethernetip':
      return checkEthernetIp(config);
      
    default:
      // Check if it exists as a dynamic plugin
      if (pluginManager.hasPlugin(monitor.type)) {
        return checkPlugin(monitor.type, config);
      }
      return {
        status: 'down',
        latency: 0,
        message: `Unsupported monitor type: ${monitor.type}`
      };
  }
}

module.exports = {
  executeCheck
};
