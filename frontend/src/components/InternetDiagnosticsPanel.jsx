import React, { useState, useEffect } from 'react';
import { Globe, Activity, Wifi, ShieldAlert, Cpu, RefreshCw, Loader, Server, Check, X, Clock, Navigation } from 'lucide-react';

export default function InternetDiagnosticsPanel({ authFetch }) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const runDiagnostics = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await authFetch('/api/settings/internet-diagnostics');
      const json = await res.json();
      if (res.ok) {
        setData(json);
      } else {
        setErrorMsg(json.error || 'Failed to fetch internet diagnostics.');
      }
    } catch (err) {
      setErrorMsg(`Connection error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // Run on mount once automatically
  useEffect(() => {
    runDiagnostics();
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
      {/* Action Header Card */}
      <div className="card" style={{ position: 'relative', overflow: 'hidden' }}>
        {/* Decorative background glow */}
        <div style={{
          position: 'absolute',
          top: '-50px',
          right: '-50px',
          width: '150px',
          height: '150px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, var(--accent-primary) 0%, transparent 70%)',
          opacity: 0.15,
          pointerEvents: 'none'
        }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 600, marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--text-white)' }}>
              <Globe size={20} style={{ color: 'var(--accent-primary)' }} />
              <span>Internet Connectivity Diagnostics</span>
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0 }}>
              Verify external internet gateway reachability, public IP address, DNS name resolution performance, and target website pings.
            </p>
          </div>
          
          <button
            onClick={runDiagnostics}
            disabled={loading}
            className="btn"
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.5rem',
              padding: '0.6rem 1.2rem',
              fontSize: '0.85rem',
              minWidth: '160px',
              justifyContent: 'center'
            }}
          >
            {loading ? (
              <>
                <Loader className="animate-spin" size={15} />
                <span>Running Checks...</span>
              </>
            ) : (
              <>
                <RefreshCw size={15} />
                <span>Run Diagnostics</span>
              </>
            )}
          </button>
        </div>

        {errorMsg && (
          <div className="card" style={{ padding: '0.75rem 1rem', backgroundColor: 'rgba(244, 63, 94, 0.1)', borderColor: 'rgba(244, 63, 94, 0.25)', color: 'var(--status-down)', fontSize: '0.8rem', marginTop: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ShieldAlert size={14} />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {loading && !data && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '4rem 2rem', gap: '1.25rem' }}>
          <Activity className="animate-spin" size={36} style={{ color: 'var(--accent-primary)' }} />
          <div style={{ textAlign: 'center' }}>
            <h4 style={{ color: 'var(--text-white)', fontSize: '1rem', fontWeight: 600 }}>Executing Connectivity Suite</h4>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.35rem' }}>
              Resolving DNS, testing WAN gateway latency, and establishing handshake with public endpoints...
            </p>
          </div>
        </div>
      )}

      {data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
          
          {/* Column 1: WAN IP & Location details */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Public IP Info Card */}
            <div className="card" style={{ height: '100%' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Server size={16} style={{ color: 'var(--accent-primary)' }} />
                <span>Public Network Profile</span>
              </h4>
              
              {data.publicIpInfo && !data.publicIpInfo.error ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div style={{ padding: '0.75rem', backgroundColor: 'rgba(0,0,0,0.15)', borderRadius: '6px', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'block', textTransform: 'uppercase', tracking: '0.05em' }}>Public IP Address</span>
                    <strong style={{ fontSize: '1.4rem', color: 'var(--accent-primary-hover)', fontFamily: 'monospace', display: 'block', marginTop: '0.25rem' }}>
                      {data.publicIpInfo.query || data.publicIpInfo.ip}
                    </strong>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.8rem' }}>
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.7rem' }}>ISP / AS Provider</span>
                      <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{data.publicIpInfo.isp || data.publicIpInfo.org || 'Unknown'}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.7rem' }}>AS Number</span>
                      <span style={{ color: 'var(--text-primary)', fontFamily: 'monospace' }}>{data.publicIpInfo.as || 'N/A'}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.7rem' }}>Location / City</span>
                      <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                        {data.publicIpInfo.city ? `${data.publicIpInfo.city}, ${data.publicIpInfo.country}` : 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.7rem' }}>Timezone</span>
                      <span style={{ color: 'var(--text-primary)' }}>{data.publicIpInfo.timezone || 'N/A'}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                  <ShieldAlert size={28} style={{ color: 'var(--status-down)', opacity: 0.6, marginBottom: '0.5rem' }} />
                  <div>Could not retrieve WAN IP details.</div>
                  <div style={{ fontSize: '0.7rem', marginTop: '0.25rem' }}>Network might be completely isolated or behind a restrictive firewall.</div>
                </div>
              )}
            </div>

            {/* DNS Resolution Performance */}
            <div className="card">
              <h4 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Navigation size={16} style={{ color: 'var(--accent-primary)' }} />
                <span>DNS Name Resolution (System)</span>
              </h4>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {data.dnsChecks && data.dnsChecks.map(dns => (
                  <div key={dns.domain} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.6rem 0.75rem', backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-primary)' }}>{dns.domain}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: '0.1rem' }}>
                        IP: {dns.resolvedIp}
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div>
                        <div style={{ 
                          fontSize: '0.8rem', 
                          fontWeight: 700, 
                          color: dns.status === 'resolved' ? (dns.durationMs < 50 ? '#56d364' : dns.durationMs < 150 ? 'var(--status-unknown)' : '#ff7b72') : 'var(--status-down)'
                        }}>
                          {dns.status === 'resolved' ? `${dns.durationMs}ms` : 'FAIL'}
                        </div>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Resolution Speed</span>
                      </div>
                      
                      {dns.status === 'resolved' ? (
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#2ea043' }} />
                      ) : (
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--status-down)' }} />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Column 2: Ping & HTTP checks */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Ping Diagnostics */}
            <div className="card">
              <h4 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Wifi size={16} style={{ color: 'var(--accent-primary)' }} />
                <span>External ICMP Ping Tests</span>
              </h4>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {data.pingChecks && data.pingChecks.map(ping => (
                  <div key={ping.ip} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.6rem 0.75rem', backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-primary)' }}>{ping.name}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>IP: {ping.ip}</div>
                    </div>

                    <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div>
                        <div style={{ 
                          fontSize: '0.8rem', 
                          fontWeight: 700, 
                          color: ping.alive ? (ping.latency < 40 ? '#56d364' : ping.latency < 120 ? 'var(--status-unknown)' : '#ff7b72') : 'var(--status-down)'
                        }}>
                          {ping.alive ? `${ping.latency} ms` : 'NO REPLY'}
                        </div>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Ping Latency</span>
                      </div>
                      
                      {ping.alive ? (
                        <span className="light-dot up" style={{ width: '8px', height: '8px' }} />
                      ) : (
                        <span className="light-dot down" style={{ width: '8px', height: '8px' }} />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* HTTP Portal Access */}
            <div className="card">
              <h4 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-white)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Activity size={16} style={{ color: 'var(--accent-primary)' }} />
                <span>External Web Portal Handshake</span>
              </h4>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {data.httpChecks && data.httpChecks.map(http => (
                  <div key={http.url} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.6rem 0.75rem', backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-primary)' }}>{http.name}</div>
                      <a href={http.url} target="_blank" rel="noreferrer" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', textDecoration: 'none' }}>
                        {http.url.replace('https://', '')}
                      </a>
                    </div>

                    <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div>
                        <div style={{ 
                          fontSize: '0.8rem', 
                          fontWeight: 700, 
                          color: http.alive && http.status >= 200 && http.status < 400 ? '#56d364' : 'var(--status-down)'
                        }}>
                          {http.alive ? `HTTP ${http.status}` : 'OFFLINE'}
                        </div>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Response: {http.durationMs}ms</span>
                      </div>
                      
                      {http.alive && http.status >= 200 && http.status < 400 ? (
                        <Check size={14} style={{ color: '#56d364' }} />
                      ) : (
                        <X size={14} style={{ color: 'var(--status-down)' }} />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

          </div>

        </div>
      )}
    </div>
  );
}
