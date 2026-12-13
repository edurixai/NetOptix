import React, { useState, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Link, NavLink, useLocation } from 'react-router-dom';
import { Activity, Settings, Plus, LayoutDashboard, AlertOctagon, Sun, Moon, LogOut, User as UserIcon, BarChart2 } from 'lucide-react';

// Context & Components
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import MonitorForm from './components/MonitorForm';
import MonitorDetail from './components/MonitorDetail';
import SettingsView from './components/SettingsView';
import StatusPage from './components/StatusPage';
import StatusEditor from './components/StatusEditor';
import CompareView from './components/CompareView';

function AccessDenied() {
  return (
    <div className="card" style={{ textAlign: 'center', padding: '4rem', maxWidth: '500px', margin: '4rem auto' }}>
      <AlertOctagon size={48} style={{ color: 'var(--status-down)', marginBottom: '1.5rem' }} />
      <h2 style={{ fontSize: '1.4rem', fontWeight: 600, color: 'var(--text-white)' }}>Access Denied</h2>
      <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.5rem' }}>
        Your role does not have permission to access this screen. Please contact your system administrator.
      </p>
      <Link to="/" className="btn" style={{ display: 'inline-flex', marginTop: '1.5rem' }}>
        Back to Dashboard
      </Link>
    </div>
  );
}

function AppContent() {
  const { token, user, loading: authLoading, logout, hasScreenAccess, hasWriteAccess, canViewMonitor, authFetch } = useAuth();
  
  const [monitors, setMonitors] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [stats, setStats] = useState({
    totalMonitors: 0,
    activeMonitors: 0,
    upCount: 0,
    downCount: 0,
    maintenanceCount: 0,
    avgLatency: 0,
    overallUptime: 100
  });
  const [plugins, setPlugins] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');
  
  // Theme State with OS preference sync fallback
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('netoptix-theme');
    if (saved) return saved;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefersDark ? 'dark' : 'light';
  });
  
  const ws = useRef(null);
  const location = useLocation();

  const isStatusPage = location.pathname.startsWith('/status') && !location.pathname.startsWith('/status/edit');
  const isStatusEditor = location.pathname.startsWith('/status/edit');
  const hideSidebar = isStatusPage || isStatusEditor;

  // Apply theme class
  useEffect(() => {
    if (theme === 'light') {
      document.body.classList.add('light-theme');
    } else {
      document.body.classList.remove('light-theme');
    }
  }, [theme]);

  // Listen to OS theme updates dynamically
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e) => {
      if (!localStorage.getItem('netoptix-theme')) {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  // REST fetches
  const fetchAllData = async () => {
    try {
      const monRes = await authFetch('/api/monitors');
      if (monRes.ok) {
        const monData = await monRes.json();
        setMonitors(monData);
      }
      
      const statRes = await authFetch('/api/stats');
      if (statRes.ok) {
        const statData = await statRes.json();
        setStats(statData);
      }

      const incRes = await authFetch('/api/incidents');
      if (incRes.ok) {
        const incData = await incRes.json();
        setIncidents(incData);
      }
    } catch (err) {
      console.error('Error fetching data:', err);
    }
  };

  const fetchPlugins = async () => {
    if (!hasScreenAccess('settings')) return;
    try {
      const res = await authFetch('/api/plugins');
      if (res.ok) {
        const data = await res.json();
        setPlugins(data);
      }
    } catch (err) {
      console.warn('Could not fetch plugins:', err);
    }
  };

  const fetchWebhooks = async () => {
    if (!hasScreenAccess('settings')) return;
    try {
      const res = await authFetch('/api/webhooks');
      if (res.ok) {
        const data = await res.json();
        setWebhooks(data);
      }
    } catch (err) {
      console.warn('Could not fetch webhooks:', err);
    }
  };

  // WebSockets setup
  useEffect(() => {
    if (!isStatusPage && !token) return;

    fetchAllData();
    fetchPlugins();
    fetchWebhooks();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token || '')}`;
    
    const connectWs = () => {
      console.log('Connecting to WebSocket...', wsUrl);
      const socket = new WebSocket(wsUrl);
      ws.current = socket;

      socket.onopen = () => {
        console.log('WebSocket connected');
        setWsConnected(true);
      };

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
            fetchAllData();
          }
        } catch (err) {
          console.error('Error parsing WebSocket message:', err);
        }
      };

      socket.onclose = () => {
        console.log('WebSocket closed. Reconnecting...');
        setWsConnected(false);
        setTimeout(connectWs, 5000);
      };

      socket.onerror = (err) => {
        console.error('WebSocket error:', err);
        socket.close();
      };
    };

    connectWs();

    return () => {
      if (ws.current) {
        ws.current.close();
      }
    };
  }, [token, isStatusPage]);

  // Auth Loading Screen
  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
        <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
          <Activity className="animate-spin" size={32} style={{ color: 'var(--accent-primary)', margin: '0 auto 1rem' }} />
          <p>Authenticating session...</p>
        </div>
      </div>
    );
  }

  // Not logged in and not public status page -> show Login
  if (!token && !isStatusPage) {
    return <Login />;
  }

  const sidebarFilteredMonitors = monitors.filter(m => 
    m.name.toLowerCase().includes(sidebarSearch.toLowerCase())
  );

  return (
    <div className={`app-layout ${isStatusPage ? 'public-layout' : ''}`}>
      
      {/* Background ambient glows */}
      <div className="bg-glow-container">
        <div className="bg-glow-orb bg-glow-orb-1" />
        <div className="bg-glow-orb bg-glow-orb-2" />
      </div>
      
      {/* LEFT SIDEBAR */}
      {!hideSidebar && (
        <div className="sidebar">
          
          {/* Header */}
          <div className="sidebar-header">
            <Link to="/" className="sidebar-logo" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <img 
                src="/logo.png" 
                alt="NetOptix Logo" 
                style={{ 
                  width: '52px', 
                  height: '52px', 
                  objectFit: 'contain',
                  filter: theme === 'dark' ? 'drop-shadow(0 0 6px rgba(34, 211, 238, 0.25))' : 'drop-shadow(0 1px 2px rgba(15, 23, 42, 0.18))',
                  flexShrink: 0
                }} 
              />
              <span style={{ fontSize: '1.5rem' }}>NetOptix</span>
            </Link>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              {/* Theme Toggle Button (Small Switch Icon) */}
              <button 
                onClick={() => {
                  const newTheme = theme === 'dark' ? 'light' : 'dark';
                  setTheme(newTheme);
                  localStorage.setItem('netoptix-theme', newTheme);
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  padding: '0.25rem',
                  borderRadius: '4px',
                  transition: 'var(--transition-fast)'
                }}
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                onMouseEnter={(e) => e.currentTarget.style.color = 'var(--text-white)'}
                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-secondary)'}
              >
                {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              </button>

              {/* WS Connection Light */}
              <span 
                className={`light-dot ${wsConnected ? 'up' : 'down'}`} 
                title={wsConnected ? 'Connected to Monitoring Agent' : 'Disconnected from Monitoring Agent'}
                style={{ width: '8px', height: '8px' }}
              />
            </div>
          </div>

          {/* Quick Menu Buttons */}
          <div className="sidebar-menu">
            {hasScreenAccess('dashboard') && (
              <NavLink to="/" className={({ isActive }) => `sidebar-menu-btn ${isActive ? 'active' : ''}`} end>
                <LayoutDashboard size={16} />
                <span>Dashboard</span>
              </NavLink>
            )}
            {hasScreenAccess('dashboard') && (
              <NavLink to="/compare" className={({ isActive }) => `sidebar-menu-btn ${isActive ? 'active' : ''}`}>
                <BarChart2 size={16} />
                <span>Compare</span>
              </NavLink>
            )}
            {hasScreenAccess('add-edit-monitors') && (
              <NavLink to="/new" className={({ isActive }) => `sidebar-menu-btn ${isActive ? 'active' : ''}`}>
                <Plus size={16} />
                <span>Add New</span>
              </NavLink>
            )}
            {hasScreenAccess('settings') && (
              <NavLink to="/settings" className={({ isActive }) => `sidebar-menu-btn ${isActive ? 'active' : ''}`}>
                <Settings size={16} />
                <span>Settings</span>
              </NavLink>
            )}
          </div>

          {/* Filter Input */}
          <div style={{ padding: '0.75rem 1.25rem 0.25rem' }}>
            <input 
              type="text" 
              placeholder="Filter monitors..." 
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              className="form-input"
              style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}
            />
          </div>

          {/* Quick Stats Panel */}
          <div style={{ padding: '0.5rem 1.25rem', display: 'flex', gap: '0.5rem 0.75rem', fontSize: '0.75rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-color)', flexWrap: 'wrap' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <span className="light-dot up" style={{ width: '6px', height: '6px' }} /> Up: {stats.upCount}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <span className="light-dot down" style={{ width: '6px', height: '6px' }} /> Down: {stats.downCount}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <span className="light-dot maintenance" style={{ width: '6px', height: '6px' }} /> Maint: {stats.maintenanceCount || 0}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <span className="light-dot paused" style={{ width: '6px', height: '6px' }} /> Off: {stats.totalMonitors - stats.activeMonitors}
            </span>
          </div>

          {/* Sidebar Monitor List */}
          <div className="sidebar-list-container">
            {sidebarFilteredMonitors.length === 0 ? (
              <div style={{ padding: '1rem', color: 'var(--text-muted)', fontSize: '0.8rem', textAlign: 'center' }}>
                No monitors found
              </div>
            ) : (
              sidebarFilteredMonitors.map(m => {
                const canViewDetails = hasScreenAccess('monitor-details');
                const content = (
                  <>
                    <div className="sidebar-item-info">
                      <span className={`light-dot ${!m.active ? 'paused' : (m.status === 'up' ? 'up' : (m.status === 'down' ? 'down' : (m.status === 'maintenance' ? 'maintenance' : 'unknown')))}`} />
                      <span className="sidebar-item-name">{m.name}</span>
                    </div>
                    
                    <span className="sidebar-item-status-text">
                      {!m.active ? 'PAUSED' : (m.status === 'up' ? `${m.lastLatency || 0}ms` : 'DOWN')}
                    </span>
                  </>
                );

                return canViewDetails ? (
                  <NavLink 
                    key={m.id} 
                    to={`/monitor/${m.id}`} 
                    className={({ isActive }) => `sidebar-item ${isActive ? 'active' : ''}`}
                  >
                    {content}
                  </NavLink>
                ) : (
                  <div 
                    key={m.id} 
                    className="sidebar-item"
                    style={{ cursor: 'default' }}
                  >
                    {content}
                  </div>
                );
              })
            )}
          </div>

          {/* User profile footer */}
          <div style={{
            padding: '0.8rem 1rem',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'rgba(0,0,0,0.1)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', overflow: 'hidden' }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                backgroundColor: 'rgba(255,255,255,0.05)',
                border: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-primary)',
                flexShrink: 0
              }}>
                <UserIcon size={14} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-white)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {user?.username}
                </span>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {user?.role?.name || 'Guest'}
                </span>
              </div>
            </div>
            <button
              onClick={logout}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                padding: '0.35rem',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'var(--transition-fast)'
              }}
              title="Sign Out"
              onMouseEnter={(e) => e.currentTarget.style.color = 'var(--status-down)'}
              onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-secondary)'}
            >
              <LogOut size={14} />
            </button>
          </div>

        </div>
      )}

      {/* RIGHT CONTENT PANE */}
      <div className={isStatusPage ? 'status-page-content' : (isStatusEditor ? 'status-editor-content' : 'main-content')}>
        
        {/* Global Offline Warn Header */}
        {!hideSidebar && stats.downCount > 0 && (
          <div className="card" style={{ padding: '0.75rem 1.25rem', backgroundColor: 'rgba(218, 54, 51, 0.1)', borderColor: 'rgba(218, 54, 51, 0.3)', display: 'flex', alignItems: 'center', gap: '0.75rem', color: 'var(--status-down)', marginBottom: '1.5rem', fontSize: '0.9rem', borderRadius: '6px' }}>
            <AlertOctagon size={16} />
            <span>Downtime detected! <strong>{stats.downCount}</strong> of your monitors are currently experiencing connectivity failures.</span>
          </div>
        )}

        <Routes>
          <Route 
            path="/" 
            element={
              hasScreenAccess('dashboard') ? (
                <Dashboard 
                  monitors={monitors} 
                  incidents={incidents} 
                  stats={stats} 
                  onRefresh={fetchAllData}
                />
              ) : (
                <AccessDenied />
              )
            } 
          />
          <Route 
            path="/compare" 
            element={
              hasScreenAccess('dashboard') ? (
                <CompareView 
                  monitors={monitors}
                />
              ) : (
                <AccessDenied />
              )
            } 
          />
          <Route 
            path="/new" 
            element={
              hasScreenAccess('add-edit-monitors') ? (
                <MonitorForm 
                  plugins={plugins} 
                  onSuccess={fetchAllData}
                />
              ) : (
                <AccessDenied />
              )
            } 
          />
          <Route 
            path="/edit/:id" 
            element={
              hasScreenAccess('add-edit-monitors') ? (
                <MonitorForm 
                  plugins={plugins} 
                  onSuccess={fetchAllData}
                />
              ) : (
                <AccessDenied />
              )
            } 
          />
          <Route 
            path="/monitor/:id" 
            element={
              hasScreenAccess('monitor-details') ? (
                <MonitorDetail 
                  onSuccess={fetchAllData}
                />
              ) : (
                <AccessDenied />
              )
            } 
          />
          <Route 
            path="/settings" 
            element={
              hasScreenAccess('settings') ? (
                <SettingsView 
                  plugins={plugins} 
                  webhooks={webhooks} 
                  monitors={monitors}
                  onReloadPlugins={fetchPlugins} 
                  onRefreshWebhooks={fetchWebhooks}
                  onRestoreSuccess={fetchAllData}
                />
              ) : (
                <AccessDenied />
              )
            } 
          />
          <Route 
            path="/status" 
            element={
              <StatusPage />
            } 
          />
          <Route 
            path="/status/:slug" 
            element={
              <StatusPage />
            } 
          />
          <Route 
            path="/status/edit" 
            element={
              hasScreenAccess('status-editor') ? (
                <StatusEditor />
              ) : (
                <AccessDenied />
              )
            } 
          />
          <Route 
            path="/status/edit/:id" 
            element={
              hasScreenAccess('status-editor') ? (
                <StatusEditor />
              ) : (
                <AccessDenied />
              )
            } 
          />
        </Routes>
      </div>

    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
