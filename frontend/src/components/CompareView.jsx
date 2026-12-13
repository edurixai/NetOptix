import React, { useState, useEffect } from 'react';
import { Activity, Clock, ShieldCheck, TrendingDown, TrendingUp, HelpCircle, ArrowLeft, Check, Plus, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

const COLORS = [
  'var(--accent-primary)', // Default Accent Blue
  '#ec4899', // Pink
  '#10b981', // Emerald Green
  '#f59e0b', // Amber Yellow
  '#8b5cf6', // Violet Purple
  '#3b82f6', // Bright Blue
  '#ef4444', // Red
  '#06b6d4'  // Cyan
];

export default function CompareView({ monitors }) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [distributionRange, setDistributionRange] = useState('24h');
  const [hoveredPoint, setHoveredPoint] = useState(null);

  // Auto-select first two monitors if available
  useEffect(() => {
    if (selectedIds.length === 0 && monitors.length >= 2) {
      setSelectedIds([monitors[0].id, monitors[1].id]);
    }
  }, [monitors]);

  const handleToggleMonitor = (id) => {
    setSelectedIds(prev => 
      prev.includes(id) 
        ? prev.filter(item => item !== id) 
        : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    setSelectedIds(monitors.map(m => m.id));
  };

  const handleClearAll = () => {
    setSelectedIds([]);
  };

  const getFilteredHistory = (history, range) => {
    if (range === 'all') return history || [];
    const now = Date.now();
    let durationMs = 24 * 60 * 60 * 1000;
    if (range === '1h') durationMs = 60 * 60 * 1000;
    else if (range === '6h') durationMs = 6 * 60 * 60 * 1000;
    else if (range === '7d') durationMs = 7 * 24 * 60 * 60 * 1000;
    
    const cutoffTime = now - durationMs;
    return (history || []).filter(h => new Date(h.timestamp).getTime() >= cutoffTime);
  };

  // Filter monitors currently selected
  const activeMonitors = monitors.filter(m => selectedIds.includes(m.id));

  // Compute stats for selected monitors
  const monitorStats = activeMonitors.map((m, monitorIdx) => {
    const rawHistory = m.history || [];
    const history = getFilteredHistory(rawHistory, distributionRange);
    const activeLogs = history.filter(h => h.status === 'up');
    const latencies = activeLogs.map(h => h.latency);
    
    const avgLatency = latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
    const maxLatency = latencies.length > 0 ? Math.max(...latencies) : 0;
    const minLatency = latencies.length > 0 ? Math.min(...latencies) : 0;
    
    const upsCount = history.filter(h => h.status === 'up').length;
    const totalChecks = history.filter(h => h.status !== 'paused' && h.status !== 'maintenance').length;
    const uptimePct = totalChecks > 0 ? parseFloat(((upsCount / totalChecks) * 100).toFixed(2)) : 100.00;

    return {
      monitor: m,
      color: COLORS[monitorIdx % COLORS.length],
      history,
      avgLatency,
      maxLatency,
      minLatency,
      uptimePct,
      currentStatus: !m.active ? 'paused' : m.status || 'unknown'
    };
  });

  const getProtocolLabel = (type) => {
    switch(type) {
      case 'http': return 'HTTP/HTTPS';
      case 'ping': return 'Ping (IP)';
      case 'tcp': return 'TCP Port';
      case 'mqtt': return 'MQTT Broker';
      case 'modbus': return 'Modbus TCP';
      case 'ethernetip': return 'EtherNet/IP';
      case 'push': return 'Push API';
      default: return type.toUpperCase();
    }
  };

  // Render comparative latency SVG chart
  const renderCompareChart = () => {
    // Collect all histories
    const datasets = monitorStats.filter(s => s.history.length > 0);
    if (datasets.length === 0) {
      return (
        <div style={{ height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
          No check telemetry data available for the selected range.
        </div>
      );
    }

    const width = 800;
    const height = 260;
    const paddingLeft = 50;
    const paddingRight = 20;
    const paddingTop = 20;
    const paddingBottom = 30;

    const chartWidth = width - paddingLeft - paddingRight;
    const chartHeight = height - paddingTop - paddingBottom;

    // Find absolute max latency to scale Y-axis
    const allMaxLatencies = datasets.map(d => d.maxLatency);
    const maxVal = Math.max(Math.max(...allMaxLatencies) * 1.15, 30);

    return (
      <div style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', overflow: 'visible' }}>
          {/* Y Axis Gridlines */}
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
                  opacity={0.7}
                />
                <text 
                  x={paddingLeft - 10} 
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

          {/* Draw lines for each monitor */}
          {datasets.map((dataset, dIdx) => {
            const history = dataset.history;
            const points = history.map((h, i) => {
              const x = paddingLeft + (i / (history.length - 1 || 1)) * chartWidth;
              const val = h.status === 'up' ? h.latency : 0;
              const y = paddingTop + chartHeight - (val / maxVal) * chartHeight;
              return { x, y, ...h };
            });

            if (points.length < 2) return null;

            const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

            return (
              <g key={dataset.monitor.id}>
                {/* Latency line */}
                <path 
                  d={linePath} 
                  fill="none" 
                  stroke={dataset.color} 
                  strokeWidth="2" 
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ transition: 'all 0.3s ease' }}
                />

                {/* Circles on data points */}
                {points.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.x}
                    cy={p.y}
                    r={hoveredPoint && hoveredPoint.timestamp === p.timestamp && hoveredPoint.monitorId === dataset.monitor.id ? 5 : 2}
                    fill={dataset.color}
                    stroke="var(--bg-app)"
                    strokeWidth="0.5"
                    onMouseEnter={() => setHoveredPoint({ ...p, monitorName: dataset.monitor.name, monitorId: dataset.monitor.id, color: dataset.color })}
                    onMouseLeave={() => setHoveredPoint(null)}
                    style={{ cursor: 'pointer', transition: 'r 0.15s ease' }}
                  />
                ))}
              </g>
            );
          })}
        </svg>

        {/* Legend */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', justifyContent: 'center', marginTop: '1rem' }}>
          {datasets.map(dataset => (
            <div key={dataset.monitor.id} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}>
              <span style={{ width: '12px', height: '4px', borderRadius: '2px', backgroundColor: dataset.color, display: 'inline-block' }} />
              <strong style={{ color: 'var(--text-white)' }}>{dataset.monitor.name}</strong>
              <span style={{ color: 'var(--text-secondary)' }}>({dataset.avgLatency}ms avg)</span>
            </div>
          ))}
        </div>

        {/* Tooltip Overlay */}
        {hoveredPoint && (
          <div 
            className="chart-tooltip-overlay"
            style={{
              left: `${(hoveredPoint.x / width) * 100}%`,
              top: `${(hoveredPoint.y / height) * 100 - 30}%`,
              transform: hoveredPoint.x > width * 0.7 ? 'translateX(-110%)' : 'translateX(10%)',
              borderLeftColor: hoveredPoint.color
            }}
          >
            <div style={{ fontWeight: 600, borderBottom: '1px solid var(--border-color)', marginBottom: '0.25rem', pb: '0.25rem', fontSize: '0.75rem', color: hoveredPoint.color }}>
              {hoveredPoint.monitorName}
            </div>
            <div className="chart-tooltip-row">
              <span style={{ color: 'var(--text-secondary)' }}>Time:</span>
              <strong style={{ color: 'var(--text-white)' }}>{new Date(hoveredPoint.timestamp).toLocaleTimeString()}</strong>
            </div>
            <div className="chart-tooltip-row">
              <span style={{ color: 'var(--text-secondary)' }}>Status:</span>
              <strong style={{ color: hoveredPoint.status === 'up' ? 'var(--status-up)' : 'var(--status-down)' }}>
                {hoveredPoint.status.toUpperCase()}
              </strong>
            </div>
            <div className="chart-tooltip-row">
              <span style={{ color: 'var(--text-secondary)' }}>Latency:</span>
              <strong style={{ color: 'var(--text-white)' }}>{hoveredPoint.status === 'up' ? `${hoveredPoint.latency}ms` : '—'}</strong>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="compare-view" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      
      {/* Header View */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Link to="/" style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>
              <ArrowLeft size={16} />
            </Link>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 600, color: 'var(--text-white)' }}>Monitor Comparison</h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Select multiple monitors to compare metrics, reliability heartbeats, and check latencies side-by-side.
          </p>
        </div>

        {/* Range selectors */}
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          {[
            { label: '1h', value: '1h' },
            { label: '6h', value: '6h' },
            { label: '24h', value: '24h' },
            { label: '7d', value: '7d' },
            { label: 'All Time', value: 'all' }
          ].map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setDistributionRange(opt.value)}
              className={`btn ${distributionRange === opt.value ? '' : 'btn-secondary'}`}
              style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', borderRadius: '4px' }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Monitor Selector Card */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-white)', margin: 0 }}>
            Select Monitors to Compare ({selectedIds.length} selected)
          </h3>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button onClick={handleSelectAll} className="btn btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}>
              Select All
            </button>
            <button onClick={handleClearAll} className="btn btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}>
              Clear Selection
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.75rem', maxHeight: '160px', overflowY: 'auto', padding: '0.25rem' }}>
          {monitors.map(m => {
            const isChecked = selectedIds.includes(m.id);
            return (
              <label 
                key={m.id} 
                className="checkbox-card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.5rem 0.75rem',
                  border: isChecked ? '1px solid var(--accent-primary)' : '1px solid var(--border-color)',
                  borderRadius: '6px',
                  backgroundColor: isChecked ? 'rgba(31, 111, 235, 0.05)' : 'rgba(0,0,0,0.1)',
                  cursor: 'pointer',
                  fontSize: '0.8rem',
                  color: 'var(--text-primary)',
                  userSelect: 'none',
                  transition: 'all 0.2s ease'
                }}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => handleToggleMonitor(m.id)}
                  style={{ cursor: 'pointer' }}
                />
                <span className={`light-dot ${!m.active ? 'paused' : m.status || 'unknown'}`} style={{ width: '7px', height: '7px', flexShrink: 0 }} />
                <span style={{ 
                  fontWeight: isChecked ? 600 : 400,
                  color: isChecked ? 'var(--text-white)' : 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }} title={m.name}>
                  {m.name}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {activeMonitors.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '4rem 2rem', color: 'var(--text-secondary)' }}>
          <Activity size={32} style={{ color: 'var(--accent-primary)', opacity: 0.5, margin: '0 auto 1rem' }} />
          <h4>No Monitors Selected</h4>
          <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Check two or more monitors from the selector panel above to display side-by-side performance metrics.
          </p>
        </div>
      ) : (
        <>
          {/* Comparative Chart Panel */}
          <div className="card">
            <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Activity size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>Comparative Latency Chart ({distributionRange})</span>
            </h3>
            {renderCompareChart()}
          </div>

          {/* Grid Side-by-Side Comparison */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
            {monitorStats.map(({ monitor: m, color, avgLatency, maxLatency, minLatency, uptimePct, currentStatus, history }) => (
              <div 
                key={m.id} 
                className="card" 
                style={{ 
                  borderTop: `4px solid ${color}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  position: 'relative'
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-white)', margin: 0 }}>
                      <Link to={`/monitor/${m.id}`} style={{ color: 'inherit', textDecoration: 'none' }} className="hover-underline">
                        {m.name}
                      </Link>
                    </h3>
                    <span className={`badge ${currentStatus}`}>
                      {currentStatus.toUpperCase()}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Type: {getProtocolLabel(m.type)} • Target: {m.config?.url || m.config?.host || 'N/A'}
                  </span>
                </div>

                {/* Stacked statistics */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                      <ShieldCheck size={10} style={{ color: 'var(--status-up)' }} />
                      <span>Uptime</span>
                    </div>
                    <strong style={{ fontSize: '1.2rem', color: 'var(--status-up)', display: 'block', marginTop: '0.15rem' }}>
                      {uptimePct}%
                    </strong>
                  </div>

                  <div style={{ padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                      <Clock size={10} style={{ color: color }} />
                      <span>Avg Latency</span>
                    </div>
                    <strong style={{ fontSize: '1.2rem', color: 'var(--text-white)', display: 'block', marginTop: '0.15rem' }}>
                      {avgLatency} ms
                    </strong>
                  </div>
                </div>

                {/* Min / Max details */}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', padding: '0.25rem 0.5rem', backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: '4px', color: 'var(--text-secondary)' }}>
                  <span>Min: <strong>{minLatency}ms</strong></span>
                  <span>Max: <strong>{maxLatency}ms</strong></span>
                  <span>Checks: <strong>{history.length}</strong></span>
                </div>

                {/* Heatmap/Heartbeat bar for comparison */}
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Reliability Timeline (Last 30 checks):
                  </div>
                  <div className="sparkline-container" style={{ height: '14px', gap: '2px' }}>
                    {(() => {
                      const paddedHistory = Array(30).fill({ status: 'inactive' });
                      const recentHistory = history.slice(-30);
                      recentHistory.forEach((h, index) => {
                        paddedHistory[30 - recentHistory.length + index] = h;
                      });

                      return paddedHistory.map((h, i) => {
                        if (h.status === 'inactive') {
                          return <div key={i} className="sparkline-bar" style={{ opacity: 0.1 }} />;
                        }
                        const t = new Date(h.timestamp).toLocaleTimeString();
                        return (
                          <div 
                            key={i} 
                            className={`sparkline-bar ${h.status === 'up' ? 'up' : (h.status === 'down' ? 'down' : (h.status === 'maintenance' ? 'maintenance' : (h.status === 'paused' ? 'paused' : 'unknown')))}`} 
                            style={{ height: '100%' }}
                            title={`[${t}] ${h.status.toUpperCase()} (${h.latency}ms)`}
                          />
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
