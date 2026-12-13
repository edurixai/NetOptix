import React, { useState, useEffect } from 'react';
import { Webhook, Plus, Trash2, Send, Cpu, RefreshCw, Code, Download, Upload, Loader, Calendar, Paintbrush, FileSpreadsheet, ArrowUp, ArrowDown, Users, Shield, Lock, Edit, Search, ShieldAlert, Globe } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ExcelJS from 'exceljs';
import InternetDiagnosticsPanel from './InternetDiagnosticsPanel';

function SettingsView({ plugins, webhooks, monitors, onReloadPlugins, onRefreshWebhooks, onRestoreSuccess }) {
  const { authFetch, hasWriteAccess } = useAuth();
  const [webhookName, setWebhookName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [testingWebhookId, setTestingWebhookId] = useState(null);
  const [reloadingPlugins, setReloadingPlugins] = useState(false);
  
  // Backup / Restore States
  const [restoring, setRestoring] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [testingWhatsapp, setTestingWhatsapp] = useState(false);
  const [testingDailyReport, setTestingDailyReport] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [reportRange, setReportRange] = useState('24h');

  // Tab and User/Role states
  const [activeTab, setActiveTab] = useState('general'); // 'general' or 'users-roles'
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);

  // Conflict resolution states
  const [importConflicts, setImportConflicts] = useState([]);
  const [nonConflictingMonitors, setNonConflictingMonitors] = useState([]);
  const [conflictOnSuccess, setConflictOnSuccess] = useState(null);

  const handleResolveConflicts = async (resolvedConflicts) => {
    const monitorsToImport = [...nonConflictingMonitors];
    
    for (const c of resolvedConflicts) {
      if (c.resolution === 'skip') {
        // Skip
      } else if (c.resolution === 'replace') {
        try {
          const res = await authFetch(`/api/monitors/${c.existingMonitor.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...c.existingMonitor,
              type: c.newMonitor.type,
              interval: c.newMonitor.interval,
              config: c.newMonitor.config
            })
          });
          if (!res.ok) {
            const data = await res.json();
            throw new Error(data.error || 'Failed to update monitor config');
          }
        } catch (err) {
          console.error("Failed to replace monitor:", err);
          alert(`Failed to overwrite/replace existing monitor "${c.name}": ${err.message}`);
        }
      } else if (c.resolution === 'rename-existing') {
        try {
          const res = await authFetch(`/api/monitors/${c.existingMonitor.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...c.existingMonitor,
              name: c.existingNewName
            })
          });
          if (!res.ok) {
            const data = await res.json();
            throw new Error(data.error || 'Failed to rename existing monitor');
          }
          monitorsToImport.push(c.newMonitor);
        } catch (err) {
          console.error("Failed to rename existing monitor:", err);
          alert(`Failed to rename existing monitor "${c.name}" to "${c.existingNewName}": ${err.message}`);
        }
      } else if (c.resolution === 'rename-new') {
        monitorsToImport.push({
          ...c.newMonitor,
          name: c.newName
        });
      }
    }

    return monitorsToImport;
  };
  
  // User form state
  const [showUserForm, setShowUserForm] = useState(false);
  const [userId, setUserId] = useState(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  // Role form state
  const [showRoleForm, setShowRoleForm] = useState(false);
  const [roleIdState, setRoleIdState] = useState(null);
  const [roleName, setRoleName] = useState('');
  const [roleScreens, setRoleScreens] = useState([]);
  const [roleAccessLevel, setRoleAccessLevel] = useState('read');
  const [roleMonitors, setRoleMonitors] = useState(['*']);
  const [savingRole, setSavingRole] = useState(false);

  // Status page and Custom CSS states
  const [settings, setSettings] = useState({
    statusTitle: 'NetOptix Status Portal',
    statusDescription: 'Real-time operational status of IT services and critical PLC controllers.',
    customCss: '',
    statusPageWidgetOrder: ['stats', 'monitors', 'incidents'],
    statusPages: []
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const [newPageTitle, setNewPageTitle] = useState('');
  const [newPageSlug, setNewPageSlug] = useState('');

  const handleMoveWidget = (index, direction) => {
    const order = [...(settings.statusPageWidgetOrder || ['stats', 'monitors', 'incidents'])];
    const target = index + direction;
    if (target < 0 || target >= order.length) return;
    const temp = order[index];
    order[index] = order[target];
    order[target] = temp;
    setSettings(prev => ({ ...prev, statusPageWidgetOrder: order }));
  };

  // Maintenance Windows states
  const [maintenance, setMaintenance] = useState([]);
  const [mwName, setMwName] = useState('');
  const [mwStart, setMwStart] = useState('');
  const [mwEnd, setMwEnd] = useState('');
  const [mwMonitors, setMwMonitors] = useState([]);
  const [submittingMw, setSubmittingMw] = useState(false);

  const fetchSettingsAndMaintenance = async () => {
    try {
      const setRes = await authFetch('/api/settings');
      if (setRes.ok) {
        const setData = await setRes.json();
        let pages = setData.statusPages || [];
        if (pages.length === 0) {
          pages = [{
            id: 'default',
            slug: 'main',
            title: setData.statusTitle || 'NetOptix Status Portal',
            description: setData.statusDescription || 'Real-time operational status of IT services and critical PLC controllers.',
            customCss: setData.customCss || '',
            widgetOrder: setData.statusPageWidgetOrder || ['stats', 'monitors', 'incidents'],
            monitorOrder: setData.statusPageMonitorOrder || [],
            monitorSortMode: setData.statusPageMonitorSortMode || 'custom',
            selectedMonitors: []
          }];
        }
        setSettings(prev => ({
          ...prev,
          ...setData,
          statusPages: pages
        }));
      }
      const maintRes = await authFetch('/api/settings/maintenance');
      if (maintRes.ok) {
        const maintData = await maintRes.json();
        setMaintenance(maintData);
      }
      
      // Load users & roles
      const uRes = await authFetch('/api/users');
      if (uRes.ok) {
        const uData = await uRes.json();
        setUsers(uData);
      }
      const rRes = await authFetch('/api/roles');
      if (rRes.ok) {
        const rData = await rRes.json();
        setRoles(rData);
      }
    } catch (err) {
      console.error('Error loading settings/maintenance:', err);
    }
  };

  const handleCreateStatusPage = async (e) => {
    e.preventDefault();
    if (!newPageTitle || !newPageSlug) return;
    
    const duplicate = (settings.statusPages || []).find(p => p.slug === newPageSlug);
    if (duplicate) {
      alert(`A status page with the slug "${newPageSlug}" already exists.`);
      return;
    }

    const newPage = {
      id: Math.random().toString(36).substring(2, 9),
      slug: newPageSlug,
      title: newPageTitle,
      description: 'Real-time operational status dashboard.',
      customCss: '',
      widgetOrder: ['stats', 'monitors', 'incidents'],
      monitorOrder: [],
      monitorSortMode: 'custom',
      selectedMonitors: []
    };

    const updatedPages = [...(settings.statusPages || []), newPage];
    const updatedSettings = {
      ...settings,
      statusPages: updatedPages
    };

    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedSettings)
      });
      if (res.ok) {
        setSettings(updatedSettings);
        setNewPageTitle('');
        setNewPageSlug('');
        alert(`Status page "${newPageTitle}" created successfully!`);
      } else {
        alert('Failed to save settings.');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteStatusPage = async (id) => {
    if ((settings.statusPages || []).length <= 1) {
      alert('You must keep at least one status page.');
      return;
    }
    
    if (!window.confirm('Are you sure you want to delete this status page? This action cannot be undone.')) {
      return;
    }

    const updatedPages = (settings.statusPages || []).filter(p => p.id !== id);
    const updatedSettings = {
      ...settings,
      statusPages: updatedPages
    };

    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedSettings)
      });
      if (res.ok) {
        setSettings(updatedSettings);
        alert('Status page deleted successfully.');
      } else {
        alert('Failed to save settings.');
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchSettingsAndMaintenance();
  }, []);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      if (res.ok) {
        alert('Status Portal Settings updated successfully!');
      } else {
        alert('Failed to save settings.');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    try {
      const res = await authFetch('/api/settings/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if (res.ok) alert('Test email dispatched successfully! Please check the recipient inbox.');
      else alert(`Failed to send test email: ${data.error || 'Unknown error'}`);
    } catch (err) {
      alert(`Network error testing email: ${err.message}`);
    } finally {
      setTestingEmail(false);
    }
  };

  const handleTestTelegram = async () => {
    setTestingTelegram(true);
    try {
      const res = await authFetch('/api/settings/test-telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if (res.ok) alert('Test Telegram message dispatched successfully! Please check your chat.');
      else alert(`Failed to send Telegram message: ${data.error || 'Unknown error'}`);
    } catch (err) {
      alert(`Network error testing Telegram: ${err.message}`);
    } finally {
      setTestingTelegram(false);
    }
  };

  const handleTestWhatsapp = async () => {
    setTestingWhatsapp(true);
    try {
      const res = await authFetch('/api/settings/test-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if (res.ok) alert('Test WhatsApp message dispatched successfully! Please check the recipient number.');
      else alert(`Failed to send WhatsApp message: ${data.error || 'Unknown error'}`);
    } catch (err) {
      alert(`Network error testing WhatsApp: ${err.message}`);
    } finally {
      setTestingWhatsapp(false);
    }
  };

  const handleTestDailyReport = async () => {
    setTestingDailyReport(true);
    try {
      const res = await authFetch('/api/settings/test-daily-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if (res.ok) alert('Test daily report dispatched successfully! Please check enabled notification channels.');
      else alert(`Failed to send daily report: ${data.error || 'Unknown error'}`);
    } catch (err) {
      alert(`Network error testing daily report: ${err.message}`);
    } finally {
      setTestingDailyReport(false);
    }
  };

  const handleDownloadExcelReport = async () => {
    setDownloadingExcel(true);
    try {
      const res = await authFetch(`/api/settings/daily-report/data?range=${reportRange}`);
      if (!res.ok) {
        const errData = await res.json();
        alert(`Failed to download Excel report: ${errData.error || 'Unknown error'}`);
        setDownloadingExcel(false);
        return;
      }
      
      const reportData = await res.json();
      
      const rangeLabel = reportRange === '24h' ? '24 Hours' : reportRange === '7d' ? '7 Days' : '30 Days';
      const rangeText = reportRange === '24h' ? 'LAST 24 HOURS' : reportRange === '7d' ? 'LAST 7 DAYS' : 'LAST 30 DAYS';
      const trendText = reportRange === '24h' ? '24h' : reportRange === '7d' ? '7d' : '30d';

      // ExcelJS Workbook
      const wb = new ExcelJS.Workbook();
      wb.creator = 'NetOptix Uptime Monitor';
      wb.created = new Date();

      // Helpers inside scope
      const generateUnicodeSparkline = (history) => {
        const upLogs = (history || []).filter(h => h.status === 'up' && h.latency !== null && h.latency !== undefined);
        if (upLogs.length === 0) return 'No Telemetry';
        
        const segmentCount = 10;
        const segmentSize = Math.max(1, Math.floor(upLogs.length / segmentCount));
        const segments = [];
        for (let i = 0; i < segmentCount; i++) {
          const chunk = upLogs.slice(i * segmentSize, (i + 1) * segmentSize);
          if (chunk.length > 0) {
            const avg = chunk.reduce((sum, h) => sum + h.latency, 0) / chunk.length;
            segments.push(avg);
          }
        }
        
        if (segments.length === 0) return '—';
        const maxVal = Math.max(...segments);
        const minVal = Math.min(...segments);
        const range = maxVal - minVal || 1;
        const blocks = [' ', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
        return segments.map(v => {
          const idx = Math.max(0, Math.min(blocks.length - 1, Math.floor(((v - minVal) / range) * (blocks.length - 1))));
          return blocks[idx];
        }).join('');
      };

      const getSystemLatencyTrend = () => {
        const now = Date.now();
        let rangeMs = 24 * 60 * 60 * 1000;
        let labelFormatter = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).toLowerCase();
        
        if (reportRange === '7d') {
          rangeMs = 7 * 24 * 60 * 60 * 1000;
          labelFormatter = (ts) => new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
        } else if (reportRange === '30d') {
          rangeMs = 30 * 24 * 60 * 60 * 1000;
          labelFormatter = (ts) => new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
        }

        const bucketSizeMs = rangeMs / 24;
        const buckets = Array(24).fill(0).map((_, i) => {
          const bucketTime = now - (23 - i) * bucketSizeMs;
          return {
            hourLabel: labelFormatter(bucketTime),
            timestamp: bucketTime,
            sum: 0,
            count: 0
          };
        });

        (reportData.monitors || []).forEach(m => {
          (m.history || []).forEach(log => {
            if (log.status === 'up' && log.latency) {
              const logTime = new Date(log.timestamp).getTime();
              const diffMs = now - logTime;
              const bucketIdx = 23 - Math.floor(diffMs / bucketSizeMs);
              if (bucketIdx >= 0 && bucketIdx < 24) {
                buckets[bucketIdx].sum += log.latency;
                buckets[bucketIdx].count++;
              }
            }
          });
        });

        return buckets.map(b => ({
          label: b.hourLabel,
          timestamp: b.timestamp,
          latency: b.count > 0 ? Math.round(b.sum / b.count) : null
        }));
      };

      const svgToPngBase64 = (svgString) => {
        return new Promise((resolve) => {
          try {
            const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(svgBlob);
            
            const img = new Image();
            img.onload = () => {
              try {
                const canvas = document.createElement('canvas');
                canvas.width = img.naturalWidth || img.width || 800;
                canvas.height = img.naturalHeight || img.height || 160;
                
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0);
                
                const dataUrl = canvas.toDataURL('image/png');
                URL.revokeObjectURL(url);
                resolve(dataUrl.split(',')[1]);
              } catch (e) {
                console.error("Canvas draw error:", e);
                URL.revokeObjectURL(url);
                resolve(null);
              }
            };
            img.onerror = (e) => {
              console.error("Image load error:", e);
              URL.revokeObjectURL(url);
              resolve(null);
            };
            img.src = url;
          } catch (err) {
            console.error("SVG to PNG conversion error:", err);
            resolve(null);
          }
        });
      };

      const generateExcelSystemTrendSvg = (trend) => {
        const width = 800;
        const height = 260;
        
        const paddingLeft = 70;
        const paddingRight = 30;
        const paddingTop = 80;
        const paddingBottom = 40;
        
        const chartWidth = width - paddingLeft - paddingRight;
        const chartHeight = height - paddingTop - paddingBottom;
        
        if (!trend || trend.length < 2) {
          return `
            <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" style="background-color: #f8fafc;">
              <rect x="8" y="50" width="${width - 16}" height="200" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5" />
              <text x="8" y="32" fill="#1e293b" font-size="15" font-weight="700" font-family="system-ui, -apple-system, sans-serif" letter-spacing="0.5">SYSTEM LATENCY TELEMETRY (24H TREND)</text>
              <text x="${width/2}" y="${(height + paddingTop)/2}" fill="#94a3b8" text-anchor="middle" font-size="11" font-family="system-ui, sans-serif">No check history available for the last 24h</text>
            </svg>
          `;
        }
        
        const activeVal = trend.filter(t => t.latency !== null).map(t => t.latency);
        const maxVal = activeVal.length > 0 ? Math.max(...activeVal, 50) * 1.15 : 100;
        
        const points = trend.map((t, i) => {
          const x = paddingLeft + (i / (trend.length - 1 || 1)) * chartWidth;
          const val = t.latency !== null ? t.latency : 0;
          const y = paddingTop + chartHeight - (val / maxVal) * chartHeight;
          return { x, y, ...t };
        });
        
        const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
        const areaPath = `${linePath} L ${points[points.length-1].x.toFixed(1)} ${paddingTop + chartHeight} L ${points[0].x.toFixed(1)} ${paddingTop + chartHeight} Z`;
        
        const gridLines = [0, 0.5, 1].map((ratio) => {
          const y = paddingTop + chartHeight * ratio;
          const val = Math.round(maxVal - maxVal * ratio);
          return `
            <line x1="${paddingLeft}" y1="${y}" x2="${width - paddingRight}" y2="${y}" stroke="#f1f5f9" stroke-width="1.25" />
            <text x="${paddingLeft - 12}" y="${y + 4}" fill="#94a3b8" font-size="10" font-family="system-ui, -apple-system, sans-serif" text-anchor="end">${val}ms</text>
          `;
        }).join('');

        const formatTime = (ts) => {
          if (!ts) return '';
          return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).toLowerCase();
        };

        const firstLabel = formatTime(trend[0]?.timestamp);
        const midLabel = formatTime(trend[Math.floor(trend.length / 2)]?.timestamp);
        const lastLabel = formatTime(trend[trend.length - 1]?.timestamp);

        const xLabels = `
          <text x="${paddingLeft}" y="${height - 20}" fill="#94a3b8" font-size="10" font-family="system-ui, sans-serif" text-anchor="start">${firstLabel}</text>
          <text x="${paddingLeft + chartWidth/2}" y="${height - 20}" fill="#94a3b8" font-size="10" font-family="system-ui, sans-serif" text-anchor="middle">${midLabel}</text>
          <text x="${width - paddingRight}" y="${height - 20}" fill="#94a3b8" font-size="10" font-family="system-ui, sans-serif" text-anchor="end">${lastLabel}</text>
        `;
        
        return `
          <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" style="background-color: #f8fafc;">
            <defs>
              <linearGradient id="sysGradExcel" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#10b981" stop-opacity="0.15" />
                <stop offset="100%" stop-color="#10b981" stop-opacity="0.0" />
              </linearGradient>
            </defs>
            <rect x="8" y="50" width="${width - 16}" height="200" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5" />
            <text x="8" y="32" fill="#1e293b" font-size="15" font-weight="700" font-family="system-ui, -apple-system, sans-serif" letter-spacing="0.5">SYSTEM LATENCY TELEMETRY (24H TREND)</text>
            ${gridLines}
            <path d="${areaPath}" fill="url(#sysGradExcel)" />
            <path d="${linePath}" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
            ${xLabels}
          </svg>
        `;
      };

      const generateExcelMonitorTrendSvg = (history, avgLatency) => {
        const width = 800;
        const height = 260;
        
        const paddingLeft = 70;
        const paddingRight = 30;
        const paddingTop = 80;
        const paddingBottom = 40;
        
        const chartWidth = width - paddingLeft - paddingRight;
        const chartHeight = height - paddingTop - paddingBottom;
        
        const allLogs = history || [];
        if (allLogs.length < 2) {
          return `
            <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" style="background-color: #f8fafc;">
              <rect x="8" y="50" width="${width - 16}" height="200" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5" />
              <text x="8" y="32" fill="#1e293b" font-size="15" font-weight="700" font-family="system-ui, -apple-system, sans-serif" letter-spacing="0.5">LATENCY TELEMETRY (24H TREND)</text>
              <text x="${width/2}" y="${(height + paddingTop)/2}" fill="#94a3b8" text-anchor="middle" font-size="11" font-family="system-ui, sans-serif">No check history available for the last 24h</text>
            </svg>
          `;
        }
        
        const latencies = allLogs.filter(h => h.status === 'up' && h.latency !== null && h.latency !== undefined).map(h => h.latency);
        const maxLat = latencies.length > 0 ? Math.max(...latencies, 50) * 1.15 : 100;
        
        const points = allLogs.map((log, index) => {
          const x = paddingLeft + (index / (allLogs.length - 1 || 1)) * chartWidth;
          const val = log.status === 'up' ? (log.latency || 0) : 0;
          const y = paddingTop + chartHeight - (val / maxLat) * chartHeight;
          return { x, y };
        });
        
        const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
        const areaPath = `${linePath} L ${points[points.length-1].x.toFixed(1)} ${paddingTop + chartHeight} L ${points[0].x.toFixed(1)} ${paddingTop + chartHeight} Z`;
        
        let strokeColor = '#10b981'; // green
        if (avgLatency > 150) {
          strokeColor = '#f43f5e'; // red
        } else if (avgLatency > 75) {
          strokeColor = '#f59e0b'; // orange
        }
        
        const gradId = `monGradExcel-${Math.random().toString(36).substring(2, 7)}`;
        
        const gridLines = [0, 0.5, 1].map((ratio) => {
          const y = paddingTop + chartHeight * ratio;
          const val = Math.round(maxLat - maxLat * ratio);
          return `
            <line x1="${paddingLeft}" y1="${y}" x2="${width - paddingRight}" y2="${y}" stroke="#f1f5f9" stroke-width="1.25" />
            <text x="${paddingLeft - 12}" y="${y + 4}" fill="#94a3b8" font-size="10" font-family="system-ui, -apple-system, sans-serif" text-anchor="end">${val}ms</text>
          `;
        }).join('');
        
        const formatTime = (ts) => {
          if (!ts) return '';
          return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).toLowerCase();
        };

        const firstTime = formatTime(allLogs[0]?.timestamp);
        const midTime = formatTime(allLogs[Math.floor(allLogs.length/2)]?.timestamp);
        const lastTime = formatTime(allLogs[allLogs.length-1]?.timestamp);
        
        const xLabels = `
          <text x="${paddingLeft}" y="${height - 20}" fill="#94a3b8" font-size="10" font-family="system-ui, sans-serif" text-anchor="start">${firstTime}</text>
          <text x="${paddingLeft + chartWidth/2}" y="${height - 20}" fill="#94a3b8" font-size="10" font-family="system-ui, sans-serif" text-anchor="middle">${midTime}</text>
          <text x="${width - paddingRight}" y="${height - 20}" fill="#94a3b8" font-size="10" font-family="system-ui, sans-serif" text-anchor="end">${lastTime}</text>
        `;
        
        return `
          <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" style="background-color: #f8fafc;">
            <defs>
              <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.15" />
                <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.0" />
              </linearGradient>
            </defs>
            <rect x="8" y="50" width="${width - 16}" height="200" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5" />
            <text x="8" y="32" fill="#1e293b" font-size="15" font-weight="700" font-family="system-ui, -apple-system, sans-serif" letter-spacing="0.5">LATENCY TELEMETRY (24H TREND)</text>
            ${gridLines}
            <path d="${areaPath}" fill="url(#${gradId})" />
            <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
            ${xLabels}
          </svg>
        `;
      };

      // Styles
      const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D2939' } }; // Navy/Dark Slate
      const sectionFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F4F7' } }; // Light gray
      const thinBorder = {
        top: { style: 'thin', color: { argb: 'FFD0D5DD' } },
        left: { style: 'thin', color: { argb: 'FFD0D5DD' } },
        bottom: { style: 'thin', color: { argb: 'FFD0D5DD' } },
        right: { style: 'thin', color: { argb: 'FFD0D5DD' } }
      };

      // Helper for heartbeat timeline in Excel
      const generateExcelHeartbeat = (history) => {
        const recentHistory = (history || []).slice(-30);
        const paddedHistory = Array(30).fill('⬜'); // grey status square
        recentHistory.forEach((h, idx) => {
          let symbol = '⬜';
          if (h.status === 'up') symbol = '🟩';
          else if (h.status === 'down') symbol = '🟥';
          else if (h.status === 'maintenance') symbol = '🟪';
          else if (h.status === 'paused') symbol = '⬛';
          paddedHistory[30 - recentHistory.length + idx] = symbol;
        });
        return paddedHistory.join('');
      };

      // Add Dashboard Sheet
      const dashboard = wb.addWorksheet('Dashboard', {
        views: [{ showGridLines: true }]
      });

      // Define columns
      dashboard.columns = [
        { width: 28 }, // A: Monitor Name / Metric
        { width: 16 }, // B: Type / Value
        { width: 24 }, // C: Status / Visual Indicator
        { width: 22 }, // D: Uptime Ratio
        { width: 12 }, // E: Uptime %
        { width: 20 }, // F: Avg Latency (ms)
        { width: 12 }, // G: Checks Run
        { width: 18 }, // H: Successful Checks
        { width: 24 }, // I: Latency Trend
        { width: 45 }  // J: Recent Uptime Heartbeat (30-check timeline)
      ];

      // A1: Title
      const titleCell = dashboard.getCell('A1');
      titleCell.value = `NETOPTIX SYSTEM OPERATIONAL ${trendText.toUpperCase()} REPORT`;
      titleCell.font = { name: 'Segoe UI', size: 16, bold: true, color: { argb: 'FF1F6FEB' } };

      // Row 2: Generated At
      dashboard.getCell('A2').value = 'Generated At:';
      dashboard.getCell('A2').font = { name: 'Segoe UI', size: 10, bold: true };
      dashboard.getCell('B2').value = reportData.timestamp;
      dashboard.getCell('B2').font = { name: 'Segoe UI', size: 10 };

      // Row 4: SYSTEM HEALTH SUMMARY
      const shHeader = dashboard.getCell('A4');
      shHeader.value = `SYSTEM HEALTH SUMMARY (${rangeText})`;
      shHeader.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF1D2939' } };
      dashboard.getRow(4).fill = sectionFill;

      // Table headers for summary
      const summaryHeaders = ['System Metric', 'Value', 'Visual Indicator'];
      summaryHeaders.forEach((h, i) => {
        const cell = dashboard.getCell(5, i + 1);
        cell.value = h;
        cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = headerFill;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder;
      });
      dashboard.getRow(5).height = 25;

      // System Metric Rows
      const metrics = [
        { name: 'Total Configured Devices', val: reportData.totalMonitors, type: 'n' },
        { name: 'Active Monitored Targets', val: reportData.activeMonitors, type: 'n' },
        { name: 'System-wide Uptime Ratio', val: reportData.systemUptime / 100, type: 'pct' },
        { name: 'Average Response Latency', val: reportData.systemAvgLatency, type: 'latency' },
        { name: 'Total Incidents Logged', val: reportData.incidentCount, type: 'incidents' }
      ];

      metrics.forEach((m, idx) => {
        const r = 6 + idx;
        const row = dashboard.getRow(r);
        row.height = 20;

        const c1 = row.getCell(1);
        c1.value = m.name;
        c1.font = { name: 'Segoe UI', size: 10 };
        c1.alignment = { horizontal: 'left', vertical: 'middle' };
        c1.border = thinBorder;

        const c2 = row.getCell(2);
        c2.font = { name: 'Segoe UI', size: 10 };
        c2.alignment = { horizontal: 'center', vertical: 'middle' };
        c2.border = thinBorder;

        const c3 = row.getCell(3);
        c3.font = { name: 'Segoe UI', size: 10 };
        c3.alignment = { horizontal: 'center', vertical: 'middle' };
        c3.border = thinBorder;

        if (m.type === 'n') {
          c2.value = m.val;
          c2.numFmt = '0';
        } else if (m.type === 'pct') {
          c2.value = m.val;
          c2.numFmt = '0.0%';
          c3.value = { formula: `=REPT("█", ROUND(B${r}*10, 0)) & REPT("░", 10 - ROUND(B${r}*10, 0)) & " " & TEXT(B${r}, "0.0%")` };
        } else if (m.type === 'latency') {
          c2.value = m.val;
          c2.numFmt = '0" ms"';
        } else if (m.type === 'incidents') {
          c2.value = m.val;
          c2.numFmt = '0" events"';
        }
      });

      // Embed System Latency Trend Chart
      const sysTrend = getSystemLatencyTrend();
      const sysTrendSvg = generateExcelSystemTrendSvg(sysTrend);
      const sysPngBase64 = await svgToPngBase64(sysTrendSvg);
      if (sysPngBase64) {
        const sysImgId = wb.addImage({
          base64: sysPngBase64,
          extension: 'png'
        });
        dashboard.addImage(sysImgId, {
          tl: { col: 4, row: 3 }, // E4 (0-based column index 4, row index 3)
          ext: { width: 500, height: 162 }
        });
      }

      // Row 12: DEVICE BREAKDOWN & TREND ANALYSIS
      const dbHeader = dashboard.getCell('A12');
      dbHeader.value = `${trendText.toUpperCase()} DEVICE BREAKDOWN & TREND ANALYSIS`;
      dbHeader.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF1D2939' } };
      dashboard.getRow(12).fill = sectionFill;

      // Table headers for monitors
      const monitorHeaders = [
        'Monitor Name', 'Type', 'Status', `${trendText} Uptime Ratio`, 'Uptime %', 
        `${trendText} Avg Latency (ms)`, 'Checks Run', 'Successful Checks', `Latency Trend (last ${trendText})`, 'Recent Uptime Heartbeat (30-check)'
      ];

      monitorHeaders.forEach((h, i) => {
        const cell = dashboard.getCell(13, i + 1);
        cell.value = h;
        cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = headerFill;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder;
      });
      dashboard.getRow(13).height = 25;

      // Add monitor data rows
      reportData.monitors.forEach((m, idx) => {
        const r = 14 + idx;
        const row = dashboard.getRow(r);
        row.height = 20;

        const cells = [
          { val: m.name, align: 'left' },
          { val: m.type.toUpperCase(), align: 'center' },
          { val: m.status.toUpperCase(), align: 'center' },
          { formula: `=REPT("█", ROUND(E${r}*10, 0)) & REPT("░", 10 - ROUND(E${r}*10, 0)) & " " & TEXT(E${r}, "0.0%")`, align: 'center' },
          { val: m.uptimePct / 100, numFmt: '0.0%', align: 'center' },
          { val: m.avgLatency, numFmt: '0', align: 'center' },
          { val: m.totalChecks, numFmt: '0', align: 'center' },
          { val: m.upChecks, numFmt: '0', align: 'center' },
          { val: generateUnicodeSparkline(m.history), align: 'center' },
          { val: generateExcelHeartbeat(m.history), align: 'center' }
        ];

        cells.forEach((c, colIdx) => {
          const cell = row.getCell(colIdx + 1);
          cell.font = { name: 'Segoe UI', size: 10 };
          cell.border = thinBorder;
          cell.alignment = { horizontal: c.align, vertical: 'middle' };

          if (c.formula) {
            cell.value = { formula: c.formula };
          } else {
            cell.value = c.val;
          }

          if (c.numFmt) {
            cell.numFmt = c.numFmt;
          }
        });
      });

      let nextRow = 15 + reportData.monitors.length;

      if (reportData.incidentCount > 0) {
        const incHeader = dashboard.getCell(nextRow, 1);
        incHeader.value = `INCIDENT AUDIT LOG (${rangeText})`;
        incHeader.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF1D2939' } };
        dashboard.getRow(nextRow).fill = sectionFill;
        nextRow++;

        const incidentHeaders = ['Log Timestamp', 'Infrastructure Target', 'Transition Event', 'Operational Message Details'];
        incidentHeaders.forEach((h, i) => {
          const cell = dashboard.getCell(nextRow, i + 1);
          cell.value = h;
          cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = headerFill;
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          cell.border = thinBorder;
        });
        dashboard.getRow(nextRow).height = 25;
        nextRow++;

        reportData.incidents.forEach(inc => {
          const row = dashboard.getRow(nextRow);
          row.height = 20;

          const cells = [
            { val: new Date(inc.timestamp).toLocaleString(), align: 'center' },
            { val: inc.monitorName, align: 'left' },
            { val: inc.type.toUpperCase(), align: 'center' },
            { val: inc.message, align: 'left' }
          ];

          cells.forEach((c, colIdx) => {
            const cell = row.getCell(colIdx + 1);
            cell.value = c.val;
            cell.font = { name: 'Segoe UI', size: 10 };
            cell.border = thinBorder;
            cell.alignment = { horizontal: c.align, vertical: 'middle' };
          });

          nextRow++;
        });
      }

      // 2. Generate worksheet for each monitor
      const usedNames = new Set();
      for (const m of reportData.monitors) {
        let baseName = m.name.replace(/[\\*?:/[\]]/g, '').substring(0, 25);
        if (!baseName.trim()) baseName = "Monitor";
        let sheetName = baseName;
        let count = 1;
        while (usedNames.has(sheetName.toLowerCase())) {
          sheetName = `${baseName}_${count}`;
          count++;
        }
        usedNames.add(sheetName.toLowerCase());

        const ws = wb.addWorksheet(sheetName, {
          views: [{ showGridLines: true }]
        });

        // Column widths
        ws.columns = [
          { width: 28 }, // A: Property / Timestamp
          { width: 16 }, // B: Value / Status
          { width: 16 }, // C: Latency
          { width: 45 }  // D: Message / Error details
        ];

        // A1: Title
        const monTitle = ws.getCell('A1');
        monTitle.value = `DETAILED DEVICE STATUS SUMMARY (${trendText.toUpperCase()}): ${m.name}`;
        monTitle.font = { name: 'Segoe UI', size: 14, bold: true, color: { argb: 'FF1F6FEB' } };

        // Headers
        const propHeaders = ['Telemetry Property', 'Operational Value Details'];
        propHeaders.forEach((h, i) => {
          const cell = ws.getCell(2, i + 1);
          cell.value = h;
          cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = headerFill;
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          cell.border = thinBorder;
        });
        ws.getRow(2).height = 25;

        // Details rows
        const details = [
          { prop: 'Monitor Name', val: m.name, type: 's' },
          { prop: 'Type', val: m.type.toUpperCase(), type: 's' },
          { prop: 'Current Operational Status', val: m.status.toUpperCase(), type: 's' },
          { prop: `${trendText} Uptime Percentage`, val: m.uptimePct / 100, type: 'pct' },
          { prop: `${trendText} Uptime Progress Bar`, formula: `=REPT("█", ROUND(B6*10, 0)) & REPT("░", 10 - ROUND(B6*10, 0)) & " " & TEXT(B6, "0.0%")`, type: 'f' },
          { prop: `${trendText} Average Latency (ms)`, val: m.avgLatency, type: 'n' },
          { prop: 'Total Telemetry Checks Run', val: m.totalChecks, type: 'n' },
          { prop: 'Successful Checks', val: m.upChecks, type: 'n' },
          { prop: `${trendText} Latency Trend`, val: generateUnicodeSparkline(m.history), type: 's' },
          { prop: 'Recent Uptime Heartbeat (30-check)', val: generateExcelHeartbeat(m.history), type: 's' }
        ];

        details.forEach((d, idx) => {
          const r = 3 + idx;
          const row = ws.getRow(r);
          row.height = 20;

          const c1 = row.getCell(1);
          c1.value = d.prop;
          c1.font = { name: 'Segoe UI', size: 10 };
          c1.border = thinBorder;
          c1.alignment = { horizontal: 'left', vertical: 'middle' };

          const c2 = row.getCell(2);
          c2.font = { name: 'Segoe UI', size: 10 };
          c2.border = thinBorder;
          c2.alignment = { horizontal: 'center', vertical: 'middle' };

          if (d.type === 's') {
            c2.value = d.val;
          } else if (d.type === 'pct') {
            c2.value = d.val;
            c2.numFmt = '0.0%';
          } else if (d.type === 'f') {
            c2.value = { formula: d.formula };
          } else if (d.type === 'n') {
            c2.value = d.val;
            c2.numFmt = '0';
          }
        });

        // Place the Monitor Latency Trend Chart
        const monTrendSvg = generateExcelMonitorTrendSvg(m.history, m.avgLatency);
        const monPngBase64 = await svgToPngBase64(monTrendSvg);
        if (monPngBase64) {
          const monImgId = wb.addImage({
            base64: monPngBase64,
            extension: 'png'
          });
          ws.addImage(monImgId, {
            tl: { col: 3, row: 1 }, // D2 (0-based col index 3, row index 1)
            ext: { width: 450, height: 146 }
          });
        }

        // Logs table header
        const logHeaderRow = 14;
        const lh = ws.getCell(logHeaderRow, 1);
        lh.value = `HISTORICAL TELEMETRY LOGS (${rangeText})`;
        lh.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF1D2939' } };
        ws.getRow(logHeaderRow).fill = sectionFill;

        const tableHeaderRow = 15;
        const logHeaders = ['Timestamp', 'Status', 'Latency', 'Operational Message / Error details'];
        logHeaders.forEach((h, i) => {
          const cell = ws.getCell(tableHeaderRow, i + 1);
          cell.value = h;
          cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = headerFill;
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          cell.border = thinBorder;
        });
        ws.getRow(tableHeaderRow).height = 25;

        // Telemetry logs
        let currentLogRow = 16;
        const logs = m.history || [];
        logs.forEach(log => {
          const row = ws.getRow(currentLogRow);
          row.height = 20;

          const cells = [
            { val: new Date(log.timestamp).toLocaleString(), align: 'center' },
            { val: log.status.toUpperCase(), align: 'center' },
            { val: log.latency !== null ? log.latency : 'N/A', numFmt: log.latency !== null ? '0" ms"' : undefined, align: 'center' },
            { val: log.message || 'Check completed successfully', align: 'left' }
          ];

          cells.forEach((c, colIdx) => {
            const cell = row.getCell(colIdx + 1);
            cell.value = c.val;
            cell.font = { name: 'Segoe UI', size: 10 };
            cell.border = thinBorder;
            cell.alignment = { horizontal: c.align, vertical: 'middle' };
            if (c.numFmt) {
              cell.numFmt = c.numFmt;
            }
          });

          currentLogRow++;
        });
      }

      // Write to file
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const dateStr = new Date().toISOString().split('T')[0];
      
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `netoptix-daily-report-${dateStr}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      alert(`Error downloading Excel report: ${err.message}`);
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleDownloadPdfReport = async () => {
    setDownloadingPdf(true);
    try {
      const res = await authFetch(`/api/settings/daily-report/data?range=${reportRange}`);
      if (res.ok) {
        const data = await res.json();
        
        const rangeLabel = reportRange === '24h' ? '24 Hours' : reportRange === '7d' ? '7 Days' : '30 Days';
        const trendLabel = reportRange === '24h' ? '24h' : reportRange === '7d' ? '7d' : '30d';
        const rangeText = reportRange === '24h' ? 'LAST 24 HOURS' : reportRange === '7d' ? 'LAST 7 DAYS' : 'LAST 30 DAYS';
        const trendText = reportRange === '24h' ? '24h' : reportRange === '7d' ? '7d' : '30d';

        // Calculate latency buckets dynamically based on range
        const getSystemLatencyTrend = () => {
          const now = Date.now();
          let rangeMs = 24 * 60 * 60 * 1000;
          let labelFormatter = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).toLowerCase();
          
          if (reportRange === '7d') {
            rangeMs = 7 * 24 * 60 * 60 * 1000;
            labelFormatter = (ts) => new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
          } else if (reportRange === '30d') {
            rangeMs = 30 * 24 * 60 * 60 * 1000;
            labelFormatter = (ts) => new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
          }

          const bucketSizeMs = rangeMs / 24;
          const buckets = Array(24).fill(0).map((_, i) => {
            const bucketTime = now - (23 - i) * bucketSizeMs;
            return {
              hourLabel: labelFormatter(bucketTime),
              timestamp: bucketTime,
              sum: 0,
              count: 0
            };
          });

          (data.monitors || []).forEach(m => {
            (m.history || []).forEach(log => {
              if (log.status === 'up' && log.latency) {
                const logTime = new Date(log.timestamp).getTime();
                const diffMs = now - logTime;
                const bucketIdx = 23 - Math.floor(diffMs / bucketSizeMs);
                if (bucketIdx >= 0 && bucketIdx < 24) {
                  buckets[bucketIdx].sum += log.latency;
                  buckets[bucketIdx].count++;
                }
              }
            });
          });

          return buckets.map(b => ({
            label: b.hourLabel,
            timestamp: b.timestamp,
            latency: b.count > 0 ? Math.round(b.sum / b.count) : null
          }));
        };

        const trendData = getSystemLatencyTrend();

        const generateSystemTrendSvg = (trend) => {
          const width = 800;
          const height = 160;
          const paddingLeft = 45;
          const paddingRight = 15;
          const paddingTop = 15;
          const paddingBottom = 25;
          
          const chartWidth = width - paddingLeft - paddingRight;
          const chartHeight = height - paddingTop - paddingBottom;
          
          if (!trend || trend.length < 2) {
            return `
              <svg width="100%" height="160" viewBox="0 0 ${width} ${height}">
                <rect width="100%" height="100%" fill="#f8f9fa" rx="6" />
                <text x="${width/2}" y="${height/2}" fill="#95a5a6" text-anchor="middle" font-size="11" font-family="sans-serif">No check history available for the last 24h</text>
              </svg>
            `;
          }
          
          const activeVal = trend.filter(t => t.latency !== null).map(t => t.latency);
          const maxVal = activeVal.length > 0 ? Math.max(...activeVal, 50) * 1.15 : 100;
          
          const points = trend.map((t, i) => {
            const x = paddingLeft + (i / (trend.length - 1 || 1)) * chartWidth;
            const val = t.latency !== null ? t.latency : 0;
            const y = paddingTop + chartHeight - (val / maxVal) * chartHeight;
            return { x, y, ...t };
          });
          
          const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
          const areaPath = `${linePath} L ${points[points.length-1].x.toFixed(1)} ${paddingTop + chartHeight} L ${points[0].x.toFixed(1)} ${paddingTop + chartHeight} Z`;
          
          // Grid lines
          const gridLines = [0, 0.5, 1].map((ratio) => {
            const y = paddingTop + chartHeight * ratio;
            const val = Math.round(maxVal - maxVal * ratio);
            return `
              <line x1="${paddingLeft}" y1="${y}" x2="${width - paddingRight}" y2="${y}" stroke="#eaecf0" stroke-width="0.75" />
              <text x="${paddingLeft - 8}" y="${y + 3}" fill="#98a2b3" font-size="9" text-anchor="end" font-family="sans-serif">${val}ms</text>
            `;
          }).join('');

          // X Labels (every 4th label to avoid overlap)
          const xLabels = points.map((p, i) => {
            if (i % 4 !== 0) return '';
            const labelTime = p.timestamp ? new Date(p.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).toLowerCase() : p.label;
            return `
              <text x="${p.x}" y="${height - 5}" fill="#98a2b3" font-size="9" text-anchor="middle" font-family="sans-serif">${labelTime}</text>
            `;
          }).join('');
          
          return `
            <svg width="100%" height="160" viewBox="0 0 ${width} ${height}" style="overflow: visible; display: block;">
              <defs>
                <linearGradient id="sysGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#1f6feb" stop-opacity="0.18" />
                  <stop offset="100%" stop-color="#1f6feb" stop-opacity="0.0" />
                </linearGradient>
              </defs>
              ${gridLines}
              <path d="${areaPath}" fill="url(#sysGrad)" />
              <path d="${linePath}" fill="none" stroke="#1f6feb" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
              ${xLabels}
            </svg>
          `;
        };

        // Inline SVG sparkline generator for PDF report
        const generateSparklineSvg = (history, avgLatency) => {
          const width = 110;
          const height = 28;
          const padding = 2;
          const chartWidth = width - 2 * padding;
          const chartHeight = height - 2 * padding;

          const upLogs = (history || []).filter(h => h.status === 'up' && h.latency !== null && h.latency !== undefined);
          
          if (upLogs.length === 0) {
            return `
              <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="overflow: visible;">
                <line x1="0" y1="${height/2}" x2="${width}" y2="${height/2}" stroke="#bdc3c7" stroke-dasharray="3 3" stroke-width="1.5" />
                <text x="${width/2}" y="${height/2 + 4}" fill="#7f8c8d" font-size="9" text-anchor="middle" font-family="sans-serif">No Telemetry</text>
              </svg>
            `;
          }
          
          if (upLogs.length === 1) {
            return `
              <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="overflow: visible;">
                <line x1="0" y1="${height/2}" x2="${width}" y2="${height/2}" stroke="#1f6feb" stroke-width="1.5" />
                <circle cx="${width/2}" cy="${height/2}" r="3" fill="#1f6feb" />
              </svg>
            `;
          }

          const latencies = upLogs.map(h => h.latency);
          const maxLat = Math.max(...latencies);
          const minLat = Math.min(...latencies);
          const range = maxLat - minLat || 10;
          
          const yMin = minLat - range * 0.1;
          const yMax = maxLat + range * 0.1;
          const yScaleRange = yMax - yMin || 1;

          const points = upLogs.map((log, index) => {
            const x = padding + (index / (upLogs.length - 1)) * chartWidth;
            const y = height - padding - ((log.latency - yMin) / yScaleRange) * chartHeight;
            return { x, y };
          });

          const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
          const areaPath = `${linePath} L ${points[points.length-1].x.toFixed(1)} ${height} L ${points[0].x.toFixed(1)} ${height} Z`;

          let strokeColor = '#10b981'; // green
          if (avgLatency > 150) {
            strokeColor = '#f43f5e'; // red
          } else if (avgLatency > 75) {
            strokeColor = '#f59e0b'; // orange
          }

          const gradId = `sparkGrad-${Math.random().toString(36).substring(2, 7)}`;

          return `
            <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="overflow: visible; display: block;">
              <defs>
                <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.22" />
                  <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.0" />
                </linearGradient>
              </defs>
              <path d="${areaPath}" fill="url(#${gradId})" />
              <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" />
              <circle cx="${points[points.length-1].x.toFixed(1)}" cy="${points[points.length-1].y.toFixed(1)}" r="2" fill="${strokeColor}" />
            </svg>
          `;
        };

        const generateMonitorPdfTrendSvg = (history, avgLatency) => {
          const width = 740;
          const height = 160;
          const paddingLeft = 45;
          const paddingRight = 15;
          const paddingTop = 15;
          const paddingBottom = 25;
          
          const chartWidth = width - paddingLeft - paddingRight;
          const chartHeight = height - paddingTop - paddingBottom;
          
          const allLogs = history || [];
          if (allLogs.length < 2) {
            return `
              <svg width="100%" height="160" viewBox="0 0 ${width} ${height}">
                <rect width="100%" height="100%" fill="#f8f9fa" rx="6" />
                <text x="${width/2}" y="${height/2}" fill="#95a5a6" text-anchor="middle" font-size="11" font-family="sans-serif">No check history available for the last 24h</text>
              </svg>
            `;
          }
          
          const latencies = allLogs.filter(h => h.status === 'up' && h.latency !== null && h.latency !== undefined).map(h => h.latency);
          const maxVal = latencies.length > 0 ? Math.max(...latencies, 50) * 1.15 : 100;
          
          const points = allLogs.map((log, index) => {
            const x = paddingLeft + (index / (allLogs.length - 1 || 1)) * chartWidth;
            const val = log.status === 'up' ? (log.latency || 0) : 0;
            const y = paddingTop + chartHeight - (val / maxVal) * chartHeight;
            return { x, y };
          });
          
          const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
          const areaPath = `${linePath} L ${points[points.length-1].x.toFixed(1)} ${paddingTop + chartHeight} L ${points[0].x.toFixed(1)} ${paddingTop + chartHeight} Z`;
          
          let strokeColor = '#10b981'; // green
          if (avgLatency > 150) {
            strokeColor = '#f43f5e'; // red
          } else if (avgLatency > 75) {
            strokeColor = '#f59e0b'; // orange
          }
          
          const gradId = `pdfMonGrad-${Math.random().toString(36).substring(2, 7)}`;
          
          const gridLines = [0, 0.5, 1].map((ratio) => {
            const y = paddingTop + chartHeight * ratio;
            const val = Math.round(maxVal - maxVal * ratio);
            return `
              <line x1="${paddingLeft}" y1="${y}" x2="${width - paddingRight}" y2="${y}" stroke="#eaecf0" stroke-width="0.75" />
              <text x="${paddingLeft - 8}" y="${y + 3}" fill="#98a2b3" font-size="9" text-anchor="end" font-family="sans-serif">${val}ms</text>
            `;
          }).join('');

          const formatTime = (ts) => {
            if (!ts) return '';
            return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).toLowerCase();
          };

          const firstTime = formatTime(allLogs[0]?.timestamp);
          const midTime = formatTime(allLogs[Math.floor(allLogs.length/2)]?.timestamp);
          const lastTime = formatTime(allLogs[allLogs.length-1]?.timestamp);
          
          const xLabels = `
            <text x="${paddingLeft}" y="${height - 5}" fill="#98a2b3" font-size="9" text-anchor="start" font-family="sans-serif">${firstTime}</text>
            <text x="${paddingLeft + chartWidth/2}" y="${height - 5}" fill="#98a2b3" font-size="9" text-anchor="middle" font-family="sans-serif">${midTime}</text>
            <text x="${width - paddingRight}" y="${height - 5}" fill="#98a2b3" font-size="9" text-anchor="end" font-family="sans-serif">${lastTime}</text>
          `;
          
          return `
            <svg width="100%" height="160" viewBox="0 0 ${width} ${height}" style="overflow: visible; display: block;">
              <defs>
                <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.18" />
                  <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.0" />
                </linearGradient>
              </defs>
              ${gridLines}
              <path d="${areaPath}" fill="url(#${gradId})" />
              <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
              ${xLabels}
            </svg>
          `;
        };

        // Open a new print window
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
          alert('Popup blocker prevented opening the PDF report. Please allow popups for this site.');
          setDownloadingPdf(false);
          return;
        }

        // Calculate segment widths
        const onlineCount = data.monitors.filter(m => m.status === 'up').length;
        const offlineCount = data.monitors.filter(m => m.status === 'down').length;
        const maintenanceCount = data.monitors.filter(m => m.status === 'maintenance').length;
        const pausedCount = data.totalMonitors - data.activeMonitors;
        
        const totalMonCount = data.totalMonitors || 1;
        const onlinePct = ((onlineCount / totalMonCount) * 100).toFixed(1);
        const offlinePct = ((offlineCount / totalMonCount) * 100).toFixed(1);
        const maintPct = ((maintenanceCount / totalMonCount) * 100).toFixed(1);
        const pausedPct = ((pausedCount / totalMonCount) * 100).toFixed(1);
        
        // Build beautiful HTML content with SVG charts
        const html = `
          <html>
            <head>
              <title>Daily Infrastructure Status Report - ${data.timestamp.split(',')[0]}</title>
              <style>
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                
                * {
                  box-sizing: border-box;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                
                body {
                  font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                  color: #1e293b;
                  background-color: #ffffff;
                  margin: 0;
                  padding: 30px;
                  font-size: 13px;
                  line-height: 1.5;
                }
                
                .header {
                  display: flex;
                  justify-content: space-between;
                  align-items: center;
                  border-bottom: 2px solid #e2e8f0;
                  padding-bottom: 20px;
                  margin-bottom: 25px;
                }
                
                .logo-container {
                  display: flex;
                  align-items: center;
                  gap: 12px;
                }
                
                .logo-icon {
                  width: 38px;
                  height: 38px;
                  border-radius: 8px;
                  background: linear-gradient(135deg, #1f6feb 0%, #10b981 100%);
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  color: white;
                  font-weight: 700;
                  font-size: 18px;
                }
                
                .title {
                  font-size: 22px;
                  font-weight: 700;
                  color: #0f172a;
                  margin: 0;
                }
                
                .meta {
                  font-size: 12px;
                  color: #64748b;
                  margin-top: 4px;
                }
                
                .report-badge {
                  background-color: #f1f5f9;
                  border: 1px solid #cbd5e1;
                  color: #334155;
                  font-weight: 600;
                  font-size: 10px;
                  padding: 4px 10px;
                  border-radius: 20px;
                  text-transform: uppercase;
                  letter-spacing: 0.75px;
                }
                
                .section-title {
                  font-size: 14px;
                  font-weight: 600;
                  color: #0f172a;
                  margin-top: 30px;
                  margin-bottom: 12px;
                  border-bottom: 1px solid #e2e8f0;
                  padding-bottom: 6px;
                  text-transform: uppercase;
                  letter-spacing: 0.5px;
                }
                
                .grid {
                  display: grid;
                  grid-template-columns: repeat(4, 1fr);
                  gap: 15px;
                  margin-bottom: 25px;
                }
                
                .card {
                  background-color: #f8fafc;
                  border: 1px solid #e2e8f0;
                  border-radius: 8px;
                  padding: 15px;
                  text-align: center;
                }
                
                .card-val {
                  font-size: 22px;
                  font-weight: 700;
                  color: #0f172a;
                  margin-top: 5px;
                }
                
                .card-label {
                  font-size: 10px;
                  color: #64748b;
                  text-transform: uppercase;
                  letter-spacing: 0.75px;
                  font-weight: 500;
                }
                
                .status-dist-bar {
                  display: flex;
                  height: 14px;
                  border-radius: 6px;
                  overflow: hidden;
                  background-color: #f1f5f9;
                  margin-bottom: 8px;
                }
                
                .legend {
                  display: flex;
                  gap: 15px;
                  font-size: 11px;
                  color: #475569;
                  justify-content: center;
                  margin-bottom: 25px;
                }
                
                .legend-item {
                  display: flex;
                  align-items: center;
                  gap: 5px;
                }
                
                .legend-color {
                  width: 8px;
                  height: 8px;
                  border-radius: 50%;
                }
                
                .chart-container {
                  border: 1px solid #e2e8f0;
                  border-radius: 8px;
                  padding: 15px;
                  background-color: #f8fafc;
                  margin-bottom: 30px;
                }
                
                table {
                  width: 100%;
                  border-collapse: collapse;
                  margin-bottom: 30px;
                  font-size: 12px;
                }
                
                th {
                  background-color: #f8fafc;
                  color: #334155;
                  font-weight: 600;
                  text-align: left;
                  padding: 10px 8px;
                  border-bottom: 2px solid #e2e8f0;
                  text-transform: uppercase;
                  font-size: 10px;
                  letter-spacing: 0.5px;
                }
                
                td {
                  padding: 10px 8px;
                  border-bottom: 1px solid #e2e8f0;
                  vertical-align: middle;
                }
                
                tr {
                  page-break-inside: avoid;
                }
                
                .status-badge {
                  display: inline-block;
                  padding: 2px 6px;
                  border-radius: 4px;
                  font-size: 9px;
                  font-weight: 700;
                  text-transform: uppercase;
                  letter-spacing: 0.5px;
                }
                
                .status-up { background-color: #d1fae5; color: #065f46; }
                .status-down { background-color: #fee2e2; color: #991b1b; }
                .status-maintenance { background-color: #f3e8ff; color: #6b21a8; }
                .status-paused { background-color: #f1f5f9; color: #475569; }
                
                .device-card {
                  border: 1px solid #e2e8f0;
                  border-radius: 8px;
                  padding: 15px;
                  margin-bottom: 18px;
                  background-color: #f8fafc;
                  page-break-inside: avoid;
                }
                
                .device-card-header {
                  display: flex;
                  justify-content: space-between;
                  align-items: center;
                  margin-bottom: 12px;
                  border-bottom: 1px dashed #cbd5e1;
                  padding-bottom: 8px;
                }
                
                .device-card-grid {
                  display: grid;
                  grid-template-columns: 1fr 1fr 1.25fr;
                  gap: 15px;
                  font-size: 11px;
                }
                
                .monitor-detail-page {
                  page-break-inside: avoid;
                }
                
                .monitor-detail-header {
                  display: flex;
                  justify-content: space-between;
                  align-items: flex-start;
                  border-bottom: 2px solid #e2e8f0;
                  padding-bottom: 10px;
                  margin-bottom: 20px;
                }
                
                .monitor-detail-title {
                  font-size: 18px;
                  font-weight: 700;
                  color: #0f172a;
                  margin: 0;
                }
                
                .monitor-detail-subtitle {
                  font-size: 11px;
                  color: #64748b;
                  margin-top: 2px;
                }
                
                .monitor-detail-grid {
                  display: grid;
                  grid-template-columns: repeat(4, 1fr);
                  gap: 15px;
                  margin-bottom: 25px;
                }
                
                .monitor-stat-card {
                  background-color: #f8fafc;
                  border: 1px solid #e2e8f0;
                  border-radius: 8px;
                  padding: 12px;
                  text-align: center;
                }
                
                .incident-item {
                  padding: 12px;
                  border-left: 4px solid #ef4444;
                  background-color: #fef2f2;
                  margin-bottom: 10px;
                  border-radius: 0 6px 6px 0;
                  font-size: 12px;
                  page-break-inside: avoid;
                }
                
                .incident-header {
                  display: flex;
                  justify-content: space-between;
                  font-weight: 600;
                  color: #991b1b;
                }
                
                .incident-desc {
                  margin-top: 4px;
                  color: #475569;
                }
                
                .page-break {
                  display: block !important;
                  clear: both !important;
                  page-break-before: always !important;
                  break-before: page !important;
                  height: 0 !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  border: none !important;
                }
                
                @media print {
                  html, body {
                    overflow: visible !important;
                    height: auto !important;
                    margin: 0 !important;
                    padding: 0 !important;
                  }
                  @page {
                    size: A4;
                    margin: 15mm;
                  }
                }
              </style>
            </head>
            <body>
              <div class="header">
                <div class="logo-container">
                  <div class="logo-icon">N</div>
                  <div>
                    <h1 class="title">NetOptix Operational Report</h1>
                    <div class="meta">Generated: ${data.timestamp} • Coverage: Last ${rangeLabel}</div>
                  </div>
                </div>
                <div class="report-badge">${rangeLabel} Status Digest</div>
              </div>
 
              <div class="grid">
                <div class="card">
                  <div class="card-label">Total Devices</div>
                  <div class="card-val" style="color: #1f6feb;">${data.totalMonitors}</div>
                </div>
                <div class="card">
                  <div class="card-label">Overall Uptime</div>
                  <div class="card-val" style="color: #10b981;">${data.systemUptime}%</div>
                </div>
                <div class="card">
                  <div class="card-label">Average Latency</div>
                  <div class="card-val">${data.systemAvgLatency} ms</div>
                </div>
                <div class="card">
                  <div class="card-label">Logged Incidents</div>
                  <div class="card-val" style="color: ${data.incidentCount > 0 ? '#ef4444' : '#64748b'};">${data.incidentCount}</div>
                </div>
              </div>

              <!-- Status Distribution -->
              <div class="status-dist-bar">
                ${onlineCount > 0 ? `<div style="width: ${onlinePct}%; background-color: #10b981;"></div>` : ''}
                ${offlineCount > 0 ? `<div style="width: ${offlinePct}%; background-color: #ef4444;"></div>` : ''}
                ${maintenanceCount > 0 ? `<div style="width: ${maintPct}%; background-color: #a855f7;"></div>` : ''}
                ${pausedCount > 0 ? `<div style="width: ${pausedPct}%; background-color: #94a3b8;"></div>` : ''}
              </div>
              <div class="legend">
                <div class="legend-item"><span class="legend-color" style="background-color: #10b981;"></span>Online (${onlineCount})</div>
                <div class="legend-item"><span class="legend-color" style="background-color: #ef4444;"></span>Offline (${offlineCount})</div>
                <div class="legend-item"><span class="legend-color" style="background-color: #a855f7;"></span>Maintenance (${maintenanceCount})</div>
                <div class="legend-item"><span class="legend-color" style="background-color: #94a3b8;"></span>Paused (${pausedCount})</div>
              </div>

              <!-- Overall Latency Chart -->
              <div class="section-title">Overall System Latency (${trendText} Trend)</div>
              <div class="chart-container">
                ${generateSystemTrendSvg(trendData)}
              </div>
 
              <div class="section-title">Device Breakdown</div>
              <table>
                <thead>
                  <tr>
                    <th>Monitor Name</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Uptime (${trendText})</th>
                    <th>Avg Latency</th>
                    <th style="width: 120px;">Latency Trend</th>
                    <th>Total Checks</th>
                    <th>Uptime Ratio</th>
                  </tr>
                </thead>
                <tbody>
                  ${data.monitors.map(m => {
                    const statusClass = !m.status ? 'paused' : m.status.toLowerCase();
                    const statusText = !m.status ? 'PAUSED' : m.status;
                    return `
                      <tr>
                        <td style="font-weight: 600; color: #0f172a;">${m.name}</td>
                        <td><code style="font-family: monospace; font-size: 10px; padding: 2px 4px; background-color: #f1f5f9; border-radius: 4px; color: #475569;">${m.type.toUpperCase()}</code></td>
                        <td>
                          <span class="status-badge status-${statusClass}">${statusText}</span>
                        </td>
                        <td>
                          <strong style="color: ${m.uptimePct >= 99 ? '#10b981' : m.uptimePct >= 95 ? '#f59e0b' : '#ef4444'};">
                            ${m.uptimePct}%
                          </strong>
                          <div style="width: 70px; background-color: #f1f5f9; border: 1px solid #e2e8f0; height: 5px; border-radius: 3px; overflow: hidden; display: flex; margin-top: 4px;">
                            <div style="width: ${m.uptimePct}%; background-color: ${m.uptimePct >= 99 ? '#10b981' : m.uptimePct >= 95 ? '#f59e0b' : '#ef4444'}; height: 100%;"></div>
                          </div>
                        </td>
                        <td>${m.avgLatency} ms</td>
                        <td>
                          ${generateSparklineSvg(m.history, m.avgLatency)}
                        </td>
                        <td>${m.totalChecks}</td>
                        <td>${m.upChecks} / ${m.totalChecks}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>

              <!-- Detailed Individual Monitor Analytics Breakdown -->
              <div class="page-break"></div>
              <div class="section-title">Detailed Monitor Analytics Breakdown</div>
              ${data.monitors.map(m => {
                const upLogs = (m.history || []).filter(h => h.status === 'up' && h.latency !== null && h.latency !== undefined);
                const latencies = upLogs.map(h => h.latency);
                const minLatency = latencies.length > 0 ? Math.min(...latencies) : 0;
                const maxLatency = latencies.length > 0 ? Math.max(...latencies) : 0;
                const statusClass = !m.status ? 'paused' : m.status.toLowerCase();
                const statusText = !m.status ? 'PAUSED' : m.status;
 
                // Visual 30-check heartbeat timeline block
                const recentHistory = (m.history || []).slice(-30);
                const paddedHistory = Array(30).fill({ status: 'inactive' });
                recentHistory.forEach((h, idx) => {
                  paddedHistory[30 - recentHistory.length + idx] = h;
                });

                const heartbeatSvg = `
                  <svg width="360" height="24" viewBox="0 0 360 24" style="display: block;">
                    ${paddedHistory.map((h, idx) => {
                      const x = idx * 12;
                      let color = '#f1f5f9';
                      if (h.status === 'up') color = '#10b981';
                      else if (h.status === 'down') color = '#ef4444';
                      else if (h.status === 'maintenance') color = '#a855f7';
                      else if (h.status === 'paused') color = '#94a3b8';
                      
                      return `<rect x="${x}" y="3" width="9" height="18" rx="2" fill="${color}" />`;
                    }).join('')}
                  </svg>
                `;

                const monitorTrendSvg = generateMonitorPdfTrendSvg(m.history, m.avgLatency);

                return `
                  <div class="page-break"></div>
                  <div class="monitor-detail-page">
                    <div class="monitor-detail-header">
                      <div>
                        <h2 class="monitor-detail-title">${m.name}</h2>
                        <div class="monitor-detail-subtitle">Device Performance telemetry & diagnostics report</div>
                      </div>
                      <span class="status-badge status-${statusClass}" style="font-size: 11px; padding: 4px 10px;">${statusText}</span>
                    </div>

                    <div class="monitor-detail-grid">
                      <div class="monitor-stat-card">
                        <div class="card-label">Uptime Ratio</div>
                        <div class="card-val" style="color: #10b981;">${m.uptimePct}%</div>
                      </div>
                      <div class="monitor-stat-card">
                        <div class="card-label">Checks Logged</div>
                        <div class="card-val">${m.upChecks} / ${m.totalChecks}</div>
                      </div>
                      <div class="monitor-stat-card">
                        <div class="card-label">Avg Latency</div>
                        <div class="card-val">${m.avgLatency} ms</div>
                      </div>
                      <div class="monitor-stat-card">
                        <div class="card-label">Latency Boundaries</div>
                        <div class="card-val" style="font-size: 13px; margin-top: 10px; font-weight: 600;">${minLatency}ms min / ${maxLatency}ms max</div>
                      </div>
                    </div>

                    <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px; margin-bottom: 25px;">
                      <div style="font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 600; letter-spacing: 0.75px; margin-bottom: 8px;">Heartbeat Timeline (Recent 30 Checks)</div>
                      ${heartbeatSvg}
                    </div>

                    <div class="section-title" style="border-bottom: none; margin-top: 0; margin-bottom: 8px;">Latency Telemetry (${trendText} Trend)</div>
                    <div class="chart-container" style="background-color: #ffffff; border: 1px solid #e2e8f0;">
                      ${monitorTrendSvg}
                    </div>
                  </div>
                `;
              }).join('')}
 
              <div class="section-title">Recent Incidents (Last ${rangeLabel})</div>
              ${data.incidentCount === 0 
                ? '<p style="color: #64748b; font-style: italic; font-size: 12px; margin-top: 5px;">No incidents occurred during this coverage window.</p>'
                : data.incidents.map(inc => `
                  <div class="incident-item">
                    <div class="incident-header">
                      <span>${inc.monitorName} went ${inc.type.toUpperCase()}</span>
                      <span>${new Date(inc.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div class="incident-desc">${inc.message}</div>
                  </div>
                `).join('')
              }
 
              <div style="margin-top: 50px; text-align: center; font-size: 9px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 15px;">
                NetOptix Operational Telemetry System • Confidential Administrative Digest • Generated automatically by system schedulers
              </div>
 
              <script>
                window.onload = function() {
                  setTimeout(function() {
                    window.print();
                    setTimeout(function() { window.close(); }, 500);
                  }, 800);
                }
              </script>
            </body>
          </html>
        `;
        
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
      } else {
        const errData = await res.json();
        alert(`Failed to retrieve report data: ${errData.error || 'Unknown error'}`);
      }
    } catch (err) {
      alert(`Error generating PDF report: ${err.message}`);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const toggleMwMonitor = (monitorId) => {
    setMwMonitors(prev => 
      prev.includes(monitorId)
        ? prev.filter(id => id !== monitorId)
        : [...prev, monitorId]
    );
  };

  const handleAddMw = async (e) => {
    e.preventDefault();
    if (!mwStart || !mwEnd) {
      alert('Start and end times are required.');
      return;
    }

    setSubmittingMw(true);
    try {
      const res = await authFetch('/api/settings/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: mwName || 'Scheduled Maintenance',
          start: new Date(mwStart).toISOString(),
          end: new Date(mwEnd).toISOString(),
          monitors: mwMonitors,
          active: true
        })
      });

      if (res.ok) {
        setMwName('');
        setMwStart('');
        setMwEnd('');
        setMwMonitors([]);
        fetchSettingsAndMaintenance();
      } else {
        alert('Failed to save maintenance window.');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSubmittingMw(false);
    }
  };

  const handleDeleteMw = async (id) => {
    if (!window.confirm('Are you sure you want to delete this scheduled maintenance period?')) return;
    try {
      const res = await authFetch(`/api/settings/maintenance/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        fetchSettingsAndMaintenance();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // CSV/JSON logs export handler
  const handleExportData = async (format, dataType) => {
    try {
      if (dataType === 'incidents') {
        const res = await authFetch('/api/incidents');
        if (!res.ok) throw new Error('Failed to retrieve incidents');
        const data = await res.json();

        if (format === 'json') {
          triggerDownload(JSON.stringify(data, null, 2), 'netoptix-incidents.json', 'application/json');
        } else {
          let csv = 'ID,Monitor ID,Monitor Name,Type,Timestamp,Message,Comments\n';
          data.forEach(inc => {
            csv += `"${inc.id}","${inc.monitorId}","${inc.monitorName}","${inc.type}","${inc.timestamp}","${(inc.message || '').replace(/"/g, '""')}","${(inc.comments || '').replace(/"/g, '""')}"\n`;
          });
          triggerDownload(csv, 'netoptix-incidents.csv', 'text/csv');
        }
      } else if (dataType === 'logs') {
        // Consolidate histories
        let historyList = [];
        monitors.forEach(m => {
          const hist = m.history || [];
          hist.forEach(h => {
            historyList.push({
              monitorId: m.id,
              monitorName: m.name,
              monitorType: m.type,
              ...h
            });
          });
        });

        if (format === 'json') {
          triggerDownload(JSON.stringify(historyList, null, 2), 'netoptix-telemetry-logs.json', 'application/json');
        } else {
          let csv = 'Monitor ID,Monitor Name,Monitor Type,Timestamp,Status,Latency (ms),Message\n';
          historyList.forEach(log => {
            csv += `"${log.monitorId}","${log.monitorName}","${log.monitorType}","${log.timestamp}","${log.status}",${log.latency || 0},"${(log.message || '').replace(/"/g, '""')}"\n`;
          });
          triggerDownload(csv, 'netoptix-telemetry-logs.csv', 'text/csv');
        }
      }
    } catch (err) {
      alert(`Export failed: ${err.message}`);
    }
  };

  const triggerDownload = (content, fileName, mimeType) => {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(downloadUrl);
  };

  // Trigger export backup file download
  const handleExportBackup = () => {
    try {
      const backupPayload = {
        monitors: monitors.map(m => ({
          id: m.id,
          name: m.name,
          type: m.type,
          active: m.active,
          interval: m.interval,
          config: m.config
        })),
        settings: {
          ...settings,
          webhooks: webhooks.map(wh => ({
            id: wh.id,
            name: wh.name,
            url: wh.url,
            active: wh.active
          }))
        }
      };

      const jsonStr = JSON.stringify(backupPayload, null, 2);
      triggerDownload(jsonStr, `netoptix-backup-${new Date().toISOString().split('T')[0]}.json`, 'application/json');
    } catch (err) {
      alert(`Export failed: ${err.message}`);
    }
  };

  // Trigger import restore file upload
  const handleImportBackup = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!window.confirm('Warning: Restoring this configuration backup will overwrite all current monitors and settings. Continue?')) {
      e.target.value = '';
      return;
    }

    setRestoring(true);
    
    try {
      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          const parsed = JSON.parse(event.target.result);
          
          if (!parsed.monitors || !Array.isArray(parsed.monitors)) {
            alert('Invalid backup file format: Missing monitors array');
            setRestoring(false);
            e.target.value = '';
            return;
          }

          const res = await authFetch('/api/settings/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(parsed)
          });

          if (res.ok) {
            alert('Backup configuration restored successfully!');
            onRestoreSuccess();
            onRefreshWebhooks();
            fetchSettingsAndMaintenance();
          } else {
            const data = await res.json();
            alert(`Restore failed: ${data.error}`);
          }
        } catch (err) {
          alert(`Failed to parse backup JSON: ${err.message}`);
        } finally {
          setRestoring(false);
          e.target.value = '';
        }
      };
      
      reader.readAsText(file);
    } catch (err) {
      alert(`File read error: ${err.message}`);
      setRestoring(false);
      e.target.value = '';
    }
  };

  const handleAddWebhook = async (e) => {
    e.preventDefault();
    if (!webhookUrl) return;
    
    setSubmitting(true);
    try {
      const res = await authFetch('/api/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: webhookName || 'Alert Webhook',
          url: webhookUrl,
          active: true
        })
      });

      if (res.ok) {
        setWebhookName('');
        setWebhookUrl('');
        onRefreshWebhooks();
      } else {
        alert('Failed to save webhook');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleWebhook = async (webhook) => {
    try {
      const res = await authFetch(`/api/webhooks/${webhook.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !webhook.active })
      });
      if (res.ok) {
        onRefreshWebhooks();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteWebhook = async (id) => {
    if (!window.confirm('Delete webhook?')) return;
    try {
      const res = await authFetch(`/api/webhooks/${id}`, { method: 'DELETE' });
      if (res.ok) {
        onRefreshWebhooks();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleTestWebhook = async (webhook) => {
    setTestingWebhookId(webhook.id);
    try {
      const res = await authFetch('/api/webhooks/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: webhook.url })
      });
      
      const data = await res.json();
      if (res.ok && data.success) {
        alert('Test webhook successful! Payload delivered.');
      } else {
        alert(`Test failed: ${data.error || 'Check endpoint status'}`);
      }
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      setTestingWebhookId(null);
    }
  };

  const handleReloadPlugins = async () => {
    setReloadingPlugins(true);
    try {
      const res = await authFetch('/api/plugins/reload', { method: 'POST' });
      if (res.ok) {
        await onReloadPlugins();
        alert('Plugins list refreshed.');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setReloadingPlugins(false);
    }
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!username || (!userId && !password) || !roleId) {
      alert('Please fill out all required fields.');
      return;
    }
    setSavingUser(true);
    try {
      const url = userId ? `/api/users/${userId}` : '/api/users';
      const method = userId ? 'PUT' : 'POST';
      const body = { username, roleId };
      if (password) body.password = password;

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (res.ok) {
        setUsername('');
        setPassword('');
        setRoleId('');
        setUserId(null);
        setShowUserForm(false);
        await fetchSettingsAndMaintenance();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to save user');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (uId) => {
    if (uId === 'admin-user') {
      alert('Cannot delete the default administrator user.');
      return;
    }
    if (!window.confirm('Are you sure you want to delete this user?')) return;
    try {
      const res = await authFetch(`/api/users/${uId}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchSettingsAndMaintenance();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete user');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    if (!roleName) {
      alert('Role name is required.');
      return;
    }
    setSavingRole(true);
    try {
      const url = roleIdState ? `/api/roles/${roleIdState}` : '/api/roles';
      const method = roleIdState ? 'PUT' : 'POST';
      const body = { 
        name: roleName, 
        screens: roleScreens, 
        monitors: roleMonitors, 
        accessLevel: roleAccessLevel 
      };

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (res.ok) {
        setRoleName('');
        setRoleScreens([]);
        setRoleAccessLevel('read');
        setRoleMonitors(['*']);
        setRoleIdState(null);
        setShowRoleForm(false);
        await fetchSettingsAndMaintenance();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to save role');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = async (rId) => {
    if (rId === 'admin-role') {
      alert('Cannot delete the default administrator role.');
      return;
    }
    if (!window.confirm('Are you sure you want to delete this role? Users assigned to this role will be unassigned.')) return;
    try {
      const res = await authFetch(`/api/roles/${rId}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchSettingsAndMaintenance();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete role');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleAllMonitors = (checked) => {
    if (checked) {
      setRoleMonitors(['*']);
    } else {
      setRoleMonitors([]);
    }
  };

  const handleToggleSpecificMonitor = (monitorId) => {
    setRoleMonitors(prev => {
      const filtered = prev.filter(id => id !== '*');
      if (filtered.includes(monitorId)) {
        return filtered.filter(id => id !== monitorId);
      } else {
        return [...filtered, monitorId];
      }
    });
  };

  return (
    <div className="settings-view">
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 600, color: 'var(--text-white)' }}>
            Settings & Integrations
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.25rem' }}>
            Configure notifications, scheduled maintenance periods, public status page layouts, and integrations.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <Link to={`/status/edit/${(settings.statusPages?.[0]?.id) || 'default'}`} className="btn btn-secondary" style={{ fontSize: '0.85rem' }}>
            Status Page Visual Designer
          </Link>
          <a href="/status" target="_blank" rel="noreferrer" className="btn" style={{ fontSize: '0.85rem' }}>
            View Public Status Page
          </a>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--border-color)', marginBottom: '1.5rem', paddingBottom: '0.5rem' }}>
        <button 
          onClick={() => setActiveTab('general')}
          style={{
            background: 'transparent',
            border: 'none',
            color: activeTab === 'general' ? 'var(--accent-primary-hover)' : 'var(--text-secondary)',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0.5rem 1rem',
            borderBottom: activeTab === 'general' ? '2px solid var(--accent-primary-hover)' : 'none',
            transition: 'all 0.2s ease'
          }}
        >
          General Settings
        </button>
        <button 
          onClick={() => setActiveTab('users-roles')}
          style={{
            background: 'transparent',
            border: 'none',
            color: activeTab === 'users-roles' ? 'var(--accent-primary-hover)' : 'var(--text-secondary)',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0.5rem 1rem',
            borderBottom: activeTab === 'users-roles' ? '2px solid var(--accent-primary-hover)' : 'none',
            transition: 'all 0.2s ease'
          }}
        >
          Users & Roles (RBAC)
        </button>
        <button 
          onClick={() => setActiveTab('bulk-import')}
          style={{
            background: 'transparent',
            border: 'none',
            color: activeTab === 'bulk-import' ? 'var(--accent-primary-hover)' : 'var(--text-secondary)',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0.5rem 1rem',
            borderBottom: activeTab === 'bulk-import' ? '2px solid var(--accent-primary-hover)' : 'none',
            transition: 'all 0.2s ease'
          }}
        >
          Bulk Import Devices
        </button>
        <button 
          onClick={() => setActiveTab('ip-scanner')}
          style={{
            background: 'transparent',
            border: 'none',
            color: activeTab === 'ip-scanner' ? 'var(--accent-primary-hover)' : 'var(--text-secondary)',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0.5rem 1rem',
            borderBottom: activeTab === 'ip-scanner' ? '2px solid var(--accent-primary-hover)' : 'none',
            transition: 'all 0.2s ease'
          }}
        >
          IP Range Scanner
        </button>
        <button 
          onClick={() => setActiveTab('port-scanner')}
          style={{
            background: 'transparent',
            border: 'none',
            color: activeTab === 'port-scanner' ? 'var(--accent-primary-hover)' : 'var(--text-secondary)',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0.5rem 1rem',
            borderBottom: activeTab === 'port-scanner' ? '2px solid var(--accent-primary-hover)' : 'none',
            transition: 'all 0.2s ease'
          }}
        >
          Port Range Scanner
        </button>
        <button 
          onClick={() => setActiveTab('modbus-scanner')}
          style={{
            background: 'transparent',
            border: 'none',
            color: activeTab === 'modbus-scanner' ? 'var(--accent-primary-hover)' : 'var(--text-secondary)',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0.5rem 1rem',
            borderBottom: activeTab === 'modbus-scanner' ? '2px solid var(--accent-primary-hover)' : 'none',
            transition: 'all 0.2s ease'
          }}
        >
          Modbus Scanner
        </button>
        <button 
          onClick={() => setActiveTab('internet-diagnostics')}
          style={{
            background: 'transparent',
            border: 'none',
            color: activeTab === 'internet-diagnostics' ? 'var(--accent-primary-hover)' : 'var(--text-secondary)',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0.5rem 1rem',
            borderBottom: activeTab === 'internet-diagnostics' ? '2px solid var(--accent-primary-hover)' : 'none',
            transition: 'all 0.2s ease'
          }}
        >
          Internet Diagnostics
        </button>
      </div>

      {activeTab === 'general' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: '1.5rem', alignItems: 'start' }} className="flex-between">
        
        {/* Left Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
          
          {/* Status Portal Settings */}
          <div className="card">
            <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Paintbrush size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Status Pages Manager</span>
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
              {(settings.statusPages || []).map(page => (
                <div 
                  key={page.id} 
                  style={{ 
                    padding: '0.85rem', 
                    border: '1px solid var(--border-color)', 
                    borderRadius: '8px', 
                    backgroundColor: 'var(--bg-app)', 
                    display: 'flex', 
                    flexDirection: 'column', 
                    gap: '0.5rem' 
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <strong style={{ color: 'var(--text-white)', fontSize: '0.9rem' }}>{page.title}</strong>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginLeft: '0.5rem' }}>
                        (slug: <code>{page.slug}</code>)
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <Link 
                        to={`/status/edit/${page.id}`} 
                        className="btn btn-secondary" 
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', borderRadius: '4px' }}
                      >
                        Visual Designer
                      </Link>
                      <button
                        onClick={() => handleDeleteStatusPage(page.id)}
                        disabled={(settings.statusPages || []).length <= 1}
                        className="btn btn-danger"
                        style={{ padding: '0.25rem', borderRadius: '4px', display: 'flex', alignItems: 'center' }}
                        title="Delete this status page"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    Public URL:{' '}
                    <a 
                      href={`/status/${page.slug}`} 
                      target="_blank" 
                      rel="noreferrer" 
                      style={{ color: 'var(--accent-primary-hover)', textDecoration: 'underline' }}
                    >
                      {window.location.origin}/status/{page.slug}
                    </a>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleCreateStatusPage} style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem' }}>
              <h4 style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.75rem', color: 'var(--text-white)' }}>
                Create New Status Page
              </h4>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: '0.75rem' }}>Portal Title</label>
                <input 
                  type="text" 
                  value={newPageTitle} 
                  onChange={(e) => setNewPageTitle(e.target.value)} 
                  placeholder="e.g. API Infrastructure Status" 
                  className="form-input"
                  style={{ fontSize: '0.8rem', padding: '0.45rem 0.6rem' }}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: '0.75rem' }}>URL Slug</label>
                <input 
                  type="text" 
                  value={newPageSlug} 
                  onChange={(e) => setNewPageSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''))} 
                  placeholder="e.g. internal-api" 
                  className="form-input"
                  style={{ fontSize: '0.8rem', padding: '0.45rem 0.6rem' }}
                  required
                />
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.15rem', display: 'block' }}>
                  Only lowercase alphanumeric characters, dashes, and underscores allowed.
                </span>
              </div>
              <button type="submit" className="btn" style={{ width: '100%', fontSize: '0.8rem', padding: '0.5rem' }}>
                <Plus size={12} />
                <span>Create Page</span>
              </button>
            </form>
          </div>

          {/* Scheduled Maintenance Windows */}
          <div className="card">
            <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Calendar size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Silence Windows (Scheduled Maintenance)</span>
            </h3>

            {/* List existing maintenance windows */}
            <div style={{ marginBottom: '1.5rem' }}>
              {maintenance.length === 0 ? (
                <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-secondary)', border: '1px dashed var(--border-color)', borderRadius: '6px', fontSize: '0.8rem' }}>
                  No active or scheduled maintenance windows defined.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {maintenance.map(mw => {
                    const startStr = new Date(mw.start).toLocaleString();
                    const endStr = new Date(mw.end).toLocaleString();
                    const now = Date.now();
                    const isCurrent = now >= new Date(mw.start).getTime() && now <= new Date(mw.end).getTime();

                    return (
                      <div key={mw.id} style={{ padding: '0.75rem', border: '1px solid var(--border-color)', borderRadius: '6px', backgroundColor: 'var(--bg-app)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ overflow: 'hidden', marginRight: '1rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <strong style={{ color: 'var(--text-white)', fontSize: '0.9rem' }}>{mw.name}</strong>
                            {isCurrent && <span className="badge up" style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem' }}>ACTIVE NOW</span>}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                            {startStr} — {endStr}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                            Monitors: {mw.monitors.length === 0 ? 'All' : `${mw.monitors.length} selected`}
                          </div>
                        </div>
                        <button 
                          className="btn btn-danger" 
                          style={{ padding: '0.25rem' }} 
                          onClick={() => handleDeleteMw(mw.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Form to add new maintenance window */}
            <form onSubmit={handleAddMw} style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem' }}>
              <h4 style={{ fontSize: '0.9rem', fontWeight: 600, marginBottom: '0.75rem', color: 'var(--text-white)' }}>Schedule Silence Window</h4>
              
              <div className="form-group">
                <label className="form-label">Maintenance Window Label</label>
                <input 
                  type="text" 
                  value={mwName} 
                  onChange={(e) => setMwName(e.target.value)} 
                  placeholder="e.g. PLC Core Firmware Upgrade" 
                  className="form-input"
                  required
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Silence Start Date & Time</label>
                  <input 
                    type="datetime-local" 
                    value={mwStart} 
                    onChange={(e) => setMwStart(e.target.value)} 
                    className="form-input"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Silence End Date & Time</label>
                  <input 
                    type="datetime-local" 
                    value={mwEnd} 
                    onChange={(e) => setMwEnd(e.target.value)} 
                    className="form-input"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Applicable Monitors (Select all to silence)</label>
                {monitors.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Create monitors first to link them.</div>
                ) : (
                  <div style={{ maxHeight: '130px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '0.5rem', backgroundColor: 'var(--bg-app)' }}>
                    {monitors.map(m => (
                      <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-primary)', margin: '0.25rem 0', cursor: 'pointer' }}>
                        <input 
                          type="checkbox" 
                          checked={mwMonitors.includes(m.id)}
                          onChange={() => toggleMwMonitor(m.id)}
                        />
                        <span>{m.name} ({m.type.toUpperCase()})</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <button type="submit" disabled={submittingMw} className="btn" style={{ width: '100%' }}>
                {submittingMw ? <Loader className="animate-spin" size={14} /> : <Plus size={14} />}
                <span>Save Maintenance Window</span>
              </button>
            </form>
          </div>

          {/* Webhooks Manager */}
          <div className="card">
            <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Webhook size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Outgoing Webhook Notifications</span>
            </h3>

            <div style={{ marginBottom: '1.5rem' }}>
              {webhooks.length === 0 ? (
                <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)', backgroundColor: 'rgba(0,0,0,0.03)', border: '1px dashed var(--border-color)', borderRadius: '6px', fontSize: '0.85rem' }}>
                  No webhook endpoints configured.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {webhooks.map(wh => (
                    <div key={wh.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.65rem 0.85rem', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)', borderRadius: '6px' }}>
                      <div style={{ overflow: 'hidden', textSpread: 'ellipsis', whiteSpace: 'nowrap', marginRight: '1rem', flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-white)' }}>{wh.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{wh.url}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                          <input 
                            type="checkbox" 
                            checked={wh.active} 
                            onChange={() => handleToggleWebhook(wh)}
                          />
                          <span>Active</span>
                        </label>
                        <button 
                          className="btn btn-secondary" 
                          style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', borderRadius: '4px' }}
                          onClick={() => handleTestWebhook(wh)}
                          disabled={testingWebhookId === wh.id}
                        >
                          <Send size={12} />
                          <span>Test</span>
                        </button>
                        <button 
                          className="btn btn-danger" 
                          style={{ padding: '0.25rem', borderRadius: '4px' }}
                          onClick={() => handleDeleteWebhook(wh.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleAddWebhook} style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem' }}>
              <h4 style={{ fontSize: '0.9rem', fontWeight: 600, marginBottom: '0.75rem', color: 'var(--text-white)' }}>Add Webhook Alert</h4>
              <div className="form-group">
                <label className="form-label">Friendly Name</label>
                <input 
                  type="text" 
                  placeholder="e.g. Slack/Discord Webhook"
                  value={webhookName}
                  onChange={(e) => setWebhookName(e.target.value)}
                  className="form-input"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Webhook URL (HTTP POST)</label>
                <input 
                  type="url" 
                  required
                  placeholder="https://hooks.slack.com/services/..."
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  className="form-input"
                />
              </div>
              <button type="submit" disabled={submitting} className="btn" style={{ width: '100%' }}>
                <Plus size={14} />
                <span>Save Webhook Integration</span>
              </button>
            </form>
          </div>

          {/* Messaging & Alerting Configurations */}
          <div className="card" style={{ marginTop: '1.5rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
              <Webhook size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Direct Messaging & Alerts</span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
              Configure formal notifications dispatched directly to your systems administrator team.
            </p>

            <form onSubmit={handleSaveSettings}>
              {/* GMAIL SECTION */}
              <div style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem', marginBottom: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
                    <span>Gmail Notifications</span>
                  </h4>
                  <label className="switch-toggle" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    <input 
                      type="checkbox"
                      checked={!!settings.emailEnabled}
                      onChange={(e) => setSettings(prev => ({ ...prev, emailEnabled: e.target.checked }))}
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                {settings.emailEnabled && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.75rem', animation: 'var(--transition-fast)' }}>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <div className="form-group" style={{ flex: 2 }}>
                        <label className="form-label">SMTP Host</label>
                        <input 
                          type="text" 
                          placeholder="smtp.gmail.com" 
                          value={settings.emailHost || ''}
                          onChange={(e) => setSettings(prev => ({ ...prev, emailHost: e.target.value }))}
                          className="form-input"
                        />
                      </div>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">Port</label>
                        <input 
                          type="text" 
                          placeholder="587" 
                          value={settings.emailPort || ''}
                          onChange={(e) => setSettings(prev => ({ ...prev, emailPort: e.target.value }))}
                          className="form-input"
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">Gmail Username</label>
                        <input 
                          type="email" 
                          placeholder="your.email@gmail.com" 
                          value={settings.emailUser || ''}
                          onChange={(e) => setSettings(prev => ({ ...prev, emailUser: e.target.value }))}
                          className="form-input"
                        />
                      </div>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">App Password</label>
                        <input 
                          type="password" 
                          placeholder="xxxx xxxx xxxx xxxx" 
                          value={settings.emailPass || ''}
                          onChange={(e) => setSettings(prev => ({ ...prev, emailPass: e.target.value }))}
                          className="form-input"
                        />
                      </div>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Recipient Email</label>
                      <input 
                        type="email" 
                        placeholder="admin@company.com" 
                        value={settings.emailTo || ''}
                        onChange={(e) => setSettings(prev => ({ ...prev, emailTo: e.target.value }))}
                        className="form-input"
                      />
                    </div>
                    <button 
                      type="button" 
                      onClick={handleTestEmail}
                      disabled={testingEmail}
                      className="btn btn-secondary" 
                      style={{ fontSize: '0.8rem', padding: '0.4rem', alignSelf: 'flex-start' }}
                    >
                      {testingEmail ? 'Testing Connection...' : 'Test Gmail Alert'}
                    </button>
                  </div>
                )}
              </div>

              {/* TELEGRAM SECTION */}
              <div style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem', marginBottom: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
                    <span>Telegram Notifications</span>
                  </h4>
                  <label className="switch-toggle" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    <input 
                      type="checkbox"
                      checked={!!settings.telegramEnabled}
                      onChange={(e) => setSettings(prev => ({ ...prev, telegramEnabled: e.target.checked }))}
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                {settings.telegramEnabled && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.75rem' }}>
                    <div className="form-group">
                      <label className="form-label">Bot API Token</label>
                      <input 
                        type="password" 
                        placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ" 
                        value={settings.telegramToken || ''}
                        onChange={(e) => setSettings(prev => ({ ...prev, telegramToken: e.target.value }))}
                        className="form-input"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Chat ID / Channel Name</label>
                      <input 
                        type="text" 
                        placeholder="e.g. -100123456789 or 987654321" 
                        value={settings.telegramChatId || ''}
                        onChange={(e) => setSettings(prev => ({ ...prev, telegramChatId: e.target.value }))}
                        className="form-input"
                      />
                    </div>
                    <button 
                      type="button" 
                      onClick={handleTestTelegram}
                      disabled={testingTelegram}
                      className="btn btn-secondary" 
                      style={{ fontSize: '0.8rem', padding: '0.4rem', alignSelf: 'flex-start' }}
                    >
                      {testingTelegram ? 'Testing Connection...' : 'Test Telegram Alert'}
                    </button>
                  </div>
                )}
              </div>

              {/* WHATSAPP TWILIO SECTION */}
              <div style={{ marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
                    <span>WhatsApp Alerts (Twilio)</span>
                  </h4>
                  <label className="switch-toggle" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    <input 
                      type="checkbox"
                      checked={!!settings.whatsappEnabled}
                      onChange={(e) => setSettings(prev => ({ ...prev, whatsappEnabled: e.target.checked }))}
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                {settings.whatsappEnabled && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.75rem' }}>
                    <div className="form-group">
                      <label className="form-label">Twilio Account SID</label>
                      <input 
                        type="text" 
                        placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" 
                        value={settings.whatsappSid || ''}
                        onChange={(e) => setSettings(prev => ({ ...prev, whatsappSid: e.target.value }))}
                        className="form-input"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Twilio Auth Token</label>
                      <input 
                        type="password" 
                        placeholder="auth_token_here" 
                        value={settings.whatsappToken || ''}
                        onChange={(e) => setSettings(prev => ({ ...prev, whatsappToken: e.target.value }))}
                        className="form-input"
                      />
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">Twilio Sender Number</label>
                        <input 
                          type="text" 
                          placeholder="whatsapp:+14155238886" 
                          value={settings.whatsappFrom || ''}
                          onChange={(e) => setSettings(prev => ({ ...prev, whatsappFrom: e.target.value }))}
                          className="form-input"
                        />
                      </div>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label className="form-label">Recipient Number</label>
                        <input 
                          type="text" 
                          placeholder="whatsapp:+919876543210" 
                          value={settings.whatsappTo || ''}
                          onChange={(e) => setSettings(prev => ({ ...prev, whatsappTo: e.target.value }))}
                          className="form-input"
                        />
                      </div>
                    </div>
                    <button 
                      type="button" 
                      onClick={handleTestWhatsapp}
                      disabled={testingWhatsapp}
                      className="btn btn-secondary" 
                      style={{ fontSize: '0.8rem', padding: '0.4rem', alignSelf: 'flex-start' }}
                    >
                      {testingWhatsapp ? 'Testing Connection...' : 'Test WhatsApp Alert'}
                    </button>
                  </div>
                )}
              </div>

              <button type="submit" disabled={savingSettings} className="btn" style={{ width: '100%', marginTop: '0.5rem' }}>
                {savingSettings ? 'Saving Settings...' : 'Save Notification Configurations'}
              </button>
            </form>
          </div>

          {/* Daily Status Report Digest */}
          <div className="card" style={{ marginTop: '1.5rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
              <Webhook size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Daily Status Report Digest</span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
              Configure an automated daily telemetry digest summarizing overall system uptime, average latency, and logged incidents.
            </p>
            
            <form onSubmit={handleSaveSettings}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <span style={{ fontSize: '0.9rem', color: 'var(--text-white)', fontWeight: 500 }}>Enable Daily Digest</span>
                <label className="switch-toggle" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
                  <input 
                    type="checkbox"
                    checked={!!settings.dailyReportEnabled}
                    onChange={(e) => setSettings(prev => ({ ...prev, dailyReportEnabled: e.target.checked }))}
                  />
                  <span style={{ marginLeft: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Enabled</span>
                </label>
              </div>

              {settings.dailyReportEnabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.25rem' }}>
                  <div className="form-group">
                    <label className="form-label" style={{ fontSize: '0.8rem' }}>Preferred Delivery Time (Local Time)</label>
                    <input 
                      type="time" 
                      value={settings.dailyReportTime || '08:00'}
                      onChange={(e) => setSettings(prev => ({ ...prev, dailyReportTime: e.target.value }))}
                      className="form-input"
                      required
                    />
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.15rem', display: 'block' }}>
                      The digest will be compiled and sent at this time daily via all active notification channels.
                    </span>
                  </div>

                  <div className="form-group">
                    <label className="form-label" style={{ fontSize: '0.8rem' }}>Report Time Period</label>
                    <select 
                      value={reportRange}
                      onChange={(e) => setReportRange(e.target.value)}
                      className="form-input"
                      style={{ background: 'var(--bg-primary)', color: 'var(--text-white)', border: '1px solid var(--border-color)' }}
                    >
                      <option value="24h">Last 24 Hours</option>
                      <option value="7d">Last 7 Days</option>
                      <option value="30d">Last 30 Days</option>
                    </select>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button 
                      type="button" 
                      onClick={handleTestDailyReport}
                      disabled={testingDailyReport}
                      className="btn btn-secondary" 
                      style={{ fontSize: '0.85rem', padding: '0.4rem 0.6rem' }}
                    >
                      {testingDailyReport ? 'Dispatching Test Digest...' : 'Test Daily Report Digest'}
                    </button>
                    <button 
                      type="button" 
                      onClick={handleDownloadExcelReport}
                      disabled={downloadingExcel}
                      className="btn btn-secondary" 
                      style={{ fontSize: '0.85rem', padding: '0.4rem 0.6rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      {downloadingExcel ? <Loader size={12} className="animate-spin" /> : <FileSpreadsheet size={12} />}
                      <span>Export to Excel</span>
                    </button>
                    <button 
                      type="button" 
                      onClick={handleDownloadPdfReport}
                      disabled={downloadingPdf}
                      className="btn btn-secondary" 
                      style={{ fontSize: '0.85rem', padding: '0.4rem 0.6rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      {downloadingPdf ? <Loader size={12} className="animate-spin" /> : <Download size={12} />}
                      <span>Export PDF</span>
                    </button>
                  </div>
                </div>
              )}

              <button type="submit" disabled={savingSettings} className="btn" style={{ width: '100%' }}>
                {savingSettings ? 'Saving Settings...' : 'Save Daily Digest Configuration'}
              </button>
            </form>
          </div>

        </div>
        
        {/* Right Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
          
          {/* CSV/JSON Exports */}
          <div className="card">
            <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FileSpreadsheet size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Telemetry Data Exporter</span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
              Export historical check logs or incident logs directly into Excel CSV or JSON format.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div>
                <strong style={{ fontSize: '0.85rem', color: 'var(--text-white)', display: 'block', marginBottom: '0.5rem' }}>Monitor Latency Checks History</strong>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button onClick={() => handleExportData('csv', 'logs')} className="btn btn-secondary" style={{ flex: 1, fontSize: '0.8rem', padding: '0.4rem' }}>
                    <Download size={14} /> Export CSV
                  </button>
                  <button onClick={() => handleExportData('json', 'logs')} className="btn btn-secondary" style={{ flex: 1, fontSize: '0.8rem', padding: '0.4rem' }}>
                    <Download size={14} /> Export JSON
                  </button>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border-color)', marginTop: '0.5rem', paddingTop: '0.75rem' }}>
                <strong style={{ fontSize: '0.85rem', color: 'var(--text-white)', display: 'block', marginBottom: '0.5rem' }}>Operational Incident Logs</strong>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button onClick={() => handleExportData('csv', 'incidents')} className="btn btn-secondary" style={{ flex: 1, fontSize: '0.8rem', padding: '0.4rem' }}>
                    <Download size={14} /> Export CSV
                  </button>
                  <button onClick={() => handleExportData('json', 'incidents')} className="btn btn-secondary" style={{ flex: 1, fontSize: '0.8rem', padding: '0.4rem' }}>
                    <Download size={14} /> Export JSON
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Backup & Restore Panel */}
          <div className="card">
            <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Download size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Backup & Restore Configurations</span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
              Export your monitor definitions and notifications backup, or upload a JSON backup file to restore.
            </p>

            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
              <button 
                onClick={handleExportBackup} 
                className="btn btn-secondary" 
                style={{ flex: 1, display: 'flex', gap: '0.5rem', justifyContent: 'center', fontSize: '0.8rem' }}
              >
                <Download size={16} />
                <span>Export JSON Backup</span>
              </button>

              <label 
                className="btn btn-secondary" 
                style={{ flex: 1, display: 'flex', gap: '0.5rem', justifyContent: 'center', cursor: 'pointer', position: 'relative', fontSize: '0.8rem' }}
              >
                {restoring ? <Loader size={16} className="animate-spin" /> : <Upload size={16} />}
                <span>{restoring ? 'Restoring...' : 'Restore Backup'}</span>
                <input 
                  type="file" 
                  accept=".json"
                  onChange={handleImportBackup}
                  disabled={restoring}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </div>

          {/* Custom Protocols */}
          <div className="card" style={{ width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Cpu size={18} style={{ color: 'var(--status-unknown)' }} />
                <span>Custom Protocols</span>
              </h3>
              <button 
                onClick={handleReloadPlugins} 
                disabled={reloadingPlugins} 
                className="btn btn-secondary"
                style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem', borderRadius: '4px' }}
              >
                <RefreshCw className={reloadingPlugins ? 'animate-spin' : ''} size={10} />
                <span>Scan Folder</span>
              </button>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1rem' }}>
              Create JS plugin files in:
              <code style={{ display: 'block', padding: '0.4rem', marginTop: '0.25rem', backgroundColor: 'rgba(0,0,0,0.03)', border: '1px solid var(--border-color)', fontSize: '0.75rem', wordBreak: 'break-all' }}>
                c:\Users\HP\NetOptix\backend\plugins\
              </code>
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {plugins.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '1rem' }}>No custom plugins detected.</div>
              ) : (
                plugins.map(p => (
                  <div key={p.type} style={{ padding: '0.75rem', border: '1px solid var(--border-color)', borderRadius: '6px', backgroundColor: 'rgba(0,0,0,0.01)' }}>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-white)' }}>{p.name}</div>
                    <code style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>type: {p.type}</code>
                    
                    {p.schema && Object.keys(p.schema).length > 0 && (
                      <div style={{ marginTop: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.35rem', display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                        {Object.keys(p.schema).map(k => (
                          <span key={k} style={{ fontSize: '0.65rem', backgroundColor: 'var(--border-color)', padding: '0.05rem 0.3rem', borderRadius: '3px', color: 'var(--text-secondary)' }}>
                            {k}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Developer Docs */}
          <div className="card">
            <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Code size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Integrations API Guide</span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1rem' }}>
              Use these endpoints to feed metrics into other local apps:
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '0.1rem 0.3rem', borderRadius: '4px', backgroundColor: 'rgba(46, 160, 67, 0.15)', color: '#56d364' }}>GET</span>
                  <code style={{ fontSize: '0.8rem', color: 'var(--text-white)' }}>/api/stats</code>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Get summary metrics.</p>
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '0.1rem 0.3rem', borderRadius: '4px', backgroundColor: 'rgba(46, 160, 67, 0.15)', color: '#56d364' }}>GET</span>
                  <code style={{ fontSize: '0.8rem', color: 'var(--text-white)' }}>/api/monitors</code>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Get active statuses list.</p>
              </div>
            </div>
          </div>

        </div>
      </div>
      ) : activeTab === 'users-roles' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', alignItems: 'start' }}>
          {/* COLUMN 1: USERS */}
          <div className="card">
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
              <Users size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>User Accounts</span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1rem' }}>
              Create and manage users who can access NetOptix screen features.
            </p>

            {/* Users List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
              {users.map(u => {
                const userRole = roles.find(r => r.id === u.roleId);
                return (
                  <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', border: '1px solid var(--border-color)', borderRadius: '6px', backgroundColor: 'var(--bg-app)' }}>
                    <div>
                      <strong style={{ color: 'var(--text-white)' }}>{u.username}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                        Role: <span style={{ color: 'var(--accent-primary-hover)' }}>{userRole ? userRole.name : 'No Role Assigned'}</span>
                      </div>
                    </div>
                    
                    {hasWriteAccess() && (
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setUserId(u.id);
                            setUsername(u.username);
                            setPassword('');
                            setRoleId(u.roleId);
                            setShowUserForm(true);
                          }}
                          className="btn btn-secondary"
                          style={{ padding: '0.25rem' }}
                          title="Edit user"
                        >
                          <Edit size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u.id)}
                          disabled={u.id === 'admin-user'}
                          className="btn btn-danger"
                          style={{ padding: '0.25rem' }}
                          title="Delete user"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {hasWriteAccess() && !showUserForm && (
              <button 
                type="button"
                onClick={() => {
                  setUserId(null);
                  setUsername('');
                  setPassword('');
                  setRoleId(roles[0]?.id || '');
                  setShowUserForm(true);
                }} 
                className="btn" 
                style={{ width: '100%' }}
              >
                <Plus size={14} /> Add User Account
              </button>
            )}

            {/* User Form */}
            {showUserForm && (
              <form onSubmit={handleSaveUser} style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem', marginTop: '1.25rem' }}>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '1rem', color: 'var(--text-white)' }}>
                  {userId ? 'Edit User Account' : 'Create User Account'}
                </h4>
                <div className="form-group">
                  <label className="form-label">Username</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Password {userId && <span style={{ color: 'var(--text-muted)', fontWeight: 'normal' }}>(Leave blank to keep current)</span>}</label>
                  <input
                    type="password"
                    required={!userId}
                    className="form-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Assign Role</label>
                  <select
                    required
                    className="form-input"
                    value={roleId}
                    onChange={(e) => setRoleId(e.target.value)}
                  >
                    <option value="" disabled>Select a role...</option>
                    {roles.map(r => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>
                
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
                  <button type="submit" disabled={savingUser} className="btn" style={{ flex: 1 }}>
                    {savingUser ? 'Saving...' : 'Save User'}
                  </button>
                  <button type="button" onClick={() => setShowUserForm(false)} className="btn btn-secondary" style={{ flex: 1 }}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* COLUMN 2: ROLES */}
          <div className="card">
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
              <Shield size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Custom Roles & Permissions</span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1rem' }}>
              Define specific access rules, write restrictions, and monitor visibility scopes.
            </p>

            {/* Roles List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
              {roles.map(r => (
                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', border: '1px solid var(--border-color)', borderRadius: '6px', backgroundColor: 'var(--bg-app)' }}>
                  <div>
                    <strong style={{ color: 'var(--text-white)' }}>{r.name}</strong>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      Level: <span style={{ textTransform: 'capitalize' }}>{r.accessLevel}</span> • Screens: {r.screens.length} • Monitors: {r.monitors.includes('*') ? 'All' : r.monitors.length}
                    </div>
                  </div>

                  {hasWriteAccess() && (
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setRoleIdState(r.id);
                          setRoleName(r.name);
                          setRoleScreens(r.screens);
                          setRoleAccessLevel(r.accessLevel);
                          setRoleMonitors(r.monitors);
                          setShowRoleForm(true);
                        }}
                        className="btn btn-secondary"
                        style={{ padding: '0.25rem' }}
                        title="Edit role"
                      >
                        <Edit size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRole(r.id)}
                        disabled={r.id === 'admin-role'}
                        className="btn btn-danger"
                        style={{ padding: '0.25rem' }}
                        title="Delete role"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {hasWriteAccess() && !showRoleForm && (
              <button 
                type="button"
                onClick={() => {
                  setRoleIdState(null);
                  setRoleName('');
                  setRoleScreens(['dashboard']);
                  setRoleAccessLevel('read');
                  setRoleMonitors(['*']);
                  setShowRoleForm(true);
                }} 
                className="btn" 
                style={{ width: '100%' }}
              >
                <Plus size={14} /> Add Role Permission
              </button>
            )}

            {/* Role Form */}
            {showRoleForm && (
              <form onSubmit={handleSaveRole} style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem', marginTop: '1.25rem' }}>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '1rem', color: 'var(--text-white)' }}>
                  {roleIdState ? 'Edit Role Permission' : 'Create Role Permission'}
                </h4>
                
                <div className="form-group">
                  <label className="form-label">Role Name</label>
                  <input
                    type="text"
                    required
                    disabled={roleIdState === 'admin-role'}
                    className="form-input"
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Access Level</label>
                  <select
                    className="form-input"
                    disabled={roleIdState === 'admin-role'}
                    value={roleAccessLevel}
                    onChange={(e) => setRoleAccessLevel(e.target.value)}
                  >
                    <option value="read">Read Only (Cannot write/modify)</option>
                    <option value="write">Read & Write (Full CRUD capability)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Screen Access Permissions</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: '0.25rem' }}>
                    {[
                      { name: 'dashboard', label: 'Dashboard' },
                      { name: 'monitor-details', label: 'Monitor Details' },
                      { name: 'settings', label: 'Settings' },
                      { name: 'status-editor', label: 'Status Page Designer' },
                      { name: 'add-edit-monitors', label: 'Add/Edit Monitors' }
                    ].map(scr => {
                      const isChecked = roleScreens.includes(scr.name);
                      return (
                        <label key={scr.name} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-primary)', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            disabled={roleIdState === 'admin-role'}
                            checked={isChecked}
                            onChange={() => {
                              setRoleScreens(prev => 
                                isChecked 
                                  ? prev.filter(s => s !== scr.name)
                                  : [...prev, scr.name]
                              );
                            }}
                          />
                          <span>{scr.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Monitor Visibility Scope</label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--text-white)', cursor: 'pointer', marginBottom: '0.5rem' }}>
                    <input
                      type="checkbox"
                      disabled={roleIdState === 'admin-role'}
                      checked={roleMonitors.includes('*')}
                      onChange={(e) => handleToggleAllMonitors(e.target.checked)}
                    />
                    <strong>All Monitors (Full Scope)</strong>
                  </label>

                  {!roleMonitors.includes('*') && (
                    <div style={{ maxHeight: '130px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '0.5rem', backgroundColor: 'var(--bg-app)', marginTop: '0.5rem' }}>
                      {monitors.map(m => {
                        const isChecked = roleMonitors.includes(m.id);
                        return (
                          <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-primary)', margin: '0.25rem 0', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              disabled={roleIdState === 'admin-role'}
                              checked={isChecked}
                              onChange={() => handleToggleSpecificMonitor(m.id)}
                            />
                            <span>{m.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
                  <button type="submit" disabled={savingRole} className="btn" style={{ flex: 1 }}>
                    {savingRole ? 'Saving...' : 'Save Role'}
                  </button>
                  <button type="button" onClick={() => setShowRoleForm(false)} className="btn btn-secondary" style={{ flex: 1 }}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : activeTab === 'bulk-import' ? (
        <BulkImportPanel 
          monitors={monitors} 
          authFetch={authFetch} 
          hasWriteAccess={hasWriteAccess} 
          setImportConflicts={setImportConflicts}
          setNonConflictingMonitors={setNonConflictingMonitors}
          setConflictOnSuccess={setConflictOnSuccess}
        />
      ) : activeTab === 'port-scanner' ? (
        <PortScannerPanel 
          monitors={monitors}
          authFetch={authFetch} 
          hasWriteAccess={hasWriteAccess} 
          setImportConflicts={setImportConflicts}
          setNonConflictingMonitors={setNonConflictingMonitors}
          setConflictOnSuccess={setConflictOnSuccess}
        />
      ) : activeTab === 'modbus-scanner' ? (
        <ModbusScannerPanel 
          monitors={monitors}
          authFetch={authFetch} 
          hasWriteAccess={hasWriteAccess} 
          setImportConflicts={setImportConflicts}
          setNonConflictingMonitors={setNonConflictingMonitors}
          setConflictOnSuccess={setConflictOnSuccess}
        />
      ) : activeTab === 'internet-diagnostics' ? (
        <InternetDiagnosticsPanel 
          authFetch={authFetch} 
        />
      ) : (
        <IpScannerPanel 
          monitors={monitors}
          authFetch={authFetch} 
          hasWriteAccess={hasWriteAccess} 
          setImportConflicts={setImportConflicts}
          setNonConflictingMonitors={setNonConflictingMonitors}
          setConflictOnSuccess={setConflictOnSuccess}
        />
      )}

      {importConflicts.length > 0 && (
        <ConflictResolverModal 
          conflicts={importConflicts}
          monitors={monitors}
          onCancel={() => {
            setImportConflicts([]);
            setNonConflictingMonitors([]);
            setConflictOnSuccess(null);
          }}
          onResolve={async (resolvedConflicts) => {
            const monitorsToImport = await handleResolveConflicts(resolvedConflicts);
            setImportConflicts([]);
            setNonConflictingMonitors([]);
            if (conflictOnSuccess) {
              await conflictOnSuccess(monitorsToImport);
            }
            setConflictOnSuccess(null);
          }}
        />
      )}
    </div>
  );
}

function BulkImportPanel({ monitors, authFetch, hasWriteAccess, setImportConflicts, setNonConflictingMonitors, setConflictOnSuccess }) {
  const [importMode, setImportMode] = useState('csv'); // 'csv' or 'json'
  const [inputText, setInputText] = useState('');
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState(null);

  const csvTemplate = `name,type,interval,url,host,port,timeout,expectedStatus,showOnStatusPage
Google Gateway,ping,60,,8.8.8.8,,2000,
Primary API,http,30,https://api.example.com,,,,200,true
Modbus Edge Station,modbus,15,,192.168.1.10,502,3000,,true`;

  const jsonTemplate = `[
  {
    "name": "Google Gateway",
    "type": "ping",
    "interval": 60,
    "config": {
      "host": "8.8.8.8",
      "timeout": 2000
    }
  },
  {
    "name": "Primary API",
    "type": "http",
    "interval": 30,
    "config": {
      "url": "https://api.example.com",
      "expectedStatus": 200
    }
  }
]`;

  const splitCsvLine = (line) => {
    const res = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        res.push(cur.trim());
        cur = '';
      } else {
        cur += char;
      }
    }
    res.push(cur.trim());
    return res;
  };

  const handleImport = async (e) => {
    e.preventDefault();
    if (!inputText.trim()) {
      setErrorMsg('Please enter data to import.');
      return;
    }

    setErrorMsg('');
    setResult(null);
    setImporting(true);

    let parsedMonitors = [];

    if (importMode === 'json') {
      try {
        const parsed = JSON.parse(inputText);
        if (!Array.isArray(parsed)) {
          throw new Error('JSON data must be an array of monitor objects.');
        }
        parsedMonitors = parsed;
      } catch (err) {
        setErrorMsg(`JSON Parse Error: ${err.message}`);
        setImporting(false);
        return;
      }
    } else {
      const lines = inputText.split(/\r?\n/);
      if (lines.length < 2) {
        setErrorMsg('CSV must contain a header row and at least one data row.');
        setImporting(false);
        return;
      }

      const headers = splitCsvLine(lines[0]).map(h => h.toLowerCase().trim());
      const colIdx = {};
      headers.forEach((h, idx) => {
        colIdx[h] = idx;
      });

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const cells = splitCsvLine(line);
        const getVal = (key) => {
          const idx = colIdx[key];
          return idx !== undefined && idx < cells.length ? cells[idx] : undefined;
        };

        const name = getVal('name');
        const type = getVal('type');
        if (!name || !type) continue;

        const intervalStr = getVal('interval');
        const interval = intervalStr ? parseInt(intervalStr, 10) : 60;

        const showOnStatusPageStr = getVal('showonstatuspage') || getVal('show_on_status_page');
        const showOnStatusPage = showOnStatusPageStr !== undefined ? showOnStatusPageStr.toLowerCase() !== 'false' : true;

        const config = {};
        const configKeys = [
          'url', 'method', 'expectedstatus', 'expected_status', 'host', 'port',
          'timeout', 'brokerurl', 'broker_url', 'username', 'password',
          'unitid', 'unit_id', 'readregister', 'read_register',
          'modbusmin', 'modbus_min', 'modbusmax', 'modbus_max',
          'pushtoken', 'push_token', 'maxretries', 'max_retries'
        ];

        configKeys.forEach(k => {
          const val = getVal(k);
          if (val !== undefined && val !== '') {
            let apiAttr = k;
            if (k === 'expectedstatus' || k === 'expected_status') apiAttr = 'expectedStatus';
            else if (k === 'brokerurl' || k === 'broker_url') apiAttr = 'brokerUrl';
            else if (k === 'unitid' || k === 'unit_id') apiAttr = 'unitId';
            else if (k === 'readregister' || k === 'read_register') apiAttr = 'readRegister';
            else if (k === 'modbusmin' || k === 'modbus_min') apiAttr = 'modbusMin';
            else if (k === 'modbusmax' || k === 'modbus_max') apiAttr = 'modbusMax';
            else if (k === 'pushtoken' || k === 'push_token') apiAttr = 'pushToken';
            else if (k === 'maxretries' || k === 'max_retries') apiAttr = 'maxRetries';

            if (['expectedStatus', 'port', 'timeout', 'unitId', 'readRegister', 'maxRetries'].includes(apiAttr)) {
              config[apiAttr] = parseInt(val, 10);
            } else if (['modbusMin', 'modbusMax'].includes(apiAttr)) {
              config[apiAttr] = parseFloat(val);
            } else {
              config[apiAttr] = val;
            }
          }
        });

        parsedMonitors.push({
          name,
          type: type.toLowerCase(),
          interval,
          config,
          showOnStatusPage
        });
      }

      if (parsedMonitors.length === 0) {
        setErrorMsg('No valid rows parsed from CSV. Make sure "name" and "type" columns are present.');
        setImporting(false);
        return;
      }
    }

    const conflicts = [];
    const nonConflicting = [];
    
    parsedMonitors.forEach(m => {
      const existing = monitors.find(mon => mon.name.toLowerCase() === m.name.toLowerCase());
      if (existing) {
        conflicts.push({
          name: m.name,
          existingMonitor: existing,
          newMonitor: m
        });
      } else {
        nonConflicting.push(m);
      }
    });

    const executeImport = async (finalMonitors) => {
      if (finalMonitors.length === 0) {
        setResult({ importedCount: 0, skippedCount: conflicts.length, skipped: conflicts.map(c => ({ name: c.name, reason: 'Skipped' })), errors: [] });
        return;
      }
      try {
        setImporting(true);
        const res = await authFetch('/api/monitors/bulk/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ monitors: finalMonitors })
        });

        const data = await res.json();
        if (res.ok) {
          setResult(data);
          setInputText('');
        } else {
          setErrorMsg(data.error || 'Failed to import monitors.');
        }
      } catch (err) {
        setErrorMsg(`Network error: ${err.message}`);
      } finally {
        setImporting(false);
      }
    };

    if (conflicts.length > 0) {
      setImporting(false);
      setNonConflictingMonitors(nonConflicting);
      setImportConflicts(conflicts);
      setConflictOnSuccess(() => executeImport);
    } else {
      await executeImport(parsedMonitors);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
      <div className="card">
        <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
          <Plus size={18} style={{ color: 'var(--accent-primary)' }} />
          <span>Bulk Import Monitors / Devices</span>
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
          Quickly onboard multiple devices or endpoints by pasting CSV rows or a JSON array.
        </p>

        {/* Tab Selection */}
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem' }}>
          <button
            type="button"
            onClick={() => { setImportMode('csv'); setErrorMsg(''); setResult(null); }}
            className={`btn ${importMode === 'csv' ? '' : 'btn-secondary'}`}
            style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
          >
            CSV Format (Excel Paste)
          </button>
          <button
            type="button"
            onClick={() => { setImportMode('json'); setErrorMsg(''); setResult(null); }}
            className={`btn ${importMode === 'json' ? '' : 'btn-secondary'}`}
            style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
          >
            JSON Array Format
          </button>
        </div>

        {/* Template Box */}
        <div style={{ marginBottom: '1.25rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
            Expected {importMode.toUpperCase()} Template / Format Example:
          </div>
          <pre style={{ 
            fontSize: '0.7rem', 
            padding: '0.75rem', 
            backgroundColor: 'rgba(0,0,0,0.2)', 
            border: '1px solid var(--border-color)', 
            borderRadius: '6px',
            color: 'var(--text-primary)',
            overflowX: 'auto',
            maxHeight: '130px'
          }}>
            {importMode === 'csv' ? csvTemplate : jsonTemplate}
          </pre>
        </div>

        {/* Text Input Area */}
        <form onSubmit={handleImport}>
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label className="form-label" style={{ fontSize: '0.8rem' }}>
              Paste raw {importMode.toUpperCase()} data here
            </label>
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={importMode === 'csv' 
                ? 'name,type,interval,url,host,port...\nMy Monitor,http,60,https://my-site.com,,,' 
                : '[\n  {\n    "name": "My Monitor",\n    "type": "http",\n    "config": { "url": "https://my-site.com" }\n  }\n]'
              }
              className="form-input"
              rows={8}
              style={{ fontFamily: 'monospace', fontSize: '0.8rem', resize: 'vertical' }}
              disabled={importing || !hasWriteAccess()}
            />
          </div>

          {errorMsg && (
            <div className="card" style={{ padding: '0.75rem 1rem', backgroundColor: 'rgba(244, 63, 94, 0.1)', borderColor: 'rgba(244, 63, 94, 0.25)', color: 'var(--status-down)', fontSize: '0.8rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span>{errorMsg}</span>
            </div>
          )}

          <button 
            type="submit" 
            disabled={importing || !hasWriteAccess() || !inputText.trim()} 
            className="btn"
            style={{ width: '100%' }}
          >
            {importing ? <Loader className="animate-spin" size={14} style={{ marginRight: '0.5rem' }} /> : <Plus size={14} style={{ marginRight: '0.5rem' }} />}
            <span>{importing ? 'Importing Devices...' : 'Begin Bulk Import'}</span>
          </button>

          {!hasWriteAccess() && (
            <p style={{ color: 'var(--status-down)', fontSize: '0.75rem', marginTop: '0.5rem', textAlign: 'center' }}>
              Access Denied: Write privileges are required to perform bulk imports.
            </p>
          )}
        </form>
      </div>

      {/* Result Report Panel */}
      {result && (
        <div className="card" style={{ borderLeft: '4px solid var(--status-up)' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '0.75rem' }}>
            Bulk Import Execution Summary
          </h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Imported</div>
              <strong style={{ fontSize: '1.25rem', color: 'var(--status-up)' }}>{result.importedCount}</strong>
            </div>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Duplicates Skipped</div>
              <strong style={{ fontSize: '1.25rem', color: 'var(--status-unknown)' }}>{result.skippedCount}</strong>
            </div>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Failures/Errors</div>
              <strong style={{ fontSize: '1.25rem', color: result.errors.length > 0 ? 'var(--status-down)' : 'var(--text-muted)' }}>{result.errors.length}</strong>
            </div>
          </div>

          {result.skipped && result.skipped.length > 0 && (
            <div style={{ marginBottom: '0.75rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--status-unknown)', marginBottom: '0.25rem' }}>Skipped Duplicates:</div>
              <ul style={{ paddingLeft: '1.25rem', fontSize: '0.75rem', color: 'var(--text-secondary)', margin: 0 }}>
                {result.skipped.map((s, idx) => (
                  <li key={idx}><strong>{s.name}</strong> - {s.reason}</li>
                ))}
              </ul>
            </div>
          )}

          {result.errors && result.errors.length > 0 && (
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--status-down)', marginBottom: '0.25rem' }}>Execution Errors:</div>
              <ul style={{ paddingLeft: '1.25rem', fontSize: '0.75rem', color: '#ff7b72', margin: 0 }}>
                {result.errors.map((e, idx) => (
                  <li key={idx}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function IpScannerPanel({ monitors, authFetch, hasWriteAccess, setImportConflicts, setNonConflictingMonitors, setConflictOnSuccess }) {
  const [startIp, setStartIp] = useState('192.168.1.1');
  const [endIp, setEndIp] = useState('192.168.1.50');
  const [scanTimeout, setScanTimeout] = useState(2500);
  const [concurrency, setConcurrency] = useState(50);
  const [showVendor, setShowVendor] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [hosts, setHosts] = useState([]);
  const [scanExecuted, setScanExecuted] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const handleScan = async (e) => {
    e.preventDefault();
    if (!startIp.trim() || !endIp.trim()) {
      setErrorMsg('Please specify both Start and End IP addresses.');
      return;
    }
    setErrorMsg('');
    setScanExecuted(false);
    setHosts([]);
    setImportResult(null);
    setScanning(true);

    try {
      const res = await authFetch('/api/settings/ip-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startIp,
          endIp,
          timeout: parseInt(scanTimeout, 10),
          concurrency: parseInt(concurrency, 10),
          showVendor
        })
      });

      const data = await res.json();
      if (res.ok) {
        if (data.success) {
          const mappedHosts = (data.hosts || []).map(h => ({
            ...h,
            checked: true,
            friendlyName: h.hostname || `Ping Monitor ${h.ip}`,
            interval: 60
          }));
          setHosts(mappedHosts);
          setScanExecuted(true);
        } else {
          setErrorMsg(data.error || 'Failed to scan network subnet.');
        }
      } else {
        setErrorMsg(data.error || 'Failed to scan network subnet.');
      }
    } catch (err) {
      setErrorMsg(`Scanning error: ${err.message}`);
    } finally {
      setScanning(false);
    }
  };

  const handleToggleSelectAll = (checked) => {
    setHosts(prev => prev.map(h => ({ ...h, checked })));
  };

  const handleHostChange = (ip, field, value) => {
    setHosts(prev => prev.map(h => h.ip === ip ? { ...h, [field]: value } : h));
  };

  const handleBulkImport = async () => {
    const selected = hosts.filter(h => h.checked);
    if (selected.length === 0) return;

    setImporting(true);
    setErrorMsg('');
    setImportResult(null);

    const parsedMonitors = selected.map(h => ({
      name: h.friendlyName,
      type: 'ping',
      interval: h.interval,
      config: {
        host: h.ip,
        timeout: parseInt(scanTimeout, 10)
      },
      showOnStatusPage: true
    }));

    const conflicts = [];
    const nonConflicting = [];
    
    parsedMonitors.forEach(m => {
      const existing = monitors.find(mon => mon.name.toLowerCase() === m.name.toLowerCase());
      if (existing) {
        conflicts.push({
          name: m.name,
          existingMonitor: existing,
          newMonitor: m
        });
      } else {
        nonConflicting.push(m);
      }
    });

    const executeImport = async (finalMonitors) => {
      if (finalMonitors.length === 0) {
        setImportResult({ importedCount: 0, skippedCount: conflicts.length, errors: [] });
        return;
      }
      try {
        setImporting(true);
        const res = await authFetch('/api/monitors/bulk/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ monitors: finalMonitors })
        });
        const data = await res.json();
        if (res.ok) {
          setImportResult(data);
          // Mark imported hosts as checked: false and imported: true
          setHosts(prev => prev.map(h => {
            const wasImported = selected.some(s => s.ip === h.ip);
            return wasImported ? { ...h, checked: false, imported: true } : h;
          }));
        } else {
          setErrorMsg(data.error || 'Failed to import selected devices.');
        }
      } catch (err) {
        setErrorMsg(`Import failed: ${err.message}`);
      } finally {
        setImporting(false);
      }
    };

    if (conflicts.length > 0) {
      setImporting(false);
      setNonConflictingMonitors(nonConflicting);
      setImportConflicts(conflicts);
      setConflictOnSuccess(() => executeImport);
    } else {
      await executeImport(parsedMonitors);
    }
  };

  const allChecked = hosts.length > 0 && hosts.every(h => h.checked);
  const selectedCount = hosts.filter(h => h.checked).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
      {/* Scan Config Card */}
      <div className="card">
        <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
          <Search size={18} style={{ color: 'var(--accent-primary)' }} />
          <span>IP Network Range Scanner</span>
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
          Sweep a local network range to discover active hosts and instantly add them as Ping monitors.
        </p>

        <form onSubmit={handleScan}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Start IP Address</label>
              <input
                type="text"
                value={startIp}
                onChange={(e) => setStartIp(e.target.value)}
                placeholder="192.168.1.1"
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>End IP Address</label>
              <input
                type="text"
                value={endIp}
                onChange={(e) => setEndIp(e.target.value)}
                placeholder="192.168.1.50"
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Timeout (ms)</label>
              <input
                type="number"
                value={scanTimeout}
                onChange={(e) => setScanTimeout(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                min="50"
                max="5000"
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Concurrency (threads)</label>
              <input
                type="number"
                value={concurrency}
                onChange={(e) => setConcurrency(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                min="1"
                max="100"
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
            <input
              type="checkbox"
              id="showVendor"
              checked={showVendor}
              onChange={(e) => setShowVendor(e.target.checked)}
              disabled={scanning || !hasWriteAccess()}
              style={{ cursor: 'pointer', width: 'auto' }}
            />
            <label htmlFor="showVendor" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', cursor: 'pointer', userSelect: 'none' }}>
              Show Vendor Name (Decode MAC Address via API)
            </label>
          </div>

          {errorMsg && (
            <div className="card" style={{ padding: '0.75rem 1rem', backgroundColor: 'rgba(244, 63, 94, 0.1)', borderColor: 'rgba(244, 63, 94, 0.25)', color: 'var(--status-down)', fontSize: '0.8rem', marginBottom: '1rem' }}>
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={scanning || !hasWriteAccess()}
            className="btn"
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
          >
            {scanning ? (
              <>
                <Loader className="animate-spin" size={14} />
                <span>Scanning Network Subnet...</span>
              </>
            ) : (
              <>
                <RefreshCw size={14} />
                <span>Start Network Scan</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Progress Animation Panel */}
      {scanning && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2.5rem 1.5rem', gap: '1rem' }}>
          <div style={{ position: 'relative', width: '50px', height: '50px' }}>
            <div style={{
              position: 'absolute',
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              border: '3px solid var(--accent-primary)',
              borderTopColor: 'transparent',
              animation: 'spin 1s linear infinite'
            }} />
            <div style={{
              position: 'absolute',
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              border: '3px dashed var(--accent-primary-hover)',
              opacity: 0.4,
              animation: 'spin 3s linear infinite reverse'
            }} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <h4 style={{ color: 'var(--text-white)', fontSize: '0.95rem', fontWeight: 600 }}>Sweeping Subnet Range</h4>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.25rem' }}>
              Pinging range {startIp} to {endIp} in parallel...
            </p>
          </div>
        </div>
      )}

      {/* Scan Results Panel */}
      {scanExecuted && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-white)' }}>
                Scan Results
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.15rem' }}>
                Discovered <strong style={{ color: 'var(--status-up)' }}>{hosts.length}</strong> active host{hosts.length !== 1 ? 's' : ''}.
              </p>
            </div>
            {hosts.length > 0 && (
              <button
                type="button"
                onClick={handleBulkImport}
                disabled={selectedCount === 0 || importing}
                className="btn"
                style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
              >
                {importing ? 'Importing...' : `Import ${selectedCount} Selected Device${selectedCount !== 1 ? 's' : ''}`}
              </button>
            )}
          </div>

          {hosts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              No active hosts responded to the ping scan. Try checking your network parameters or increasing the timeout.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '0.6rem 0.5rem', width: '40px' }}>
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={(e) => handleToggleSelectAll(e.target.checked)}
                        style={{ cursor: 'pointer' }}
                      />
                    </th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '150px' }}>IP Address</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '160px' }}>MAC Address</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '180px' }}>Vendor</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '100px' }}>Latency</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Friendly Monitor Name</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '140px' }}>Interval</th>
                  </tr>
                </thead>
                <tbody>
                  {hosts.map((host) => (
                    <tr
                      key={host.ip}
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                        backgroundColor: host.imported ? 'rgba(46, 160, 67, 0.05)' : 'transparent',
                        opacity: host.imported ? 0.75 : 1,
                        transition: 'background-color 0.2s'
                      }}
                    >
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <input
                          type="checkbox"
                          checked={host.checked}
                          disabled={host.imported}
                          onChange={(e) => handleHostChange(host.ip, 'checked', e.target.checked)}
                          style={{ cursor: 'pointer' }}
                        />
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem', fontWeight: 600, color: 'var(--text-white)' }}>
                        {host.ip}
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem', fontFamily: 'monospace', color: 'var(--text-secondary)' }}>
                        {host.mac || 'N/A'}
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem', color: 'var(--text-primary)' }}>
                        {host.vendor || (showVendor ? 'Unknown' : 'Disabled')}
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <span style={{
                          color: host.latency < 5 ? '#56d364' : host.latency < 25 ? 'var(--status-unknown)' : '#ff7b72',
                          fontWeight: 500
                        }}>
                          {host.latency} ms
                        </span>
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        {host.imported ? (
                          <span style={{ fontSize: '0.75rem', color: 'var(--status-up)', fontWeight: 600 }}>
                            ✓ Imported successfully
                          </span>
                        ) : (
                          <input
                            type="text"
                            value={host.friendlyName}
                            onChange={(e) => handleHostChange(host.ip, 'friendlyName', e.target.value)}
                            className="form-input"
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem', width: '90%' }}
                            disabled={!host.checked}
                          />
                        )}
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <select
                          value={host.interval}
                          onChange={(e) => handleHostChange(host.ip, 'interval', parseInt(e.target.value, 10))}
                          className="form-input"
                          style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                          disabled={host.imported || !host.checked}
                        >
                          <option value="10">10 sec</option>
                          <option value="30">30 sec</option>
                          <option value="60">60 sec</option>
                          <option value="120">2 min</option>
                          <option value="300">5 min</option>
                          <option value="600">10 min</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Import Result Panel */}
      {importResult && (
        <div className="card" style={{ borderLeft: '4px solid var(--status-up)' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '0.75rem' }}>
            IP Scan Import Summary
          </h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Imported</div>
              <strong style={{ fontSize: '1.25rem', color: 'var(--status-up)' }}>{importResult.importedCount}</strong>
            </div>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Skipped (Duplicates)</div>
              <strong style={{ fontSize: '1.25rem', color: 'var(--status-unknown)' }}>{importResult.skippedCount}</strong>
            </div>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Errors</div>
              <strong style={{ fontSize: '1.25rem', color: importResult.errors.length > 0 ? 'var(--status-down)' : 'var(--text-muted)' }}>{importResult.errors.length}</strong>
            </div>
          </div>

          {importResult.errors && importResult.errors.length > 0 && (
            <div style={{ marginTop: '0.75rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--status-down)', marginBottom: '0.25rem' }}>Errors:</div>
              <ul style={{ paddingLeft: '1.25rem', fontSize: '0.75rem', color: '#ff7b72', margin: 0 }}>
                {importResult.errors.map((e, idx) => (
                  <li key={idx}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ConflictResolverModal({ conflicts, monitors, onCancel, onResolve }) {
  const [resolved, setResolved] = useState(() => 
    conflicts.map(c => ({
      ...c,
      resolution: 'skip', // default to skip
      newName: `${c.name} - New`,
      existingNewName: `${c.name} - Old`
    }))
  );

  const handleOptionChange = (idx, resolution) => {
    setResolved(prev => prev.map((item, i) => i === idx ? { ...item, resolution } : item));
  };

  const handleNameChange = (idx, field, val) => {
    setResolved(prev => prev.map((item, i) => i === idx ? { ...item, [field]: val } : item));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    for (const item of resolved) {
      if (item.resolution === 'rename-new') {
        const nameVal = item.newName.trim();
        if (!nameVal) {
          alert('Please enter a new name for the imported device.');
          return;
        }
        const exists = monitors.find(m => m.name.toLowerCase() === nameVal.toLowerCase());
        if (exists) {
          alert(`The name "${nameVal}" is already in use by another monitor. Please choose a different name.`);
          return;
        }
      }
      if (item.resolution === 'rename-existing') {
        const nameVal = item.existingNewName.trim();
        if (!nameVal) {
          alert('Please enter a new name for the existing device.');
          return;
        }
        const exists = monitors.find(m => m.name.toLowerCase() === nameVal.toLowerCase() && m.id !== item.existingMonitor.id);
        if (exists) {
          alert(`The name "${nameVal}" is already in use by another monitor. Please choose a different name.`);
          return;
        }
      }
    }
    onResolve(resolved);
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(10, 10, 15, 0.85)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '1.5rem'
    }}>
      <div className="card" style={{
        maxWidth: '650px',
        width: '100%',
        maxHeight: '85vh',
        overflowY: 'auto',
        border: '1px solid var(--border-color)',
        boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
        padding: '1.5rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem'
      }}>
        <div>
          <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-white)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ShieldAlert size={22} style={{ color: 'var(--status-unknown)' }} />
            <span>Resolve Device Name Conflicts</span>
          </h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0 }}>
            The following device names already exist in your system. Choose an option for each to resolve the conflict:
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {resolved.map((item, idx) => (
              <div key={idx} style={{
                padding: '1rem',
                backgroundColor: 'rgba(255,255,255,0.02)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: 'var(--text-white)', fontSize: '0.95rem' }}>{item.name}</strong>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', padding: '0.1rem 0.4rem', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '4px' }}>
                    Type: {item.newMonitor.type}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  {/* Option 1: Keep existing */}
                  <label style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.5rem',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    color: 'var(--text-primary)',
                    backgroundColor: item.resolution === 'skip' ? 'rgba(255,255,255,0.05)' : 'transparent'
                  }}>
                    <input
                      type="radio"
                      name={`conflict-${idx}`}
                      checked={item.resolution === 'skip'}
                      onChange={() => handleOptionChange(idx, 'skip')}
                    />
                    <span>Keep Existing (Skip New)</span>
                  </label>

                  {/* Option 2: Replace existing */}
                  <label style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.5rem',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    color: 'var(--text-primary)',
                    backgroundColor: item.resolution === 'replace' ? 'rgba(255,255,255,0.05)' : 'transparent'
                  }}>
                    <input
                      type="radio"
                      name={`conflict-${idx}`}
                      checked={item.resolution === 'replace'}
                      onChange={() => handleOptionChange(idx, 'replace')}
                    />
                    <span>Overwrite/Replace Existing</span>
                  </label>

                  {/* Option 3: Rename New */}
                  <label style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.5rem',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    color: 'var(--text-primary)',
                    backgroundColor: item.resolution === 'rename-new' ? 'rgba(255,255,255,0.05)' : 'transparent'
                  }}>
                    <input
                      type="radio"
                      name={`conflict-${idx}`}
                      checked={item.resolution === 'rename-new'}
                      onChange={() => handleOptionChange(idx, 'rename-new')}
                    />
                    <span>Rename New Device</span>
                  </label>

                  {/* Option 4: Rename Existing */}
                  <label style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.5rem',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    color: 'var(--text-primary)',
                    backgroundColor: item.resolution === 'rename-existing' ? 'rgba(255,255,255,0.05)' : 'transparent'
                  }}>
                    <input
                      type="radio"
                      name={`conflict-${idx}`}
                      checked={item.resolution === 'rename-existing'}
                      onChange={() => handleOptionChange(idx, 'rename-existing')}
                    />
                    <span>Rename Existing Device</span>
                  </label>
                </div>

                {/* Conditional Inputs */}
                {item.resolution === 'rename-new' && (
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontSize: '0.75rem' }}>New Name for Imported Device</label>
                    <input
                      type="text"
                      className="form-input"
                      value={item.newName}
                      onChange={(e) => handleNameChange(idx, 'newName', e.target.value)}
                      style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                      required
                    />
                  </div>
                )}

                {item.resolution === 'rename-existing' && (
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontSize: '0.75rem' }}>Rename Existing Device in DB to:</label>
                    <input
                      type="text"
                      className="form-input"
                      value={item.existingNewName}
                      onChange={(e) => handleNameChange(idx, 'existingNewName', e.target.value)}
                      style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                      required
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button type="submit" className="btn" style={{ flex: 1 }}>
              Resolve and Proceed
            </button>
            <button type="button" onClick={onCancel} className="btn btn-secondary" style={{ flex: 1 }}>
              Cancel Import
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PortScannerPanel({ monitors, authFetch, hasWriteAccess, setImportConflicts, setNonConflictingMonitors, setConflictOnSuccess }) {
  const [host, setHost] = useState('127.0.0.1');
  const [startPort, setStartPort] = useState(1);
  const [endPort, setEndPort] = useState(1024);
  const [scanTimeout, setScanTimeout] = useState(500);
  const [concurrency, setConcurrency] = useState(50);
  const [scanning, setScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [ports, setPorts] = useState([]);
  const [scanExecuted, setScanExecuted] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [resolvedIp, setResolvedIp] = useState('');
  const [scanTargetHost, setScanTargetHost] = useState('');
  const [reverseDns, setReverseDns] = useState('');
  const [hostInfo, setHostInfo] = useState(null);
  
  const [cliLogs, setCliLogs] = useState([]);

  const handleScan = async (e) => {
    e.preventDefault();
    if (!host.trim()) {
      setErrorMsg('Please specify a target IP address or hostname.');
      return;
    }
    const sPort = parseInt(startPort, 10);
    const ePort = parseInt(endPort, 10);
    if (isNaN(sPort) || sPort < 1 || sPort > 65535 || isNaN(ePort) || ePort < 1 || ePort > 65535) {
      setErrorMsg('Ports must be numbers between 1 and 65535.');
      return;
    }
    if (sPort > ePort) {
      setErrorMsg('Start port cannot be greater than End port.');
      return;
    }
    if (ePort - sPort + 1 > 2048) {
      setErrorMsg('Port range is too large. Maximum scan range is 2048 ports.');
      return;
    }

    setErrorMsg('');
    setScanExecuted(false);
    setPorts([]);
    setImportResult(null);
    setResolvedIp('');
    setScanTargetHost('');
    setReverseDns('');
    setHostInfo(null);
    setScanning(true);
    
    const startTime = Date.now();
    setCliLogs([
      { text: `$ netoptix-scan --host ${host.trim()} --range ${sPort}-${ePort} --timeout ${scanTimeout}ms --concurrency ${concurrency}`, color: '#ffffff' },
      { text: `[i] Resolving target hostname "${host.trim()}"...`, color: '#58a6ff' }
    ]);

    try {
      const res = await authFetch('/api/settings/port-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: host.trim(),
          startPort: sPort,
          endPort: ePort,
          timeout: parseInt(scanTimeout, 10),
          concurrency: parseInt(concurrency, 10)
        })
      });

      const data = await res.json();
      if (res.ok) {
        if (data.success) {
          const resolvedIp = data.ip || host.trim();
          const logs = [
            { text: `$ netoptix-scan --host ${host.trim()} --range ${sPort}-${ePort} --timeout ${scanTimeout}ms --concurrency ${concurrency}`, color: '#ffffff' },
            { text: `[i] Resolving target hostname "${host.trim()}"...`, color: '#58a6ff' },
            { text: `[+] Resolved host successfully to IP: ${resolvedIp}`, color: '#27c93f' },
            { text: `[i] Connection check sweep started on ports range: ${sPort}-${ePort}`, color: '#58a6ff' },
            { text: `[i] Checking port socket responses...`, color: '#58a6ff' }
          ];

          if (data.ports && data.ports.length > 0) {
            data.ports.forEach(p => {
              logs.push({ text: `[+] Port ${p.port}/tcp is open (${p.service}) - ${p.latency}ms`, color: '#39ea49' });
            });
          }

          logs.push({ text: `[+] Scan completed in ${((Date.now() - startTime) / 1000).toFixed(2)}s. Found ${data.ports.length} open ports.`, color: '#27c93f' });
          setCliLogs(logs);

          const mappedPorts = (data.ports || []).map(p => ({
            ...p,
            checked: true,
            friendlyName: `${data.host}:${p.port} (${p.service})`,
            interval: 60
          }));
          setPorts(mappedPorts);
          setResolvedIp(data.ip || '');
          setScanTargetHost(data.host || host.trim());
          setReverseDns(data.reverseDns || '');
          setHostInfo(data.hostInfo || null);
          setScanExecuted(true);
        } else {
          setErrorMsg(data.error || 'Failed to scan ports.');
          setCliLogs(prev => [
            ...prev,
            { text: `[-] Scan failed: ${data.error || 'API response error'}`, color: '#ff5f56' }
          ]);
        }
      } else {
        setErrorMsg(data.error || 'Failed to scan ports.');
        setCliLogs(prev => [
          ...prev,
          { text: `[-] Scan failed with server status ${res.status}: ${data.error || 'Internal error'}`, color: '#ff5f56' }
        ]);
      }
    } catch (err) {
      setErrorMsg(`Scanning error: ${err.message}`);
      setCliLogs(prev => [
        ...prev,
        { text: `[-] Scanning error occurred: ${err.message}`, color: '#ff5f56' }
      ]);
    } finally {
      setScanning(false);
    }
  };

  const handleToggleSelectAll = (checked) => {
    setPorts(prev => prev.map(p => ({ ...p, checked })));
  };

  const handlePortChange = (portNumber, field, value) => {
    setPorts(prev => prev.map(p => p.port === portNumber ? { ...p, [field]: value } : p));
  };

  const handleBulkImport = async () => {
    const selected = ports.filter(p => p.checked);
    if (selected.length === 0) return;

    setImporting(true);
    setErrorMsg('');
    setImportResult(null);

    const parsedMonitors = selected.map(p => ({
      name: p.friendlyName,
      type: 'tcp',
      interval: p.interval,
      config: {
        host: host.trim(),
        port: p.port,
        timeout: parseInt(scanTimeout, 10)
      },
      showOnStatusPage: true
    }));

    const conflicts = [];
    const nonConflicting = [];
    
    parsedMonitors.forEach(m => {
      const existing = monitors.find(mon => mon.name.toLowerCase() === m.name.toLowerCase());
      if (existing) {
        conflicts.push({
          name: m.name,
          existingMonitor: existing,
          newMonitor: m
        });
      } else {
        nonConflicting.push(m);
      }
    });

    const executeImport = async (finalMonitors) => {
      if (finalMonitors.length === 0) {
        setImportResult({ importedCount: 0, skippedCount: conflicts.length, errors: [] });
        return;
      }
      try {
        setImporting(true);
        const res = await authFetch('/api/monitors/bulk/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ monitors: finalMonitors })
        });
        const data = await res.json();
        if (res.ok) {
          setImportResult(data);
          setPorts(prev => prev.map(p => {
            const wasImported = selected.some(s => s.port === p.port);
            return wasImported ? { ...p, checked: false, imported: true } : p;
          }));
        } else {
          setErrorMsg(data.error || 'Failed to import selected ports.');
        }
      } catch (err) {
        setErrorMsg(`Import failed: ${err.message}`);
      } finally {
        setImporting(false);
      }
    };

    if (conflicts.length > 0) {
      setImporting(false);
      setNonConflictingMonitors(nonConflicting);
      setImportConflicts(conflicts);
      setConflictOnSuccess(() => executeImport);
    } else {
      await executeImport(parsedMonitors);
    }
  };

  const allChecked = ports.length > 0 && ports.every(p => p.checked);
  const selectedCount = ports.filter(p => p.checked).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
      {/* Scan Config Card */}
      <div className="card">
        <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
          <Search size={18} style={{ color: 'var(--accent-primary)' }} />
          <span>TCP Port Range Scanner</span>
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
          Scan a range of TCP ports on any IP address or domain to discover open services and add them as TCP uptime monitors.
        </p>

        <div style={{ 
          backgroundColor: 'rgba(56, 139, 253, 0.1)', 
          border: '1px solid rgba(56, 139, 253, 0.25)', 
          borderRadius: '6px', 
          padding: '0.75rem 1rem', 
          marginBottom: '1.25rem',
          fontSize: '0.8rem',
          color: 'var(--text-primary)',
          lineHeight: '1.4'
        }}>
          <strong style={{ color: 'var(--accent-primary)', display: 'block', marginBottom: '0.25rem' }}>💡 Pro-Tip for Accurate Scans:</strong>
          If you are scanning remote hosts or see fewer ports than expected, try <strong>increasing the Timeout</strong> (e.g., 500ms - 1000ms) or <strong>decreasing the Concurrency</strong> (e.g., 10 - 20). High concurrency can trigger rate limits or firewall defenses on the target device.
        </div>

        <form onSubmit={handleScan}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Target Host / IP Address</label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="127.0.0.1 or localhost"
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Start Port</label>
              <input
                type="number"
                value={startPort}
                onChange={(e) => setStartPort(e.target.value)}
                placeholder="1"
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                min="1"
                max="65535"
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>End Port</label>
              <input
                type="number"
                value={endPort}
                onChange={(e) => setEndPort(e.target.value)}
                placeholder="1024"
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                min="1"
                max="65535"
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Timeout (ms)</label>
              <input
                type="number"
                value={scanTimeout}
                onChange={(e) => setScanTimeout(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                min="50"
                max="5000"
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Concurrency (threads)</label>
              <input
                type="number"
                value={concurrency}
                onChange={(e) => setConcurrency(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                min="1"
                max="100"
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
          </div>

          {errorMsg && (
            <div className="card" style={{ padding: '0.75rem 1rem', backgroundColor: 'rgba(244, 63, 94, 0.1)', borderColor: 'rgba(244, 63, 94, 0.25)', color: 'var(--status-down)', fontSize: '0.8rem', marginBottom: '1rem' }}>
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={scanning || !hasWriteAccess()}
            className="btn"
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
          >
            {scanning ? (
              <>
                <Loader className="animate-spin" size={14} />
                <span>Scanning Ports Range...</span>
              </>
            ) : (
              <>
                <RefreshCw size={14} />
                <span>Start Port Scan</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Progress Animation Panel */}
      {scanning && (
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '1.25rem 1.5rem' }}>
          <Loader className="animate-spin" style={{ color: 'var(--accent-primary)' }} size={20} />
          <div>
            <h4 style={{ color: 'var(--text-white)', fontSize: '0.9rem', fontWeight: 600 }}>Scanning Ports Range...</h4>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.25rem' }}>
              Probing ports {startPort} to {endPort} on {host} in parallel...
            </p>
          </div>
        </div>
      )}

      {/* Scan Results Panel */}
      {scanExecuted && (
        <div className="card">
          {/* Header Controls */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-white)' }}>
                Scan Results
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.15rem' }}>
                Discovered <strong style={{ color: 'var(--status-up)' }}>{ports.length}</strong> open port{ports.length !== 1 ? 's' : ''}.
              </p>
            </div>
            
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
              {ports.length > 0 && (
                <button
                  type="button"
                  onClick={handleBulkImport}
                  disabled={selectedCount === 0 || importing}
                  className="btn"
                  style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                >
                  {importing ? 'Importing...' : `Import ${selectedCount} Selected Device${selectedCount !== 1 ? 's' : ''}`}
                </button>
              )}
            </div>
          </div>

          {/* Host Information Panel */}
          {(resolvedIp || hostInfo) && (
            <div style={{ 
              backgroundColor: 'rgba(0, 0, 0, 0.15)',
              border: '1px solid var(--border-color)',
              borderRadius: '8px',
              padding: '1rem 1.25rem',
              marginBottom: '1.25rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1.25rem',
              fontSize: '0.85rem'
            }}>
              <div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.25rem' }}>Target Host / Website</div>
                <strong style={{ color: 'var(--text-white)' }}>{scanTargetHost}</strong>
              </div>
              {resolvedIp && (
                <div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.25rem' }}>Resolved IP Address</div>
                  <strong style={{ color: 'var(--accent-primary)' }}>{resolvedIp}</strong>
                </div>
              )}
              {reverseDns && (
                <div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.25rem' }}>Reverse DNS (PTR)</div>
                  <div style={{ color: 'var(--text-primary)', wordBreak: 'break-all' }}>{reverseDns}</div>
                </div>
              )}
              {hostInfo?.country && (
                <div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.25rem' }}>Location / Geo IP</div>
                  <div style={{ color: 'var(--text-primary)' }}>
                    {hostInfo.city ? `${hostInfo.city}, ` : ''}
                    {hostInfo.region ? `${hostInfo.region}, ` : ''}
                    {hostInfo.country}
                  </div>
                </div>
              )}
              {hostInfo?.isp && (
                <div style={{ gridColumn: 'span 2' }}>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.25rem' }}>Hosting Provider / ASN</div>
                  <div style={{ color: 'var(--text-primary)' }}>
                    {hostInfo.isp}
                    {hostInfo.as ? ` (${hostInfo.as})` : ''}
                  </div>
                </div>
              )}
            </div>
          )}

          {ports.length === 0 ? (
            <div style={{ 
              textAlign: 'center', 
              padding: '2rem 1rem', 
              color: 'var(--text-secondary)', 
              fontSize: '0.85rem'
            }}>
              No open ports were found in the scanned range. Try checking the hostname or increasing the timeout.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '0.6rem 0.5rem', width: '40px' }}>
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={(e) => handleToggleSelectAll(e.target.checked)}
                        style={{ cursor: 'pointer' }}
                      />
                    </th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '150px' }}>Port</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '100px' }}>Latency</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Friendly Monitor Name</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '140px' }}>Interval</th>
                  </tr>
                </thead>
                <tbody>
                  {ports.map((p) => (
                    <tr
                      key={p.port}
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                        backgroundColor: p.imported ? 'rgba(46, 160, 67, 0.05)' : 'transparent',
                        opacity: p.imported ? 0.75 : 1,
                        transition: 'background-color 0.2s'
                      }}
                    >
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <input
                          type="checkbox"
                          checked={p.checked}
                          disabled={p.imported}
                          onChange={(e) => handlePortChange(p.port, 'checked', e.target.checked)}
                          style={{ cursor: 'pointer' }}
                        />
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem', fontWeight: 600, color: 'var(--text-white)' }}>
                        {p.port}
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <span style={{
                          color: p.latency < 15 ? '#56d364' : p.latency < 80 ? 'var(--status-unknown)' : '#ff7b72',
                          fontWeight: 500
                        }}>
                          {p.latency} ms
                        </span>
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        {p.imported ? (
                          <span style={{ fontSize: '0.75rem', color: 'var(--status-up)', fontWeight: 600 }}>
                            ✓ Imported successfully
                          </span>
                        ) : (
                          <input
                            type="text"
                            value={p.friendlyName}
                            onChange={(e) => handlePortChange(p.port, 'friendlyName', e.target.value)}
                            className="form-input"
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem', width: '90%' }}
                            disabled={!p.checked}
                          />
                        )}
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <select
                          value={p.interval}
                          onChange={(e) => handlePortChange(p.port, 'interval', parseInt(e.target.value, 10))}
                          className="form-input"
                          style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                          disabled={p.imported || !p.checked}
                        >
                          <option value="10">10 sec</option>
                          <option value="30">30 sec</option>
                          <option value="60">60 sec</option>
                          <option value="120">2 min</option>
                          <option value="300">5 min</option>
                          <option value="600">10 min</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Import Result Panel */}
      {importResult && (
        <div className="card" style={{ borderLeft: '4px solid var(--status-up)' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '0.75rem' }}>
            Port Scan Import Summary
          </h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Imported</div>
              <strong style={{ fontSize: '1.25rem', color: 'var(--status-up)' }}>{importResult.importedCount}</strong>
            </div>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Skipped (Duplicates)</div>
              <strong style={{ fontSize: '1.25rem', color: 'var(--status-unknown)' }}>{importResult.skippedCount}</strong>
            </div>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Errors</div>
              <strong style={{ fontSize: '1.25rem', color: importResult.errors.length > 0 ? 'var(--status-down)' : 'var(--text-muted)' }}>{importResult.errors.length}</strong>
            </div>
          </div>

          {importResult.errors && importResult.errors.length > 0 && (
            <div style={{ marginTop: '0.75rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#ff5f56', marginBottom: '0.25rem' }}>Errors:</div>
              <ul style={{ paddingLeft: '1.25rem', fontSize: '0.75rem', color: '#ff5f56', margin: 0 }}>
                {importResult.errors.map((e, idx) => (
                  <li key={idx}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


function ModbusScannerPanel({ monitors, authFetch, hasWriteAccess, setImportConflicts, setNonConflictingMonitors, setConflictOnSuccess }) {
  const [mode, setMode] = useState('network'); // 'network' | 'slaves' | 'poll'
  
  // Subnet Sweep States
  const [startIp, setStartIp] = useState('192.168.1.1');
  const [endIp, setEndIp] = useState('192.168.1.20');
  
  // Common states
  const [host, setHost] = useState('127.0.0.1');
  const [port, setPort] = useState('502');
  const [timeout, setTimeoutVal] = useState('1500');
  const [concurrency, setConcurrency] = useState('30');
  
  // Slave Scan States
  const [startUnitId, setStartUnitId] = useState('1');
  const [endUnitId, setEndUnitId] = useState('10');
  
  // Register Poll States
  const [unitId, setUnitId] = useState('1');
  const [registerType, setRegisterType] = useState('holding'); // 'holding' | 'input' | 'coil' | 'discrete'
  const [startAddress, setStartAddress] = useState('0');
  const [quantity, setQuantity] = useState('10');
  
  // Execution states
  const [scanning, setScanning] = useState(false);
  const [scanExecuted, setScanExecuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  
  // Results
  const [networkHosts, setNetworkHosts] = useState([]);
  const [discoveredSlaves, setDiscoveredSlaves] = useState([]);
  const [polledRegisters, setPolledRegisters] = useState([]);

  // Clear states when switching mode
  useEffect(() => {
    setErrorMsg('');
    setScanExecuted(false);
    setNetworkHosts([]);
    setDiscoveredSlaves([]);
    setPolledRegisters([]);
    setImportResult(null);
  }, [mode]);

  const handleScan = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setScanExecuted(false);
    setNetworkHosts([]);
    setDiscoveredSlaves([]);
    setPolledRegisters([]);
    setImportResult(null);
    setScanning(true);

    try {
      let bodyPayload = { scanType: mode };
      
      if (mode === 'network') {
        if (!startIp.trim() || !endIp.trim()) {
          throw new Error('Start and End IP addresses are required.');
        }
        bodyPayload = {
          ...bodyPayload,
          startIp: startIp.trim(),
          endIp: endIp.trim(),
          port: parseInt(port, 10),
          timeout: parseInt(timeout, 10),
          concurrency: parseInt(concurrency, 10)
        };
      } else if (mode === 'slaves') {
        if (!host.trim()) {
          throw new Error('Target Host IP or Domain is required.');
        }
        bodyPayload = {
          ...bodyPayload,
          host: host.trim(),
          port: parseInt(port, 10),
          startUnitId: parseInt(startUnitId, 10),
          endUnitId: parseInt(endUnitId, 10),
          timeout: parseInt(timeout, 10)
        };
      } else if (mode === 'poll') {
        if (!host.trim()) {
          throw new Error('Target Host IP or Domain is required.');
        }
        bodyPayload = {
          ...bodyPayload,
          host: host.trim(),
          port: parseInt(port, 10),
          unitId: parseInt(unitId, 10),
          registerType,
          startAddress: parseInt(startAddress, 10),
          quantity: parseInt(quantity, 10),
          timeout: parseInt(timeout, 10)
        };
      }

      const res = await authFetch('/api/settings/modbus-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload)
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Scan request failed.');
      }

      if (data.success) {
        if (mode === 'network') {
          setNetworkHosts((data.hosts || []).map(h => ({
            ...h,
            checked: true,
            friendlyName: `Modbus Device ${h.ip}`,
            interval: 60
          })));
        } else if (mode === 'slaves') {
          setDiscoveredSlaves(data.slaves || []);
        } else if (mode === 'poll') {
          setPolledRegisters(data.registers || []);
        }
        setScanExecuted(true);
      } else {
        throw new Error(data.error || 'Failed to complete scan.');
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setScanning(false);
    }
  };

  const handleToggleSelectAll = (checked) => {
    setNetworkHosts(prev => prev.map(h => ({ ...h, checked })));
  };

  const handleHostChange = (ip, field, value) => {
    setNetworkHosts(prev => prev.map(h => h.ip === ip ? { ...h, [field]: value } : h));
  };

  const handleBulkImportNetwork = async () => {
    const selected = networkHosts.filter(h => h.checked);
    if (selected.length === 0) return;

    setImporting(true);
    setErrorMsg('');
    setImportResult(null);

    const parsedMonitors = selected.map(h => ({
      name: h.friendlyName,
      type: 'modbus',
      interval: h.interval,
      config: {
        host: h.ip,
        port: parseInt(port, 10) || 502,
        unitId: 1,
        readRegister: 0,
        timeout: parseInt(timeout, 10) || 2000
      },
      showOnStatusPage: true
    }));

    const conflicts = [];
    const nonConflicting = [];
    
    parsedMonitors.forEach(m => {
      const existing = monitors.find(mon => mon.name.toLowerCase() === m.name.toLowerCase());
      if (existing) {
        conflicts.push({
          name: m.name,
          existingMonitor: existing,
          newMonitor: m
        });
      } else {
        nonConflicting.push(m);
      }
    });

    const executeImport = async (finalMonitors) => {
      if (finalMonitors.length === 0) {
        setImportResult({ importedCount: 0, skippedCount: conflicts.length, errors: [] });
        return;
      }
      try {
        setImporting(true);
        const res = await authFetch('/api/monitors/bulk/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ monitors: finalMonitors })
        });
        const data = await res.json();
        if (res.ok) {
          setImportResult(data);
          setNetworkHosts(prev => prev.map(h => {
            const wasImported = selected.some(s => s.ip === h.ip);
            return wasImported ? { ...h, checked: false, imported: true } : h;
          }));
        } else {
          setErrorMsg(data.error || 'Failed to import selected devices.');
        }
      } catch (err) {
        setErrorMsg(`Import failed: ${err.message}`);
      } finally {
        setImporting(false);
      }
    };

    if (conflicts.length > 0) {
      setImporting(false);
      setNonConflictingMonitors(nonConflicting);
      setImportConflicts(conflicts);
      setConflictOnSuccess(() => executeImport);
    } else {
      await executeImport(parsedMonitors);
    }
  };

  const handleImportSingleRegister = async (reg) => {
    setImporting(true);
    setErrorMsg('');
    setImportResult(null);

    const friendlyName = `Modbus ${registerType.toUpperCase()} Register ${reg.displayAddress} on ${host}`;
    
    const newMonitor = {
      name: friendlyName,
      type: 'modbus',
      interval: 60,
      config: {
        host: host.trim(),
        port: parseInt(port, 10) || 502,
        unitId: parseInt(unitId, 10) || 1,
        readRegister: reg.address,
        modbusMin: '',
        modbusMax: '',
        timeout: parseInt(timeout, 10) || 2000
      },
      showOnStatusPage: true
    };

    const existing = monitors.find(mon => mon.name.toLowerCase() === friendlyName.toLowerCase());
    const finalMonitors = [newMonitor];

    const executeImport = async (monitorsList) => {
      try {
        setImporting(true);
        const res = await authFetch('/api/monitors/bulk/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ monitors: monitorsList })
        });
        const data = await res.json();
        if (res.ok) {
          setImportResult(data);
          setPolledRegisters(prev => prev.map(r => r.address === reg.address ? { ...r, imported: true } : r));
        } else {
          setErrorMsg(data.error || 'Failed to create monitor.');
        }
      } catch (err) {
        setErrorMsg(`Monitor creation failed: ${err.message}`);
      } finally {
        setImporting(false);
      }
    };

    if (existing) {
      setImporting(false);
      setNonConflictingMonitors([]);
      setImportConflicts([{
        name: friendlyName,
        existingMonitor: existing,
        newMonitor
      }]);
      setConflictOnSuccess(() => executeImport);
    } else {
      await executeImport(finalMonitors);
    }
  };

  const allNetworkChecked = networkHosts.length > 0 && networkHosts.every(h => h.checked);
  const selectedNetworkCount = networkHosts.filter(h => h.checked).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
      {/* Scanner Mode Tabs */}
      <div style={{ display: 'flex', gap: '0.75rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
        <button
          type="button"
          onClick={() => setMode('network')}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: '6px',
            fontSize: '0.85rem',
            fontWeight: 600,
            cursor: 'pointer',
            backgroundColor: mode === 'network' ? 'var(--accent-primary)' : 'rgba(255,255,255,0.05)',
            color: mode === 'network' ? 'var(--text-white)' : 'var(--text-secondary)',
            border: '1px solid ' + (mode === 'network' ? 'var(--accent-primary-hover)' : 'rgba(255,255,255,0.1)'),
            transition: 'all 0.15s ease'
          }}
        >
          Network Sweep
        </button>
        <button
          type="button"
          onClick={() => setMode('slaves')}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: '6px',
            fontSize: '0.85rem',
            fontWeight: 600,
            cursor: 'pointer',
            backgroundColor: mode === 'slaves' ? 'var(--accent-primary)' : 'rgba(255,255,255,0.05)',
            color: mode === 'slaves' ? 'var(--text-white)' : 'var(--text-secondary)',
            border: '1px solid ' + (mode === 'slaves' ? 'var(--accent-primary-hover)' : 'rgba(255,255,255,0.1)'),
            transition: 'all 0.15s ease'
          }}
        >
          Slave ID Scanner
        </button>
        <button
          type="button"
          onClick={() => setMode('poll')}
          style={{
            padding: '0.5rem 1rem',
            borderRadius: '6px',
            fontSize: '0.85rem',
            fontWeight: 600,
            cursor: 'pointer',
            backgroundColor: mode === 'poll' ? 'var(--accent-primary)' : 'rgba(255,255,255,0.05)',
            color: mode === 'poll' ? 'var(--text-white)' : 'var(--text-secondary)',
            border: '1px solid ' + (mode === 'poll' ? 'var(--accent-primary-hover)' : 'rgba(255,255,255,0.1)'),
            transition: 'all 0.15s ease'
          }}
        >
          Register Poll (Modpoll)
        </button>
      </div>

      {/* Main Configuration Card */}
      <div className="card">
        <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-white)' }}>
          <Cpu size={18} style={{ color: 'var(--accent-primary)' }} />
          <span>
            {mode === 'network' && 'Modbus Network Device Sweep'}
            {mode === 'slaves' && 'Modbus Slave ID Scanner'}
            {mode === 'poll' && 'Modbus Register Poll (Modpoll Utility)'}
          </span>
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
          {mode === 'network' && 'Scan a network range on the Modbus TCP port to locate active controllers.'}
          {mode === 'slaves' && 'Scan Modbus Unit/Slave IDs (1 to 247) on a target host to identify active responders.'}
          {mode === 'poll' && 'Query registers directly from a Modbus device in real-time, view detailed conversions, and create monitors.'}
        </p>

        <form onSubmit={handleScan}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
            
            {/* Inputs based on Mode */}
            {mode === 'network' ? (
              <>
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Start IP Address</label>
                  <input
                    type="text"
                    value={startIp}
                    onChange={(e) => setStartIp(e.target.value)}
                    placeholder="192.168.1.1"
                    className="form-input"
                    style={{ fontSize: '0.85rem' }}
                    disabled={scanning || !hasWriteAccess()}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>End IP Address</label>
                  <input
                    type="text"
                    value={endIp}
                    onChange={(e) => setEndIp(e.target.value)}
                    placeholder="192.168.1.20"
                    className="form-input"
                    style={{ fontSize: '0.85rem' }}
                    disabled={scanning || !hasWriteAccess()}
                  />
                </div>
              </>
            ) : (
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Target Host IP / Domain</label>
                <input
                  type="text"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder="192.168.1.10"
                  className="form-input"
                  style={{ fontSize: '0.85rem' }}
                  disabled={scanning || !hasWriteAccess()}
                />
              </div>
            )}

            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Modbus Port</label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                placeholder="502"
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                disabled={scanning || !hasWriteAccess()}
              />
            </div>

            {/* Mode-Specific Parameters */}
            {mode === 'network' && (
              <div className="form-group">
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Concurrency</label>
                <input
                  type="number"
                  value={concurrency}
                  onChange={(e) => setConcurrency(e.target.value)}
                  className="form-input"
                  style={{ fontSize: '0.85rem' }}
                  min="1"
                  max="100"
                  disabled={scanning || !hasWriteAccess()}
                />
              </div>
            )}

            {mode === 'slaves' && (
              <>
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Start Unit ID</label>
                  <input
                    type="number"
                    value={startUnitId}
                    onChange={(e) => setStartUnitId(e.target.value)}
                    className="form-input"
                    style={{ fontSize: '0.85rem' }}
                    min="1"
                    max="247"
                    disabled={scanning || !hasWriteAccess()}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>End Unit ID</label>
                  <input
                    type="number"
                    value={endUnitId}
                    onChange={(e) => setEndUnitId(e.target.value)}
                    className="form-input"
                    style={{ fontSize: '0.85rem' }}
                    min="1"
                    max="247"
                    disabled={scanning || !hasWriteAccess()}
                  />
                </div>
              </>
            )}

            {mode === 'poll' && (
              <>
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Unit ID</label>
                  <input
                    type="number"
                    value={unitId}
                    onChange={(e) => setUnitId(e.target.value)}
                    className="form-input"
                    style={{ fontSize: '0.85rem' }}
                    min="1"
                    max="247"
                    disabled={scanning || !hasWriteAccess()}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Register Type</label>
                  <select
                    value={registerType}
                    onChange={(e) => setRegisterType(e.target.value)}
                    className="form-input"
                    style={{ fontSize: '0.85rem', cursor: 'pointer' }}
                    disabled={scanning || !hasWriteAccess()}
                  >
                    <option value="holding">Holding Register (FC 03)</option>
                    <option value="input">Input Register (FC 04)</option>
                    <option value="coil">Coil (FC 01)</option>
                    <option value="discrete">Discrete Input (FC 02)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Start Address (offset)</label>
                  <input
                    type="number"
                    value={startAddress}
                    onChange={(e) => setStartAddress(e.target.value)}
                    className="form-input"
                    style={{ fontSize: '0.85rem' }}
                    min="0"
                    max="65535"
                    disabled={scanning || !hasWriteAccess()}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Quantity</label>
                  <input
                    type="number"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="form-input"
                    style={{ fontSize: '0.85rem' }}
                    min="1"
                    max="125"
                    disabled={scanning || !hasWriteAccess()}
                  />
                </div>
              </>
            )}

            <div className="form-group">
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Timeout (ms)</label>
              <input
                type="number"
                value={timeout}
                onChange={(e) => setTimeoutVal(e.target.value)}
                className="form-input"
                style={{ fontSize: '0.85rem' }}
                min="50"
                max="5000"
                disabled={scanning || !hasWriteAccess()}
              />
            </div>
          </div>

          {errorMsg && (
            <div className="card" style={{ padding: '0.75rem 1rem', backgroundColor: 'rgba(244, 63, 94, 0.1)', borderColor: 'rgba(244, 63, 94, 0.25)', color: 'var(--status-down)', fontSize: '0.8rem', marginBottom: '1rem' }}>
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={scanning || !hasWriteAccess()}
            className="btn"
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
          >
            {scanning ? (
              <>
                <Loader className="animate-spin" size={14} />
                <span>
                  {mode === 'network' && 'Scanning Modbus Network Subnet...'}
                  {mode === 'slaves' && 'Scanning Slave Unit IDs...'}
                  {mode === 'poll' && 'Querying Modbus Registers...'}
                </span>
              </>
            ) : (
              <>
                <RefreshCw size={14} />
                <span>
                  {mode === 'network' && 'Start Modbus Sweep'}
                  {mode === 'slaves' && 'Scan Slave IDs'}
                  {mode === 'poll' && 'Read Modbus Registers'}
                </span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Progress View */}
      {scanning && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2.5rem 1.5rem', gap: '1rem' }}>
          <div style={{ position: 'relative', width: '50px', height: '50px' }}>
            <div style={{
              position: 'absolute',
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              border: '3px solid var(--accent-primary)',
              borderTopColor: 'transparent',
              animation: 'spin 1s linear infinite'
            }} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <h4 style={{ color: 'var(--text-white)', fontSize: '0.95rem', fontWeight: 600 }}>
              {mode === 'network' && 'Sweeping IP Range'}
              {mode === 'slaves' && 'Probing Slave IDs'}
              {mode === 'poll' && 'Communicating with Modbus Device'}
            </h4>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.25rem' }}>
              {mode === 'network' && `Scanning ${startIp} to ${endIp} on Port ${port}...`}
              {mode === 'slaves' && `Pinging Slave IDs ${startUnitId} to ${endUnitId} on ${host}:${port}...`}
              {mode === 'poll' && `Querying ${quantity} ${registerType} registers from ${host}:${port}...`}
            </p>
          </div>
        </div>
      )}

      {/* Network Scan Results */}
      {scanExecuted && mode === 'network' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-white)' }}>
                Modbus Devices Found
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.15rem' }}>
                Discovered <strong style={{ color: 'var(--status-up)' }}>{networkHosts.length}</strong> active device{networkHosts.length !== 1 ? 's' : ''}.
              </p>
            </div>
            {networkHosts.length > 0 && (
              <button
                type="button"
                onClick={handleBulkImportNetwork}
                disabled={selectedNetworkCount === 0 || importing}
                className="btn"
                style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
              >
                {importing ? 'Importing...' : `Import ${selectedNetworkCount} Selected Device${selectedNetworkCount !== 1 ? 's' : ''}`}
              </button>
            )}
          </div>

          {networkHosts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              No Modbus TCP devices detected in the scanned range.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '0.6rem 0.5rem', width: '40px' }}>
                      <input
                        type="checkbox"
                        checked={allNetworkChecked}
                        onChange={(e) => handleToggleSelectAll(e.target.checked)}
                        style={{ cursor: 'pointer' }}
                      />
                    </th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '150px' }}>IP Address</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '100px' }}>Port</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '120px' }}>Status</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Discovery Handshake Response</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '180px' }}>Monitor Friendly Name</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '100px' }}>Interval</th>
                  </tr>
                </thead>
                <tbody>
                  {networkHosts.map((h) => (
                    <tr
                      key={h.ip}
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                        backgroundColor: h.imported ? 'rgba(46, 160, 67, 0.05)' : 'transparent',
                        opacity: h.imported ? 0.75 : 1
                      }}
                    >
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <input
                          type="checkbox"
                          checked={h.checked}
                          onChange={(e) => handleHostChange(h.ip, 'checked', e.target.checked)}
                          disabled={h.imported}
                          style={{ cursor: h.imported ? 'default' : 'pointer' }}
                        />
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem', fontWeight: 600, color: 'var(--text-white)' }}>{h.ip}</td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>{h.port}</td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <span style={{
                          padding: '0.15rem 0.4rem',
                          borderRadius: '4px',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          backgroundColor: h.modbusActive ? 'rgba(39, 201, 63, 0.1)' : 'rgba(255, 159, 26, 0.1)',
                          color: h.modbusActive ? 'var(--status-up)' : 'var(--status-unknown)'
                        }}>
                          {h.modbusActive ? 'Modbus Active' : 'Port Open'}
                        </span>
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{h.details}</td>
                      <td style={{ padding: '0.4rem 0.5rem' }}>
                        <input
                          type="text"
                          value={h.friendlyName}
                          onChange={(e) => handleHostChange(h.ip, 'friendlyName', e.target.value)}
                          disabled={h.imported}
                          className="form-input"
                          style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem', margin: 0, height: 'auto' }}
                        />
                      </td>
                      <td style={{ padding: '0.4rem 0.5rem' }}>
                        <select
                          value={h.interval}
                          onChange={(e) => handleHostChange(h.ip, 'interval', parseInt(e.target.value, 10))}
                          disabled={h.imported}
                          className="form-input"
                          style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem', margin: 0, height: 'auto' }}
                        >
                          <option value={10}>10s</option>
                          <option value={30}>30s</option>
                          <option value={60}>60s (1m)</option>
                          <option value={300}>300s (5m)</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Slave Scan Results */}
      {scanExecuted && mode === 'slaves' && (
        <div className="card">
          <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '1rem' }}>
            Slave IDs Responded on {host}
          </h3>
          {discoveredSlaves.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              No Modbus Slaves responded in the queried range (Unit IDs {startUnitId} - {endUnitId}).
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '0.6rem 0.5rem', width: '100px' }}>Slave/Unit ID</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '120px' }}>Status</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Response Details</th>
                  </tr>
                </thead>
                <tbody>
                  {discoveredSlaves.map((slave) => (
                    <tr key={slave.unitId} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <td style={{ padding: '0.6rem 0.5rem', fontWeight: 600, color: 'var(--text-white)' }}>{slave.unitId}</td>
                      <td style={{ padding: '0.6rem 0.5rem' }}>
                        <span style={{
                          padding: '0.15rem 0.4rem',
                          borderRadius: '4px',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          backgroundColor: 'rgba(39, 201, 63, 0.1)',
                          color: 'var(--status-up)'
                        }}>
                          Responded
                        </span>
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{slave.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Register Poll Results */}
      {scanExecuted && mode === 'poll' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-white)' }}>
                Query Output: {registerType.toUpperCase()} registers on Unit {unitId}
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.15rem' }}>
                Target: {host}:{port}
              </p>
            </div>
          </div>
          
          {polledRegisters.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              No registers returned data.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '0.6rem 0.5rem', width: '140px' }}>Register Address</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '120px' }}>Decimal (Unsigned)</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '120px' }}>Decimal (Signed)</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '100px' }}>HEX</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Binary</th>
                    <th style={{ padding: '0.6rem 0.5rem', width: '120px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {polledRegisters.map((reg) => (
                    <tr
                      key={reg.address}
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                        backgroundColor: reg.imported ? 'rgba(46, 160, 67, 0.05)' : 'transparent',
                        opacity: reg.imported ? 0.75 : 1
                      }}
                    >
                      <td style={{ padding: '0.6rem 0.5rem', fontWeight: 600, color: 'var(--text-white)' }}>
                        Address {reg.displayAddress}
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginLeft: '0.35rem' }}>
                          (offset {reg.address})
                        </span>
                      </td>
                      <td style={{ padding: '0.6rem 0.5rem', color: 'var(--status-up)', fontWeight: 600 }}>{reg.rawValue}</td>
                      <td style={{ padding: '0.6rem 0.5rem', color: reg.signed < 0 ? 'var(--status-down)' : 'var(--text-white)' }}>{reg.signed}</td>
                      <td style={{ padding: '0.6rem 0.5rem', fontFamily: 'monospace', color: 'var(--accent-primary-hover)' }}>{reg.hex}</td>
                      <td style={{ padding: '0.6rem 0.5rem', fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{reg.bin}</td>
                      <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => handleImportSingleRegister(reg)}
                          disabled={reg.imported || importing}
                          className="btn"
                          style={{
                            padding: '0.25rem 0.6rem',
                            fontSize: '0.75rem',
                            backgroundColor: reg.imported ? 'rgba(255,255,255,0.05)' : 'var(--accent-primary)',
                            color: reg.imported ? 'var(--text-white)' : 'var(--text-white)',
                            border: 'none',
                            margin: 0
                          }}
                        >
                          {reg.imported ? 'Monitored' : '+ Add Monitor'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Conflict / Import Status Dialog */}
      {importResult && (
        <div className="card" style={{ padding: '1rem', border: '1px solid var(--border-color)', backgroundColor: 'rgba(0,0,0,0.2)' }}>
          <h4 style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '0.5rem' }}>
            Modbus Scan Import Summary
          </h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginTop: '0.5rem' }}>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Imported</div>
              <strong style={{ fontSize: '1.25rem', color: 'var(--status-up)' }}>{importResult.importedCount}</strong>
            </div>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Skipped</div>
              <strong style={{ fontSize: '1.25rem', color: 'var(--status-unknown)' }}>{importResult.skippedCount}</strong>
            </div>
            <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Errors</div>
              <strong style={{ fontSize: '1.25rem', color: importResult.errors.length > 0 ? 'var(--status-down)' : 'var(--text-muted)' }}>{importResult.errors.length}</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SettingsView;

