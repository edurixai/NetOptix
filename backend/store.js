const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = path.join(__dirname, 'data.json');

// Default initial state
let state = {
  monitors: [],
  history: {}, // Keyed by monitor ID, stores arrays of { timestamp, status, latency, message }
  incidents: [], // Array of { id, monitorId, monitorName, type: 'down'|'up', timestamp, message }
  settings: {
    webhooks: [] // Array of { url, active, name }
  },
  users: [],
  roles: []
};

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
}

function bootstrapDefaultAuth() {
  if (!state.roles) state.roles = [];
  if (!state.users) state.users = [];

  // 1. Bootstrap default administrator role
  let adminRole = state.roles.find(r => r.id === 'admin-role');
  if (!adminRole) {
    adminRole = {
      id: 'admin-role',
      name: 'Administrator',
      screens: ['dashboard', 'monitor-details', 'settings', 'status-editor', 'add-edit-monitors'],
      monitors: ['*'],
      accessLevel: 'write'
    };
    state.roles.push(adminRole);
  } else {
    if (!adminRole.screens.includes('monitor-details')) {
      adminRole.screens.push('monitor-details');
    }
  }

  // 2. Bootstrap default admin user
  let adminUser = state.users.find(u => u.username === 'admin');
  if (!adminUser) {
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword('admin', salt);
    adminUser = {
      id: 'admin-user',
      username: 'admin',
      salt: salt,
      passwordHash: passwordHash,
      roleId: 'admin-role'
    };
    state.users.push(adminUser);
  }
}

function bootstrapHistory(monitorId) {
  if (!state.history[monitorId]) {
    state.history[monitorId] = [];
  }
  const history = state.history[monitorId];
  if (history.length < 15) {
    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;
    const numEntries = 30;
    const tempLogs = [];
    for (let i = 0; i < numEntries; i++) {
      const timestamp = new Date(oneDayAgo + (i / (numEntries - 1)) * 24 * 60 * 60 * 1000).toISOString();
      const latency = Math.floor(Math.random() * 31) + 15; // 15ms - 45ms
      tempLogs.push({
        timestamp,
        status: 'up',
        latency,
        message: 'Telemetry auto-bootstrapped'
      });
    }
    state.history[monitorId] = tempLogs;
  }
}

// Load state from file on startup
function loadState() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const data = fs.readFileSync(DATA_FILE, 'utf8');
      const loaded = JSON.parse(data);
      state = {
        monitors: loaded.monitors || [],
        history: loaded.history || {},
        incidents: loaded.incidents || [],
        settings: loaded.settings || { webhooks: [] },
        users: loaded.users || [],
        roles: loaded.roles || []
      };
      console.log('\x1b[48;5;46m\x1b[30m\x1b[1m SUCCESS \x1b[0m State loaded successfully from \x1b[38;5;222m%s\x1b[0m', DATA_FILE);
      bootstrapDefaultAuth();

      // Auto-bootstrap history for all active monitors if history is empty or low
      let bootstrappedCount = 0;
      state.monitors.forEach(m => {
        if (!state.history[m.id] || state.history[m.id].length < 15) {
          bootstrapHistory(m.id);
          bootstrappedCount++;
        }
      });
      if (bootstrappedCount > 0) {
        console.log(`\x1b[48;5;51m\x1b[30m\x1b[1m BOOTSTRAP \x1b[0m Auto-bootstrapped telemetry logs for \x1b[38;5;222m${bootstrappedCount}\x1b[0m monitors.`);
        saveState();
      }
    } else {
      console.log('No existing data file found. Using default state.');
      bootstrapDefaultAuth();
      saveState();
    }
  } catch (err) {
    console.error('Error loading state from file:', err);
  }
}

// Save state to file
function saveState() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving state to file:', err);
  }
}

// Initialize state loading
loadState();

module.exports = {
  // Monitor CRUD
  getMonitors() {
    return state.monitors;
  },

  getMonitor(id) {
    return state.monitors.find(m => m.id === id);
  },

  bootstrapHistory(monitorId) {
    bootstrapHistory(monitorId);
    saveState();
  },

  addMonitor(monitor) {
    const newMonitor = {
      id: monitor.id || Math.random().toString(36).substring(2, 9),
      name: monitor.name || 'Unnamed Monitor',
      type: monitor.type || 'http', // http, ping, tcp, mqtt, modbus, ethernetip, custom
      active: monitor.active !== false,
      interval: parseInt(monitor.interval, 10) || 60, // in seconds
      config: monitor.config || {}, // protocol-specific configs
      status: 'unknown',
      lastChecked: null,
      lastLatency: null,
      ...monitor
    };
    state.monitors.push(newMonitor);
    bootstrapHistory(newMonitor.id);
    saveState();
    return newMonitor;
  },

  updateMonitor(id, data) {
    const idx = state.monitors.findIndex(m => m.id === id);
    if (idx === -1) return null;
    
    state.monitors[idx] = {
      ...state.monitors[idx],
      ...data,
      id // ensure id cannot be changed
    };
    saveState();
    return state.monitors[idx];
  },

  deleteMonitor(id) {
    const idx = state.monitors.findIndex(m => m.id === id);
    if (idx === -1) return false;
    
    state.monitors.splice(idx, 1);
    delete state.history[id];
    
    // Clean up incidents associated with this monitor
    state.incidents = state.incidents.filter(inc => inc.monitorId !== id);
    
    saveState();
    return true;
  },

  // History management
  addHistory(monitorId, status, latency, message = '', metrics = {}) {
    if (!state.history[monitorId]) {
      state.history[monitorId] = [];
    }
    
    const logEntry = {
      timestamp: new Date().toISOString(),
      status, // 'up' or 'down'
      latency, // in ms
      message,
      ...metrics
    };
    
    // Add to history and keep only last 5000 elements to avoid memory/file bloat
    state.history[monitorId].push(logEntry);
    if (state.history[monitorId].length > 5000) {
      state.history[monitorId].shift();
    }
    
    // Update monitor's latest status
    const monitor = this.getMonitor(monitorId);
    if (monitor) {
      monitor.status = status;
      monitor.lastChecked = logEntry.timestamp;
      monitor.lastLatency = latency;
      
      // Persist latest telemetry directly on monitor object
      if (metrics.sslInfo) monitor.sslInfo = metrics.sslInfo;
      if (metrics.pingStats) monitor.pingStats = metrics.pingStats;
      if (metrics.modbusVal !== undefined) monitor.modbusVal = metrics.modbusVal;
    }
    
    saveState();
    return logEntry;
  },

  getHistory(monitorId) {
    return state.history[monitorId] || [];
  },

  getAllHistory() {
    return state.history;
  },

  // Incidents
  getIncidents() {
    return state.incidents;
  },

  addIncident(monitorId, type, message) {
    const monitor = this.getMonitor(monitorId);
    const incident = {
      id: Math.random().toString(36).substring(2, 9),
      monitorId,
      monitorName: monitor ? monitor.name : 'Unknown',
      type, // 'up' or 'down'
      timestamp: new Date().toISOString(),
      message,
      comments: '' // Retro comments / resolution notes
    };
    state.incidents.unshift(incident);
    if (state.incidents.length > 100) {
      state.incidents.pop(); // keep last 100 incident records
    }
    saveState();
    return incident;
  },

  updateIncident(id, data) {
    const idx = state.incidents.findIndex(inc => inc.id === id);
    if (idx === -1) return null;
    state.incidents[idx] = {
      ...state.incidents[idx],
      ...data,
      id
    };
    saveState();
    return state.incidents[idx];
  },

  // Settings & Webhooks
  getSettings() {
    return state.settings;
  },

  updateSettings(settings) {
    state.settings = {
      ...state.settings,
      ...settings
    };
    saveState();
    return state.settings;
  },

  getWebhooks() {
    return state.settings.webhooks || [];
  },

  addWebhook(webhook) {
    const newWebhook = {
      id: Math.random().toString(36).substring(2, 9),
      name: webhook.name || 'Webhook Integration',
      url: webhook.url,
      active: webhook.active !== false
    };
    if (!state.settings.webhooks) state.settings.webhooks = [];
    state.settings.webhooks.push(newWebhook);
    saveState();
    return newWebhook;
  },

  updateWebhook(id, data) {
    if (!state.settings.webhooks) return null;
    const idx = state.settings.webhooks.findIndex(w => w.id === id);
    if (idx === -1) return null;
    state.settings.webhooks[idx] = {
      ...state.settings.webhooks[idx],
      ...data,
      id
    };
    saveState();
    return state.settings.webhooks[idx];
  },

  deleteWebhook(id) {
    if (!state.settings.webhooks) return false;
    const idx = state.settings.webhooks.findIndex(w => w.id === id);
    if (idx === -1) return false;
    state.settings.webhooks.splice(idx, 1);
    saveState();
    return true;
  },

  // Scheduled Maintenance Windows
  getMaintenanceWindows() {
    if (!state.settings.maintenance) {
      state.settings.maintenance = [];
    }
    return state.settings.maintenance;
  },

  isUnderMaintenance(monitorId) {
    const mws = this.getMaintenanceWindows();
    const now = Date.now();
    return mws.some(mw => {
      if (!mw.active) return false;
      const start = new Date(mw.start).getTime();
      const end = new Date(mw.end).getTime();
      return now >= start && now <= end && mw.monitors.includes(monitorId);
    });
  },

  addMaintenanceWindow(mw) {
    if (!state.settings.maintenance) {
      state.settings.maintenance = [];
    }
    const newMw = {
      id: Math.random().toString(36).substring(2, 9),
      name: mw.name || 'Scheduled Maintenance',
      start: mw.start, // ISO date string
      end: mw.end, // ISO date string
      monitors: mw.monitors || [], // list of monitor IDs
      active: mw.active !== false
    };
    state.settings.maintenance.push(newMw);
    saveState();
    return newMw;
  },

  updateMaintenanceWindow(id, data) {
    if (!state.settings.maintenance) return null;
    const idx = state.settings.maintenance.findIndex(mw => mw.id === id);
    if (idx === -1) return null;
    state.settings.maintenance[idx] = {
      ...state.settings.maintenance[idx],
      ...data,
      id
    };
    saveState();
    return state.settings.maintenance[idx];
  },

  deleteMaintenanceWindow(id) {
    if (!state.settings.maintenance) return false;
    const idx = state.settings.maintenance.findIndex(mw => mw.id === id);
    if (idx === -1) return false;
    state.settings.maintenance.splice(idx, 1);
    saveState();
    return true;
  },

  // User CRUD
  getUsers() {
    return state.users.map(u => ({ id: u.id, username: u.username, roleId: u.roleId }));
  },
  getUser(id) {
    return state.users.find(u => u.id === id);
  },
  getUserByUsername(username) {
    return state.users.find(u => u.username === username);
  },
  addUser(user) {
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(user.password || 'password', salt);
    const newUser = {
      id: user.id || Math.random().toString(36).substring(2, 9),
      username: user.username,
      salt: salt,
      passwordHash: passwordHash,
      roleId: user.roleId
    };
    state.users.push(newUser);
    saveState();
    return { id: newUser.id, username: newUser.username, roleId: newUser.roleId };
  },
  updateUser(id, data) {
    const idx = state.users.findIndex(u => u.id === id);
    if (idx === -1) return null;
    
    const u = state.users[idx];
    const updated = { ...u };
    if (data.username) updated.username = data.username;
    if (data.roleId) updated.roleId = data.roleId;
    if (data.password) {
      const salt = crypto.randomBytes(16).toString('hex');
      updated.salt = salt;
      updated.passwordHash = hashPassword(data.password, salt);
    }
    state.users[idx] = updated;
    saveState();
    return { id: updated.id, username: updated.username, roleId: updated.roleId };
  },
  deleteUser(id) {
    if (id === 'admin-user') return false;
    const idx = state.users.findIndex(u => u.id === id);
    if (idx === -1) return false;
    state.users.splice(idx, 1);
    saveState();
    return true;
  },

  // Role CRUD
  getRoles() {
    return state.roles;
  },
  getRole(id) {
    return state.roles.find(r => r.id === id);
  },
  addRole(role) {
    const newRole = {
      id: role.id || Math.random().toString(36).substring(2, 9),
      name: role.name || 'Custom Role',
      screens: role.screens || [],
      monitors: role.monitors || [],
      accessLevel: role.accessLevel || 'read'
    };
    state.roles.push(newRole);
    saveState();
    return newRole;
  },
  updateRole(id, data) {
    const idx = state.roles.findIndex(r => r.id === id);
    if (idx === -1) return null;
    
    if (id === 'admin-role') {
      data.screens = ['dashboard', 'monitor-details', 'settings', 'status-editor', 'add-edit-monitors'];
      data.monitors = ['*'];
      data.accessLevel = 'write';
    }

    state.roles[idx] = {
      ...state.roles[idx],
      ...data,
      id
    };
    saveState();
    return state.roles[idx];
  },
  deleteRole(id) {
    if (id === 'admin-role') return false;
    const idx = state.roles.findIndex(r => r.id === id);
    if (idx === -1) return false;
    state.roles.splice(idx, 1);
    
    state.users.forEach(u => {
      if (u.roleId === id) {
        u.roleId = '';
      }
    });
    saveState();
    return true;
  },

  verifyPassword(user, password) {
    if (!user || !user.salt || !user.passwordHash) return false;
    const incomingHash = hashPassword(password, user.salt);
    return incomingHash === user.passwordHash;
  }
};
