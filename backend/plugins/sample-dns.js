const dns = require('dns').promises;

module.exports = {
  type: 'dns_check', // Unique type ID used in configuration
  name: 'Custom DNS Lookup', // Human readable name
  
  // Configuration UI schema for frontend form dynamic generation
  schema: {
    domain: { type: 'text', label: 'Domain Name', placeholder: 'google.com', required: true },
    dnsServer: { type: 'text', label: 'DNS Server (Optional)', placeholder: '8.8.8.8', required: false },
    recordType: { type: 'select', label: 'Record Type', options: ['A', 'AAAA', 'MX', 'TXT'], default: 'A', required: true }
  },

  // Monitor check implementation
  check: async (config) => {
    const domain = config.domain;
    const dnsServer = config.dnsServer;
    const recordType = config.recordType || 'A';

    if (!domain) {
      return {
        status: 'down',
        message: 'Configuration Error: Domain name is required'
      };
    }

    const start = process.hrtime();
    
    try {
      // If a custom DNS server is specified, set servers for this request
      const resolver = new dns.Resolver();
      if (dnsServer) {
        resolver.setServers([dnsServer]);
      }

      let records;
      if (recordType === 'A') {
        records = await resolver.resolve4(domain);
      } else if (recordType === 'AAAA') {
        records = await resolver.resolve6(domain);
      } else if (recordType === 'MX') {
        records = await resolver.resolveMx(domain);
      } else if (recordType === 'TXT') {
        records = await resolver.resolveTxt(domain);
      } else {
        records = await resolver.resolve(domain);
      }

      const diff = process.hrtime(start);
      const latency = Math.round((diff[0] * 1e9 + diff[1]) / 1e6);

      if (records && records.length > 0) {
        // Successfully resolved
        const sampleResult = typeof records[0] === 'string' ? records[0] : JSON.stringify(records[0]);
        return {
          status: 'up',
          latency,
          message: `DNS Resolution OK: Found ${records.length} records. Sample: ${sampleResult}`
        };
      } else {
        return {
          status: 'down',
          latency: Math.round((diff[0] * 1e9 + diff[1]) / 1e6),
          message: `DNS Resolution succeeded but returned 0 records`
        };
      }

    } catch (err) {
      const diff = process.hrtime(start);
      return {
        status: 'down',
        latency: Math.round((diff[0] * 1e9 + diff[1]) / 1e6),
        message: `DNS Resolution Failed: ${err.message}`
      };
    }
  }
};
