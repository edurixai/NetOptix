import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Activity, ShieldAlert, CheckCircle, AlertTriangle, Clock } from 'lucide-react';

function StatusPage() {
  const { slug } = useParams();
  const [monitors, setMonitors] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [stats, setStats] = useState({
    totalMonitors: 0,
    activeMonitors: 0,
    upCount: 0,
    downCount: 0,
    avgLatency: 0,
    overallUptime: 100
  });
  const [settings, setSettings] = useState({
    statusTitle: 'NetOptix Status Portal',
    statusDescription: 'Real-time operational status of IT services and critical PLC controllers.',
    customCss: '',
    statusPageWidgetOrder: ['stats', 'monitors', 'incidents'],
    statusPages: []
  });
  const [loading, setLoading] = useState(true);
  const ws = useRef(null);

  const fetchStatusData = async () => {
    try {
      const monRes = await fetch('/api/monitors');
      if (monRes.ok) {
        const monData = await monRes.json();
        setMonitors(monData);
      }
      const statRes = await fetch('/api/stats');
      if (statRes.ok) {
        const statData = await statRes.json();
        setStats(statData);
      }
      const incRes = await fetch('/api/incidents');
      if (incRes.ok) {
        const incData = await incRes.json();
        setIncidents(incData);
      }
      const setRes = await fetch('/api/settings');
      if (setRes.ok) {
        const setData = await setRes.json();
        setSettings(prev => ({
          ...prev,
          ...setData
        }));
      }
    } catch (err) {
      console.error('Error fetching status data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatusData();

    // Establish WebSocket connection for real-time updates
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    
    const connectWs = () => {
      const socket = new WebSocket(wsUrl);
      ws.current = socket;

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === 'init') {
            setMonitors(payload.monitors);
            setIncidents(payload.incidents);
            setStats(payload.stats);
          } else if (payload.type === 'stats_update') {
            setStats(payload.stats);
          } else if (payload.type === 'monitor_update') {
            setMonitors(prev => {
              return prev.map(m => {
                if (m.id === payload.monitorId) {
                  const history = m.history ? [...m.history] : [];
                  history.push(payload.lastLog);
                  if (history.length > 5000) history.shift();
                  
                  const total = history.filter(h => h.status !== 'paused' && h.status !== 'maintenance').length;
                  const ups = history.filter(h => h.status === 'up').length;
                  const uptimePct = total > 0 ? parseFloat(((ups / total) * 100).toFixed(1)) : 100;

                  return {
                    ...m,
                    ...payload.monitor,
                    uptimePct,
                    history,
                    lastLog: payload.lastLog
                  };
                }
                return m;
              });
            });
          } else if (payload.type === 'monitor_created' || payload.type === 'monitor_updated' || payload.type === 'monitor_deleted') {
            fetchStatusData();
          } else if (payload.type === 'settings_updated') {
            setSettings(prev => ({
              ...prev,
              ...payload.settings
            }));
          }
        } catch (err) {
          console.error('Error parsing status WS message:', err);
        }
      };

      socket.onclose = () => {
        setTimeout(connectWs, 5000);
      };
    };

    connectWs();

    return () => {
      if (ws.current) ws.current.close();
    };
  }, []);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
        <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
          <Activity className="animate-spin" size={32} style={{ color: 'var(--accent-primary)', margin: '0 auto 1rem' }} />
          <p>Loading Status Portal...</p>
        </div>
      </div>
    );
  }

  // Lookup active page layout settings from dynamic slug
  const getActivePage = () => {
    const pages = settings.statusPages || [];
    
    // 1. If slug is specified, try to find a matching page by slug.
    if (slug) {
      const page = pages.find(p => p.slug === slug);
      if (page) return page;
    }
    
    // 2. If no slug is specified or slug didn't match, look for slug 'main'
    const mainPage = pages.find(p => p.slug === 'main');
    if (mainPage) return mainPage;
    
    // 3. If still not found, check if there are any custom status pages at all
    if (pages.length > 0) {
      return pages[0];
    }
    
    // 4. Fallback to legacy root settings properties for backward compatibility
    return {
      id: 'default',
      slug: 'main',
      title: settings.statusTitle || 'NetOptix Status Portal',
      description: settings.statusDescription || 'Real-time operational status of IT services and critical PLC controllers.',
      customCss: settings.customCss || '',
      widgetOrder: settings.statusPageWidgetOrder || ['stats', 'monitors', 'incidents'],
      monitorOrder: settings.statusPageMonitorOrder || [],
      monitorSortMode: settings.statusPageMonitorSortMode || 'custom',
      selectedMonitors: []
    };
  };

  const activePage = getActivePage();

  // Filter and sort monitors visible on status page
  const sortMode = activePage.monitorSortMode || 'custom';
  const monitorOrder = activePage.monitorOrder || [];
  const visibleMonitors = monitors
    .filter(m => {
      if (m.showOnStatusPage === false) return false;
      if (activePage.selectedMonitors && activePage.selectedMonitors.length > 0) {
        return activePage.selectedMonitors.includes(m.id);
      }
      return true;
    })
    .sort((a, b) => {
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
        const latA = a.active && a.status === 'up' ? (a.lastLatency || 0) : -1;
        const latB = b.active && b.status === 'up' ? (b.lastLatency || 0) : -1;
        if (latA === -1 && latB !== -1) return 1;
        if (latB === -1 && latA !== -1) return -1;
        const diff = latB - latA;
        if (diff !== 0) return diff;
      } else if (sortMode === 'latency_asc') {
        const latA = a.active && a.status === 'up' ? (a.lastLatency || 999999) : 999999 + (a.active ? 1 : 2);
        const latB = b.active && b.status === 'up' ? (b.lastLatency || 999999) : 999999 + (b.active ? 1 : 2);
        const diff = latA - latB;
        if (diff !== 0) return diff;
      }

      // Default/Fallback to custom manual order
      const idxA = monitorOrder.indexOf(a.id);
      const idxB = monitorOrder.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
  
  // Calculate status page summary banner
  const activeVisible = visibleMonitors.filter(m => m.active);
  const downCount = activeVisible.filter(m => m.status === 'down').length;
  
  let bannerClass = 'banner-all-up';
  let bannerIcon = <CheckCircle size={20} />;
  let bannerMessage = 'All monitored systems and devices are operating normally.';

  if (downCount > 0) {
    if (downCount === activeVisible.length) {
      bannerClass = 'banner-major-outage';
      bannerIcon = <ShieldAlert size={20} />;
      bannerMessage = 'Major system outage detected. Engineering teams have been dispatched.';
    } else {
      bannerClass = 'banner-partial-outage';
      bannerIcon = <AlertTriangle size={20} />;
      bannerMessage = `Operational anomaly detected. ${downCount} system${downCount > 1 ? 's' : ''} currently experiencing issues.`;
    }
  }

  const widgetOrder = activePage.widgetOrder || ['stats', 'monitors', 'incidents'];

  return (
    <div className="status-portal-layout" style={{ maxWidth: '900px', margin: '0 auto', padding: '3rem 1.5rem' }}>
      
      {/* Dynamic Inject Settings Custom CSS */}
      {activePage.customCss && <style>{activePage.customCss}</style>}

      {/* Header */}
      <div className="status-portal-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2.5rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <img 
              src="/logo.png" 
              alt="NetOptix Logo" 
              style={{ 
                width: '64px', 
                height: '64px', 
                objectFit: 'contain',
                filter: 'drop-shadow(0 2px 6px rgba(34, 211, 238, 0.22))',
                flexShrink: 0
              }} 
            />
            <h1 style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-white)' }}>
              {activePage.title || 'NetOptix Status Portal'}
            </h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginTop: '0.35rem' }}>
            {activePage.description || 'Real-time operational status of IT services and critical PLC controllers.'}
          </p>
        </div>
        <div style={{ padding: '0.5rem 1rem', border: '1px solid var(--border-color)', borderRadius: '6px', backgroundColor: 'var(--bg-sidebar)', fontSize: '0.75rem', color: 'var(--text-secondary)', textAlign: 'right' }}>
          <div>LIVE UPDATING</div>
          <div style={{ color: 'var(--text-white)', fontWeight: 600, marginTop: '0.15rem' }}>WS Active</div>
        </div>
      </div>

      {/* Operational Banner */}
      <div className={`status-banner ${bannerClass}`} style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '1.25rem 1.5rem', borderRadius: '8px', marginBottom: '2rem', fontSize: '1rem', fontWeight: 500 }}>
        {bannerIcon}
        <span>{bannerMessage}</span>
      </div>

      {/* Dynamic Widgets Layout */}
      {widgetOrder.map(widgetKey => {
        switch (widgetKey) {
          case 'stats':
            return (
              <div key="stats" className="stats-grid" style={{ marginBottom: '2rem' }}>
                <div className="stat-item">
                  <div className="stat-title">Overall Uptime (Last 50 Checks)</div>
                  <div className="stat-value" style={{ color: 'var(--status-up)' }}>
                    {stats.overallUptime}%
                  </div>
                </div>
                <div className="stat-item">
                  <div className="stat-title">Avg Latency</div>
                  <div className="stat-value">
                    {stats.avgLatency} ms
                  </div>
                </div>
                <div className="stat-item">
                  <div className="stat-title">Services Monitored</div>
                  <div className="stat-value">
                    {activeVisible.length} / {visibleMonitors.length}
                  </div>
                </div>
              </div>
            );
          case 'monitors':
            return (
              <div key="monitors" className="card" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '1.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
                  Monitored Infrastructure Services
                </h2>

                {visibleMonitors.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                    No systems have been exposed to the public status page yet.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {visibleMonitors.map(m => {
                      const history = m.history || [];
                      const paddedHistory = Array(30).fill({ status: 'inactive' });
                      const recentHistory = history.slice(-30);
                      recentHistory.forEach((h, index) => {
                        paddedHistory[30 - recentHistory.length + index] = h;
                      });

                      return (
                        <div key={m.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', borderBottom: '1px solid rgba(255,255,255,0.03)', paddingBottom: '1.25rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                              <span className={`light-dot ${!m.active ? 'paused' : (m.status === 'up' ? 'up' : (m.status === 'down' ? 'down' : (m.status === 'maintenance' ? 'maintenance' : 'unknown')))}`} />
                              <strong style={{ color: 'var(--text-white)', fontSize: '0.95rem' }}>{m.name}</strong>
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                {m.type.toUpperCase()}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.85rem' }}>
                              <span style={{ color: 'var(--text-secondary)' }}>30-day Uptime:</span>{' '}
                              <strong style={{ color: 'var(--text-white)' }}>{m.uptimePct}%</strong>
                            </div>
                          </div>

                          {/* Sparkline block matrix */}
                          <div>
                            {m.active ? (
                              <div className="sparkline-container" style={{ height: '22px', gap: '4px' }}>
                                {paddedHistory.map((h, i) => {
                                  if (h.status === 'inactive') {
                                    return <div key={i} className="sparkline-bar" style={{ opacity: 0.1 }} />;
                                  }
                                  const t = new Date(h.timestamp).toLocaleTimeString();
                                  const tooltip = `[${t}] ${h.status.toUpperCase()} (${h.latency}ms) ${h.message ? '- ' + h.message : ''}`;
                                  return (
                                    <div 
                                      key={i} 
                                    className={`sparkline-bar ${h.status === 'up' ? 'up' : (h.status === 'down' ? 'down' : (h.status === 'maintenance' ? 'maintenance' : 'unknown'))}`} 
                                      data-tooltip={tooltip}
                                      style={{ height: '100%', borderRadius: '3px' }}
                                    />
                                  );
                                })}
                              </div>
                            ) : (
                              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                Monitoring window temporarily suspended
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          case 'incidents':
            return (
              incidents.length > 0 && (
                <div key="incidents" className="card" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
                    <Clock size={18} style={{ color: 'var(--status-unknown)' }} />
                    <span>Operational Incident Log (Past 10 Events)</span>
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {incidents.slice(0, 10).map(inc => {
                      const date = new Date(inc.timestamp).toLocaleString();
                      return (
                        <div key={inc.id} className="incident-card-item" style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', padding: '0.75rem 0' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <div className="incident-card-info" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <span className={`light-dot ${inc.type}`} style={{ width: '6px', height: '6px' }} />
                              <strong style={{ fontSize: '0.9rem', color: 'var(--text-white)' }}>{inc.monitorName}</strong>
                              <span style={{ color: inc.type === 'down' ? 'var(--status-down)' : 'var(--status-up)', fontSize: '0.8rem', fontWeight: 600 }}>
                                {inc.type.toUpperCase()}
                              </span>
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>({date})</span>
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', paddingLeft: '0.9rem' }}>
                              {inc.message}
                            </div>
                            {inc.comments && (
                              <div style={{ margin: '0.35rem 0 0 0.9rem', padding: '0.5rem 0.75rem', borderLeft: '2px solid var(--accent-primary)', backgroundColor: 'var(--bg-app)', fontSize: '0.75rem', color: 'var(--text-primary)', borderRadius: '0 4px 4px 0' }}>
                                <span style={{ fontWeight: 600, color: 'var(--text-white)', display: 'block', marginBottom: '0.15rem' }}>Resolution retrospective:</span>
                                {inc.comments}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            );
          default:
            return null;
        }
      })}

      {/* Footer */}
      <div style={{ textAlign: 'center', marginTop: '3rem', fontSize: '0.75rem', color: 'var(--text-muted)', borderTop: '1px solid var(--border-color)', paddingTop: '1.5rem' }}>
        Powered by <strong style={{ color: 'var(--text-secondary)' }}>NetOptix Enterprise Monitor</strong>. Real-time heartbeats and active polling system.
      </div>
      
    </div>
  );
}

export default StatusPage;
