const express = require('express');
const http = require('http');
const net = require('net');
const WebSocket = require('ws');
const cors = require('cors');
const path = require('path');
const store = require('./store');
const scheduler = require('./scheduler');
const pluginManager = require('./plugin-manager');
const axios = require('axios');
const { sendEmail, sendTelegram, sendWhatsApp, sendDailyReportNotification, generateDailyReport, formatEmailReport } = require('./notifications');

const PORT = 6789;
const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ noServer: true });

app.use(cors());
app.use(express.json());

const crypto = require('crypto');

// In-memory sessions store mapping token -> session
const sessions = new Map();

function getSessionUser(token) {
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }
  // Load fresh role permissions
  const role = store.getRole(session.roleId) || { id: '', name: 'Guest', screens: [], monitors: [], accessLevel: 'read' };
  return {
    ...session,
    role
  };
}

function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  const role = store.getRole(user.roleId) || { id: '', name: 'Guest', screens: [], monitors: [], accessLevel: 'read' };
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000; // 24 hours
  sessions.set(token, {
    userId: user.id,
    username: user.username,
    roleId: user.roleId,
    role: role,
    expiresAt: expiresAt
  });
  return token;
}

// Global Auth Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    req.user = null;
    return next();
  }

  const user = getSessionUser(token);
  if (!user) {
    return res.status(401).json({ error: 'Session expired or invalid. Please login again.' });
  }

  req.user = user;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please login.' });
  }
  next();
}

function requireWriteAccess(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please login.' });
  }
  if (req.user.role.accessLevel !== 'write') {
    return res.status(403).json({ error: 'Access denied: Write permission required' });
  }
  next();
}

function requireScreenAccess(screenName) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required. Please login.' });
    }
    if (!req.user.role.screens.includes(screenName)) {
      return res.status(403).json({ error: `Access denied: Screen '${screenName}' access required` });
    }
    next();
  };
}

app.use(authenticateToken);

// Upgrade HTTP connection to WebSocket on '/ws'
server.on('upgrade', (request, socket, head) => {
  const urlObj = new URL(request.url, `http://${request.headers.host}`);
  if (urlObj.pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

// WebSocket connection handling
const clients = new Set();
wss.on('connection', (ws, request) => {
  const urlObj = new URL(request.url, `http://${request.headers.host}`);
  const token = urlObj.searchParams.get('token');
  const user = token ? getSessionUser(token) : null;
  
  ws.user = user;
  clients.add(ws);
  console.log(`\x1b[48;5;46m\x1b[30m\x1b[1m WS CONNECT \x1b[0m WebSocket client connected. Total clients: \x1b[38;5;222m${clients.size}\x1b[0m (Authenticated: \x1b[38;5;117m${!!user}\x1b[0m)`);
  
  const allMonitors = store.getMonitors();
  let allowedMonitors = allMonitors;
  if (user) {
    const monitorsPerm = user.role.monitors;
    if (!monitorsPerm.includes('*')) {
      allowedMonitors = allMonitors.filter(m => monitorsPerm.includes(m.id));
    }
  }

  const monitorsWithHistory = allowedMonitors.map(m => {
    const history = store.getHistory(m.id);
    const total = history.filter(h => h.status !== 'paused' && h.status !== 'maintenance').length;
    const ups = history.filter(h => h.status === 'up').length;
    const uptimePct = total > 0 ? parseFloat(((ups / total) * 100).toFixed(1)) : 100;
    
    let status = m.status;
    if (m.active && store.isUnderMaintenance(m.id)) {
      status = 'maintenance';
    }
    
    const mCopy = {
      ...m,
      status,
      uptimePct,
      history,
      lastLog: history.length > 0 ? history[history.length - 1] : null
    };

    if (!user) {
      delete mCopy.config;
    }
    return mCopy;
  });
  
  // Send initial data immediately
  const initialPayload = {
    type: 'init',
    monitors: monitorsWithHistory,
    incidents: user ? store.getIncidents().filter(inc => {
      const monitorsPerm = user.role.monitors;
      return monitorsPerm.includes('*') || monitorsPerm.includes(inc.monitorId);
    }) : store.getIncidents(),
    stats: calculateStatsForUser(user)
  };
  ws.send(JSON.stringify(initialPayload));

  ws.on('close', () => {
    clients.delete(ws);
    console.log(`\x1b[48;5;196m\x1b[37m\x1b[1m WS DISCONN \x1b[0m WebSocket client disconnected. Total clients: \x1b[38;5;222m${clients.size}\x1b[0m`);
  });
});

// Broadcast helper function
function broadcast(data) {
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      let payloadToSend = data;
      
      if (data.type === 'monitor_update') {
        const monitorId = data.monitorId;
        if (client.user) {
          const allowed = client.user.role.monitors.includes('*') || client.user.role.monitors.includes(monitorId);
          if (!allowed) continue;
        } else {
          // Public status page
          if (data.monitor) {
            const mCopy = { ...data.monitor };
            delete mCopy.config;
            payloadToSend = { ...data, monitor: mCopy };
          }
        }
      } else if (data.type === 'stats_update') {
        payloadToSend = {
          type: 'stats_update',
          stats: calculateStatsForUser(client.user)
        };
      }
      
      client.send(JSON.stringify(payloadToSend));
    }
  }
}

// Attach websocket broadcaster to scheduler
scheduler.setBroadcastCallback(broadcast);

/**
 * Stats Helper (User filtered)
 */
function calculateStatsForUser(user) {
  const monitors = store.getMonitors();
  let allowedMonitors = monitors;
  
  if (user) {
    const monitorsPerm = user.role.monitors;
    if (!monitorsPerm.includes('*')) {
      allowedMonitors = monitors.filter(m => monitorsPerm.includes(m.id));
    }
  }

  let upCount = 0;
  let downCount = 0;
  let maintenanceCount = 0;
  let totalLatency = 0;
  let latencyCount = 0;
  
  let totalChecks = 0;
  let upChecks = 0;

  allowedMonitors.forEach(m => {
    let status = m.status;
    if (m.active && store.isUnderMaintenance(m.id)) {
      status = 'maintenance';
    }

    if (m.active) {
      if (status === 'up') upCount++;
      else if (status === 'down') downCount++;
      else if (status === 'maintenance') maintenanceCount++;
      
      if (m.lastLatency !== null && status === 'up') {
        totalLatency += m.lastLatency;
        latencyCount++;
      }
    }
    
    // Calculate uptime ratio based on available history
    const history = store.getHistory(m.id);
    history.forEach(h => {
      if (h.status !== 'paused' && h.status !== 'maintenance') {
        totalChecks++;
        if (h.status === 'up') upChecks++;
      }
    });
  });

  const avgLatency = latencyCount > 0 ? Math.round(totalLatency / latencyCount) : 0;
  const overallUptime = totalChecks > 0 ? parseFloat(((upChecks / totalChecks) * 100).toFixed(2)) : 100.00;

  return {
    totalMonitors: allowedMonitors.length,
    activeMonitors: allowedMonitors.filter(m => m.active).length,
    upCount,
    downCount,
    maintenanceCount,
    avgLatency,
    overallUptime
  };
}

// Periodically broadcast stats to keep client sync
setInterval(() => {
  broadcast({
    type: 'stats_update'
  });
}, 10000);


/**
 * API Routes
 */

// Stats
app.get('/api/stats', (req, res) => {
  res.json(calculateStatsForUser(req.user));
});

// Monitors CRUD
app.get('/api/monitors', (req, res) => {
  // Attach latest log to each monitor for UI convenience
  const monitors = store.getMonitors().map(m => {
    const history = store.getHistory(m.id);
    const lastLog = history.length > 0 ? history[history.length - 1] : null;
    
    // Individual monitor uptime percentage
    const total = history.filter(h => h.status !== 'paused' && h.status !== 'maintenance').length;
    const ups = history.filter(h => h.status === 'up').length;
    const uptimePct = total > 0 ? parseFloat(((ups / total) * 100).toFixed(1)) : 100;

    let status = m.status;
    if (m.active && store.isUnderMaintenance(m.id)) {
      status = 'maintenance';
    }

    const mCopy = {
      ...m,
      status,
      uptimePct,
      history,
      lastLog
    };

    // Security: strip config for unauthenticated requests
    if (!req.user) {
      delete mCopy.config;
    }
    return mCopy;
  });

  // Filter allowed monitors list for authenticated user
  let allowedMonitors = monitors;
  if (req.user) {
    const monitorsPerm = req.user.role.monitors;
    if (!monitorsPerm.includes('*')) {
      allowedMonitors = monitors.filter(m => monitorsPerm.includes(m.id));
    }
  }

  res.json(allowedMonitors);
});

async function getMonitorHostInfo(monitor) {
  let targetHost = null;
  if (monitor.type === 'http' || monitor.type === 'https') {
    const urlStr = monitor.config?.url || '';
    try {
      const parsedUrl = new URL(urlStr);
      targetHost = parsedUrl.hostname;
    } catch (err) {
      targetHost = urlStr;
    }
  } else if (monitor.type === 'tcp' || monitor.type === 'ping') {
    targetHost = monitor.config?.host || '';
  }

  if (!targetHost) {
    return null;
  }

  // Resolve DNS to IP
  let resolvedIp = null;
  try {
    resolvedIp = await resolveHost(targetHost);
  } catch (err) {
    return { targetHost, error: err.message };
  }

  // Reverse DNS lookup
  let reverseDns = null;
  try {
    const hostnames = await new Promise((resolve) => {
      dns.reverse(resolvedIp, (err, hosts) => {
        if (err || !hosts || hosts.length === 0) resolve(null);
        else resolve(hosts);
      });
    });
    if (hostnames && hostnames[0]) {
      reverseDns = hostnames[0];
    }
  } catch (dnsErr) {
    // ignore
  }

  // Geo IP and ISP lookup
  let geoInfo = null;
  const isLocalAddress = resolvedIp === '127.0.0.1' || resolvedIp === '::1' || resolvedIp === '0.0.0.0' || resolvedIp.startsWith('192.168.') || resolvedIp.startsWith('10.') || resolvedIp.startsWith('172.16.') || resolvedIp.startsWith('172.31.');
  
  if (!isLocalAddress) {
    try {
      const geoRes = await axios.get(`http://ip-api.com/json/${resolvedIp}`, { timeout: 1500 });
      if (geoRes.data && geoRes.data.status === 'success') {
        geoInfo = {
          country: geoRes.data.country,
          region: geoRes.data.regionName,
          city: geoRes.data.city,
          isp: geoRes.data.isp,
          org: geoRes.data.org,
          as: geoRes.data.as
        };
      }
    } catch (geoErr) {
      // ignore geoip fetch failure
    }
  }

  return {
    targetHost,
    resolvedIp,
    reverseDns,
    geoInfo
  };
}

app.get('/api/monitors/:id', requireScreenAccess('monitor-details'), async (req, res) => {
  const id = req.params.id;

  // Authorization check: monitor visibility
  if (req.user.role.monitors && !req.user.role.monitors.includes('*') && !req.user.role.monitors.includes(id)) {
    return res.status(403).json({ error: 'Access denied: You do not have permission to view this monitor' });
  }

  const monitor = store.getMonitor(id);
  if (!monitor) return res.status(404).json({ error: 'Monitor not found' });
  
  const history = store.getHistory(monitor.id);
  let status = monitor.status;
  if (monitor.active && store.isUnderMaintenance(monitor.id)) {
    status = 'maintenance';
  }

  let hostDetails = null;
  try {
    hostDetails = await getMonitorHostInfo(monitor);
  } catch (err) {
    // ignore
  }
  
  res.json({
    ...monitor,
    status,
    history,
    hostDetails
  });
});

app.post('/api/monitors', requireScreenAccess('add-edit-monitors'), requireWriteAccess, (req, res) => {
  const { name, type, interval, config } = req.body;
  if (!name || !type) {
    return res.status(400).json({ error: 'Name and type are required' });
  }

  // Duplicate name check
  const duplicate = store.getMonitors().find(m => m.name.toLowerCase() === name.toLowerCase());
  if (duplicate) {
    return res.status(400).json({ error: 'A monitor with this name already exists' });
  }

  const newMonitor = store.addMonitor({
    name,
    type,
    interval: parseInt(interval, 10) || 60,
    config: config || {}
  });

  scheduler.registerMonitor(newMonitor);
  broadcast({ type: 'monitor_created', monitor: newMonitor });
  
  res.status(201).json(newMonitor);
});

app.put('/api/monitors/:id', requireScreenAccess('add-edit-monitors'), requireWriteAccess, (req, res) => {
  const id = req.params.id;

  // Authorization check: monitor visibility
  if (req.user.role.monitors && !req.user.role.monitors.includes('*') && !req.user.role.monitors.includes(id)) {
    return res.status(403).json({ error: 'Access denied: You do not have permission to modify this monitor' });
  }

  const { name } = req.body;
  const monitor = store.getMonitor(id);
  if (!monitor) return res.status(404).json({ error: 'Monitor not found' });

  // Duplicate name check
  if (name) {
    const duplicate = store.getMonitors().find(m => m.name.toLowerCase() === name.toLowerCase() && m.id !== id);
    if (duplicate) {
      return res.status(400).json({ error: 'A monitor with this name already exists' });
    }
  }

  const updated = store.updateMonitor(id, req.body);
  scheduler.updateMonitor(updated);
  broadcast({ type: 'monitor_updated', monitor: updated });

  res.json(updated);
});

app.delete('/api/monitors/:id', requireScreenAccess('add-edit-monitors'), requireWriteAccess, (req, res) => {
  const id = req.params.id;

  // Authorization check: monitor visibility
  if (req.user.role.monitors && !req.user.role.monitors.includes('*') && !req.user.role.monitors.includes(id)) {
    return res.status(403).json({ error: 'Access denied: You do not have permission to delete this monitor' });
  }

  const success = store.deleteMonitor(id);
  if (!success) return res.status(404).json({ error: 'Monitor not found' });

  scheduler.unregisterMonitor(id);
  broadcast({ type: 'monitor_deleted', monitorId: id });

  res.json({ success: true });
});

// Pause / Resume
app.post('/api/monitors/:id/pause', requireAuth, requireWriteAccess, (req, res) => {
  const id = req.params.id;

  // Authorization check: monitor visibility
  if (req.user.role.monitors && !req.user.role.monitors.includes('*') && !req.user.role.monitors.includes(id)) {
    return res.status(403).json({ error: 'Access denied: You do not have permission to modify this monitor' });
  }

  const monitor = store.getMonitor(id);
  if (!monitor) return res.status(404).json({ error: 'Monitor not found' });

  // Add history record for paused state
  store.addHistory(monitor.id, 'paused', 0, 'Monitor paused by administrator');
  const updated = store.updateMonitor(id, { active: false });
  scheduler.unregisterMonitor(monitor.id);
  broadcast({ type: 'monitor_updated', monitor: updated });
  res.json(updated);
});

app.post('/api/monitors/:id/resume', requireAuth, requireWriteAccess, (req, res) => {
  const id = req.params.id;

  // Authorization check: monitor visibility
  if (req.user.role.monitors && !req.user.role.monitors.includes('*') && !req.user.role.monitors.includes(id)) {
    return res.status(403).json({ error: 'Access denied: You do not have permission to modify this monitor' });
  }

  const monitor = store.getMonitor(id);
  if (!monitor) return res.status(404).json({ error: 'Monitor not found' });

  const updated = store.updateMonitor(id, { active: true });
  scheduler.registerMonitor(updated);
  broadcast({ type: 'monitor_updated', monitor: updated });
  res.json(updated);
});

// History endpoint
app.get('/api/monitors/:id/history', requireScreenAccess('monitor-details'), (req, res) => {
  const id = req.params.id;

  // Authorization check: monitor visibility
  if (req.user.role.monitors && !req.user.role.monitors.includes('*') && !req.user.role.monitors.includes(id)) {
    return res.status(403).json({ error: 'Access denied: You do not have permission to view history for this monitor' });
  }

  const history = store.getHistory(id);
  res.json(history);
});

// Incidents
app.get('/api/incidents', (req, res) => {
  const incidents = store.getIncidents();
  if (req.user) {
    const monitorsPerm = req.user.role.monitors;
    if (!monitorsPerm.includes('*')) {
      return res.json(incidents.filter(inc => monitorsPerm.includes(inc.monitorId)));
    }
  }
  res.json(incidents);
});

// Plugins list
app.get('/api/plugins', requireScreenAccess('settings'), (req, res) => {
  res.json(pluginManager.getPlugins());
});

app.post('/api/plugins/reload', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  pluginManager.loadPlugins();
  res.json({ success: true, plugins: pluginManager.getPlugins() });
});

// Webhooks CRUD
app.get('/api/webhooks', requireScreenAccess('settings'), (req, res) => {
  res.json(store.getWebhooks());
});

app.post('/api/webhooks', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const { name, url, active } = req.body;
  if (!url) return res.status(400).json({ error: 'Webhook URL is required' });

  const webhook = store.addWebhook({ name, url, active });
  res.status(201).json(webhook);
});

app.put('/api/webhooks/:id', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const webhook = store.updateWebhook(req.params.id, req.body);
  if (!webhook) return res.status(404).json({ error: 'Webhook not found' });
  res.json(webhook);
});

app.delete('/api/webhooks/:id', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const success = store.deleteWebhook(req.params.id);
  if (!success) return res.status(404).json({ error: 'Webhook not found' });
  res.json({ success: true });
});

app.post('/api/webhooks/test', requireScreenAccess('settings'), requireWriteAccess, async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL is required' });

  try {
    await axios.post(url, {
      event: 'test',
      monitorId: 'test-id',
      monitorName: 'NetOptix Test Monitor',
      monitorType: 'http',
      timestamp: new Date().toISOString(),
      message: 'Test alert from NetOptix uptime monitor'
    }, { timeout: 5000 });
    res.json({ success: true, message: 'Webhook test success' });
  } catch (err) {
    res.status(500).json({ error: `Webhook test failed: ${err.message}` });
  }
});


// Push Monitor Incoming API Endpoint
app.get('/api/push/:id', (req, res) => {
  const id = req.params.id;
  const monitor = store.getMonitor(id);
  if (!monitor) return res.status(404).json({ error: 'Push monitor not found' });
  if (monitor.type !== 'push') return res.status(400).json({ error: 'Monitor is not push-based' });

  // Secure token validation
  if (monitor.config && monitor.config.pushToken) {
    const token = req.headers['x-netoptix-token'] || req.query.token || (req.body && req.body.token);
    if (token !== monitor.config.pushToken) {
      return res.status(401).json({ error: 'Unauthorized: Invalid push token' });
    }
  }

  const latency = parseInt(req.query.latency, 10) || 0;
  const message = req.query.msg || 'Pushed from remote source';

  const updated = scheduler.handlePushPing(id, latency, message);
  if (!updated) return res.status(500).json({ error: 'Failed to process push update' });

  res.json({ success: true, message: 'Push registered successfully', monitor: updated });
});

app.post('/api/push/:id', (req, res) => {
  const id = req.params.id;
  const monitor = store.getMonitor(id);
  if (!monitor) return res.status(404).json({ error: 'Push monitor not found' });
  if (monitor.type !== 'push') return res.status(400).json({ error: 'Monitor is not push-based' });

  // Secure token validation
  if (monitor.config && monitor.config.pushToken) {
    const token = req.headers['x-netoptix-token'] || req.query.token || (req.body && req.body.token);
    if (token !== monitor.config.pushToken) {
      return res.status(401).json({ error: 'Unauthorized: Invalid push token' });
    }
  }

  const latency = parseInt(req.body.latency || req.query.latency, 10) || 0;
  const message = req.body.msg || req.body.message || req.query.msg || 'Pushed from remote source';

  const updated = scheduler.handlePushPing(id, latency, message);
  if (!updated) return res.status(500).json({ error: 'Failed to process push update' });

  res.json({ success: true, message: 'Push registered successfully', monitor: updated });
});

// Restore settings endpoint
app.post('/api/settings/restore', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const { monitors, settings } = req.body;
  if (!Array.isArray(monitors)) {
    return res.status(400).json({ error: 'Invalid restore payload structure' });
  }

  try {
    scheduler.stop();

    // Clean current state
    const oldMonitors = [...store.getMonitors()];
    oldMonitors.forEach(m => {
      store.deleteMonitor(m.id);
      scheduler.unregisterMonitor(m.id);
    });

    const oldWebhooks = [...store.getWebhooks()];
    oldWebhooks.forEach(wh => store.deleteWebhook(wh.id));

    // Restore new state
    monitors.forEach(m => {
      const added = store.addMonitor({
        id: m.id,
        name: m.name,
        type: m.type,
        active: m.active !== false,
        interval: parseInt(m.interval, 10) || 60,
        config: m.config || {}
      });
      scheduler.registerMonitor(added);
    });

    if (settings) {
      store.updateSettings(settings);
    }

    scheduler.start();

    const monitorsWithHistory = store.getMonitors().map(m => ({
      ...m,
      history: store.getHistory(m.id)
    }));

    broadcast({
      type: 'init',
      monitors: monitorsWithHistory,
      incidents: store.getIncidents(),
      stats: calculateStatsForUser(null)
    });

    res.json({ success: true, message: 'Configuration restored successfully' });
  } catch (err) {
    console.error('Failed to restore config:', err);
    res.status(500).json({ error: `Restore failed: ${err.message}` });
  }
});

// Bulk import endpoint
app.post('/api/monitors/bulk/import', requireScreenAccess('add-edit-monitors'), requireWriteAccess, (req, res) => {
  const { monitors } = req.body;
  if (!Array.isArray(monitors)) {
    return res.status(400).json({ error: 'Payload must contain a "monitors" array' });
  }

  const imported = [];
  const skipped = [];
  const errors = [];

  monitors.forEach((m, idx) => {
    try {
      const { name, type, interval, config, showOnStatusPage } = m;
      if (!name || !type) {
        errors.push(`Row ${idx + 1}: Name and type are required`);
        return;
      }

      // Check duplicates (case-insensitive)
      const exists = store.getMonitors().some(mon => mon.name.toLowerCase() === name.toLowerCase());
      if (exists) {
        skipped.push({ name, reason: 'A monitor with this name already exists' });
        return;
      }

      // Verify type
      const validTypes = ['http', 'https', 'ping', 'tcp', 'mqtt', 'modbus', 'ethernetip', 'push'];
      if (!validTypes.includes(type.toLowerCase())) {
        errors.push(`Row ${idx + 1} ("${name}"): Invalid monitor type "${type}"`);
        return;
      }

      const newMon = store.addMonitor({
        name,
        type: type.toLowerCase(),
        interval: parseInt(interval, 10) || 60,
        config: config || {},
        showOnStatusPage: showOnStatusPage !== false
      });

      scheduler.registerMonitor(newMon);
      imported.push(newMon);
    } catch (err) {
      errors.push(`Row ${idx + 1}: ${err.message}`);
    }
  });

  if (imported.length > 0) {
    broadcast({ type: 'monitor_created' });
  }

  res.json({
    success: true,
    importedCount: imported.length,
    skippedCount: skipped.length,
    skipped,
    errors
  });
});

// Bulk operations endpoint
app.post('/api/monitors/bulk/:action', requireAuth, requireWriteAccess, (req, res) => {
  const { action } = req.params;
  const { ids } = req.body;
  if (!Array.isArray(ids)) {
    return res.status(400).json({ error: 'Monitor IDs must be an array' });
  }

  const processed = [];
  ids.forEach(id => {
    // Check monitor visibility permission!
    if (req.user.role.monitors && !req.user.role.monitors.includes('*') && !req.user.role.monitors.includes(id)) {
      return; // Skip unauthorized monitors silently
    }

    const monitor = store.getMonitor(id);
    if (!monitor) return;
    
    if (action === 'pause') {
      const updated = store.updateMonitor(id, { active: false, status: 'unknown' });
      scheduler.unregisterMonitor(id);
      processed.push(id);
    } else if (action === 'resume') {
      const updated = store.updateMonitor(id, { active: true });
      scheduler.registerMonitor(updated);
      processed.push(id);
    } else if (action === 'delete') {
      const success = store.deleteMonitor(id);
      if (success) {
        scheduler.unregisterMonitor(id);
        processed.push(id);
      }
    }
  });

  broadcast({ type: 'monitor_updated' });
  res.json({ success: true, action, processedCount: processed.length, ids: processed });
});

// Built-in IP Network Scanner Endpoint and Helper Functions
const { exec } = require('child_process');
const dns = require('dns');

function ipToNum(ip) {
  const parts = ip.split('.').map(Number);
  return parts[0] * 16777216 + parts[1] * 65536 + parts[2] * 256 + parts[3];
}

function numToIp(num) {
  const d = num % 256;
  const c = Math.floor(num / 256) % 256;
  const b = Math.floor(num / 65536) % 256;
  const a = Math.floor(num / 16777216) % 256;
  return `${a}.${b}.${c}.${d}`;
}

function parsePingOutput(stdout, isWin) {
  const lower = stdout.toLowerCase();
  if (isWin) {
    if (lower.includes('destination host unreachable') || lower.includes('request timed out') || lower.includes('100% loss') || lower.includes('0 received')) {
      return false;
    }
    return lower.includes('reply from');
  } else {
    if (lower.includes('100% packet loss') || lower.includes('unreachable') || lower.includes('0 received') || lower.includes('0 packets received')) {
      return false;
    }
    return lower.includes('64 bytes from') || lower.includes('1 received') || lower.includes('1 packets received');
  }
}

function extractLatency(stdout) {
  const match = stdout.match(/time[=<]([\d\.]+)\s*ms/i);
  if (match) {
    const val = parseFloat(match[1]);
    return isNaN(val) ? 0 : Math.round(val);
  }
  const unixMatch = stdout.match(/time=([\d\.]+)\s*ms/i);
  if (unixMatch) {
    const val = parseFloat(unixMatch[1]);
    return isNaN(val) ? 0 : Math.round(val);
  }
  return null;
}

function extractHostnameFromPing(stdout, ip) {
  const escapedIp = ip.replace(/\./g, '\\.');
  const winRegex = new RegExp(`pinging\\s+([^\\s\\[\\]]+)\\s*\\[${escapedIp}\\]`, 'i');
  const winMatch = stdout.match(winRegex);
  if (winMatch) {
    const host = winMatch[1].trim();
    if (host !== ip) return host;
  }
  const nixRegex = new RegExp(`ping\\s+([^\\s\\(\\)]+)\\s*\\(${escapedIp}\\)`, 'i');
  const nixMatch = stdout.match(nixRegex);
  if (nixMatch) {
    const host = nixMatch[1].trim();
    if (host !== ip) return host;
  }
  return null;
}

function scanIP(ip, timeoutMs) {
  return new Promise((resolve) => {
    const isWin = process.platform === 'win32';
    let cmd;
    if (isWin) {
      cmd = `ping -n 1 -w ${timeoutMs} ${ip}`;
    } else {
      const timeoutSec = Math.max(1, Math.ceil(timeoutMs / 1000));
      cmd = `ping -c 1 -W ${timeoutSec} ${ip}`;
    }

    const start = Date.now();
    exec(cmd, { timeout: timeoutMs }, (error, stdout, stderr) => {
      const duration = Date.now() - start;
      const stdoutStr = stdout ? stdout.toString() : '';
      if (error) {
        resolve({ ip, alive: false, error: error.message });
      } else {
        const alive = parsePingOutput(stdoutStr, isWin);
        if (alive) {
          const lat = extractLatency(stdoutStr);
          const hostname = extractHostnameFromPing(stdoutStr, ip);
          resolve({ 
            ip, 
            alive: true, 
            latency: lat !== null ? lat : duration,
            hostname: hostname || ''
          });
        } else {
          resolve({ ip, alive: false });
        }
      }
    });
  });
}

function checkPort(ip, port, timeout = 100) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let isFinished = false;
    
    const timer = setTimeout(() => {
      if (!isFinished) {
        isFinished = true;
        socket.destroy();
        resolve(false);
      }
    }, timeout);

    socket.on('error', () => {
      if (!isFinished) {
        isFinished = true;
        clearTimeout(timer);
        socket.destroy();
        resolve(false);
      }
    });

    try {
      socket.connect(port, ip, () => {
        if (!isFinished) {
          isFinished = true;
          clearTimeout(timer);
          socket.destroy();
          resolve(true);
        }
      });
    } catch (err) {
      if (!isFinished) {
        isFinished = true;
        clearTimeout(timer);
        socket.destroy();
        resolve(false);
      }
    }
  });
}

async function getWebTitle(ip, port, timeout = 350) {
  const protocol = port === 443 ? 'https' : 'http';
  try {
    const response = await axios.get(`${protocol}://${ip}:${port}`, {
      timeout: timeout,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) NetOptix/1.0'
      },
      validateStatus: () => true
    });
    
    const html = response.data;
    if (typeof html === 'string') {
      const match = html.match(/<title>([^<]+)<\/title>/i);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
  } catch (err) {
    // Ignore
  }
  return null;
}

function getMacFromArp(ip) {
  return new Promise((resolve) => {
    exec(`arp -a ${ip}`, { timeout: 200 }, (err, stdout) => {
      if (err || !stdout) {
        resolve(null);
        return;
      }
      const lines = stdout.split('\n');
      for (const line of lines) {
        if (line.includes(ip)) {
          const match = line.match(/([0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2})/i);
          if (match) {
            resolve(match[1].toLowerCase().replace(/-/g, ':'));
            return;
          }
        }
      }
      resolve(null);
    });
  });
}

const MACVENDORS_TOKEN = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzUxMiIsImp0aSI6IjJlZDUwMjZhLWZkZGUtNDVjMC05MjYxLWQ1ODg5ZDE5ZDY1YSJ9.eyJpc3MiOiJtYWN2ZW5kb3JzIiwiYXVkIjoibWFjdmVuZG9ycyIsImp0aSI6IjJlZDUwMjZhLWZkZGUtNDVjMC05MjYxLWQ1ODg5ZDE5ZDY1YSIsImlhdCI6MTc4MjIwMzgyMiwiZXhwIjoyMDk2Njk5ODIyLCJzdWIiOiIxNzY3NiIsInR5cCI6ImFjY2VzcyJ9.twQgsu_5jZIF3orxZiVkI35FDcjNh0aTf0mpfGqh_L5vbjB_gLliDyiKCQqi0CbCPmoOqxyB27tA56uMb6riQg';

const macVendorCache = new Map();

async function lookupMacVendor(mac, token = null, timeout = 300) {
  if (macVendorCache.has(mac)) {
    return macVendorCache.get(mac);
  }
  try {
    const config = { timeout };
    if (token) {
      config.headers = {
        'Authorization': `Bearer ${token}`
      };
    }
    const response = await axios.get(`https://api.macvendors.com/${mac}`, config);
    const vendor = response.data ? response.data.trim() : null;
    if (vendor) {
      macVendorCache.set(mac, vendor);
      return vendor;
    }
  } catch (err) {
    // Ignore
  }
  return null;
}

function resolveNetBIOSName(ip, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const isWin = process.platform === 'win32';
    const cmd = isWin ? `ping -a -n 1 -w 500 ${ip}` : `ping -c 1 -W 1 ${ip}`;
    exec(cmd, { timeout: timeoutMs }, (err, stdout) => {
      if (err || !stdout) {
        resolve(null);
      } else {
        const host = extractHostnameFromPing(stdout.toString(), ip);
        resolve(host);
      }
    });
  });
}

async function identifyDevice(ip, pingHostname, showVendor = false) {
  if (pingHostname) {
    return pingHostname;
  }

  // 1. Try parallel LLMNR/NetBIOS query only for active host
  try {
    const name = await resolveNetBIOSName(ip, 1200);
    if (name) return name;
  } catch (err) {
    // ignore
  }

  // 2. Try reverse DNS lookup
  try {
    const hostnames = await new Promise((resolve) => {
      dns.reverse(ip, (err, hosts) => {
        if (err || !hosts || hosts.length === 0) resolve(null);
        else resolve(hosts);
      });
    });
    if (hostnames && hostnames[0]) {
      return hostnames[0];
    }
  } catch (err) {
    // ignore
  }

  // 3. Try HTTP/HTTPS port check & Web title
  const hasHttp = await checkPort(ip, 80, 200);
  const hasHttps = await checkPort(ip, 443, 200);

  if (hasHttp) {
    const title = await getWebTitle(ip, 80, 400);
    if (title) return title;
  }
  if (hasHttps) {
    const title = await getWebTitle(ip, 443, 400);
    if (title) return title;
  }

  // 4. Try other common signature ports
  const services = [
    { port: 502, name: "Modbus TCP Server" },
    { port: 1883, name: "MQTT Broker" },
    { port: 445, name: "Windows File Server" },
    { port: 22, name: "SSH Server" },
    { port: 23, name: "Telnet Server" },
    { port: 9100, name: "Network Printer" }
  ];

  for (const svc of services) {
    const isOpen = await checkPort(ip, svc.port, 200);
    if (isOpen) {
      return `${svc.name} (${ip})`;
    }
  }

  if (hasHttp || hasHttps) {
    return `Web Server (${ip})`;
  }

  // 5. Try MAC vendor lookup as fallback
  if (showVendor) {
    const mac = await getMacFromArp(ip);
    if (mac) {
      const vendor = await lookupMacVendor(mac, MACVENDORS_TOKEN, 400);
      if (vendor) {
        return `${vendor} Device`;
      }
    }
  }

  return `Ping Monitor ${ip}`;
}

async function scanRange(startIp, endIp, timeoutMs, concurrency, showVendor = false) {
  const startNum = ipToNum(startIp);
  const endNum = ipToNum(endIp);
  
  const minNum = Math.min(startNum, endNum);
  const maxNum = Math.max(startNum, endNum);
  const count = maxNum - minNum + 1;
  
  if (count > 512) {
    throw new Error('Range too large. Maximum scan range is 512 IPs.');
  }

  const ips = [];
  for (let i = minNum; i <= maxNum; i++) {
    ips.push(numToIp(i));
  }

  const results = [];
  let index = 0;
  
  async function worker() {
    while (index < ips.length) {
      const currentIp = ips[index++];
      if (!currentIp) continue;
      try {
        const res = await scanIP(currentIp, timeoutMs);
        if (res.alive) {
          const deviceName = await identifyDevice(res.ip, res.hostname, showVendor);
          const mac = await getMacFromArp(res.ip);
          let vendor = null;
          if (mac && showVendor) {
            vendor = await lookupMacVendor(mac, MACVENDORS_TOKEN, 1000);
          }
          results.push({
            ip: res.ip,
            latency: res.latency,
            hostname: deviceName || '',
            mac: mac || 'N/A',
            vendor: vendor || null
          });
        }
      } catch (err) {
        // ignore
      }
    }
  }

  const workers = [];
  const limit = Math.min(concurrency, ips.length);
  for (let i = 0; i < limit; i++) {
    workers.push(worker());
  }

  await Promise.all(workers);
  results.sort((a, b) => ipToNum(a.ip) - ipToNum(b.ip));
  return results;
}

app.post('/api/settings/ip-scan', requireScreenAccess('settings'), requireWriteAccess, async (req, res) => {
  const { startIp, endIp, timeout, concurrency, showVendor } = req.body;
  if (!startIp || !endIp) {
    return res.status(400).json({ error: 'Start IP and End IP are required' });
  }

  const ipv4Regex = /^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
  if (!ipv4Regex.test(startIp) || !ipv4Regex.test(endIp)) {
    return res.status(400).json({ error: 'Invalid IPv4 address format' });
  }

  const scanTimeout = parseInt(timeout, 10) || 2500;
  const scanConcurrency = parseInt(concurrency, 10) || 50;

  if (scanTimeout < 50 || scanTimeout > 5000) {
    return res.status(400).json({ error: 'Timeout must be between 50ms and 5000ms' });
  }
  if (scanConcurrency < 1 || scanConcurrency > 100) {
    return res.status(400).json({ error: 'Concurrency must be between 1 and 100' });
  }

  try {
    const activeHosts = await scanRange(startIp, endIp, scanTimeout, scanConcurrency, showVendor === true);
    res.json({ success: true, hosts: activeHosts });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

function resolveHost(host) {
  return new Promise((resolve, reject) => {
    const ipRegex = /^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    if (ipRegex.test(host)) {
      return resolve(host);
    }
    dns.lookup(host, (err, address) => {
      if (err) {
        reject(new Error(`Could not resolve hostname "${host}": ${err.message}`));
      } else {
        resolve(address);
      }
    });
  });
}

function getPortServiceName(port) {
  const commonPorts = {
    21: "FTP (File Transfer)",
    22: "SSH (Secure Shell)",
    23: "Telnet",
    25: "SMTP (Mail Sending)",
    53: "DNS (Domain Name System)",
    67: "DHCP Server",
    68: "DHCP Client",
    69: "TFTP (Trivial FTP)",
    80: "HTTP (Web Server)",
    81: "HTTP Alternate",
    88: "Kerberos",
    110: "POP3 (Mail Receiving)",
    111: "SunRPC / Portmap",
    115: "SFTP",
    119: "NNTP (News)",
    123: "NTP (Network Time)",
    135: "Microsoft RPC",
    137: "NetBIOS Name Service",
    138: "NetBIOS Datagram",
    139: "NetBIOS Session",
    143: "IMAP (Mail Access)",
    161: "SNMP (Network Management)",
    162: "SNMP Trap",
    179: "BGP (Routing)",
    389: "LDAP (Directory Service)",
    443: "HTTPS (Secure Web)",
    445: "SMB (Windows File Sharing)",
    465: "SMTPS (Secure Mail)",
    502: "Modbus TCP",
    514: "Syslog",
    515: "LPD Printer",
    548: "AFP (Apple File Protocol)",
    554: "RTSP (Streaming)",
    587: "SMTP Submission",
    631: "IPP (Internet Printing)",
    636: "LDAPS (Secure LDAP)",
    873: "Rsync",
    990: "FTPS (Secure FTP)",
    993: "IMAPS (Secure IMAP)",
    995: "POP3S (Secure POP3)",
    1080: "SOCKS Proxy",
    1194: "OpenVPN",
    1433: "MSSQL (SQL Server)",
    1434: "MSSQL Monitor",
    1521: "Oracle Database",
    1723: "PPTP (VPN)",
    1883: "MQTT Broker",
    1900: "SSDP (UPnP Device Discovery)",
    2049: "NFS (Network File System)",
    2181: "ZooKeeper",
    3000: "Node.js / React / Grafana",
    3268: "Microsoft Global Catalog",
    3306: "MySQL Database",
    3389: "RDP (Remote Desktop)",
    3690: "SVN (Subversion)",
    4000: "Jekyll / Express / Hexo",
    4321: "Vite / NetOptix UI",
    4500: "IPsec NAT-T",
    5000: "Flask / Express / Docker Registry",
    5060: "SIP (VoIP)",
    5173: "Vite Dev Server",
    5357: "Windows WSDAPI (Web Services)",
    5432: "PostgreSQL Database",
    5601: "Kibana",
    5672: "RabbitMQ",
    5900: "VNC (Virtual Network)",
    5984: "CouchDB",
    6379: "Redis Cache",
    7001: "WebLogic Server",
    7680: "Windows Delivery Optimization",
    8000: "HTTP Alternate / Dev Server",
    8080: "HTTP Alt / Tomcat / Jenkins",
    8081: "HTTP Alternate / Node",
    8181: "GlassFish / HTTP Alt",
    8282: "HTTP Alternate",
    8443: "HTTPS Alternate",
    8888: "Jupyter Notebook / HTTP Alt",
    9000: "Portainer / SonarQube / PHP-FPM",
    9090: "Prometheus / Cockpit",
    9100: "Network Printer / Prometheus Exporter",
    9200: "Elasticsearch",
    9300: "Elasticsearch Nodes",
    9443: "Portainer HTTPS",
    11211: "Memcached",
    27017: "MongoDB",
    27018: "MongoDB Shard",
    28017: "MongoDB Web Console",
    50070: "Hadoop NameNode",
    50075: "Hadoop DataNode",
    6789: "NetOptix Backend Server"
  };
  return commonPorts[port] || "Unknown Service";
}

function getLocalProcessForPort(port) {
  return new Promise((resolve) => {
    // Only works natively on Windows using netstat & tasklist commands
    const isWin = process.platform === 'win32';
    if (!isWin) {
      return resolve(null);
    }
    
    const cmd = `netstat -ano -p tcp`;
    exec(cmd, { timeout: 1200 }, (err, stdout) => {
      if (err || !stdout) {
        return resolve(null);
      }
      
      const lines = stdout.split('\n');
      let pid = null;
      for (const line of lines) {
        if (line.includes('LISTENING')) {
          const parts = line.trim().split(/\s+/);
          const localAddr = parts[1] || '';
          if (localAddr.endsWith(`:${port}`)) {
            pid = parts[parts.length - 1];
            break;
          }
        }
      }
      
      if (!pid || isNaN(parseInt(pid, 10)) || parseInt(pid, 10) === 0) {
        return resolve(null);
      }
      
      exec(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, { timeout: 1000 }, (err2, stdout2) => {
        if (err2 || !stdout2) {
          return resolve(`PID: ${pid}`);
        }
        const match = stdout2.match(/"([^"]+)"/);
        if (match && match[1]) {
          resolve(match[1]);
        } else {
          resolve(`PID: ${pid}`);
        }
      });
    });
  });
}

async function scanPortsRange(ipAddress, startPort, endPort, timeoutMs, concurrency) {
  const ports = [];
  for (let p = startPort; p <= endPort; p++) {
    ports.push(p);
  }

  const isLocal = ipAddress === '127.0.0.1' || ipAddress === '::1' || ipAddress === '0.0.0.0' || ipAddress === 'localhost';

  const results = [];
  let index = 0;

  async function worker() {
    while (index < ports.length) {
      const port = ports[index++];
      if (port === undefined) continue;
      try {
        const start = Date.now();
        const isOpen = await checkPort(ipAddress, port, timeoutMs);
        if (isOpen) {
          const latency = Date.now() - start;
          let serviceName = getPortServiceName(port);
          
          if (isLocal) {
            try {
              const processName = await getLocalProcessForPort(port);
              if (processName) {
                serviceName = `${serviceName} (${processName})`;
              }
            } catch (pErr) {
              // ignore
            }
          } else {
            const webPorts = [80, 443, 3000, 4321, 5000, 5173, 8000, 8080, 8081, 8443, 8888, 9000, 9443];
            if (webPorts.includes(port)) {
              try {
                const title = await getWebTitle(ipAddress, port, 400);
                if (title) {
                  serviceName = `${serviceName} - "${title}"`;
                }
              } catch (tErr) {
                // ignore
              }
            }
          }

          results.push({
            port,
            status: 'open',
            service: serviceName,
            latency
          });
        }
      } catch (err) {
        // ignore
      }
    }
  }

  const workers = [];
  const limit = Math.min(concurrency, ports.length);
  for (let i = 0; i < limit; i++) {
    workers.push(worker());
  }

  await Promise.all(workers);
  results.sort((a, b) => a.port - b.port);
  return results;
}

app.post('/api/settings/port-scan', requireScreenAccess('settings'), requireWriteAccess, async (req, res) => {
  const { host, startPort, endPort, timeout, concurrency } = req.body;
  if (!host) {
    return res.status(400).json({ error: 'Target host or IP address is required' });
  }
  if (startPort === undefined || endPort === undefined) {
    return res.status(400).json({ error: 'Start port and End port are required' });
  }

  const sPort = parseInt(startPort, 10);
  const ePort = parseInt(endPort, 10);
  if (isNaN(sPort) || sPort < 1 || sPort > 65535) {
    return res.status(400).json({ error: 'Start port must be an integer between 1 and 65535' });
  }
  if (isNaN(ePort) || ePort < 1 || ePort > 65535) {
    return res.status(400).json({ error: 'End port must be an integer between 1 and 65535' });
  }
  if (sPort > ePort) {
    return res.status(400).json({ error: 'Start port cannot be greater than End port' });
  }

  const rangeCount = ePort - sPort + 1;
  if (rangeCount > 2048) {
    return res.status(400).json({ error: 'Port range too large. Maximum scan range is 2048 ports.' });
  }

  const scanTimeout = parseInt(timeout, 10) || 200;
  const scanConcurrency = parseInt(concurrency, 10) || 50;

  if (scanTimeout < 50 || scanTimeout > 5000) {
    return res.status(400).json({ error: 'Timeout must be between 50ms and 5000ms' });
  }
  if (scanConcurrency < 1 || scanConcurrency > 100) {
    return res.status(400).json({ error: 'Concurrency must be between 1 and 100' });
  }

  try {
    const resolvedIp = await resolveHost(host.trim());
    
    // Reverse DNS lookup
    let reverseDns = null;
    try {
      const hostnames = await new Promise((resolve) => {
        dns.reverse(resolvedIp, (err, hosts) => {
          if (err || !hosts || hosts.length === 0) resolve(null);
          else resolve(hosts);
        });
      });
      if (hostnames && hostnames[0]) {
        reverseDns = hostnames[0];
      }
    } catch (dnsErr) {
      // ignore
    }

    // Geolocation and ISP info
    let hostInfo = null;
    const isLocalAddress = resolvedIp === '127.0.0.1' || resolvedIp === '::1' || resolvedIp === '0.0.0.0' || resolvedIp.startsWith('192.168.') || resolvedIp.startsWith('10.') || resolvedIp.startsWith('172.16.') || resolvedIp.startsWith('172.31.');
    
    if (!isLocalAddress) {
      try {
        const geoRes = await axios.get(`http://ip-api.com/json/${resolvedIp}`, { timeout: 1500 });
        if (geoRes.data && geoRes.data.status === 'success') {
          hostInfo = {
            country: geoRes.data.country,
            region: geoRes.data.regionName,
            city: geoRes.data.city,
            isp: geoRes.data.isp,
            org: geoRes.data.org,
            as: geoRes.data.as
          };
        }
      } catch (geoErr) {
        // ignore geoip fetch failure
      }
    }

    const openPorts = await scanPortsRange(resolvedIp, sPort, ePort, scanTimeout, scanConcurrency);
    res.json({ success: true, host: host.trim(), ip: resolvedIp, ports: openPorts, reverseDns, hostInfo });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/settings/internet-diagnostics', requireScreenAccess('settings'), async (req, res) => {
  try {
    // 1. Public IP Info (with low timeout so it doesn't hang if offline)
    let publicIpInfo = null;
    try {
      const response = await axios.get('http://ip-api.com/json/', { timeout: 1800 });
      publicIpInfo = response.data;
    } catch (err) {
      publicIpInfo = { error: err.message || 'Offline or lookup failed' };
    }

    // 2. DNS Checks
    const dnsTargets = ['google.com', 'cloudflare.com', 'github.com'];
    const dnsChecks = await Promise.all(dnsTargets.map(async (domain) => {
      const start = Date.now();
      try {
        const addresses = await new Promise((resolve, reject) => {
          dns.resolve(domain, (err, addrs) => {
            if (err) reject(err);
            else resolve(addrs);
          });
        });
        return {
          domain,
          resolvedIp: addresses[0] || 'N/A',
          durationMs: Date.now() - start,
          status: 'resolved'
        };
      } catch (err) {
        return {
          domain,
          resolvedIp: 'Failed',
          durationMs: Date.now() - start,
          status: 'failed',
          error: err.message
        };
      }
    }));

    // 3. Ping Checks (External DNS/Hosts)
    const pingTargets = ['8.8.8.8', '1.1.1.1', '9.9.9.9'];
    const pingChecks = await Promise.all(pingTargets.map(async (ip) => {
      try {
        const nameMapping = { '8.8.8.8': 'Google Public DNS', '1.1.1.1': 'Cloudflare DNS', '9.9.9.9': 'Quad9 DNS' };
        const res = await scanIP(ip, 1500);
        return {
          ip,
          name: nameMapping[ip] || ip,
          alive: res.alive,
          latency: res.latency || 0,
          error: res.error || null
        };
      } catch (err) {
        return {
          ip,
          name: ip,
          alive: false,
          latency: 0,
          error: err.message
        };
      }
    }));

    // 4. HTTP Checks (Key Websites)
    const httpTargets = [
      { name: 'Google Search', url: 'https://www.google.com' },
      { name: 'Cloudflare', url: 'https://www.cloudflare.com' },
      { name: 'GitHub Portal', url: 'https://github.com' }
    ];
    const httpChecks = await Promise.all(httpTargets.map(async (target) => {
      const start = Date.now();
      try {
        const response = await axios.get(target.url, {
          timeout: 2000,
          validateStatus: () => true,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) NetOptix-Diagnostics/1.0'
          }
        });
        return {
          name: target.name,
          url: target.url,
          status: response.status,
          durationMs: Date.now() - start,
          alive: true
        };
      } catch (err) {
        return {
          name: target.name,
          url: target.url,
          status: 0,
          durationMs: Date.now() - start,
          alive: false,
          error: err.message
        };
      }
    }));

    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      publicIpInfo,
      dnsChecks,
      pingChecks,
      httpChecks
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// --- Modbus & Modpoll Scanning Helper Functions ---
const Modbus = require('jsmodbus');

function checkModbusDevice(ip, port, unitId = 1, timeout = 1000) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const client = new Modbus.client.TCP(socket, unitId);
    let resolved = false;
    
    socket.setTimeout(timeout);
    
    socket.connect({ host: ip, port }, async () => {
      try {
        await client.readHoldingRegisters(0, 1);
        resolved = true;
        socket.destroy();
        resolve({ alive: true, details: 'Modbus TCP Handshake OK (Read Holding Reg 0)' });
      } catch (err) {
        try {
          await client.readHoldingRegisters(1, 1);
          resolved = true;
          socket.destroy();
          resolve({ alive: true, details: 'Modbus TCP Handshake OK (Read Holding Reg 1)' });
        } catch (err2) {
          resolved = true;
          socket.destroy();
          // Modbus exception response means device is Modbus and alive, but address 0/1 are invalid
          if (err.response || err2.response) {
            resolve({ alive: true, details: `Modbus Device Responded: Exception Code ${err.response?.body?.exceptionCode || err2.response?.body?.exceptionCode || 'Unknown'}` });
          } else {
            resolve({ alive: false, details: `TCP Port Open, Handshake Failed: ${err.message}` });
          }
        }
      }
    });
    
    socket.on('error', (err) => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve({ alive: false, details: err.message });
    });
    
    socket.on('timeout', () => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      resolve({ alive: false, details: 'Timeout' });
    });
  });
}

async function scanModbusRange(startIp, endIp, port, timeoutMs, concurrency) {
  const startNum = ipToNum(startIp);
  const endNum = ipToNum(endIp);
  
  const minNum = Math.min(startNum, endNum);
  const maxNum = Math.max(startNum, endNum);
  const count = maxNum - minNum + 1;
  
  if (count > 256) {
    throw new Error('Range too large. Maximum scan range is 256 IPs.');
  }

  const ips = [];
  for (let i = minNum; i <= maxNum; i++) {
    ips.push(numToIp(i));
  }

  const results = [];
  let index = 0;
  
  async function worker() {
    while (index < ips.length) {
      const currentIp = ips[index++];
      if (!currentIp) continue;
      try {
        const isOpen = await checkPort(currentIp, port, Math.min(1000, timeoutMs));
        if (isOpen) {
          const modbusRes = await checkModbusDevice(currentIp, port, 1, timeoutMs);
          results.push({
            ip: currentIp,
            port,
            alive: true,
            modbusActive: modbusRes.alive,
            details: modbusRes.details
          });
        }
      } catch (err) {
        // ignore
      }
    }
  }

  const workers = [];
  const limit = Math.min(concurrency, ips.length);
  for (let i = 0; i < limit; i++) {
    workers.push(worker());
  }

  await Promise.all(workers);
  results.sort((a, b) => ipToNum(a.ip) - ipToNum(b.ip));
  return results;
}

async function scanModbusSlaves(host, port, startUnit, endUnit, timeoutMs) {
  const activeSlaves = [];
  const units = [];
  for (let u = startUnit; u <= endUnit; u++) {
    units.push(u);
  }
  
  let index = 0;
  async function worker() {
    while (index < units.length) {
      const unitId = units[index++];
      if (unitId === undefined) continue;
      try {
        const res = await checkModbusDevice(host, port, unitId, timeoutMs);
        if (res.alive) {
          activeSlaves.push({
            unitId,
            status: 'active',
            details: res.details
          });
        }
      } catch (err) {
        // ignore
      }
    }
  }
  
  const workers = [];
  const concurrency = 5; // Serial/low concurrency to prevent socket lockups on PLC side
  const limit = Math.min(concurrency, units.length);
  for (let i = 0; i < limit; i++) {
    workers.push(worker());
  }
  await Promise.all(workers);
  
  activeSlaves.sort((a, b) => a.unitId - b.unitId);
  return activeSlaves;
}

function pollModbusRegisters(host, port, unitId, type, startAddress, quantity, timeoutMs) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    const client = new Modbus.client.TCP(socket, unitId);
    let resolved = false;
    
    socket.setTimeout(timeoutMs);
    
    socket.connect({ host, port }, async () => {
      try {
        let res;
        if (type === 'holding') {
          res = await client.readHoldingRegisters(startAddress, quantity);
        } else if (type === 'input') {
          res = await client.readInputRegisters(startAddress, quantity);
        } else if (type === 'coil') {
          res = await client.readCoils(startAddress, quantity);
        } else if (type === 'discrete') {
          res = await client.readDiscreteInputs(startAddress, quantity);
        } else {
          throw new Error(`Unsupported register type: ${type}`);
        }
        
        resolved = true;
        socket.destroy();
        
        let values = [];
        if (type === 'holding' || type === 'input') {
          values = res.response.body.values;
        } else {
          values = res.response.body.values || [];
        }
        
        resolve({ success: true, values });
      } catch (err) {
        resolved = true;
        socket.destroy();
        reject(err);
      }
    });
    
    socket.on('error', (err) => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      reject(err);
    });
    
    socket.on('timeout', () => {
      if (resolved) return;
      resolved = true;
      socket.destroy();
      reject(new Error('Modbus connection timed out'));
    });
  });
}

app.post('/api/settings/modbus-scan', requireScreenAccess('settings'), requireWriteAccess, async (req, res) => {
  const { scanType } = req.body;
  
  if (scanType === 'network') {
    const { startIp, endIp, port, timeout, concurrency } = req.body;
    if (!startIp || !endIp) {
      return res.status(400).json({ error: 'Start IP and End IP are required' });
    }
    const ipv4Regex = /^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    if (!ipv4Regex.test(startIp) || !ipv4Regex.test(endIp)) {
      return res.status(400).json({ error: 'Invalid IPv4 address format' });
    }
    
    const scanPort = parseInt(port, 10) || 502;
    const scanTimeout = parseInt(timeout, 10) || 2000;
    const scanConcurrency = parseInt(concurrency, 10) || 50;
    
    try {
      const activeHosts = await scanModbusRange(startIp, endIp, scanPort, scanTimeout, scanConcurrency);
      return res.json({ success: true, hosts: activeHosts });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }
  
  if (scanType === 'slaves') {
    const { host, port, startUnitId, endUnitId, timeout } = req.body;
    if (!host) {
      return res.status(400).json({ error: 'Host is required' });
    }
    const sUnit = parseInt(startUnitId, 10) || 1;
    const eUnit = parseInt(endUnitId, 10) || 247;
    const scanPort = parseInt(port, 10) || 502;
    const scanTimeout = parseInt(timeout, 10) || 1000;
    
    if (sUnit < 1 || sUnit > 247 || eUnit < 1 || eUnit > 247 || sUnit > eUnit) {
      return res.status(400).json({ error: 'Invalid Unit ID range (must be between 1 and 247)' });
    }
    if (eUnit - sUnit > 100) {
      return res.status(400).json({ error: 'Unit ID range too large. Maximum range is 100 per scan.' });
    }
    
    try {
      const resolvedIp = await resolveHost(host.trim());
      const activeSlaves = await scanModbusSlaves(resolvedIp, scanPort, sUnit, eUnit, scanTimeout);
      return res.json({ success: true, host, ip: resolvedIp, slaves: activeSlaves });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }
  
  if (scanType === 'poll') {
    const { host, port, unitId, registerType, startAddress, quantity, timeout } = req.body;
    if (!host) {
      return res.status(400).json({ error: 'Host is required' });
    }
    const targetUnitId = unitId !== undefined ? parseInt(unitId, 10) : 1;
    const sAddress = startAddress !== undefined ? parseInt(startAddress, 10) : 0;
    const qty = parseInt(quantity, 10) || 10;
    const scanPort = parseInt(port, 10) || 502;
    const scanTimeout = parseInt(timeout, 10) || 2000;
    
    if (!['holding', 'input', 'coil', 'discrete'].includes(registerType)) {
      return res.status(400).json({ error: 'Invalid register type' });
    }
    if (sAddress < 0 || sAddress > 65535) {
      return res.status(400).json({ error: 'Invalid starting address (must be between 0 and 65535)' });
    }
    if (qty < 1 || qty > 125) {
      return res.status(400).json({ error: 'Invalid quantity (must be between 1 and 125)' });
    }
    
    try {
      const resolvedIp = await resolveHost(host.trim());
      const { values } = await pollModbusRegisters(resolvedIp, scanPort, targetUnitId, registerType, sAddress, qty, scanTimeout);
      
      const formatted = [];
      for (let i = 0; i < qty; i++) {
        const address = sAddress + i;
        const val = values[i];
        if (val === undefined) continue;
        
        let displayAddress = address;
        if (registerType === 'holding') displayAddress = 40000 + address + 1;
        else if (registerType === 'input') displayAddress = 30000 + address + 1;
        else if (registerType === 'coil') displayAddress = 0 + address + 1;
        else if (registerType === 'discrete') displayAddress = 10000 + address + 1;
        
        if (registerType === 'holding' || registerType === 'input') {
          const hex = '0x' + val.toString(16).toUpperCase().padStart(4, '0');
          const bin = val.toString(2).padStart(16, '0').replace(/(.{4})/g, '$1 ').trim();
          const signed = val >= 32768 ? val - 65536 : val;
          formatted.push({
            address,
            displayAddress: `${displayAddress}`,
            rawValue: val,
            hex,
            bin,
            signed
          });
        } else {
          // Coil or discrete (boolean)
          formatted.push({
            address,
            displayAddress: `${displayAddress}`,
            rawValue: val ? 1 : 0,
            hex: val ? '0x01' : '0x00',
            bin: val ? '1' : '0',
            signed: val ? 1 : 0
          });
        }
      }
      
      return res.json({ success: true, host, ip: resolvedIp, registers: formatted });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }
  
  return res.status(400).json({ error: 'Invalid scanType' });
});

// Settings general endpoints
app.get('/api/settings', (req, res) => {
  const settings = store.getSettings();
  if (!req.user) {
    // Public status page: strip sensitive details
    return res.json({
      statusTitle: settings.statusTitle,
      statusDescription: settings.statusDescription,
      statusPages: settings.statusPages || [],
      statusPageWidgetOrder: settings.statusPageWidgetOrder || ['stats', 'monitors', 'incidents'],
      customCss: settings.customCss
    });
  }
  
  // Authenticated user: require settings screen access
  if (!req.user.role.screens.includes('settings')) {
    return res.status(403).json({ error: 'Access denied: Settings access required' });
  }

  res.json(settings);
});

app.put('/api/settings', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const updated = store.updateSettings(req.body);
  broadcast({ type: 'settings_updated', settings: updated });
  res.json(updated);
});

app.post('/api/settings/test-email', requireScreenAccess('settings'), requireWriteAccess, async (req, res) => {
  const config = req.body;
  const subject = '[NetOptix Alert Test] Formal Connection Verification';
  const text = `Dear Administrator,
 
This is a formal test notification message generated by NetOptix Enterprise Monitor to verify SMTP credentials and network reachability.
 
If you are reading this email, your notification configurations are operating correctly.
 
Sincerely,
NetOptix Enterprise Monitor`;

  const result = await sendEmail(config, subject, text);
  if (result.success) {
    res.json({ success: true, message: 'Test email dispatched successfully.' });
  } else {
    res.status(500).json({ error: result.message });
  }
});

app.post('/api/settings/test-telegram', requireScreenAccess('settings'), requireWriteAccess, async (req, res) => {
  const config = req.body;
  const text = `[NetOptix Connection Test]
This is a formal test notification message from NetOptix Enterprise Monitor. 
Your Telegram Bot Integration is functioning correctly.`;

  const result = await sendTelegram(config, text);
  if (result.success) {
    res.json({ success: true, message: 'Test Telegram message dispatched successfully.' });
  } else {
    res.status(500).json({ error: result.message });
  }
});

app.post('/api/settings/test-whatsapp', requireScreenAccess('settings'), requireWriteAccess, async (req, res) => {
  const config = req.body;
  const text = `[NetOptix Connection Test]
This is a formal test notification message from NetOptix Enterprise Monitor. 
Your Twilio WhatsApp Integration is functioning correctly.`;

  const result = await sendWhatsApp(config, text);
  if (result.success) {
    res.json({ success: true, message: 'Test WhatsApp message dispatched successfully.' });
  } else {
    res.status(500).json({ error: result.message });
  }
});

app.post('/api/settings/test-daily-report', requireScreenAccess('settings'), requireWriteAccess, async (req, res) => {
  const config = req.body;
  try {
    await sendDailyReportNotification(config);
    res.json({ success: true, message: 'Test daily report dispatched successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/settings/daily-report', requireScreenAccess('settings'), (req, res) => {
  try {
    const reportData = generateDailyReport();
    const formattedText = formatEmailReport(reportData);
    res.setHeader('Content-Type', 'text/plain');
    res.send(formattedText);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/settings/daily-report/data', requireScreenAccess('settings'), (req, res) => {
  try {
    const range = req.query.range || '24h';
    let rangeHours = 24;
    if (range === '7d') rangeHours = 24 * 7;
    else if (range === '30d') rangeHours = 24 * 30;
    
    const reportData = generateDailyReport(rangeHours);
    res.json(reportData);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/settings/daily-report/excel', requireScreenAccess('settings'), (req, res) => {
  try {
    const reportData = generateDailyReport();
    let csv = '\uFEFF'; // UTF-8 BOM
    csv += 'Monitor Name,Type,Current Status,24h Uptime (%),24h Avg Latency (ms),Total Checks,Successful Checks\n';
    reportData.monitors.forEach(m => {
      csv += `"${m.name}","${m.type.toUpperCase()}","${m.status.toUpperCase()}",${m.uptimePct},${m.avgLatency},${m.totalChecks},${m.upChecks}\n`;
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=netoptix-daily-report-${new Date().toISOString().split('T')[0]}.csv`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Maintenance Windows CRUD
app.get('/api/settings/maintenance', requireScreenAccess('settings'), (req, res) => {
  res.json(store.getMaintenanceWindows());
});

app.post('/api/settings/maintenance', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const { name, start, end, monitors, active } = req.body;
  if (!start || !end) {
    return res.status(400).json({ error: 'Start and end times are required' });
  }
  const newMw = store.addMaintenanceWindow({ name, start, end, monitors, active });
  broadcast({ type: 'maintenance_updated', maintenance: store.getMaintenanceWindows() });
  res.status(201).json(newMw);
});

app.put('/api/settings/maintenance/:id', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const updated = store.updateMaintenanceWindow(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Maintenance window not found' });
  broadcast({ type: 'maintenance_updated', maintenance: store.getMaintenanceWindows() });
  res.json(updated);
});

app.delete('/api/settings/maintenance/:id', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const success = store.deleteMaintenanceWindow(req.params.id);
  if (!success) return res.status(404).json({ error: 'Maintenance window not found' });
  broadcast({ type: 'maintenance_updated', maintenance: store.getMaintenanceWindows() });
  res.json({ success: true });
});

// Incident retrospect comments
app.post('/api/incidents/:id/comment', requireAuth, requireWriteAccess, (req, res) => {
  const { id } = req.params;
  const { comments } = req.body;
  
  // Find incident to check monitor visibility
  const incidents = store.getIncidents();
  const inc = incidents.find(i => i.id === id);
  if (!inc) return res.status(404).json({ error: 'Incident not found' });

  if (req.user.role.monitors && !req.user.role.monitors.includes('*') && !req.user.role.monitors.includes(inc.monitorId)) {
    return res.status(403).json({ error: 'Access denied: You do not have permission to modify comments for this incident' });
  }

  const incident = store.updateIncident(id, { comments });
  broadcast({ type: 'incident_updated', incident });
  res.json(incident);
});

// AUTHENTICATION ROUTES
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const user = store.getUserByUsername(username);
  if (!user || !store.verifyPassword(user, password)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  const token = createSession(user);
  const role = store.getRole(user.roleId) || { id: '', name: 'Guest', screens: [], monitors: [], accessLevel: 'read' };
  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      roleId: user.roleId,
      role: role
    }
  });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (token) {
    sessions.delete(token);
  }
  res.json({ success: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.userId,
      username: req.user.username,
      roleId: req.user.roleId,
      role: req.user.role
    }
  });
});

// USERS & ROLES ADMINISTRATIVE CRUD
app.get('/api/users', requireScreenAccess('settings'), (req, res) => {
  res.json(store.getUsers());
});

app.post('/api/users', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const { username, password, roleId } = req.body;
  if (!username || !password || !roleId) {
    return res.status(400).json({ error: 'Username, password, and role ID are required' });
  }

  const duplicate = store.getUserByUsername(username);
  if (duplicate) {
    return res.status(400).json({ error: 'A user with this username already exists' });
  }

  const newUser = store.addUser({ username, password, roleId });
  res.status(201).json(newUser);
});

app.put('/api/users/:id', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const updated = store.updateUser(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'User not found' });
  res.json(updated);
});

app.delete('/api/users/:id', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const success = store.deleteUser(req.params.id);
  if (!success) return res.status(404).json({ error: 'User not found or cannot delete default admin' });
  res.json({ success: true });
});

app.get('/api/roles', requireScreenAccess('settings'), (req, res) => {
  res.json(store.getRoles());
});

app.post('/api/roles', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const { name, screens, monitors, accessLevel } = req.body;
  if (!name) return res.status(400).json({ error: 'Role name is required' });

  const newRole = store.addRole({ name, screens, monitors, accessLevel });
  res.status(201).json(newRole);
});

app.put('/api/roles/:id', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const updated = store.updateRole(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Role not found' });
  
  // Invalidate sessions that belong to this role to force token refresh
  for (const [token, session] of sessions.entries()) {
    if (session.roleId === req.params.id) {
      sessions.delete(token);
    }
  }
  
  res.json(updated);
});

app.delete('/api/roles/:id', requireScreenAccess('settings'), requireWriteAccess, (req, res) => {
  const success = store.deleteRole(req.params.id);
  if (!success) return res.status(404).json({ error: 'Role not found or cannot delete admin-role' });
  
  // Invalidate sessions that belong to this role
  for (const [token, session] of sessions.entries()) {
    if (session.roleId === req.params.id) {
      sessions.delete(token);
    }
  }
  
  res.json({ success: true });
});

// Serve static frontend files in production if dist exists
const frontendDistPath = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(frontendDistPath));

app.get('*', (req, res, next) => {
  // If request is for an API path, pass through
  if (req.path.startsWith('/api')) return next();
  
  res.sendFile(path.join(frontendDistPath, 'index.html'), (err) => {
    if (err) {
      // In development or if build is not ready, return standard API status
      res.status(200).json({ status: 'NetOptix API active. Frontend dev server should be run on Port 4321.' });
    }
  });
});

const { printBanner } = require('./banner');

// Start scheduler and server
server.listen(PORT, () => {
  console.log("");
  printBanner();
  console.log("");
  console.log(`\x1b[48;5;46m\x1b[30m\x1b[1m API RUNNING \x1b[0m \x1b[38;5;150mNetOptix Uptime Monitor API is listening on\x1b[0m \x1b[38;5;222mhttp://localhost:${PORT}\x1b[0m`);
  console.log("");
  scheduler.start();
});

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM signal received.');
  scheduler.stop();
  server.close(() => {
    console.log('HTTP server closed.');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT signal received.');
  scheduler.stop();
  server.close(() => {
    console.log('HTTP server closed.');
    process.exit(0);
  });
});
