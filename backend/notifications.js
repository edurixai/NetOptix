const nodemailer = require('nodemailer');
const axios = require('axios');
const store = require('./store');

// Formal email template generator
function generateEmailTemplate(monitorName, status, timestamp, message, targetAddress) {
  return `
Dear Administrator,

This is an automated system notification from NetOptix Enterprise Monitor.

An operational status transition has been detected for the following infrastructure target:

Monitor Name: ${monitorName}
Target Address: ${targetAddress || 'N/A'}
Current Status: ${status.toUpperCase()}
Time of Event: ${timestamp}
Event Details: ${message}

Please inspect the NetOptix admin dashboard for telemetry trends and metric histories.

Sincerely,
NetOptix Enterprise Monitor
`;
}

// Formal short message template for Telegram / WhatsApp
function generateShortMessage(monitorName, status, timestamp, message, targetAddress) {
  return `[NetOptix Alert] Status Transition Detected

Monitor Name: ${monitorName}
Target Address: ${targetAddress || 'N/A'}
Current Status: ${status.toUpperCase()}
Event Time: ${timestamp}
Event Details: ${message}

This is an automated notification. Please check the NetOptix Dashboard.`;
}

// Send Email helper
async function sendEmail(config, subject, text) {
  if (!config.emailEnabled || !config.emailHost || !config.emailUser || !config.emailPass || !config.emailTo) {
    return { success: false, message: 'Email configuration is incomplete.' };
  }

  const transporter = nodemailer.createTransport({
    host: config.emailHost,
    port: parseInt(config.emailPort, 10) || 587,
    secure: parseInt(config.emailPort, 10) === 465,
    auth: {
      user: config.emailUser,
      pass: config.emailPass
    }
  });

  const mailOptions = {
    from: `"NetOptix Alert System" <${config.emailUser}>`,
    to: config.emailTo,
    subject: subject,
    text: text
  };

  try {
    await transporter.sendMail(mailOptions);
    return { success: true };
  } catch (err) {
    console.error('Error sending email:', err);
    return { success: false, message: err.message };
  }
}

// Send Telegram helper
async function sendTelegram(config, text) {
  if (!config.telegramEnabled || !config.telegramToken || !config.telegramChatId) {
    return { success: false, message: 'Telegram configuration is incomplete.' };
  }

  const url = `https://api.telegram.org/bot${config.telegramToken}/sendMessage`;
  try {
    await axios.post(url, {
      chat_id: config.telegramChatId,
      text: text
    }, { timeout: 8000 });
    return { success: true };
  } catch (err) {
    console.error('Error sending Telegram message:', err.response?.data || err.message);
    return { success: false, message: err.response?.data?.description || err.message };
  }
}

// Send WhatsApp helper (Twilio)
async function sendWhatsApp(config, text) {
  if (!config.whatsappEnabled || !config.whatsappSid || !config.whatsappToken || !config.whatsappFrom || !config.whatsappTo) {
    return { success: false, message: 'WhatsApp configuration is incomplete.' };
  }

  const sid = config.whatsappSid;
  const token = config.whatsappToken;
  const fromNum = config.whatsappFrom.startsWith('whatsapp:') ? config.whatsappFrom : `whatsapp:${config.whatsappFrom}`;
  const toNum = config.whatsappTo.startsWith('whatsapp:') ? config.whatsappTo : `whatsapp:${config.whatsappTo}`;

  const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`;
  
  // Twilio uses URL-encoded form data
  const params = new URLSearchParams();
  params.append('To', toNum);
  params.append('From', fromNum);
  params.append('Body', text);

  const authHeader = 'Basic ' + Buffer.from(sid + ':' + token).toString('base64');

  try {
    await axios.post(url, params, {
      headers: {
        'Authorization': authHeader,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      timeout: 8000
    });
    return { success: true };
  } catch (err) {
    console.error('Error sending WhatsApp message:', err.response?.data || err.message);
    const errorMsg = err.response?.data?.message || err.message;
    return { success: false, message: errorMsg };
  }
}

// Main notify trigger called from scheduler.js on status changes
async function triggerNotifications(monitor, eventType, message) {
  const config = store.getSettings();
  const timestamp = new Date().toLocaleString();
  
  // Helper to extract target address
  const getTargetAddress = (m) => {
    const cfg = m.config || {};
    if (m.type === 'http' || m.type === 'https') return cfg.url || '';
    if (m.type === 'mqtt') return cfg.brokerUrl || '';
    return cfg.host ? `${cfg.host}${cfg.port ? ':' + cfg.port : ''}` : '';
  };

  const targetAddress = getTargetAddress(monitor);
  const subject = `[NetOptix System Notification] Monitor ${monitor.name} transitioned to ${eventType.toUpperCase()}`;
  const emailText = generateEmailTemplate(monitor.name, eventType, timestamp, message, targetAddress);
  const shortText = generateShortMessage(monitor.name, eventType, timestamp, message, targetAddress);

  const notifications = [];

  if (config.emailEnabled) {
    notifications.push(sendEmail(config, subject, emailText).then(res => {
      if (res.success) console.log(`Gmail notification sent for ${monitor.name}`);
      else console.error(`Gmail notification failed for ${monitor.name}: ${res.message}`);
    }));
  }

  if (config.telegramEnabled) {
    notifications.push(sendTelegram(config, shortText).then(res => {
      if (res.success) console.log(`Telegram notification sent for ${monitor.name}`);
      else console.error(`Telegram notification failed for ${monitor.name}: ${res.message}`);
    }));
  }

  if (config.whatsappEnabled) {
    notifications.push(sendWhatsApp(config, shortText).then(res => {
      if (res.success) console.log(`WhatsApp notification sent for ${monitor.name}`);
      else console.error(`WhatsApp notification failed for ${monitor.name}: ${res.message}`);
    }));
  }

  await Promise.allSettled(notifications);
}

// Generate the summary report data for a specific time range (in hours)
function generateDailyReport(rangeHours = 24) {
  const monitors = store.getMonitors();
  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - rangeHours * 60 * 60 * 1000);
  
  let totalMonitors = monitors.length;
  let activeMonitors = 0;
  let overallTotalChecks = 0;
  let overallUpChecks = 0;
  let overallLatencySum = 0;
  let overallLatencyCount = 0;
  
  const monitorSummaries = [];
  
  monitors.forEach(m => {
    if (!m.active) return;
    activeMonitors++;
    
    const history = store.getHistory(m.id);
    const recentLogs = history.filter(h => new Date(h.timestamp) >= oneDayAgo);
    
    let totalChecks = 0;
    let upChecks = 0;
    let latencySum = 0;
    let latencyCount = 0;
    
    recentLogs.forEach(h => {
      if (h.status !== 'paused' && h.status !== 'maintenance') {
        totalChecks++;
        if (h.status === 'up') {
          upChecks++;
          if (h.latency !== null && h.latency !== undefined && h.latency > 0) {
            latencySum += h.latency;
            latencyCount++;
          }
        }
      }
    });
    
    const uptimePct = totalChecks > 0 ? parseFloat(((upChecks / totalChecks) * 100).toFixed(2)) : 100.00;
    const avgLatency = latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0;
    
    monitorSummaries.push({
      name: m.name,
      type: m.type,
      status: m.status,
      uptimePct,
      avgLatency,
      totalChecks,
      upChecks,
      history: recentLogs
    });
    
    overallTotalChecks += totalChecks;
    overallUpChecks += upChecks;
    overallLatencySum += latencySum;
    overallLatencyCount += latencyCount;
  });
  
  const systemUptime = overallTotalChecks > 0 ? parseFloat(((overallUpChecks / overallTotalChecks) * 100).toFixed(2)) : 100.00;
  const systemAvgLatency = overallLatencyCount > 0 ? Math.round(overallLatencySum / overallLatencyCount) : 0;
  
  // Incidents in last 24 hours
  const recentIncidents = store.getIncidents().filter(inc => new Date(inc.timestamp) >= oneDayAgo);
  
  return {
    timestamp: now.toLocaleString(),
    totalMonitors,
    activeMonitors,
    systemUptime,
    systemAvgLatency,
    incidentCount: recentIncidents.length,
    incidents: recentIncidents,
    monitors: monitorSummaries
  };
}

// Format daily report for Email (Nodemailer)
function formatEmailReport(data) {
  let text = `================================================
NetOptix Daily Infrastructure Status Report
================================================
Generated At: ${data.timestamp}

SYSTEM SUMMARY (Last 24 Hours)
------------------------------------------------
Total Monitored Devices: ${data.totalMonitors}
Active Monitors:         ${data.activeMonitors}
Overall Uptime Ratio:    ${data.systemUptime}%
Overall Average Latency:  ${data.systemAvgLatency} ms
Incidents Logged:        ${data.incidentCount}

DEVICE BREAKDOWN
------------------------------------------------
`;

  data.monitors.forEach(m => {
    text += `• ${m.name} (${m.type.toUpperCase()})
  Current Status: ${m.status.toUpperCase()}
  24h Uptime:     ${m.uptimePct}%
  24h Avg Lat:    ${m.avgLatency} ms
  Checks Run:     ${m.totalChecks} (${m.upChecks} successful)
\n`;
  });

  if (data.incidentCount > 0) {
    text += `RECENT INCIDENTS (Last 24 Hours)
------------------------------------------------
`;
    data.incidents.forEach(inc => {
      text += `[${new Date(inc.timestamp).toLocaleTimeString()}] ${inc.monitorName} -> ${inc.type.toUpperCase()}
  Details: ${inc.message}
\n`;
    });
  } else {
    text += `------------------------------------------------
No incidents occurred in the last 24 hours.
`;
  }

  text += `================================================
Please check your NetOptix Dashboard for full historical telemetry.
`;

  return text;
}

// Format daily report for short messages (Telegram / WhatsApp)
function formatShortReport(data) {
  let text = `[NetOptix Daily Report] ${data.timestamp.split(',')[0]}
Uptime: ${data.systemUptime}% | Avg Lat: ${data.systemAvgLatency}ms
Monitors: ${data.activeMonitors}/${data.totalMonitors} active
Incidents (24h): ${data.incidentCount}

Breakdown:`;
  
  data.monitors.slice(0, 5).forEach(m => {
    text += `\n• ${m.name}: ${m.uptimePct}% (${m.avgLatency}ms)`;
  });
  
  if (data.monitors.length > 5) {
    text += `\n...and ${data.monitors.length - 5} more devices`;
  }
  
  return text;
}

// Send daily status report via enabled channels
async function sendDailyReportNotification(config) {
  const reportData = generateDailyReport();
  const subject = `[NetOptix] Daily Infrastructure Status Report - ${reportData.timestamp.split(',')[0]}`;
  const emailText = formatEmailReport(reportData);
  const shortText = formatShortReport(reportData);
  
  const dispatches = [];
  
  if (config.emailEnabled) {
    dispatches.push(sendEmail(config, subject, emailText).then(res => {
      if (res.success) console.log('Daily report email dispatched successfully');
      else console.error('Daily report email dispatch failed:', res.message);
    }));
  }
  
  if (config.telegramEnabled) {
    dispatches.push(sendTelegram(config, shortText).then(res => {
      if (res.success) console.log('Daily report Telegram message dispatched successfully');
      else console.error('Daily report Telegram message dispatch failed:', res.message);
    }));
  }
  
  if (config.whatsappEnabled) {
    dispatches.push(sendWhatsApp(config, shortText).then(res => {
      if (res.success) console.log('Daily report WhatsApp message dispatched successfully');
      else console.error('Daily report WhatsApp message dispatch failed:', res.message);
    }));
  }
  
  await Promise.allSettled(dispatches);
}

module.exports = {
  triggerNotifications,
  sendEmail,
  sendTelegram,
  sendWhatsApp,
  sendDailyReportNotification,
  generateDailyReport,
  formatEmailReport
};

