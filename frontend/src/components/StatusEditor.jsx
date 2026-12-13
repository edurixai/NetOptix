import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUp, ArrowDown, Save, Sparkles, Paintbrush, Layout, Code, Activity, ShieldAlert, CheckCircle, AlertTriangle, Clock, RefreshCw, Loader } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

// Design Theme Presets
const THEME_PRESETS = [
  {
    name: 'Glassmorphic Light',
    description: 'Clean light slate background with translucent white cards, dark headings, and soft shadows.',
    css: `/* Glassmorphic Light Theme */
body {
  background: linear-gradient(135deg, #dce5eb, #eef2f5) !important;
  color: #1e293b !important;
}
.card {
  background: rgba(255, 255, 255, 0.65) !important;
  backdrop-filter: blur(12px) !important;
  border: 1px solid rgba(255, 255, 255, 0.4) !important;
  box-shadow: 0 8px 32px 0 rgba(15, 23, 42, 0.04) !important;
}
h1, h2, h3, strong {
  color: #0f172a !important;
}
.status-banner {
  background: rgba(255, 255, 255, 0.75) !important;
  border: 1px solid rgba(255, 255, 255, 0.5) !important;
  color: #0f172a !important;
}
.stat-item {
  background: rgba(255, 255, 255, 0.5) !important;
  border: 1px solid rgba(255, 255, 255, 0.4) !important;
}
.sparkline-bar {
  background-color: rgba(0,0,0,0.06) !important;
}
.sparkline-bar.up {
  background-color: #10b981 !important;
}
.sparkline-bar.down {
  background-color: #ef4444 !important;
}`
  },
  {
    name: 'Cyberpunk Neon',
    description: 'Electric cyan and hot pink colors with intense ambient glows.',
    css: `/* Cyberpunk Neon Theme */
body {
  background: #090214 !important;
  color: #c7a4ff !important;
}
.card {
  background: rgba(24, 6, 48, 0.6) !important;
  border: 1px solid #ff007f !important;
  box-shadow: 0 0 15px rgba(255, 0, 127, 0.2) !important;
}
h1, h2, h3, strong {
  color: #00f3ff !important;
  text-shadow: 0 0 8px rgba(0, 243, 255, 0.4) !important;
}
.status-banner {
  background: rgba(0, 243, 255, 0.1) !important;
  border: 1px solid #00f3ff !important;
  box-shadow: 0 0 10px rgba(0, 243, 255, 0.2) !important;
  color: #00f3ff !important;
}
.sparkline-bar.up {
  background-color: #00f3ff !important;
  box-shadow: 0 0 5px #00f3ff !important;
}
.sparkline-bar.down {
  background-color: #ff007f !important;
  box-shadow: 0 0 5px #ff007f !important;
}`
  },
  {
    name: 'Midnight Stealth',
    description: 'Pitch black stealth backdrop with cool tech slate colors.',
    css: `/* Midnight Stealth Theme */
body {
  background: #000000 !important;
  color: #94a3b8 !important;
}
.card {
  background: #0d0e12 !important;
  border: 1px solid #1e293b !important;
  box-shadow: none !important;
}
h1, h2, h3, strong {
  color: #f8fafc !important;
}
.status-banner {
  background: #0f172a !important;
  border: 1px solid #334155 !important;
  color: #f1f5f9 !important;
}
.sparkline-bar.up {
  background-color: #38bdf8 !important;
}
.sparkline-bar.down {
  background-color: #ef4444 !important;
}`
  },
  {
    name: 'Forest Emerald',
    description: 'Deep woodland green background with clean, organic mint alerts.',
    css: `/* Forest Emerald Theme */
body {
  background: #08110e !important;
  color: #cbd5e1 !important;
}
.card {
  background: rgba(14, 29, 24, 0.7) !important;
  border: 1px solid #10b981 !important;
  box-shadow: 0 4px 10px rgba(16, 185, 129, 0.05) !important;
}
h1, h2, h3, strong {
  color: #34d399 !important;
}
.status-banner {
  background: rgba(16, 185, 129, 0.08) !important;
  border: 1px solid #34d399 !important;
  color: #34d399 !important;
}
.sparkline-bar.up {
  background-color: #10b981 !important;
}
.sparkline-bar.down {
  background-color: #f43f5e !important;
}`
  },
  {
    name: 'Retro Terminal',
    description: 'Classic amber screen look, straight from an 80s monitor.',
    css: `/* Retro Terminal Theme */
body {
  background: #050505 !important;
  color: #ffaa00 !important;
  font-family: 'Courier New', Courier, monospace !important;
}
.card {
  background: #050505 !important;
  border: 1px solid #ffaa00 !important;
  border-radius: 0px !important;
}
h1, h2, h3, strong {
  color: #ffaa00 !important;
  font-family: 'Courier New', Courier, monospace !important;
}
.status-banner {
  background: #000000 !important;
  border: 2px solid #ffaa00 !important;
  color: #ffaa00 !important;
  border-radius: 0px !important;
}
.sparkline-bar.up {
  background-color: #ffaa00 !important;
}
.sparkline-bar.down {
  background-color: #880000 !important;
  border: 1px solid #ffaa00 !important;
}`
  }
];

function StatusEditor() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { authFetch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('branding'); // 'branding', 'monitors', 'presets', 'css'
  
  // Customization state
  const [settings, setSettings] = useState({
    statusPages: []
  });

  // Real monitors state
  const [monitors, setMonitors] = useState([]);

  // Mock data for live preview fallback
  const mockStats = {
    overallUptime: 99.85,
    avgLatency: 84
  };

  const mockMonitors = [
    { id: 'm-1', name: 'Primary Web Gateway', type: 'http', active: true, status: 'up', uptimePct: 99.9 },
    { id: 'm-2', name: 'Database Cluster Replica', type: 'tcp', active: true, status: 'up', uptimePct: 100 },
    { id: 'm-3', name: 'Modbus Edge PLC (Station 4)', type: 'modbus', active: true, status: 'down', uptimePct: 94.2 }
  ];

  const mockIncidents = [
    { 
      id: 'inc-1', 
      monitorName: 'Modbus Edge PLC (Station 4)', 
      type: 'down', 
      timestamp: new Date().toISOString(), 
      message: 'Modbus register read timeout: Connection lost to remote station.',
      comments: 'Hardware reboot scheduled by local engineering team.'
    }
  ];

  // Lookup the target status page details
  const getEditingPage = () => {
    const pages = settings.statusPages || [];
    let page = pages.find(p => p.id === id);
    if (!page) {
      page = pages[0] || {
        id: 'default',
        slug: 'main',
        title: 'NetOptix Status Portal',
        description: 'Real-time operational status of IT services and critical PLC controllers.',
        customCss: '',
        widgetOrder: ['stats', 'monitors', 'incidents'],
        monitorOrder: [],
        monitorSortMode: 'custom',
        selectedMonitors: []
      };
    }
    return page;
  };

  const editingPage = getEditingPage();

  const fetchSettingsAndMonitors = async () => {
    try {
      const res = await authFetch('/api/settings');
      if (res.ok) {
        const data = await res.json();
        let pages = data.statusPages || [];
        if (pages.length === 0) {
          pages = [{
            id: 'default',
            slug: 'main',
            title: data.statusTitle || 'NetOptix Status Portal',
            description: data.statusDescription || 'Real-time operational status of IT services and critical PLC controllers.',
            customCss: data.customCss || '',
            widgetOrder: data.statusPageWidgetOrder || ['stats', 'monitors', 'incidents'],
            monitorOrder: data.statusPageMonitorOrder || [],
            monitorSortMode: data.statusPageMonitorSortMode || 'custom',
            selectedMonitors: []
          }];
        }
        setSettings({
          ...data,
          statusPages: pages
        });
      }
      const monRes = await authFetch('/api/monitors');
      if (monRes.ok) {
        const monData = await monRes.json();
        setMonitors(monData);
      }
    } catch (err) {
      console.error('Failed to fetch settings or monitors:', err);
    }
  };

  useEffect(() => {
    fetchSettingsAndMonitors();
  }, [id]);

  const updateEditingPage = (fields) => {
    const pages = [...(settings.statusPages || [])];
    let idx = pages.findIndex(p => p.id === editingPage.id);
    if (idx === -1) {
      const newPage = {
        id: editingPage.id,
        slug: editingPage.slug,
        title: editingPage.title,
        description: editingPage.description,
        customCss: editingPage.customCss,
        widgetOrder: editingPage.widgetOrder,
        monitorOrder: editingPage.monitorOrder,
        monitorSortMode: editingPage.monitorSortMode,
        selectedMonitors: editingPage.selectedMonitors || []
      };
      pages.push(newPage);
      idx = pages.length - 1;
    }
    pages[idx] = {
      ...pages[idx],
      ...fields
    };
    setSettings(prev => ({
      ...prev,
      statusPages: pages
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      if (res.ok) {
        alert('Visual customisations saved successfully!');
      } else {
        alert('Failed to save configurations.');
      }
    } catch (err) {
      console.error(err);
      alert('Error saving settings');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveWidget = (index, direction) => {
    const order = [...(editingPage.widgetOrder || ['stats', 'monitors', 'incidents'])];
    const target = index + direction;
    if (target < 0 || target >= order.length) return;
    const temp = order[index];
    order[index] = order[target];
    order[target] = temp;
    updateEditingPage({ widgetOrder: order });
  };

  const getSortedMonitors = (monList) => {
    const order = editingPage.monitorOrder || [];
    const sortMode = editingPage.monitorSortMode || 'custom';
    
    return [...monList].sort((a, b) => {
      if (sortMode === 'status_down_first') {
        const getStatusScore = (m) => {
          if (!m.active) return 4;
          if (m.status === 'down') return 1;
          if (m.status === 'up') return 2;
          return 3;
        };
        const diff = getStatusScore(a) - getStatusScore(b);
        if (diff !== 0) return diff;
      } else if (sortMode === 'status_up_first') {
        const getStatusScore = (m) => {
          if (!m.active) return 4;
          if (m.status === 'up') return 1;
          if (m.status === 'down') return 2;
          return 3;
        };
        const diff = getStatusScore(a) - getStatusScore(b);
        if (diff !== 0) return diff;
      } else if (sortMode === 'latency_desc') {
        const latA = a.active && a.status === 'up' ? (a.lastLatency || a.latency || 0) : -1;
        const latB = b.active && b.status === 'up' ? (b.lastLatency || b.latency || 0) : -1;
        if (latA === -1 && latB !== -1) return 1;
        if (latB === -1 && latA !== -1) return -1;
        const diff = latB - latA;
        if (diff !== 0) return diff;
      } else if (sortMode === 'latency_asc') {
        const latA = a.active && a.status === 'up' ? (a.lastLatency || a.latency || 999999) : 999999 + (a.active ? 1 : 2);
        const latB = b.active && b.status === 'up' ? (b.lastLatency || b.latency || 999999) : 999999 + (b.active ? 1 : 2);
        const diff = latA - latB;
        if (diff !== 0) return diff;
      }

      const idxA = order.indexOf(a.id);
      const idxB = order.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
  };

  const handleMoveMonitor = (index, direction) => {
    const sorted = getSortedMonitors(monitors);
    const target = index + direction;
    if (target < 0 || target >= sorted.length) return;
    const temp = sorted[index];
    sorted[index] = sorted[target];
    sorted[target] = temp;
    const newOrder = sorted.map(m => m.id);
    updateEditingPage({ monitorOrder: newOrder });
  };

  const applyPreset = (presetCss) => {
    if (window.confirm('Applying this preset will replace your current Custom CSS rules. Proceed?')) {
      updateEditingPage({ customCss: presetCss });
    }
  };

  const resetToDefaults = () => {
    if (window.confirm('Reset status portal visual settings to original defaults?')) {
      updateEditingPage({
        title: 'NetOptix Status Portal',
        description: 'Real-time operational status dashboard.',
        customCss: '',
        widgetOrder: ['stats', 'monitors', 'incidents'],
        monitorOrder: [],
        monitorSortMode: 'custom',
        selectedMonitors: []
      });
    }
  };

  // Helper to scope CSS to the preview viewport box
  const scopeCSSRules = (cssText, prefix) => {
    if (!cssText) return '';
    return cssText.replace(/([^\r\n,{}]+)(?=\s*{)/g, (match) => {
      const selector = match.trim();
      if (selector.startsWith(prefix) || selector.startsWith('@')) return match;
      if (selector === 'body' || selector === 'html') return prefix;
      return `${prefix} ${selector}`;
    });
  };

  const scopedCss = scopeCSSRules(editingPage.customCss, '.editor-preview-content');

  return (
    <div style={{ display: 'flex', height: '100vh', backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)', overflow: 'hidden' }}>
      
      {/* LEFT PANE - EDIT CONTROLS */}
      <div style={{ width: '390px', display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--border-color)', backgroundColor: 'var(--bg-sidebar)', flexShrink: 0 }}>
        
        {/* Designer Header */}
        <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button 
            onClick={() => navigate('/settings')} 
            className="btn btn-secondary" 
            style={{ padding: '0.4rem', minWidth: 'auto', borderRadius: '6px' }}
            title="Return to Settings"
          >
            <ArrowLeft size={16} />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-white)', display: 'flex', alignItems: 'center', gap: '0.35rem', margin: 0 }}>
              <Sparkles size={16} style={{ color: 'var(--accent-primary)' }} />
              <span>Status Page Designer</span>
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.25rem' }}>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Page:</span>
              <select
                value={editingPage.id}
                onChange={(e) => navigate(`/status/edit/${e.target.value}`)}
                style={{
                  fontSize: '0.75rem',
                  padding: '0.15rem 0.35rem',
                  backgroundColor: 'var(--bg-app)',
                  color: 'var(--text-white)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  maxWidth: '180px',
                  outline: 'none'
                }}
              >
                {(settings.statusPages || []).map(p => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.slug})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border-color)', padding: '0.25rem 0.5rem', gap: '0.25rem' }}>
          <button 
            onClick={() => setActiveTab('branding')}
            style={{
              flex: 1,
              padding: '0.5rem 0',
              fontSize: '0.78rem',
              fontWeight: 600,
              background: activeTab === 'branding' ? 'var(--border-color)' : 'transparent',
              border: 'none',
              borderRadius: '4px',
              color: activeTab === 'branding' ? 'var(--text-white)' : 'var(--text-secondary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.25rem'
            }}
          >
            <Layout size={13} />
            <span>Branding</span>
          </button>
          <button 
            onClick={() => setActiveTab('monitors')}
            style={{
              flex: 1,
              padding: '0.5rem 0',
              fontSize: '0.78rem',
              fontWeight: 600,
              background: activeTab === 'monitors' ? 'var(--border-color)' : 'transparent',
              border: 'none',
              borderRadius: '4px',
              color: activeTab === 'monitors' ? 'var(--text-white)' : 'var(--text-secondary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.25rem'
            }}
          >
            <Activity size={13} style={{ color: 'var(--accent-primary)' }} />
            <span>Monitors</span>
          </button>
          <button 
            onClick={() => setActiveTab('presets')}
            style={{
              flex: 1,
              padding: '0.5rem 0',
              fontSize: '0.78rem',
              fontWeight: 600,
              background: activeTab === 'presets' ? 'var(--border-color)' : 'transparent',
              border: 'none',
              borderRadius: '4px',
              color: activeTab === 'presets' ? 'var(--text-white)' : 'var(--text-secondary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.25rem'
            }}
          >
            <Paintbrush size={13} />
            <span>Presets</span>
          </button>
          <button 
            onClick={() => setActiveTab('css')}
            style={{
              flex: 1,
              padding: '0.5rem 0',
              fontSize: '0.78rem',
              fontWeight: 600,
              background: activeTab === 'css' ? 'var(--border-color)' : 'transparent',
              border: 'none',
              borderRadius: '4px',
              color: activeTab === 'css' ? 'var(--text-white)' : 'var(--text-secondary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.25rem'
            }}
          >
            <Code size={13} />
            <span>CSS</span>
          </button>
        </div>

        {/* Tab Contents Scrollable container */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.25rem' }}>
          
          {/* TAB 1: Branding & Order */}
          {activeTab === 'branding' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="form-group">
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Portal Branding Title</label>
                <input 
                  type="text" 
                  value={editingPage.title || ''} 
                  onChange={(e) => updateEditingPage({ title: e.target.value })} 
                  className="form-input" 
                  style={{ fontSize: '0.85rem', padding: '0.5rem' }}
                  placeholder="e.g. NetOptix Status Portal"
                />
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Welcome Description Message</label>
                <textarea 
                  value={editingPage.description || ''} 
                  onChange={(e) => updateEditingPage({ description: e.target.value })} 
                  className="form-input" 
                  rows="3"
                  style={{ fontSize: '0.85rem', padding: '0.5rem', resize: 'vertical' }}
                  placeholder="Welcome description shown on the public page..."
                />
              </div>

              <div className="form-group" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem' }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Widget Ordering Control</label>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginBottom: '0.5rem' }}>
                  Arrange the layout sequence of modules in your public page:
                </p>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {(editingPage.widgetOrder || ['stats', 'monitors', 'incidents']).map((widgetKey, idx, arr) => {
                    const label = 
                      widgetKey === 'stats' ? 'Uptime & Latency Statistics' :
                      widgetKey === 'monitors' ? 'Monitored Heartbeat Grids' :
                      widgetKey === 'incidents' ? 'Incident Logs Feed' : widgetKey;
                    
                    return (
                      <div 
                        key={widgetKey} 
                        style={{ 
                          display: 'flex', 
                          alignItems: 'center', 
                          justifyContent: 'space-between', 
                          padding: '0.5rem 0.65rem', 
                          backgroundColor: 'var(--bg-app)', 
                          border: '1px solid var(--border-color)', 
                          borderRadius: '6px' 
                        }}
                      >
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-white)', fontWeight: 500 }}>
                          {idx + 1}. {label}
                        </span>
                        <div style={{ display: 'flex', gap: '0.2rem' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.2rem 0.35rem', minWidth: 'auto' }}
                            onClick={() => handleMoveWidget(idx, -1)}
                            disabled={idx === 0}
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.2rem 0.35rem', minWidth: 'auto' }}
                            onClick={() => handleMoveWidget(idx, 1)}
                            disabled={idx === arr.length - 1}
                          >
                            <ArrowDown size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 1.5: Monitors Order & Visibility */}
          {activeTab === 'monitors' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Display Sorting Mode</label>
                <select 
                  value={editingPage.monitorSortMode || 'custom'} 
                  onChange={(e) => updateEditingPage({ monitorSortMode: e.target.value })} 
                  className="form-input"
                  style={{ fontSize: '0.85rem', padding: '0.4rem 0.5rem', backgroundColor: 'var(--bg-app)', color: 'var(--text-white)' }}
                >
                  <option value="custom">Manual Custom Layout</option>
                  <option value="status_down_first">Status: Offline First</option>
                  <option value="status_up_first">Status: Online First</option>
                  <option value="latency_desc">Latency: Highest First</option>
                  <option value="latency_asc">Latency: Lowest First</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: '0.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Exposed Monitors</label>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.74rem', marginBottom: '0.5rem' }}>
                  Select the monitors to display on this status page (uncheck all to display all):
                </p>
                <div style={{ maxHeight: '130px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '0.5rem', backgroundColor: 'var(--bg-app)' }}>
                  {monitors.map(m => {
                    const isChecked = (editingPage.selectedMonitors || []).includes(m.id);
                    return (
                      <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem', color: 'var(--text-primary)', margin: '0.25rem 0', cursor: 'pointer' }}>
                        <input 
                          type="checkbox" 
                          checked={isChecked}
                          onChange={() => {
                            const currentList = editingPage.selectedMonitors || [];
                            const newList = isChecked
                              ? currentList.filter(id => id !== m.id)
                              : [...currentList, m.id];
                            updateEditingPage({ selectedMonitors: newList });
                          }}
                        />
                        <span>{m.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Monitor Sorting Sequence</label>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginBottom: '0.75rem' }}>
                  Arrange the display order of monitors listed within the service dashboard block:
                </p>

                {editingPage.monitorSortMode !== 'custom' && (
                  <div style={{ padding: '0.5rem 0.75rem', fontSize: '0.75rem', color: 'var(--status-unknown)', backgroundColor: 'rgba(245, 158, 11, 0.1)', border: '1px solid var(--status-unknown)', borderRadius: '6px', marginBottom: '0.75rem' }}>
                    Dynamic sorting mode is active. Switch to "Manual Custom Layout" to manually position monitors.
                  </div>
                )}
                
                {monitors.length === 0 ? (
                  <div style={{ padding: '1.5rem', color: 'var(--text-muted)', fontSize: '0.8rem', textAlign: 'center', border: '1px dashed var(--border-color)', borderRadius: '6px' }}>
                    No monitors registered.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {getSortedMonitors(monitors).map((m, idx, arr) => (
                      <div 
                        key={m.id} 
                        style={{ 
                          display: 'flex', 
                          alignItems: 'center', 
                          justifyContent: 'space-between', 
                          padding: '0.5rem 0.65rem', 
                          backgroundColor: 'var(--bg-app)', 
                          border: '1px solid var(--border-color)', 
                          borderRadius: '6px' 
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', overflow: 'hidden', marginRight: '0.5rem' }}>
                          <span className={`light-dot ${m.active ? (m.status === 'up' ? 'up' : (m.status === 'down' ? 'down' : 'unknown')) : 'paused'}`} style={{ width: '6px', height: '6px', borderRadius: '50%', flexShrink: 0 }} />
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-white)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {m.name}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.2rem', flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.2rem 0.35rem', minWidth: 'auto' }}
                            onClick={() => handleMoveMonitor(idx, -1)}
                            disabled={editingPage.monitorSortMode !== 'custom' || idx === 0}
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.2rem 0.35rem', minWidth: 'auto' }}
                            onClick={() => handleMoveMonitor(idx, 1)}
                            disabled={editingPage.monitorSortMode !== 'custom' || idx === arr.length - 1}
                          >
                            <ArrowDown size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: Presets */}
          {activeTab === 'presets' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginBottom: '0.25rem' }}>
                Quickly style your status page by applying one of our handcrafted premium dark theme presets:
              </p>
              
              {THEME_PRESETS.map((preset) => (
                <div 
                  key={preset.name}
                  style={{
                    padding: '0.85rem',
                    backgroundColor: 'var(--bg-app)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                    transition: 'var(--transition-fast)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.85rem', color: 'var(--text-white)' }}>{preset.name}</strong>
                    <button 
                      onClick={() => applyPreset(preset.css)} 
                      className="btn" 
                      style={{ padding: '0.25rem 0.5rem', fontSize: '0.7rem', borderRadius: '4px' }}
                    >
                      Apply Style
                    </button>
                  </div>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: 0 }}>{preset.description}</p>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: Custom CSS */}
          {activeTab === 'css' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', height: '100%' }}>
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Custom CSS Overrides</label>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.72rem', margin: 0 }}>
                Directly inject CSS rules. The preview uses <code>.editor-preview-content</code> wrapping class for scoped styling.
              </p>
              
              <textarea 
                value={editingPage.customCss || ''} 
                onChange={(e) => updateEditingPage({ customCss: e.target.value })} 
                className="form-input" 
                rows="14" 
                style={{ 
                  fontFamily: "'Fira Code', 'Courier New', monospace", 
                  fontSize: '0.78rem', 
                  backgroundColor: 'rgba(0,0,0,0.2)',
                  borderColor: 'var(--border-color)',
                  color: '#10b981',
                  resize: 'none',
                  flexGrow: 1
                }} 
                placeholder={`e.g. \nbody {\n  background: #111;\n}\n.card {\n  border-radius: 12px;\n}`}
              />
            </div>
          )}

        </div>

        {/* Action Buttons Sticky Footer */}
        <div style={{ padding: '1rem 1.25rem', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <button 
            onClick={handleSave} 
            disabled={saving} 
            className="btn btn-primary" 
            style={{ width: '100%', display: 'flex', gap: '0.5rem', justifyContent: 'center', alignItems: 'center' }}
          >
            {saving ? <Loader className="animate-spin" size={14} /> : <Save size={14} />}
            <span>Save Designer Configuration</span>
          </button>
          
          <button 
            onClick={resetToDefaults} 
            className="btn btn-secondary" 
            style={{ width: '100%', fontSize: '0.8rem', padding: '0.4rem' }}
          >
            Reset Defaults
          </button>
        </div>

      </div>

      {/* RIGHT PANE - LIVE PREVIEW */}
      <div style={{ flex: 1, padding: '2rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
        
        {/* Top Watermark */}
        <div style={{ position: 'absolute', top: '1rem', right: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.35rem', backgroundColor: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', color: '#10b981', padding: '0.25rem 0.65rem', borderRadius: '999px', fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.05em' }}>
          <span className="light-dot up animate-pulse" style={{ width: '6px', height: '6px' }} />
          <span>LIVE PREVIEW VIEWPORT</span>
        </div>

        {/* Dynamic Styles Injection scoped to preview */}
        {editingPage.customCss && (
          <style>{scopedCss}</style>
        )}

        {/* Browser Mock Frame Container */}
        <div 
          style={{ 
            width: '100%', 
            maxWidth: '780px', 
            border: '1px solid var(--border-color)', 
            borderRadius: '10px', 
            overflow: 'hidden', 
            boxShadow: '0 10px 30px rgba(0,0,0,0.35)', 
            backgroundColor: 'var(--bg-app)'
          }}
        >
          {/* Mock Browser Header */}
          <div style={{ backgroundColor: 'var(--bg-sidebar)', padding: '0.65rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', borderBottom: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#ef4444' }} />
              <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#eab308' }} />
              <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#22c55e' }} />
            </div>
            <div style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', border: '1px solid var(--border-color)', borderRadius: '4px', fontSize: '0.7rem', padding: '0.2rem 0.75rem', color: 'var(--text-muted)', textAlign: 'center', userSelect: 'none' }}>
              http://localhost:6789/status/{editingPage.slug}
            </div>
          </div>

          {/* Mock Browser Content (Scoped container) */}
          <div className="editor-preview-content" style={{ padding: '2rem 1.5rem', minHeight: '420px', transition: 'all 0.3s ease' }}>
            
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Activity size={20} style={{ color: 'var(--accent-primary)' }} />
                  <h1 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0 }}>
                    {editingPage.title || 'NetOptix Status Portal'}
                  </h1>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.25rem', margin: 0 }}>
                  {editingPage.description || 'Real-time operational status of IT services and critical PLC controllers.'}
                </p>
              </div>
              <div style={{ padding: '0.35rem 0.65rem', border: '1px solid var(--border-color)', borderRadius: '4px', fontSize: '0.65rem', color: 'var(--text-secondary)', textAlign: 'right' }}>
                <div>LIVE UPDATING</div>
                <strong style={{ color: 'var(--text-white)', fontSize: '0.65rem' }}>WS Active</strong>
              </div>
            </div>

            {/* Operational Banner */}
            <div className="status-banner banner-partial-outage" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem 1rem', borderRadius: '6px', marginBottom: '1.25rem', fontSize: '0.85rem', fontWeight: 500, backgroundColor: 'rgba(245, 158, 11, 0.1)', border: '1px solid var(--status-unknown)', color: 'var(--status-unknown)' }}>
              <AlertTriangle size={16} />
              <span>Operational anomaly detected. 1 system currently experiencing issues.</span>
            </div>

            {/* Widgets in Rendered Order */}
            {(editingPage.widgetOrder || ['stats', 'monitors', 'incidents']).map((widgetKey) => {
              switch (widgetKey) {
                case 'stats':
                  return (
                    <div key="stats" className="stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.25rem' }}>
                      <div className="stat-item" style={{ padding: '0.75rem', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--bg-sidebar)', textAlign: 'center' }}>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Uptime (Last 50)</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--status-up)', marginTop: '0.15rem' }}>{mockStats.overallUptime}%</div>
                      </div>
                      <div className="stat-item" style={{ padding: '0.75rem', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--bg-sidebar)', textAlign: 'center' }}>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Avg Latency</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-white)', marginTop: '0.15rem' }}>{mockStats.avgLatency} ms</div>
                      </div>
                      <div className="stat-item" style={{ padding: '0.75rem', border: '1px solid var(--border-color)', borderRadius: '6px', background: 'var(--bg-sidebar)', textAlign: 'center' }}>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Services Online</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-white)', marginTop: '0.15rem' }}>2 / 3</div>
                      </div>
                    </div>
                  );
                case 'monitors':
                  return (
                    <div key="monitors" className="card" style={{ padding: '1rem', marginBottom: '1.25rem', border: '1px solid var(--border-color)', borderRadius: '6px', backgroundColor: 'var(--bg-sidebar)' }}>
                      <h2 style={{ fontSize: '0.9rem', fontWeight: 600, margin: '0 0 0.75rem 0', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
                        Monitored Infrastructure Services
                      </h2>
                      
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                        {(() => {
                          const previewMonitors = getSortedMonitors(monitors).filter(m => {
                            if (m.showOnStatusPage === false) return false;
                            if (editingPage.selectedMonitors && editingPage.selectedMonitors.length > 0) {
                              return editingPage.selectedMonitors.includes(m.id);
                            }
                            return true;
                          });
                          const displayMonitors = previewMonitors.length > 0 ? previewMonitors : mockMonitors;
                          
                          return displayMonitors.map(m => {
                            const status = m.status || 'up';
                            const mActive = m.active !== false;
                            const isUp = status === 'up';
                            
                            return (
                              <div key={m.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <span className={`light-dot ${mActive ? status : 'paused'}`} style={{ width: '6px', height: '6px', borderRadius: '50%' }} />
                                    <span style={{ fontWeight: 600, fontSize: '0.8rem' }}>{m.name}</span>
                                  </div>
                                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>30d: <strong>{m.uptimePct !== undefined ? m.uptimePct : 100}%</strong></span>
                                </div>
                                
                                {/* Sparkline */}
                                <div style={{ display: 'flex', gap: '3px', height: '12px' }}>
                                  {Array(30).fill(null).map((_, i) => (
                                    <div 
                                      key={i} 
                                      className={`sparkline-bar ${mActive ? (isUp ? 'up' : (status === 'down' && i >= 27 ? 'down' : 'up')) : 'paused'}`} 
                                      style={{ flex: 1, borderRadius: '1.5px', opacity: mActive ? 0.8 : 0.15 }} 
                                    />
                                  ))}
                                </div>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  );
                case 'incidents':
                  return (
                    <div key="incidents" className="card" style={{ padding: '1rem', marginBottom: '1.25rem', border: '1px solid var(--border-color)', borderRadius: '6px', backgroundColor: 'var(--bg-sidebar)' }}>
                      <h3 style={{ fontSize: '0.9rem', fontWeight: 600, margin: '0 0 0.75rem 0', display: 'flex', alignItems: 'center', gap: '0.35rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
                        <Clock size={14} style={{ color: 'var(--status-unknown)' }} />
                        <span>Incident Log</span>
                      </h3>
                      <div>
                        {mockIncidents.map(inc => (
                          <div key={inc.id} style={{ fontSize: '0.75rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                              <span className="light-dot down" style={{ width: '5px', height: '5px' }} />
                              <span>{inc.monitorName}</span>
                              <span style={{ color: 'var(--status-down)' }}>OFFLINE</span>
                            </div>
                            <div style={{ color: 'var(--text-secondary)', marginTop: '0.15rem', paddingLeft: '0.75rem' }}>
                              {inc.message}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                default:
                  return null;
              }
            })}

            {/* Footer */}
            <div style={{ textAlign: 'center', marginTop: '2rem', fontSize: '0.65rem', color: 'var(--text-muted)', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
              Powered by NetOptix Uptime Monitor.
            </div>

          </div>
        </div>

      </div>

    </div>
  );
}

export default StatusEditor;
