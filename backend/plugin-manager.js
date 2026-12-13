const fs = require('fs');
const path = require('path');

const PLUGINS_DIR = path.join(__dirname, 'plugins');
const plugins = new Map(); // Keyed by monitor type (e.g. 'postgres')

// Create plugins directory if it doesn't exist
if (!fs.existsSync(PLUGINS_DIR)) {
  fs.mkdirSync(PLUGINS_DIR, { recursive: true });
}

function loadPlugins() {
  try {
    const files = fs.readdirSync(PLUGINS_DIR);
    plugins.clear();
    
    for (const file of files) {
      if (file.endsWith('.js')) {
        const filePath = path.join(PLUGINS_DIR, file);
        try {
          // Clear require cache for hot reloading
          delete require.cache[require.resolve(filePath)];
          
          const plugin = require(filePath);
          if (plugin && plugin.type && typeof plugin.check === 'function') {
            plugins.set(plugin.type.toLowerCase(), {
              type: plugin.type.toLowerCase(),
              name: plugin.name || plugin.type,
              check: plugin.check,
              schema: plugin.schema || {} // UI configuration fields
            });
            console.log(`Loaded plugin: [${plugin.type}] ${plugin.name || ''}`);
          } else {
            console.warn(`Skipping invalid plugin file: ${file}. Must export "type" and a "check" function.`);
          }
        } catch (err) {
          console.error(`Error loading plugin ${file}:`, err);
        }
      }
    }
  } catch (err) {
    console.error('Error scanning plugins directory:', err);
  }
}

// Initial load
loadPlugins();

module.exports = {
  loadPlugins,
  
  getPlugins() {
    return Array.from(plugins.values()).map(p => ({
      type: p.type,
      name: p.name,
      schema: p.schema
    }));
  },
  
  getPlugin(type) {
    return plugins.get(type.toLowerCase());
  },
  
  hasPlugin(type) {
    return plugins.has(type.toLowerCase());
  }
};
