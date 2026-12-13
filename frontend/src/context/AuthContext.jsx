import React, { createContext, useState, useEffect, useContext } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('netoptix-token'));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = async (currentToken) => {
    try {
      const res = await fetch('/api/auth/me', {
        headers: { 'Authorization': `Bearer ${currentToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
      } else {
        // Token invalid or expired
        logout();
      }
    } catch (err) {
      console.error('Error loading user profile:', err);
      logout();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchProfile(token);
    } else {
      setLoading(false);
    }
  }, [token]);

  const login = async (username, password) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Login failed');
    }
    
    const data = await res.json();
    localStorage.setItem('netoptix-token', data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      } catch (err) {
        console.warn('Logout API failed:', err);
      }
    }
    localStorage.removeItem('netoptix-token');
    setToken(null);
    setUser(null);
  };

  const hasScreenAccess = (screenName) => {
    if (!user || !user.role) return false;
    return user.role.screens.includes(screenName);
  };

  const hasWriteAccess = () => {
    if (!user || !user.role) return false;
    return user.role.accessLevel === 'write';
  };

  const canViewMonitor = (monitorId) => {
    if (!user || !user.role) return false;
    const monitorsPerm = user.role.monitors;
    return monitorsPerm.includes('*') || monitorsPerm.includes(monitorId);
  };

  const authFetch = async (url, options = {}) => {
    const headers = options.headers || {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const finalOptions = {
      ...options,
      headers
    };

    const res = await fetch(url, finalOptions);
    if (res.status === 401) {
      // Force logout on session expiration
      logout();
    }
    return res;
  };

  return (
    <AuthContext.Provider value={{
      token,
      user,
      loading,
      login,
      logout,
      hasScreenAccess,
      hasWriteAccess,
      canViewMonitor,
      authFetch,
      refreshProfile: () => token && fetchProfile(token)
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
