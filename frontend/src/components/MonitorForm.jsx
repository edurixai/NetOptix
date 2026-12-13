import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Save, Loader, Copy, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function MonitorForm({ plugins, onSuccess }) {
  const { hasWriteAccess, authFetch } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = !!id;

  useEffect(() => {
    if (!hasWriteAccess()) {
      navigate('/');
    }
  }, [hasWriteAccess, navigate]);

  if (!hasWriteAccess()) {
    return null;
  }

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  
  const [name, setName] = useState('');
  const [type, setType] = useState('http');
  const [interval, setInterval] = useState(60);
  const [showOnStatusPage, setShowOnStatusPage] = useState(true);

  // Draft ID for copyable push URL on creation
  const [draftPushId] = useState(Math.random().toString(36).substring(2, 9));
  
  const [config, setConfig] = useState({
    url: '',
    method: 'GET',
    expectedStatus: 200,
    host: '',
    port: '',
    timeout: 5000,
    brokerUrl: '',
    username: '',
    password: '',
    unitId: 1,
    readRegister: '',
    headers: '',
    body: '',
    keyword: '',
    regex: '',
    modbusMin: '',
    modbusMax: '',
    pushToken: '',
    maxRetries: 0
  });

  useEffect(() => {
    if (isEdit) {
      const fetchMonitor = async () => {
        setFetching(true);
        try {
          const res = await authFetch(`/api/monitors/${id}`);
          if (res.ok) {
            const data = await res.json();
            setName(data.name);
            setType(data.type);
            setInterval(data.interval);
            setShowOnStatusPage(data.showOnStatusPage !== false);
            
            const headersStr = data.config && data.config.headers 
              ? (typeof data.config.headers === 'object' ? JSON.stringify(data.config.headers, null, 2) : data.config.headers)
              : '';

            setConfig(prev => ({
              ...prev,
              ...data.config,
              headers: headersStr,
              modbusMin: data.config?.modbusMin !== undefined ? String(data.config.modbusMin) : '',
              modbusMax: data.config?.modbusMax !== undefined ? String(data.config.modbusMax) : '',
              maxRetries: data.config?.maxRetries !== undefined ? parseInt(data.config.maxRetries, 10) : 0,
              pushToken: data.config?.pushToken || ''
            }));
          } else {
            navigate('/');
          }
        } catch (err) {
          console.error(err);
          navigate('/');
        } finally {
          setFetching(false);
        }
      };
      fetchMonitor();
    }
  }, [id, isEdit, navigate]);

  const activePlugin = plugins.find(p => p.type === type);

  const handleConfigChange = (key, val) => {
    setConfig(prev => ({
      ...prev,
      [key]: val
    }));
  };

  const getPushUrl = () => {
    const monitorId = isEdit ? id : draftPushId;
    let url = `${window.location.protocol}//${window.location.host}/api/push/${monitorId}`;
    if (config.pushToken) {
      url += `?token=${encodeURIComponent(config.pushToken)}`;
    }
    return url;
  };

  const handleCopyPushUrl = () => {
    navigator.clipboard.writeText(getPushUrl());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    let filteredConfig = {};
    if (type === 'http' || type === 'https') {
      let parsedHeaders = undefined;
      if (config.headers && config.headers.trim()) {
        try {
          parsedHeaders = JSON.parse(config.headers);
        } catch (err) {
          setErrorMsg('Custom HTTP Headers must be in a valid JSON object format.');
          setLoading(false);
          return;
        }
      }
      filteredConfig = {
        url: config.url,
        method: config.method,
        expectedStatus: parseInt(config.expectedStatus, 10) || 200,
        headers: parsedHeaders,
        body: config.body || undefined,
        keyword: config.keyword || undefined,
        regex: config.regex || undefined,
        timeout: parseInt(config.timeout, 10) || 5000,
        maxRetries: parseInt(config.maxRetries, 10) || 0
      };
    } else if (type === 'ping') {
      filteredConfig = {
        host: config.host,
        timeout: parseInt(config.timeout, 10) || 2000,
        maxRetries: parseInt(config.maxRetries, 10) || 0
      };
    } else if (type === 'tcp') {
      filteredConfig = {
        host: config.host,
        port: parseInt(config.port, 10),
        timeout: parseInt(config.timeout, 10) || 5000,
        maxRetries: parseInt(config.maxRetries, 10) || 0
      };
    } else if (type === 'mqtt') {
      filteredConfig = {
        brokerUrl: config.brokerUrl,
        username: config.username || undefined,
        password: config.password || undefined,
        timeout: parseInt(config.timeout, 10) || 5000,
        maxRetries: parseInt(config.maxRetries, 10) || 0
      };
    } else if (type === 'modbus') {
      filteredConfig = {
        host: config.host,
        port: parseInt(config.port, 10) || 502,
        unitId: parseInt(config.unitId, 10) || 1,
        readRegister: config.readRegister !== '' ? parseInt(config.readRegister, 10) : undefined,
        modbusMin: config.modbusMin !== '' ? parseFloat(config.modbusMin) : undefined,
        modbusMax: config.modbusMax !== '' ? parseFloat(config.modbusMax) : undefined,
        timeout: parseInt(config.timeout, 10) || 3000,
        maxRetries: parseInt(config.maxRetries, 10) || 0
      };
    } else if (type === 'ethernetip') {
      filteredConfig = {
        host: config.host,
        port: parseInt(config.port, 10) || 44818,
        timeout: parseInt(config.timeout, 10) || 3000,
        maxRetries: parseInt(config.maxRetries, 10) || 0
      };
    } else if (type === 'push') {
      filteredConfig = {
        pushToken: config.pushToken || undefined
      };
    } else if (activePlugin) {
      Object.keys(activePlugin.schema).forEach(key => {
        filteredConfig[key] = config[key];
      });
      filteredConfig.maxRetries = parseInt(config.maxRetries, 10) || 0;
    }

    const payload = {
      id: isEdit ? id : (type === 'push' ? draftPushId : undefined),
      name,
      type,
      interval: parseInt(interval, 10) || 60,
      showOnStatusPage,
      config: filteredConfig
    };

    try {
      const url = isEdit ? `/api/monitors/${id}` : '/api/monitors';
      const method = isEdit ? 'PUT' : 'POST';
      
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        onSuccess();
        navigate('/');
      } else {
        const errorData = await res.json();
        setErrorMsg(errorData.error || 'Failed to save monitor.');
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Failed to communicate with backend.');
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '4rem' }}>
        <Loader className="animate-spin" size={24} style={{ color: 'var(--accent-primary)', margin: '0 auto' }} />
        <p style={{ marginTop: '1rem' }}>Loading configuration...</p>
      </div>
    );
  }

  return (
    <div className="card" style={{ maxWidth: '600px', margin: '0 auto' }}>
      
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
        <Link to="/" className="btn btn-secondary" style={{ padding: '0.4rem', borderRadius: '6px' }}>
          <ArrowLeft size={16} />
        </Link>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--text-white)', margin: 0 }}>
          {isEdit ? 'Edit Monitor Configuration' : 'Add New Monitor'}
        </h2>
      </div>

      {errorMsg && (
        <div style={{ background: 'rgba(218, 54, 51, 0.1)', border: '1px solid rgba(218, 54, 51, 0.4)', borderRadius: '6px', padding: '0.75rem 1rem', color: 'var(--status-down)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        
        <div className="form-group">
          <label className="form-label">Monitor Type</label>
          <select 
            value={type} 
            onChange={(e) => {
              setType(e.target.value);
              setConfig(prev => ({ ...prev }));
            }}
            disabled={isEdit}
            className="form-input form-select"
          >
            <option value="http">HTTP(s) Check</option>
            <option value="ping">Ping (ICMP Check)</option>
            <option value="tcp">TCP Port Check</option>
            <option value="mqtt">MQTT Broker Connection</option>
            <option value="modbus">Modbus TCP PLC Check</option>
            <option value="ethernetip">EtherNet/IP PLC Check</option>
            <option value="push">Push (Incoming API Endpoint Check)</option>
            {plugins.map(p => (
              <option key={p.type} value={p.type}>Plugin: {p.name}</option>
            ))}
          </select>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Friendly Name</label>
            <input 
              type="text" 
              required
              placeholder="e.g. Device 1"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="form-input"
            />
          </div>
          <div className="form-group">
            <label className="form-label">
              {type === 'push' ? 'Push Watchdog Timeout (Seconds)' : 'Interval (Seconds)'}
            </label>
            <input 
              type="number" 
              required
              min="10"
              value={interval}
              onChange={(e) => setInterval(e.target.value)}
              className="form-input"
            />
          </div>
        </div>

        {/* Show on status page checkbox */}
        <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0.75rem 0 1.25rem' }}>
          <input 
            type="checkbox" 
            id="showOnStatusPageCheckbox"
            checked={showOnStatusPage}
            onChange={(e) => setShowOnStatusPage(e.target.checked)}
            style={{ width: '16px', height: '16px', cursor: 'pointer' }}
          />
          <label htmlFor="showOnStatusPageCheckbox" style={{ fontSize: '0.9rem', color: 'var(--text-white)', cursor: 'pointer', userSelect: 'none' }}>
            Show this monitor on the public status page
          </label>
        </div>

        <div style={{ height: '1px', backgroundColor: 'var(--border-color)', margin: '1.25rem 0' }} />

        {/* Dynamic target forms */}
        {(type === 'http' || type === 'https') && (
          <>
            <div className="form-group">
              <label className="form-label">URL</label>
              <input 
                type="url" 
                required
                placeholder="https://mydevice/health"
                value={config.url || ''}
                onChange={(e) => handleConfigChange('url', e.target.value)}
                className="form-input"
              />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Method</label>
                <select 
                  value={config.method || 'GET'} 
                  onChange={(e) => handleConfigChange('method', e.target.value)}
                  className="form-input form-select"
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                  <option value="HEAD">HEAD</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Expected Status</label>
                <input 
                  type="number" 
                  value={config.expectedStatus || 200}
                  onChange={(e) => handleConfigChange('expectedStatus', e.target.value)}
                  className="form-input"
                />
              </div>
            </div>
            
            <div className="form-group">
              <label className="form-label">Custom HTTP Headers (JSON Object format)</label>
              <textarea 
                placeholder='{ "Authorization": "Bearer token", "X-Custom-Header": "value" }'
                value={config.headers || ''}
                onChange={(e) => handleConfigChange('headers', e.target.value)}
                className="form-input"
                rows="3"
                style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}
              />
            </div>
            {['POST', 'PUT', 'PATCH'].includes(config.method) && (
              <div className="form-group">
                <label className="form-label">Request Body Payload</label>
                <textarea 
                  placeholder='e.g. { "status": "ping" } or raw string'
                  value={config.body || ''}
                  onChange={(e) => handleConfigChange('body', e.target.value)}
                  className="form-input"
                  rows="3"
                  style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}
                />
              </div>
            )}
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Expected Keyword (Optional)</label>
                <input 
                  type="text" 
                  placeholder="Body must contain this string"
                  value={config.keyword || ''}
                  onChange={(e) => handleConfigChange('keyword', e.target.value)}
                  className="form-input"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Expected RegEx Match (Optional)</label>
                <input 
                  type="text" 
                  placeholder="e.g. ^[a-zA-Z0-9]+$"
                  value={config.regex || ''}
                  onChange={(e) => handleConfigChange('regex', e.target.value)}
                  className="form-input"
                />
              </div>
            </div>
          </>
        )}

        {type === 'ping' && (
          <div className="form-group">
            <label className="form-label">Hostname / IP Address</label>
            <input 
              type="text" 
              required
              placeholder="e.g. 192.168.1.1"
              value={config.host || ''}
              onChange={(e) => handleConfigChange('host', e.target.value)}
              className="form-input"
            />
          </div>
        )}

        {type === 'tcp' && (
          <>
            <div className="form-group">
              <label className="form-label">Host / IP</label>
              <input 
                type="text" 
                required
                placeholder="e.g. 10.10.1.5"
                value={config.host || ''}
                onChange={(e) => handleConfigChange('host', e.target.value)}
                className="form-input"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Port</label>
              <input 
                type="number" 
                required
                placeholder="80"
                value={config.port || ''}
                onChange={(e) => handleConfigChange('port', e.target.value)}
                className="form-input"
              />
            </div>
          </>
        )}

        {type === 'mqtt' && (
          <>
            <div className="form-group">
              <label className="form-label">Broker URL</label>
              <input 
                type="text" 
                required
                placeholder="mqtt://broker.hivemq.com"
                value={config.brokerUrl || ''}
                onChange={(e) => handleConfigChange('brokerUrl', e.target.value)}
                className="form-input"
              />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Username</label>
                <input 
                  type="text" 
                  placeholder="Username"
                  value={config.username || ''}
                  onChange={(e) => handleConfigChange('username', e.target.value)}
                  className="form-input"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Password</label>
                <input 
                  type="password" 
                  placeholder="••••••••"
                  value={config.password || ''}
                  onChange={(e) => handleConfigChange('password', e.target.value)}
                  className="form-input"
                />
              </div>
            </div>
          </>
        )}

        {type === 'modbus' && (
          <>
            <div className="form-group">
              <label className="form-label">Modbus TCP PLC Host</label>
              <input 
                type="text" 
                required
                placeholder="e.g. 192.168.10.1"
                value={config.host || ''}
                onChange={(e) => handleConfigChange('host', e.target.value)}
                className="form-input"
              />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Port</label>
                <input 
                  type="number" 
                  placeholder="502"
                  value={config.port || 502}
                  onChange={(e) => handleConfigChange('port', e.target.value)}
                  className="form-input"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Unit ID</label>
                <input 
                  type="number" 
                  placeholder="1"
                  value={config.unitId || 1}
                  onChange={(e) => handleConfigChange('unitId', e.target.value)}
                  className="form-input"
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Read Holding Register (Optional)</label>
              <input 
                type="number" 
                placeholder="e.g. 0 (leave blank to verify port only)"
                value={config.readRegister || ''}
                onChange={(e) => handleConfigChange('readRegister', e.target.value)}
                className="form-input"
              />
            </div>
            
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Minimum Safe Value Boundary (Optional)</label>
                <input 
                  type="number" 
                  step="any"
                  placeholder="Alarm if read value < Min"
                  value={config.modbusMin !== undefined ? config.modbusMin : ''}
                  onChange={(e) => handleConfigChange('modbusMin', e.target.value)}
                  className="form-input"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Maximum Safe Value Boundary (Optional)</label>
                <input 
                  type="number" 
                  step="any"
                  placeholder="Alarm if read value > Max"
                  value={config.modbusMax !== undefined ? config.modbusMax : ''}
                  onChange={(e) => handleConfigChange('modbusMax', e.target.value)}
                  className="form-input"
                />
              </div>
            </div>
          </>
        )}

        {type === 'ethernetip' && (
          <>
            <div className="form-group">
              <label className="form-label">EtherNet/IP Device IP</label>
              <input 
                type="text" 
                required
                placeholder="e.g. 192.168.1.15"
                value={config.host || ''}
                onChange={(e) => handleConfigChange('host', e.target.value)}
                className="form-input"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Port</label>
              <input 
                type="number" 
                placeholder="44818"
                value={config.port || 44818}
                onChange={(e) => handleConfigChange('port', e.target.value)}
                className="form-input"
              />
            </div>
          </>
        )}

        {/* Push Monitor copy block */}
        {type === 'push' && (
          <div style={{ borderLeft: '3px solid var(--accent-primary)', paddingLeft: '0.75rem', marginBottom: '1.25rem' }}>
            <div className="form-group">
              <label className="form-label">Security Authorization Token (Optional)</label>
              <input 
                type="text" 
                placeholder="Secret key required to validate client pings"
                value={config.pushToken || ''}
                onChange={(e) => handleConfigChange('pushToken', e.target.value)}
                className="form-input"
              />
            </div>

            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '1rem' }}>
              <strong>Incoming Push Endpoint Setup</strong>
            </div>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
              Rather than polling, NetOptix expects you to send a GET/POST ping request to this custom API endpoint before the watchdog timer expires.
            </p>
            <div className="copy-wrapper" style={{ marginTop: '0.5rem' }}>
              <input 
                type="text" 
                readOnly
                value={getPushUrl()}
                className="copy-input"
              />
              <button 
                type="button" 
                onClick={handleCopyPushUrl}
                className="btn btn-secondary" 
                style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
              >
                {copied ? <Check size={12} style={{ color: 'var(--status-up)' }} /> : <Copy size={12} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Dynamic Plugin Fields */}
        {activePlugin && (
          <div style={{ borderLeft: '3px solid var(--accent-primary)', paddingLeft: '0.75rem', marginBottom: '1rem' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
              Custom plugin configuration:
            </div>
            {Object.entries(activePlugin.schema).map(([key, field]) => {
              const val = config[key] !== undefined ? config[key] : (field.default || '');
              return (
                <div className="form-group" key={key}>
                  <label className="form-label">{field.label || key}</label>
                  {field.type === 'select' ? (
                    <select
                      value={val}
                      onChange={(e) => handleConfigChange(key, e.target.value)}
                      className="form-input form-select"
                      required={field.required}
                    >
                      {field.options.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type || 'text'}
                      placeholder={field.placeholder || ''}
                      value={val}
                      onChange={(e) => handleConfigChange(key, e.target.value)}
                      className="form-input"
                      required={field.required}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Timeout input (hide for push type) */}
        {type !== 'push' && (
          <div className="form-group">
            <label className="form-label">Timeout (Milliseconds)</label>
            <input 
              type="number" 
              placeholder={type === 'ping' ? '2000' : '5000'}
              value={config.timeout || (type === 'ping' ? 2000 : 5000)}
              onChange={(e) => handleConfigChange('timeout', e.target.value)}
              className="form-input"
            />
          </div>
        )}

        {/* Max Retries (Only for active polling monitors) */}
        {type !== 'push' && (
          <div className="form-group">
            <label className="form-label">Max Retries (Consecutive failures before alert)</label>
            <input 
              type="number" 
              min="0"
              max="10"
              placeholder="0 (Alert immediately on failure)"
              value={config.maxRetries !== undefined ? config.maxRetries : 0}
              onChange={(e) => handleConfigChange('maxRetries', e.target.value)}
              className="form-input"
            />
          </div>
        )}

        {/* Submit */}
        <div className="form-actions" style={{ marginTop: '1.5rem' }}>
          <Link to="/" className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" disabled={loading} className="btn">
            {loading ? <Loader className="animate-spin" size={14} /> : <Save size={14} />}
            <span>Save Monitor</span>
          </button>
        </div>

      </form>
    </div>
  );
}

export default MonitorForm;
