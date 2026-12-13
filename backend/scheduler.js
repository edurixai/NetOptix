const store = require('./store');
const { executeCheck } = require('./monitor-engine');
const axios = require('axios');
const { triggerNotifications } = require('./notifications');

// Holds active NodeJS.Timeout objects keyed by monitor ID
const activeTimers = new Map();
let pushSweepTimer = null;

// Holds consecutive failure counts keyed by monitor ID
const consecutiveFailures = new Map();

// WebSocket broadcast function (passed from server.js later)
let broadcastUpdate = () => {};

let dailyReportTimer = null;

function checkDailyReport() {
  const config = store.getSettings();
  if (!config.dailyReportEnabled) return;
  
  const reportTime = config.dailyReportTime || '08:00';
  const [targetHour, targetMin] = reportTime.split(':').map(Number);
  
  const now = new Date();
  const currentHour = now.getHours();
  const currentMin = now.getMinutes();
  
  if (currentHour === targetHour && currentMin === targetMin) {
    const todayStr = now.toISOString().split('T')[0]; // YYYY-MM-DD
    
    // Check if we already sent the report today to avoid double sending
    if (config.lastDailyReportDate !== todayStr) {
      console.log(`[DAILY REPORT] Triggering scheduled daily report at ${reportTime} for date: ${todayStr}`);
      
      // Update store settings to store the sent date
      store.updateSettings({ lastDailyReportDate: todayStr });
      
      // Send report
      const { sendDailyReportNotification } = require('./notifications');
      sendDailyReportNotification(config).catch(err => {
        console.error('[DAILY REPORT] Failed to send daily report:', err);
      });
    }
  }
}

function setBroadcastCallback(cb) {
  broadcastUpdate = cb;
}

/**
 * Checks if a monitor is currently in a scheduled maintenance window
 */
function isUnderMaintenance(monitorId) {
  return store.isUnderMaintenance(monitorId);
}

/**
 * Triggers all active webhooks for a state transition event
 */
async function triggerWebhooks(monitor, eventType, message) {
  const webhooks = store.getWebhooks().filter(w => w.active);
  if (webhooks.length === 0) return;

  const payload = {
    event: eventType, // 'down' or 'up'
    monitorId: monitor.id,
    monitorName: monitor.name,
    monitorType: monitor.type,
    timestamp: new Date().toISOString(),
    message,
    lastLatency: monitor.lastLatency
  };

  console.log(`\x1b[48;5;208m\x1b[30m\x1b[1m WEBHOOKS \x1b[0m Triggering \x1b[38;5;222m${webhooks.length}\x1b[0m active webhooks for event: \x1b[1m[${eventType.toUpperCase()}]\x1b[0m ${monitor.name}`);

  for (const webhook of webhooks) {
    try {
      axios.post(webhook.url, payload, { timeout: 5000 })
        .then(() => {
          console.log(`\x1b[32m[Webhook Success]\x1b[0m Sent to: \x1b[1m${webhook.name}\x1b[0m`);
        })
        .catch(err => {
          console.error(`Failed to send webhook to: ${webhook.name} (${webhook.url}) - Error: ${err.message}`);
        });
    } catch (err) {
      console.error(`Failed to invoke webhook execution: ${err.message}`);
    }
  }
}

/**
 * Execute a single monitor check and reschedule next
 */
async function runCheck(monitorId) {
  const monitor = store.getMonitor(monitorId);
  if (!monitor || !monitor.active) {
    activeTimers.delete(monitorId);
    return;
  }

  // Push monitors do not poll actively
  if (monitor.type === 'push') {
    return;
  }

  // Get current status before running check to detect transitions
  const previousStatus = monitor.status;
  const inMaintenance = isUnderMaintenance(monitorId);

  try {
    const result = await executeCheck(monitor);
    
    let finalStatus = result.status;
    let finalMessage = result.message;

    // Compile telemetry metrics
    const metrics = {};
    if (result.sslInfo) metrics.sslInfo = result.sslInfo;
    if (result.pingStats) metrics.pingStats = result.pingStats;
    if (result.modbusVal !== undefined) metrics.modbusVal = result.modbusVal;

    if (inMaintenance) {
      finalStatus = 'maintenance';
      finalMessage = `[Maintenance] ${result.message}`;
      consecutiveFailures.delete(monitorId);
    } else if (result.status === 'down') {
      const retriesConfig = monitor.config && monitor.config.maxRetries !== undefined
        ? parseInt(monitor.config.maxRetries, 10)
        : 0;

      const currentFailures = (consecutiveFailures.get(monitorId) || 0) + 1;
      consecutiveFailures.set(monitorId, currentFailures);

      if (currentFailures < retriesConfig + 1) {
        // Keep previous status (usually 'up') so we don't trigger alerts yet
        finalStatus = previousStatus === 'unknown' ? 'up' : previousStatus;
        finalMessage = `[Retry ${currentFailures}/${retriesConfig + 1}] ${result.message}`;
      }
    } else {
      consecutiveFailures.delete(monitorId);
    }

    // Add check to history in store
    store.addHistory(monitorId, finalStatus, result.latency, finalMessage, metrics);
    
    // Detect State Transition (Ignore transitions during retries or maintenance)
    const statusChanged = previousStatus !== 'unknown' && previousStatus !== finalStatus;
    if (statusChanged && !inMaintenance) {
      const isActuallyDown = finalStatus === 'down';
      const cameBackUp = finalStatus === 'up' && previousStatus === 'down';

      if (isActuallyDown || cameBackUp) {
        const transitionType = finalStatus; // 'up' or 'down'
        const incidentMsg = finalStatus === 'down' 
          ? `Monitor went DOWN. Error: ${finalMessage}`
          : `Monitor came back UP. Message: ${finalMessage}`;
        
        console.log(`\x1b[48;5;201m\x1b[30m\x1b[1m STATUS CHANGE \x1b[0m \x1b[1m${monitor.name}\x1b[0m transitioned to \x1b[38;5;${transitionType === 'up' ? '46' : '196'}m${transitionType.toUpperCase()}\x1b[0m`);
        
        // Log Incident
        store.addIncident(monitorId, transitionType, incidentMsg);
        
        // Fire Webhooks and Notifications
        triggerWebhooks(monitor, transitionType, incidentMsg);
        triggerNotifications(monitor, transitionType, incidentMsg);
      }
    }

    // Broadcast update via WebSocket for real-time frontend charts
    broadcastUpdate({
      type: 'monitor_update',
      monitorId: monitor.id,
      monitor: store.getMonitor(monitorId),
      lastLog: {
        timestamp: monitor.lastChecked,
        status: finalStatus,
        latency: result.latency,
        message: finalMessage,
        ...metrics
      }
    });

  } catch (err) {
    console.error(`Error executing check for monitor ${monitor.name}:`, err);
    store.addHistory(monitorId, 'down', 0, `Execution Error: ${err.message}`);
  }

  // Reschedule next check
  scheduleCheck(monitorId);
}

/**
 * Schedule next check for a monitor
 */
function scheduleCheck(monitorId) {
  if (activeTimers.has(monitorId)) {
    clearTimeout(activeTimers.get(monitorId));
  }

  const monitor = store.getMonitor(monitorId);
  if (!monitor || !monitor.active) return;

  if (monitor.type === 'push') return;

  const intervalMs = (monitor.interval || 60) * 1000;
  
  const timer = setTimeout(() => {
    runCheck(monitorId);
  }, intervalMs);

  activeTimers.set(monitorId, timer);
}

/**
 * Periodically sweep active Push monitors to verify timeout limits
 */
function sweepPushMonitors() {
  const monitors = store.getMonitors();
  const now = Date.now();

  monitors.forEach(m => {
    if (m.type === 'push' && m.active) {
      const previousStatus = m.status;
      const intervalMs = (m.interval || 60) * 1000;
      
      const lastTime = m.lastChecked ? new Date(m.lastChecked).getTime() : 0;
      
      const inMaintenance = isUnderMaintenance(m.id);
      if (inMaintenance) {
        if (m.status !== 'maintenance') {
          const maintenanceMsg = 'Push monitor under maintenance';
          store.addHistory(m.id, 'maintenance', 0, maintenanceMsg);
          broadcastUpdate({
            type: 'monitor_update',
            monitorId: m.id,
            monitor: store.getMonitor(m.id),
            lastLog: {
              timestamp: new Date().toISOString(),
              status: 'maintenance',
              latency: 0,
              message: maintenanceMsg
            }
          });
        }
      } else if (now - lastTime > intervalMs) {
        if (m.status !== 'down') {
          const timeoutMsg = 'Push Timeout - No report received within configured interval';
          console.log(`[PUSH TIMEOUT] ${m.name} went DOWN`);
          
          store.addHistory(m.id, 'down', 0, timeoutMsg);
          store.addIncident(m.id, 'down', timeoutMsg);
          triggerWebhooks(m, 'down', timeoutMsg);
          triggerNotifications(m, 'down', timeoutMsg);

          broadcastUpdate({
            type: 'monitor_update',
            monitorId: m.id,
            monitor: store.getMonitor(m.id),
            lastLog: {
              timestamp: new Date().toISOString(),
              status: 'down',
              latency: 0,
              message: timeoutMsg
            }
          });
        }
      }
    }
  });
}

/**
 * Public methods
 */
module.exports = {
  setBroadcastCallback,

  start() {
    console.log('\x1b[48;5;135m\x1b[30m\x1b[1m SCHEDULER \x1b[0m Starting Monitor Scheduler...');
    const monitors = store.getMonitors();
    
    // Start active polling monitors
    for (const monitor of monitors) {
      if (monitor.active) {
        runCheck(monitor.id);
      }
    }

    // Start push monitor watchdog sweep every 10 seconds
    if (!pushSweepTimer) {
      pushSweepTimer = setInterval(sweepPushMonitors, 10000);
    }

    // Start daily reporting scheduler check every minute
    if (!dailyReportTimer) {
      dailyReportTimer = setInterval(checkDailyReport, 60000);
      // Run immediately on start just in case it's exactly the minute
      checkDailyReport();
    }
  },

  stop() {
    console.log('\x1b[48;5;135m\x1b[30m\x1b[1m SCHEDULER \x1b[0m Stopping all monitor Schedulers...');
    for (const timer of activeTimers.values()) {
      clearTimeout(timer);
    }
    activeTimers.clear();

    if (pushSweepTimer) {
      clearInterval(pushSweepTimer);
      pushSweepTimer = null;
    }

    if (dailyReportTimer) {
      clearInterval(dailyReportTimer);
      dailyReportTimer = null;
    }
  },

  registerMonitor(monitor) {
    if (monitor.active) {
      if (monitor.type !== 'push') {
        scheduleCheck(monitor.id);
        runCheck(monitor.id);
      } else {
        // Initial setup for push monitor: start as unknown
        store.updateMonitor(monitor.id, { status: 'unknown' });
      }
    }
  },

  updateMonitor(monitor) {
    this.unregisterMonitor(monitor.id);
    if (monitor.active) {
      if (monitor.type !== 'push') {
        scheduleCheck(monitor.id);
        runCheck(monitor.id);
      }
    }
  },

  unregisterMonitor(monitorId) {
    if (activeTimers.has(monitorId)) {
      clearTimeout(activeTimers.get(monitorId));
      activeTimers.delete(monitorId);
    }
  },

  // Remote push trigger callback
  handlePushPing(monitorId, latency = 0, message = 'Pushed from remote source') {
    const monitor = store.getMonitor(monitorId);
    if (!monitor || !monitor.active || monitor.type !== 'push') return null;

    const previousStatus = monitor.status;
    const inMaintenance = isUnderMaintenance(monitorId);
    const finalStatus = inMaintenance ? 'maintenance' : 'up';
    
    // Record successful check
    store.addHistory(monitorId, finalStatus, latency, message);

    // Transition UP
    if (!inMaintenance && (previousStatus === 'down' || previousStatus === 'unknown')) {
      const upMsg = `Push restored - Device reported UP. Message: ${message}`;
      console.log(`[PUSH RESTORED] ${monitor.name} is UP`);
      store.addIncident(monitorId, 'up', upMsg);
      triggerWebhooks(monitor, 'up', upMsg);
      triggerNotifications(monitor, 'up', upMsg);
    }

    const updated = store.getMonitor(monitorId);

    // Broadcast to UI
    broadcastUpdate({
      type: 'monitor_update',
      monitorId: monitorId,
      monitor: updated,
      lastLog: {
        timestamp: updated.lastChecked,
        status: finalStatus,
        latency,
        message
      }
    });

    return updated;
  }
};
