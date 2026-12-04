// Run with: npm start   then open http://localhost:3000
import os from 'node:os';
import app from './app.js';
import { config } from './config.js';
import { keyName, providerName } from './llm.js';

app.listen(config.port, config.host, () => {
  console.log(`TestDocs GPT running at http://localhost:${config.port}`);
  if (config.host === '127.0.0.1' || config.host === 'localhost') {
    console.log('Only reachable from this computer.');
  } else {
    // The addresses another computer on the same network can open
    const lan = Object.values(os.networkInterfaces()).flat()
      .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
    for (const ip of config.host === '0.0.0.0' ? lan : [config.host]) {
      console.log(`On another computer on your network, open: http://${ip}:${config.port}`);
    }
    if (!config.appPassword) console.log('WARNING: anyone on your network can use it (and your API credit). Set APP_PASSWORD to require a password.');
  }
  console.log(`Answers by ${providerName()} (${config.aiModel}).`);
  if (config.appPassword) console.log('Password protection is on (APP_PASSWORD).');
  if (!process.env[keyName()]) {
    console.log(`Note: ${keyName()} is not set in .env — search works, answers will fail.`);
  }
});
