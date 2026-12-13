import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Play, Pause, Edit, Trash2, RefreshCw, Clock, Activity, AlertCircle, Copy, Check, ShieldCheck, TrendingDown, TrendingUp, Globe } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function MonitorDetail({ onSuccess }) {
  const { hasWriteAccess, authFetch } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const [monitor, setMonitor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [logsLimit, setLogsLimit] = useState(10);
  
  // Incident comment states
  const [incidents, setIncidents] = useState([]);
  const [editingIncidentId, setEditingIncidentId] = useState(null);
  const [incidentCommentText, setIncidentCommentText] = useState('');

  // Chart Hover State
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [distributionRange, setDistributionRange] = useState('24h');

  const fetchMonitor = async () => {
    try {
      const res = await authFetch(`/api/monitors/${id}`);
      if (res.ok) {
        const data = await res.json();
        setMonitor(data);
      } else {
        navigate('/');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchIncidents = async () => {
    try {
      const res = await authFetch('/api/incidents');
      if (res.ok) {
        const data = await res.json();
        setIncidents(data.filter(inc => inc.monitorId === id));
      }
    } catch (err) {
      console.error('Error fetching incidents:', err);
    }
  };

  useEffect(() => {
    fetchMonitor();
    fetchIncidents();
    const timer = setInterval(() => {
      fetchMonitor();
      fetchIncidents();
    }, 15000);
    return () => clearInterval(timer);
  }, [id]);

  const toggleStatus = async () => {
    if (!monitor) return;
    const action = monitor.active ? 'pause' : 'resume';
    try {
      const res = await authFetch(`/api/monitors/${monitor.id}/${action}`, { method: 'POST' });
      if (res.ok) {
        fetchMonitor();
        onSuccess();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const deleteMonitor = async () => {
    if (!window.confirm(`Delete monitor "${monitor.name}"?`)) return;
    try {
      const res = await authFetch(`/api/monitors/${monitor.id}`, { method: 'DELETE' });
      if (res.ok) {
        onSuccess();
        navigate('/');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const cloneMonitor = async () => {
    const copyName = window.prompt(`Clone monitor "${monitor.name}"?\nEnter name for the cloned monitor:`, `${monitor.name} - Copy`);
    if (!copyName) return;
    if (!copyName.trim()) {
      alert("Monitor name cannot be empty");
      return;
    }
    try {
      const res = await authFetch('/api/monitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: copyName.trim(),
          type: monitor.type,
          interval: monitor.interval,
          config: monitor.config
        })
      });
      if (res.ok) {
        const newMon = await res.json();
        onSuccess();
        navigate(`/monitor/${newMon.id}`);
      } else {
        const err = await res.json();
        alert(`Failed to clone monitor: ${err.error || 'Unknown error'}`);
      }
    } catch (err) {
      alert(`Error cloning monitor: ${err.message}`);
    }
  };

  const testMonitorNow = async () => {
    setTesting(true);
    try {
      const res = await authFetch(`/api/monitors/${id}`);
      if (res.ok) {
        await new Promise(r => setTimeout(r, 800));
        fetchMonitor();
        fetchIncidents();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setTesting(false);
    }
  };

  const getPushUrl = () => {
    let url = `${window.location.protocol}//${window.location.host}/api/push/${id}`;
    if (monitor?.config?.pushToken) {
      url += `?token=${encodeURIComponent(monitor.config.pushToken)}`;
    }
    return url;
  };

  const handleCopyPushUrl = () => {
    navigator.clipboard.writeText(getPushUrl());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveComment = async (incidentId) => {
    try {
      const res = await authFetch(`/api/incidents/${incidentId}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comments: incidentCommentText })
      });
      if (res.ok) {
        setEditingIncidentId(null);
        setIncidentCommentText('');
        fetchIncidents();
      } else {
        alert('Failed to save retrospective comment');
      }
    } catch (err) {
      console.error('Error saving retrospective:', err);
    }
  };

  if (loading) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '4rem' }}>
        <RefreshCw className="animate-spin" size={28} style={{ margin: '0 auto 1rem', color: 'var(--accent-primary)' }} />
        <p>Loading monitor details...</p>
      </div>
    );
  }

  const history = monitor.history || [];
  const activeLogs = history.filter(h => h.status === 'up');
  const latencies = activeLogs.map(h => h.latency);
  
  const avgLatency = latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const maxLatency = latencies.length > 0 ? Math.max(...latencies) : 0;
  const minLatency = latencies.length > 0 ? Math.min(...latencies) : 0;
  
  const upsCount = history.filter(h => h.status === 'up').length;
  const totalChecks = history.filter(h => h.status !== 'paused' && h.status !== 'maintenance').length;
  const uptimePct = totalChecks > 0 ? parseFloat(((upsCount / totalChecks) * 100).toFixed(2)) : 100.00;

  const getFilteredHistoryForRange = (range) => {
    if (range === 'all') return history;
    const now = Date.now();
    let durationMs = 24 * 60 * 60 * 1000;
    if (range === '1h') durationMs = 60 * 60 * 1000;
    else if (range === '6h') durationMs = 6 * 60 * 60 * 1000;
    else if (range === '7d') durationMs = 7 * 24 * 60 * 60 * 1000;
    
    const cutoffTime = now - durationMs;
    return history.filter(h => new Date(h.timestamp).getTime() >= cutoffTime);
  };

  const rangeFilteredHistory = getFilteredHistoryForRange(distributionRange);
  const totalRangeChecks = rangeFilteredHistory.length;
  const upRangeChecks = rangeFilteredHistory.filter(h => h.status === 'up').length;
  const downRangeChecks = rangeFilteredHistory.filter(h => h.status === 'down').length;
  const maintenanceRangeChecks = rangeFilteredHistory.filter(h => h.status === 'maintenance').length;
  const pausedRangeChecks = rangeFilteredHistory.filter(h => h.status === 'paused').length;

  const upPct = totalRangeChecks > 0 ? ((upRangeChecks / totalRangeChecks) * 100).toFixed(1) : '0.0';
  const downPct = totalRangeChecks > 0 ? ((downRangeChecks / totalRangeChecks) * 100).toFixed(1) : '0.0';
  const maintPct = totalRangeChecks > 0 ? ((maintenanceRangeChecks / totalRangeChecks) * 100).toFixed(1) : '0.0';
  const pausedPct = totalRangeChecks > 0 ? ((pausedRangeChecks / totalRangeChecks) * 100).toFixed(1) : '0.0';

  const renderChart = () => {
    if (history.length === 0) {
      return (
        <div style={{ height: '200px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
          Waiting for check telemetry data...
        </div>
      );
    }

    const width = 800;
    const height = 200;
    const paddingLeft = 45;
    const paddingRight = 15;
    const paddingTop = 15;
    const paddingBottom = 25;

    const chartWidth = width - paddingLeft - paddingRight;
    const chartHeight = height - paddingTop - paddingBottom;

    const maxVal = Math.max(maxLatency * 1.15, 30);

    const points = history.map((h, i) => {
      const x = paddingLeft + (i / (history.length - 1 || 1)) * chartWidth;
      const val = h.status === 'up' ? h.latency : 0;
      const y = paddingTop + chartHeight - (val / maxVal) * chartHeight;
      return { x, y, ...h };
    });

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const areaPath = points.length > 0 
      ? `${linePath} L ${points[points.length-1].x} ${paddingTop + chartHeight} L ${points[0].x} ${paddingTop + chartHeight} Z`
      : '';

    const yAvg = avgLatency > 0 ? (paddingTop + chartHeight - (avgLatency / maxVal) * chartHeight) : 0;

    return (
      <div style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', overflow: 'visible' }}>
          <defs>
            <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.12" />
              <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
            const y = paddingTop + chartHeight * ratio;
            const label = Math.round(maxVal - maxVal * ratio);
            return (
              <g key={idx}>
                <line 
                  x1={paddingLeft} 
                  y1={y} 
                  x2={width - paddingRight} 
                  y2={y} 
                  stroke="var(--border-color)" 
                  strokeWidth="1"
                />
                <text 
                  x={paddingLeft - 8} 
                  y={y + 3} 
                  fill="var(--text-secondary)" 
                  fontSize="10" 
                  textAnchor="end"
                  fontFamily="monospace"
                >
                  {label}ms
                </text>
              </g>
            );
          })}

          {yAvg > 0 && (
            <g>
              <line 
                x1={paddingLeft} 
                y1={yAvg} 
                x2={width - paddingRight} 
                y2={yAvg} 
                stroke="var(--text-secondary)" 
                strokeDasharray="4 4"
                strokeWidth="1.5"
                pointerEvents="none"
              />
              <text 
                x={width - paddingRight - 8} 
                y={yAvg - 5} 
                fill="var(--text-secondary)" 
                fontSize="10" 
                textAnchor="end"
                fontFamily="monospace"
                fontWeight="500"
              >
                Avg: {avgLatency}ms
              </text>
            </g>
          )}

          {points.length > 1 && (
            <>
              <path d={areaPath} fill="url(#chartGrad)" />
              <path d={linePath} fill="none" stroke="var(--accent-primary)" strokeWidth="1.75" />
            </>
          )}

          {hoveredPoint && (
            <line 
              x1={hoveredPoint.x} 
              y1={paddingTop} 
              x2={hoveredPoint.x} 
              y2={paddingTop + chartHeight} 
              stroke="var(--accent-primary)" 
              strokeDasharray="3 3"
              strokeWidth="1"
              pointerEvents="none"
            />
          )}

          {hoveredPoint && (
            <circle
              cx={hoveredPoint.x}
              cy={hoveredPoint.y}
              r="7"
              fill={hoveredPoint.status === 'up' ? 'var(--accent-primary)' : (hoveredPoint.status === 'maintenance' ? 'var(--status-maintenance)' : (hoveredPoint.status === 'paused' ? 'var(--status-paused)' : 'var(--status-down)'))}
              opacity="0.35"
              style={{ pointerEvents: 'none', transition: 'all 0.1s ease' }}
            />
          )}

          {points.map((p, i) => (
            <g key={i}>
              <circle 
                cx={p.x} 
                cy={p.y} 
                r={hoveredPoint && hoveredPoint.timestamp === p.timestamp ? 4.5 : 2.5} 
                fill={p.status === 'up' ? 'var(--accent-primary)' : (p.status === 'maintenance' ? 'var(--status-maintenance)' : (p.status === 'paused' ? 'var(--status-paused)' : 'var(--status-down)'))} 
                style={{ transition: 'r 0.15s ease' }}
              />
              <circle 
                cx={p.x} 
                cy={p.y} 
                r="10" 
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoveredPoint(p)}
                onMouseLeave={() => setHoveredPoint(null)}
              />
            </g>
          ))}
        </svg>

        {hoveredPoint && (
          <div 
            className="chart-tooltip-overlay"
            style={{
              left: `${(hoveredPoint.x / width) * 100}%`,
              top: `${(hoveredPoint.y / height) * 100 - 25}%`,
              transform: hoveredPoint.x > width * 0.7 ? 'translateX(-110%)' : 'translateX(10%)'
            }}
          >
            <div className="chart-tooltip-row">
              <span style={{ color: 'var(--text-secondary)' }}>Time:</span>
              <strong style={{ color: 'var(--text-white)' }}>{new Date(hoveredPoint.timestamp).toLocaleTimeString()}</strong>
            </div>
            <div className="chart-tooltip-row">
              <span style={{ color: 'var(--text-secondary)' }}>Status:</span>
              <strong style={{ color: hoveredPoint.status === 'up' ? 'var(--status-up)' : (hoveredPoint.status === 'maintenance' ? 'var(--status-maintenance)' : (hoveredPoint.status === 'paused' ? 'var(--status-paused)' : 'var(--status-down)')) }}>
                {hoveredPoint.status === 'up' ? 'ONLINE' : (hoveredPoint.status === 'maintenance' ? 'MAINTENANCE' : (hoveredPoint.status === 'paused' ? 'PAUSED' : 'OFFLINE'))}
              </strong>
            </div>
            <div className="chart-tooltip-row">
              <span style={{ color: 'var(--text-secondary)' }}>Latency:</span>
              <strong style={{ color: 'var(--text-white)' }}>{hoveredPoint.status === 'up' || hoveredPoint.status === 'maintenance' ? `${hoveredPoint.latency}ms` : '—'}</strong>
            </div>
            {hoveredPoint.message && (
              <div style={{ color: 'var(--text-secondary)', borderTop: '1px solid var(--border-color)', marginTop: '0.25rem', paddingTop: '0.25rem', fontSize: '0.65rem' }}>
                {hoveredPoint.message}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const getProtocolLabel = (type) => {
    switch(type) {
      case 'http': return 'HTTP/HTTPS';
      case 'ping': return 'Ping (IP)';
      case 'tcp': return 'TCP Port';
      case 'mqtt': return 'MQTT Broker';
      case 'modbus': return 'Modbus TCP (PLC)';
      case 'ethernetip': return 'EtherNet/IP (TCP)';
      case 'push': return 'Push (Incoming API)';
      default: return type.toUpperCase().replace('_', ' ');
    }
  };

  return (
    <div className="detail-view">
      
      {/* Header Panel */}
      <div className="detail-header-row">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 600 }}>{monitor.name}</h1>
            <span className={`badge ${!monitor.active ? 'paused' : (monitor.status === 'up' ? 'up' : (monitor.status === 'maintenance' ? 'maintenance' : 'down'))}`}>
              {!monitor.active ? 'Paused' : (monitor.status === 'up' ? 'Online' : (monitor.status === 'maintenance' ? 'Maintenance' : 'Offline'))}
            </span>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Type: <strong>{getProtocolLabel(monitor.type)}</strong> • Interval: <strong>{monitor.interval}s</strong>
          </p>
        </div>

        {hasWriteAccess() && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button onClick={toggleStatus} className="btn btn-secondary">
              {monitor.active ? <Pause size={14} /> : <Play size={14} />}
              <span>{monitor.active ? 'Pause' : 'Resume'}</span>
            </button>
            
            <button 
              onClick={testMonitorNow} 
              disabled={testing || !monitor.active} 
              className="btn btn-secondary"
            >
              <RefreshCw className={testing ? 'animate-spin' : ''} size={14} />
              <span>Test Now</span>
            </button>

            <button onClick={() => navigate(`/edit/${monitor.id}`)} className="btn btn-secondary">
              <Edit size={14} />
              <span>Edit</span>
            </button>

            <button onClick={cloneMonitor} className="btn btn-secondary">
              <Copy size={14} />
              <span>Clone</span>
            </button>

            <button onClick={deleteMonitor} className="btn btn-danger">
              <Trash2 size={14} />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>

      {/* Push url instructions block */}
      {monitor.type === 'push' && (
        <div className="card" style={{ borderLeft: '3px solid var(--accent-primary)', padding: '1rem', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong style={{ color: 'var(--text-white)', fontSize: '0.9rem' }}>Push API endpoint</strong>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                Hit this URL from your cron/app to report status. Watchdog timeout is {monitor.interval}s.
              </div>
            </div>
            <button 
              onClick={handleCopyPushUrl}
              className="btn btn-secondary"
              style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
            >
              {copied ? <Check size={12} style={{ color: 'var(--status-up)' }} /> : <Copy size={12} />}
              <span>{copied ? 'Copied URL' : 'Copy URL'}</span>
            </button>
          </div>
          <div className="copy-input" style={{ width: '100%', marginTop: '0.5rem', wordBreak: 'break-all' }}>
            {getPushUrl()}
          </div>
        </div>
      )}

      {/* SSL Cert Card */}
      {monitor.sslInfo && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className={`light-dot ${monitor.sslInfo.valid ? 'up' : 'down'}`} />
            <span>SSL Certificate Validity</span>
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.5fr', gap: '1rem', fontSize: '0.85rem' }}>
            <div>
              <div style={{ color: 'var(--text-secondary)' }}>Status</div>
              <strong style={{ color: monitor.sslInfo.valid ? 'var(--status-up)' : 'var(--status-down)', fontSize: '1rem' }}>
                {monitor.sslInfo.valid ? 'Valid & Active' : 'Invalid / Expired'}
              </strong>
            </div>
            <div>
              <div style={{ color: 'var(--text-secondary)' }}>Expiry Timeline</div>
              <strong style={{ color: monitor.sslInfo.daysRemaining < 14 ? 'var(--status-unknown)' : 'var(--text-white)', fontSize: '1rem' }}>
                {monitor.sslInfo.daysRemaining} days remaining
              </strong>
            </div>
            <div>
              <div style={{ color: 'var(--text-secondary)' }}>Issuer Details / Valid To</div>
              <strong style={{ color: 'var(--text-white)' }}>
                {monitor.sslInfo.issuer} <span style={{ color: 'var(--text-secondary)', fontWeight: 'normal' }}>({new Date(monitor.sslInfo.validTo).toLocaleDateString()})</span>
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* Ping sweep quality metrics card */}
      {monitor.pingStats && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Activity size={16} style={{ color: 'var(--accent-primary)' }} />
            <span>Network Link Quality (4-packet ICMP sweep)</span>
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.85rem' }}>
            <div>
              <div style={{ color: 'var(--text-secondary)' }}>Packet Loss Rate</div>
              <strong style={{ color: monitor.pingStats.packetLoss > 0 ? 'var(--status-down)' : 'var(--status-up)', fontSize: '1.1rem' }}>
                {monitor.pingStats.packetLoss}%
              </strong>
            </div>
            <div>
              <div style={{ color: 'var(--text-secondary)' }}>Jitter (Latency Variance)</div>
              <strong style={{ color: 'var(--text-white)', fontSize: '1.1rem' }}>
                {monitor.pingStats.jitter} ms
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* Target details */}
      {monitor.type !== 'push' && (
        <div className="card" style={{ padding: '0.75rem 1rem', display: 'flex', flexWrap: 'wrap', gap: '1.5rem', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
          {Object.entries(monitor.config || {}).map(([key, val]) => {
            if (key === 'password') return null;
            return (
              <div key={key}>
                <span style={{ color: 'var(--text-secondary)', textTransform: 'capitalize' }}>{key.replace(/([A-Z])/g, ' $1')}:</span>{' '}
                <strong style={{ color: 'var(--text-white)' }}>{String(val)}</strong>
              </div>
            );
          })}
        </div>
      )}

      {/* Server & Hosting Details */}
      {monitor.hostDetails && (monitor.hostDetails.resolvedIp || monitor.hostDetails.geoInfo) && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Globe size={16} style={{ color: 'var(--accent-primary)' }} />
            <span>Server & Hosting Information</span>
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', fontSize: '0.85rem' }}>
            {monitor.hostDetails.resolvedIp && (
              <div>
                <div style={{ color: 'var(--text-secondary)', marginBottom: '0.15rem' }}>Resolved IP Address</div>
                <strong style={{ color: 'var(--accent-primary)', fontSize: '0.95rem' }}>
                  {monitor.hostDetails.resolvedIp}
                </strong>
              </div>
            )}
            {monitor.hostDetails.reverseDns && (
              <div>
                <div style={{ color: 'var(--text-secondary)', marginBottom: '0.15rem' }}>Reverse DNS (PTR)</div>
                <strong style={{ color: 'var(--text-white)', fontSize: '0.95rem', wordBreak: 'break-all' }}>
                  {monitor.hostDetails.reverseDns}
                </strong>
              </div>
            )}
            {monitor.hostDetails.geoInfo?.country && (
              <div>
                <div style={{ color: 'var(--text-secondary)', marginBottom: '0.15rem' }}>Server Location</div>
                <strong style={{ color: 'var(--text-white)', fontSize: '0.95rem' }}>
                  {monitor.hostDetails.geoInfo.city ? `${monitor.hostDetails.geoInfo.city}, ` : ''}
                  {monitor.hostDetails.geoInfo.region ? `${monitor.hostDetails.geoInfo.region}, ` : ''}
                  {monitor.hostDetails.geoInfo.country}
                </strong>
              </div>
            )}
            {monitor.hostDetails.geoInfo?.isp && (
              <div style={{ gridColumn: 'span 2' }}>
                <div style={{ color: 'var(--text-secondary)', marginBottom: '0.15rem' }}>Hosting Provider / ASN</div>
                <strong style={{ color: 'var(--text-white)', fontSize: '0.95rem' }}>
                  {monitor.hostDetails.geoInfo.isp}
                  {monitor.hostDetails.geoInfo.as ? ` (${monitor.hostDetails.geoInfo.as})` : ''}
                </strong>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.25rem', marginBottom: '1.25rem' }}>
        <div className="metric-detail-card">
          <div className="metric-icon-wrapper" style={{ color: 'var(--status-up)', backgroundColor: 'rgba(16, 185, 129, 0.1)' }}>
            <ShieldCheck size={20} />
          </div>
          <div>
            <div className="stat-title" style={{ marginBottom: '0.15rem' }}>Uptime</div>
            <div className="stat-value" style={{ fontSize: '1.4rem', color: 'var(--status-up)' }}>{uptimePct}%</div>
          </div>
        </div>
        <div className="metric-detail-card">
          <div className="metric-icon-wrapper">
            <Activity size={20} />
          </div>
          <div>
            <div className="stat-title" style={{ marginBottom: '0.15rem' }}>Avg Latency</div>
            <div className="stat-value" style={{ fontSize: '1.4rem' }}>{avgLatency} ms</div>
          </div>
        </div>
        <div className="metric-detail-card">
          <div className="metric-icon-wrapper" style={{ color: 'var(--accent-primary)', backgroundColor: 'rgba(31, 111, 235, 0.1)' }}>
            <TrendingDown size={20} />
          </div>
          <div>
            <div className="stat-title" style={{ marginBottom: '0.15rem' }}>Min Latency</div>
            <div className="stat-value" style={{ fontSize: '1.4rem' }}>{minLatency} ms</div>
          </div>
        </div>
        <div className="metric-detail-card">
          <div className="metric-icon-wrapper" style={{ color: 'var(--status-unknown)', backgroundColor: 'rgba(245, 158, 11, 0.1)' }}>
            <TrendingUp size={20} />
          </div>
          <div>
            <div className="stat-title" style={{ marginBottom: '0.15rem' }}>Max Latency</div>
            <div className="stat-value" style={{ fontSize: '1.4rem' }}>{maxLatency} ms</div>
          </div>
        </div>
      </div>


      {/* Heartbeat Bar Card */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <h3 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Activity size={16} style={{ color: 'var(--status-up)' }} />
          <span>Heartbeat (Last 50 checks)</span>
        </h3>
        
        {history.length === 0 ? (
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>No data available</div>
        ) : (
          <div>
            <div className="sparkline-container" style={{ height: '25px', gap: '3px' }}>
              {(() => {
                const paddedHistory = Array(50).fill({ status: 'inactive' });
                const recentHistory = history.slice(-50);
                recentHistory.forEach((h, index) => {
                  paddedHistory[50 - recentHistory.length + index] = h;
                });

                return paddedHistory.map((h, i) => {
                  if (h.status === 'inactive') {
                    return <div key={i} className="sparkline-bar" style={{ opacity: 0.1 }} />;
                  }
                  const t = new Date(h.timestamp).toLocaleTimeString();
                  const tooltip = `[${t}] ${h.status.toUpperCase()} (${h.latency}ms) ${h.message ? '- ' + h.message : ''}`;
                  return (
                    <div 
                      key={i} 
                      className={`sparkline-bar ${h.status === 'up' ? 'up' : (h.status === 'down' ? 'down' : (h.status === 'maintenance' ? 'maintenance' : (h.status === 'paused' ? 'paused' : 'unknown')))}`} 
                      data-tooltip={tooltip}
                      style={{ height: '100%' }}
                    />
                  );
                });
              })()}
            </div>
            
            {monitor.active && (
              <div className="loading-bar-wrapper" style={{ height: '2px', marginTop: '0.5rem' }}>
                <div className="loading-bar-fill" style={{ animationDuration: `${monitor.interval}s` }} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Latency History Line chart */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <h3 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Activity size={16} style={{ color: 'var(--accent-primary)' }} />
          <span>Ping Latency Chart</span>
        </h3>
        <div style={{ padding: '0.5rem 0' }}>
          {renderChart()}
        </div>
      </div>

      {/* Incidents & Retrospectives Section */}
      {incidents.length > 0 && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={16} style={{ color: 'var(--status-unknown)' }} />
            <span>Incidents & Resolution Retrospectives</span>
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {incidents.slice(0, 10).map(inc => (
              <div key={inc.id} style={{ padding: '0.75rem', border: '1px solid var(--border-color)', borderRadius: '6px', backgroundColor: 'var(--bg-app)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  <div>
                    <span className={`light-dot ${inc.type}`} style={{ width: '6px', height: '6px', marginRight: '0.35rem' }} />
                    <span style={{ textTransform: 'uppercase', fontWeight: 600, color: inc.type === 'down' ? 'var(--status-down)' : 'var(--status-up)' }}>{inc.type}</span>
                    <span style={{ margin: '0 0.5rem' }}>•</span>
                    <span>{new Date(inc.timestamp).toLocaleString()}</span>
                  </div>
                  <div style={{ fontStyle: 'italic', wordBreak: 'break-word', maxWidth: '60%' }}>{inc.message}</div>
                </div>

                {editingIncidentId === inc.id ? (
                  <div style={{ marginTop: '0.5rem' }}>
                    <textarea
                      value={incidentCommentText}
                      onChange={(e) => setIncidentCommentText(e.target.value)}
                      placeholder="Add root cause description or resolution comments..."
                      className="form-input"
                      rows="2"
                    />
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <button 
                        className="btn" 
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                        onClick={() => handleSaveComment(inc.id)}
                      >
                        Save Notes
                      </button>
                      <button 
                        className="btn btn-secondary" 
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                        onClick={() => {
                          setEditingIncidentId(null);
                          setIncidentCommentText('');
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: '0.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
                    <div style={{ fontSize: '0.85rem' }}>
                      {inc.comments ? (
                        <div>
                          <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Retro Notes:</span>{' '}
                          <span style={{ color: 'var(--text-primary)' }}>{inc.comments}</span>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No retrospective notes added.</span>
                      )}
                    </div>
                    {hasWriteAccess() && (
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '0.2rem 0.4rem', fontSize: '0.7rem' }}
                        onClick={() => {
                          setEditingIncidentId(inc.id);
                          setIncidentCommentText(inc.comments || '');
                        }}
                      >
                        {inc.comments ? 'Edit Notes' : 'Add Notes'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* State Distribution & Telemetry Card */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
            <Activity size={16} style={{ color: 'var(--status-maintenance)' }} />
            <span>State Distribution & Telemetry</span>
          </h3>

          <div style={{ display: 'flex', gap: '0.35rem' }}>
            {[
              { label: '1h', value: '1h' },
              { label: '6h', value: '6h' },
              { label: '24h', value: '24h' },
              { label: '7d', value: '7d' },
              { label: 'All', value: 'all' }
            ].map(opt => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDistributionRange(opt.value)}
                className={`btn ${distributionRange === opt.value ? '' : 'btn-secondary'}`}
                style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', borderRadius: '4px' }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {history.length === 0 ? (
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>No data available</div>
        ) : (
          <div>
            {/* Horizontal Distribution segment bar */}
            <div style={{ display: 'flex', height: '24px', borderRadius: '6px', overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.05)', marginBottom: '1.25rem' }}>
              {upRangeChecks > 0 && (
                <div 
                  style={{ width: `${upPct}%`, backgroundColor: 'var(--status-up)', transition: 'width 0.3s ease' }} 
                  title={`Online: ${upPct}% (${upRangeChecks} checks)`}
                />
              )}
              {downRangeChecks > 0 && (
                <div 
                  style={{ width: `${downPct}%`, backgroundColor: 'var(--status-down)', transition: 'width 0.3s ease' }} 
                  title={`Offline: ${downPct}% (${downRangeChecks} checks)`}
                />
              )}
              {maintenanceRangeChecks > 0 && (
                <div 
                  style={{ width: `${maintPct}%`, backgroundColor: 'var(--status-maintenance)', transition: 'width 0.3s ease' }} 
                  title={`Maintenance: ${maintPct}% (${maintenanceRangeChecks} checks)`}
                />
              )}
              {pausedRangeChecks > 0 && (
                <div 
                  style={{ width: `${pausedPct}%`, backgroundColor: 'var(--status-paused)', transition: 'width 0.3s ease' }} 
                  title={`Off/Suspended: ${pausedPct}% (${pausedRangeChecks} checks)`}
                />
              )}
              {totalRangeChecks === 0 && (
                <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  No telemetry records in this period
                </div>
              )}
            </div>

            {/* Distribution details stats cards */}
            <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <div className="stat-item" style={{ padding: '0.75rem 0.5rem', boxShadow: 'none', backgroundColor: 'rgba(0,0,0,0.1)' }}>
                <div className="stat-title" style={{ fontSize: '0.65rem' }}>Online</div>
                <div className="stat-value" style={{ fontSize: '1.15rem', color: 'var(--status-up)' }}>{upPct}%</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{upRangeChecks} checks</div>
              </div>
              <div className="stat-item" style={{ padding: '0.75rem 0.5rem', boxShadow: 'none', backgroundColor: 'rgba(0,0,0,0.1)' }}>
                <div className="stat-title" style={{ fontSize: '0.65rem' }}>Offline</div>
                <div className="stat-value" style={{ fontSize: '1.15rem', color: 'var(--status-down)' }}>{downPct}%</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{downRangeChecks} checks</div>
              </div>
              <div className="stat-item" style={{ padding: '0.75rem 0.5rem', boxShadow: 'none', backgroundColor: 'rgba(0,0,0,0.1)' }}>
                <div className="stat-title" style={{ fontSize: '0.65rem' }}>Maintenance</div>
                <div className="stat-value" style={{ fontSize: '1.15rem', color: 'var(--status-maintenance)' }}>{maintPct}%</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{maintenanceRangeChecks} checks</div>
              </div>
              <div className="stat-item" style={{ padding: '0.75rem 0.5rem', boxShadow: 'none', backgroundColor: 'rgba(0,0,0,0.1)' }}>
                <div className="stat-title" style={{ fontSize: '0.65rem' }}>Suspended / Off</div>
                <div className="stat-value" style={{ fontSize: '1.15rem', color: 'var(--status-paused)' }}>{pausedPct}%</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{pausedRangeChecks} checks</div>
              </div>
            </div>

            {/* Timeline block matrix */}
            <div style={{ marginTop: '0.5rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Telemetry Check Timeline ({totalRangeChecks} samples)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', maxHeight: '100px', overflowY: 'auto', padding: '0.4rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                {rangeFilteredHistory.map((h, i) => {
                  const t = new Date(h.timestamp).toLocaleString();
                  const tooltip = `[${t}] ${h.status.toUpperCase()} (${h.latency}ms) ${h.message ? '- ' + h.message : ''}`;
                  return (
                    <div 
                      key={i} 
                      className={`sparkline-bar ${h.status === 'up' ? 'up' : (h.status === 'down' ? 'down' : (h.status === 'maintenance' ? 'maintenance' : (h.status === 'paused' ? 'paused' : 'unknown')))}`} 
                      data-tooltip={tooltip}
                      style={{ width: '9px', height: '9px', flex: 'none', borderRadius: '2px', cursor: 'pointer' }}
                    />
                  );
                })}
                {totalRangeChecks === 0 && (
                  <div style={{ width: '100%', padding: '1rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    No checks logged in this period
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Log Feed */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
            <Clock size={16} style={{ color: 'var(--status-unknown)' }} />
            <span>Historical Log Feed</span>
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}>
            <span style={{ color: 'var(--text-secondary)' }}>Show:</span>
            <select 
              value={logsLimit} 
              onChange={(e) => setLogsLimit(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))}
              className="form-input"
              style={{ padding: '0.2rem 0.5rem', width: '70px', fontSize: '0.8rem', height: 'auto' }}
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value="all">All</option>
            </select>
          </div>
        </div>

        {history.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            No checks recorded yet.
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="clean-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Status</th>
                  <th>Latency</th>
                  <th>Response / Details</th>
                </tr>
              </thead>
              <tbody>
                {history.slice().reverse().slice(0, logsLimit === 'all' ? undefined : logsLimit).map((log, index) => {
                  const dateStr = new Date(log.timestamp).toLocaleString();
                  return (
                    <tr key={index}>
                      <td style={{ color: 'var(--text-secondary)' }}>{dateStr}</td>
                      <td>
                        <span className={`badge ${log.status === 'up' ? 'up' : (log.status === 'down' ? 'down' : (log.status === 'maintenance' ? 'maintenance' : 'paused'))}`}>
                          {log.status === 'up' ? 'Online' : (log.status === 'down' ? 'Offline' : (log.status === 'maintenance' ? 'Maintenance' : 'Off'))}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'monospace' }}>
                        {log.status === 'up' || log.status === 'maintenance' ? `${log.latency} ms` : '—'}
                      </td>
                      <td style={{ color: log.status === 'down' ? '#ff7b72' : 'inherit' }}>
                        {log.message || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

    </div>
  );
}

export default MonitorDetail;
