// Simple script to test the monitoring engine logic
const { executeCheck } = require('./monitor-engine');

async function runTests() {
  console.log('================================================');
  console.log('   NetOptix Monitor Engine - Self Test Runner    ');
  console.log('================================================');

  // Test 1: HTTP Check (Expected UP)
  console.log('\n[TEST 1] HTTP Check: httpbin.org/status/200');
  const httpMonitor = {
    id: 'test-http',
    name: 'HTTP Test',
    type: 'http',
    config: {
      url: 'https://httpbin.org/status/200',
      method: 'GET',
      expectedStatus: 200,
      timeout: 5000
    }
  };
  try {
    const res = await executeCheck(httpMonitor);
    console.log(`Result: ${res.status.toUpperCase()} | Latency: ${res.latency}ms | Msg: ${res.message}`);
    if (res.status !== 'up') console.error('FAIL: HTTP should be UP');
  } catch (err) {
    console.error('FAIL:', err.message);
  }

  // Test 2: HTTP Check (Expected DOWN - Status mismatch)
  console.log('\n[TEST 2] HTTP Check: httpbin.org/status/404 (Expecting 200)');
  const http404Monitor = {
    id: 'test-http-404',
    name: 'HTTP 404 Test',
    type: 'http',
    config: {
      url: 'https://httpbin.org/status/404',
      method: 'GET',
      expectedStatus: 200,
      timeout: 5000
    }
  };
  try {
    const res = await executeCheck(http404Monitor);
    console.log(`Result: ${res.status.toUpperCase()} | Latency: ${res.latency}ms | Msg: ${res.message}`);
    if (res.status !== 'down') console.error('FAIL: HTTP should be DOWN due to status mismatch');
  } catch (err) {
    console.error('FAIL:', err.message);
  }

  // Test 3: Ping Check (Expected UP)
  console.log('\n[TEST 3] Ping Check: 8.8.8.8');
  const pingMonitor = {
    id: 'test-ping',
    name: 'Ping Test',
    type: 'ping',
    config: {
      host: '8.8.8.8',
      timeout: 2000
    }
  };
  try {
    const res = await executeCheck(pingMonitor);
    console.log(`Result: ${res.status.toUpperCase()} | Latency: ${res.latency}ms | Msg: ${res.message}`);
  } catch (err) {
    console.error('FAIL:', err.message);
  }

  // Test 4: Custom Plugin Check (Expected UP)
  console.log('\n[TEST 4] Custom Plugin (DNS lookup): google.com');
  const pluginMonitor = {
    id: 'test-dns-plugin',
    name: 'DNS Plugin Test',
    type: 'dns_check',
    config: {
      domain: 'google.com',
      recordType: 'A'
    }
  };
  try {
    const res = await executeCheck(pluginMonitor);
    console.log(`Result: ${res.status.toUpperCase()} | Latency: ${res.latency}ms | Msg: ${res.message}`);
    if (res.status !== 'up') console.error('FAIL: DNS plugin should resolve google.com');
  } catch (err) {
    console.error('FAIL:', err.message);
  }

  console.log('\n================================================');
  console.log('   Self Test Completed                          ');
  console.log('================================================');
}

runTests();
