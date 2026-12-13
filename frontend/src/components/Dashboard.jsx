import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle, Search, Play, Pause, AlertTriangle, Trash2, LayoutGrid, List } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function Dashboard({ monitors, incidents, stats, onRefresh }) {
  const navigate = useNavigate();
  const { hasWriteAccess, hasScreenAccess, authFetch } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [layout, setLayout] = useState(() => localStorage.getItem('netoptix-layout') || 'list');
  const [isSearchActive, setIsSearchActive] = useState(false);
  const searchCardRef = useRef(null);

  const showCheckboxes = (isSearchActive || search !== '' || selectedIds.length > 0) && hasWriteAccess();

  useEffect(() => {
    const handleClickOutside = (event) => {
      // If click is inside the search card, do nothing
      if (searchCardRef.current && searchCardRef.current.contains(event.target)) {
        return;
      }
      // If click is on a checkbox input, do nothing
      if (event.target.type === 'checkbox') {
        return;
      }
      // If click is inside the bulk toolbar, do nothing
      const bulkToolbar = document.querySelector('.bulk-toolbar');
      if (bulkToolbar && bulkToolbar.contains(event.target)) {
        return;
      }
      
      // If no checked monitors and search is empty, deactivate checkbox mode
      if (selectedIds.length === 0 && search === '') {
        setIsSearchActive(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [selectedIds, search]);

  const handleLayoutChange = (mode) => {
    setLayout(mode);
    localStorage.setItem('netoptix-layout', mode);
  };

  // Filter monitors
  const filteredMonitors = monitors.filter(m => {
    const matchesSearch = m.name.toLowerCase().includes(search.toLowerCase()) || 
                          (m.config && Object.values(m.config).some(val => 
                            String(val).toLowerCase().includes(search.toLowerCase())
                          ));
    
    const matchesStatus = statusFilter === 'all' || 
                          (statusFilter === 'up' && m.active && m.status === 'up') ||
                          (statusFilter === 'down' && m.active && m.status === 'down') ||
                          (statusFilter === 'paused' && !m.active) ||
                          (statusFilter === 'maintenance' && m.active && m.status === 'maintenance');
    
    return matchesSearch && matchesStatus;
  });

  const getTargetSummary = (monitor) => {
    const config = monitor.config || {};
    if (monitor.type === 'http' || monitor.type === 'https') return config.url || '';
    if (monitor.type === 'mqtt') return config.brokerUrl || '';
    return config.host ? `${config.host}${config.port ? ':' + config.port : ''}` : '';
  };

  const toggleMonitor = async (e, monitor) => {
    e.stopPropagation();
    const action = monitor.active ? 'pause' : 'resume';
    try {
      const res = await authFetch(`/api/monitors/${monitor.id}/${action}`, { method: 'POST' });
      if (res.ok) {
        onRefresh();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Selection handlers
  const handleSelectMonitor = (e, monitorId) => {
    e.stopPropagation();
    setSelectedIds(prev => 
      prev.includes(monitorId) 
        ? prev.filter(id => id !== monitorId) 
        : [...prev, monitorId]
    );
  };

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(filteredMonitors.map(m => m.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleBulkAction = async (action) => {
    if (selectedIds.length === 0) return;
    if (action === 'delete' && !window.confirm(`Are you sure you want to delete the ${selectedIds.length} selected monitors?`)) {
      return;
    }

    try {
      const res = await authFetch(`/api/monitors/bulk/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds })
      });

      if (res.ok) {
        setSelectedIds([]);
        onRefresh();
      } else {
        alert('Bulk action failed');
      }
    } catch (err) {
      console.error('Bulk action error:', err);
    }
  };

  return (
    <div className="dashboard-view">
      
      {/* Title Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 600, color: 'var(--text-white)' }}>
          Overall Status
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.25rem' }}>
          Real-time metrics and health checks of IT infrastructure and industrial PLCs.
        </p>
      </div>

      {/* Stats Summary cards */}
      <div className="stats-grid">
        <div className="stat-item">
          <div className="stat-title">Overall Uptime</div>
          <div className="stat-value" style={{ color: 'var(--status-up)' }}>
            {stats.overallUptime}%
          </div>
        </div>
        <div className="stat-item">
          <div className="stat-title">Average Latency</div>
          <div className="stat-value">
            {stats.avgLatency} ms
          </div>
        </div>
        <div className="stat-item">
          <div className="stat-title">Online / Active</div>
          <div className="stat-value" style={{ color: 'var(--status-up)' }}>
            {stats.upCount} / {stats.activeMonitors}
          </div>
        </div>
        <div className="stat-item">
          <div className="stat-title">In Maintenance</div>
          <div className="stat-value" style={{ color: stats.maintenanceCount > 0 ? 'var(--status-maintenance)' : 'var(--text-white)' }}>
            {stats.maintenanceCount || 0}
          </div>
        </div>
        <div className="stat-item">
          <div className="stat-title">Offline Targets</div>
          <div className="stat-value" style={{ color: stats.downCount > 0 ? 'var(--status-down)' : 'var(--text-white)' }}>
            {stats.downCount}
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div ref={searchCardRef} className="card" style={{ padding: '1rem', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        {showCheckboxes && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginRight: '0.5rem' }}>
            <input 
              type="checkbox" 
              id="selectAllMonitors"
              checked={filteredMonitors.length > 0 && selectedIds.length === filteredMonitors.length}
              onChange={handleSelectAll}
              style={{ cursor: 'pointer', width: '16px', height: '16px' }}
            />
            <label htmlFor="selectAllMonitors" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', cursor: 'pointer', userSelect: 'none' }}>
              Select All
            </label>
          </div>
        )}

        <div style={{ flex: 1, minWidth: '200px', position: 'relative' }}>
          <input 
            type="text" 
            placeholder="Search monitors..." 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => setIsSearchActive(true)}
            className="form-input"
          />
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <select 
            value={statusFilter} 
            onChange={(e) => setStatusFilter(e.target.value)}
            className="form-input form-select"
            style={{ width: '150px' }}
          >
            <option value="all">All Statuses</option>
            <option value="up">Online</option>
            <option value="down">Offline</option>
            <option value="paused">Paused</option>
            <option value="maintenance">Maintenance</option>
          </select>
          
          <div className="layout-switcher">
            <button 
              type="button"
              onClick={() => handleLayoutChange('list')} 
              className={`layout-btn ${layout === 'list' ? 'active' : ''}`}
              title="List View"
            >
              <List size={15} />
            </button>
            <button 
              type="button"
              onClick={() => handleLayoutChange('grid')} 
              className={`layout-btn ${layout === 'grid' ? 'active' : ''}`}
              title="Grid View"
            >
              <LayoutGrid size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Operations Toolbar */}
      {selectedIds.length > 0 && (
        <div className="card bulk-toolbar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1.25rem', backgroundColor: 'rgba(31, 111, 235, 0.08)', borderColor: 'rgba(31, 111, 235, 0.35)', marginBottom: '1.5rem', borderRadius: '6px', animation: 'var(--transition-fast)' }}>
          <div style={{ fontSize: '0.9rem', color: 'var(--text-white)' }}>
            <strong>{selectedIds.length}</strong> monitor{selectedIds.length > 1 ? 's' : ''} selected
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button 
              className="btn btn-secondary" 
              style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
              onClick={() => handleBulkAction('resume')}
            >
              Resume
            </button>
            <button 
              className="btn btn-secondary" 
              style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
              onClick={() => handleBulkAction('pause')}
            >
              Pause
            </button>
            <button 
              className="btn btn-danger" 
              style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
              onClick={() => handleBulkAction('delete')}
            >
              <Trash2 size={12} />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* Monitor Cards List */}
      <div style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem', color: 'var(--text-white)' }}>
          Active Monitors List
        </h2>

        {filteredMonitors.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '2rem' }}>
            No monitors found.
          </div>
        ) : layout === 'grid' ? (
          <div className="monitors-grid">
            {filteredMonitors.map(m => {
              const history = m.history || [];
              const paddedHistory = Array(30).fill({ status: 'inactive' });
              const recentHistory = history.slice(-30);
              recentHistory.forEach((h, index) => {
                paddedHistory[30 - recentHistory.length + index] = h;
              });

              return (
                <div 
                  key={m.id} 
                  className={`monitor-card-grid ${selectedIds.includes(m.id) ? 'selected-item' : ''}`}
                  onClick={() => hasScreenAccess('monitor-details') && navigate(`/monitor/${m.id}`)}
                  style={{ cursor: hasScreenAccess('monitor-details') ? 'pointer' : 'default' }}
                >
                  {/* Card Header */}
                  <div className="card-grid-header">
                    <div className="card-grid-title-wrapper">
                      {/* Selection Checkbox */}
                      {showCheckboxes && (
                        <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center' }}>
                          <input 
                            type="checkbox" 
                            checked={selectedIds.includes(m.id)}
                            onChange={(e) => handleSelectMonitor(e, m.id)}
                            style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                          />
                        </div>
                      )}
                      <span className={`light-dot ${!m.active ? 'paused' : (m.status === 'up' ? 'up' : (m.status === 'down' ? 'down' : (m.status === 'maintenance' ? 'maintenance' : 'unknown')))}`} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, color: 'var(--text-white)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.9rem' }} title={m.name}>
                          {m.name}
                        </div>
                        <span className="tag-badge" style={{ marginTop: '0.2rem', display: 'inline-block' }}>
                          {m.type}
                        </span>
                      </div>
                    </div>
                    
                    {/* Play/Pause Button */}
                    {hasWriteAccess() && (
                      <button 
                        className="btn btn-secondary" 
                        style={{ padding: '0.25rem', borderRadius: '4px', minWidth: 'auto' }}
                        onClick={(e) => toggleMonitor(e, m)}
                      >
                        {m.active ? <Pause size={11} /> : <Play size={11} />}
                      </button>
                    )}
                  </div>

                  {/* Target Address */}
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: 0.8 }} title={getTargetSummary(m)}>
                    {getTargetSummary(m) || 'No target configured'}
                  </div>

                  {/* Sparkline */}
                  <div onClick={(e) => e.stopPropagation()} style={{ margin: '0.25rem 0' }}>
                    {m.active ? (
                      <div>
                        <div className="sparkline-container" style={{ height: '16px', gap: '2px' }}>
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
                                style={{ height: '100%' }}
                              />
                            );
                          })}
                        </div>
                        <div className="loading-bar-wrapper" style={{ height: '1px', marginTop: '0.25rem' }}>
                          <div className="loading-bar-fill" style={{ animationDuration: `${m.interval}s` }} />
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic', height: '20px', display: 'flex', alignItems: 'center' }}>
                        Monitoring Paused
                      </div>
                    )}
                  </div>

                  {/* Grid Card Metrics Row */}
                  <div className="card-grid-metrics">
                    <div className="metric-grid-item">
                      <span className="metric-grid-label">Uptime</span>
                      <span className="metric-grid-value" style={{ color: 'var(--status-up)' }}>{m.uptimePct}%</span>
                    </div>
                    <div className="metric-grid-item">
                      <span className="metric-grid-label">Latency</span>
                      <span className="metric-grid-value">
                        {m.active && m.lastLatency !== null ? `${m.lastLatency}ms` : '—'}
                      </span>
                    </div>
                  </div>

                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {filteredMonitors.map(m => {
              const history = m.history || [];
              const paddedHistory = Array(30).fill({ status: 'inactive' });
              const recentHistory = history.slice(-30);
              recentHistory.forEach((h, index) => {
                paddedHistory[30 - recentHistory.length + index] = h;
              });

              return (
                <div 
                  key={m.id} 
                  className={`card ${selectedIds.includes(m.id) ? 'selected-item' : ''}`}
                  style={{ 
                    padding: '1rem 1.25rem', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'space-between',
                    cursor: hasScreenAccess('monitor-details') ? 'pointer' : 'default',
                    marginBottom: 0
                  }}
                  onClick={() => hasScreenAccess('monitor-details') && navigate(`/monitor/${m.id}`)}
                >
                  {/* Selection Checkbox & Info */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', width: '35%', minWidth: '180px' }}>
                    {showCheckboxes && (
                      <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center' }}>
                        <input 
                          type="checkbox" 
                          checked={selectedIds.includes(m.id)}
                          onChange={(e) => handleSelectMonitor(e, m.id)}
                          style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                        />
                      </div>
                    )}
                    <span className={`light-dot ${!m.active ? 'paused' : (m.status === 'up' ? 'up' : (m.status === 'down' ? 'down' : (m.status === 'maintenance' ? 'maintenance' : 'unknown')))}`} />
                    <div style={{ overflow: 'hidden' }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-white)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {getTargetSummary(m)}
                      </div>
                    </div>
                  </div>

                  {/* Sparkline area */}
                  <div style={{ width: '35%', padding: '0 1rem' }} onClick={(e) => e.stopPropagation()}>
                    {m.active ? (
                      <div>
                        <div className="sparkline-container" style={{ height: '18px' }}>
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
                                style={{ height: '100%' }}
                              />
                            );
                          })}
                        </div>
                        <div className="loading-bar-wrapper" style={{ height: '1px', marginTop: '0.25rem' }}>
                          <div className="loading-bar-fill" style={{ animationDuration: `${m.interval}s` }} />
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Monitoring Paused</div>
                    )}
                  </div>

                  {/* Stats and actions */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', textAlign: 'right' }}>
                    <div style={{ fontSize: '0.85rem' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Uptime:</span>{' '}
                      <strong style={{ color: 'var(--text-white)' }}>{m.uptimePct}%</strong>
                    </div>
                    <div style={{ fontSize: '0.85rem', width: '70px' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Ping:</span>{' '}
                      <strong style={{ color: 'var(--text-white)' }}>{m.active && m.lastLatency !== null ? `${m.lastLatency}ms` : '—'}</strong>
                    </div>
                    
                    {hasWriteAccess() && (
                      <button 
                        className="btn btn-secondary" 
                        style={{ padding: '0.25rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem' }}
                        onClick={(e) => toggleMonitor(e, m)}
                      >
                        {m.active ? <Pause size={12} /> : <Play size={12} />}
                      </button>
                    )}
                  </div>

                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Incidents Logger */}
      {incidents.length > 0 && (
        <div className="card">
          <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--status-unknown)' }}>
            <AlertCircle size={18} />
            <span>Recent Incident Logs</span>
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {incidents.slice(0, 8).map(inc => {
              const date = new Date(inc.timestamp).toLocaleString();
              return (
                <div key={inc.id} className="incident-card-item">
                  <div className="incident-card-info">
                    <span className={`light-dot ${inc.type}`} style={{ width: '6px', height: '6px' }} />
                    <span style={{ fontWeight: 600 }}>{inc.monitorName}</span>
                    <span style={{ color: 'var(--text-secondary)' }}>went {inc.type.toUpperCase()}</span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>({inc.message})</span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>{date}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
}

export default Dashboard;
