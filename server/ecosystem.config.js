// PM2 ecosystem file for the QuickBill POS production backend.
//
// Usage (from the server directory):
//   pm2 start ecosystem.config.js --env production
//   pm2 save
//
// The backend loads its own configuration from server/.env (fixed path), so it
// works no matter which directory PM2 starts the process from. Only NODE_ENV is
// set here; secrets live in server/.env and are never committed.
const path = require('path');

module.exports = {
  apps: [
    {
      name: 'pos-backend',
      cwd: __dirname,
      script: 'dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      min_uptime: '5s',
      max_memory_restart: '512M',
      kill_timeout: 5000,
      env: {
        NODE_ENV: 'development',
      },
      env_production: {
        NODE_ENV: 'production',
      },
    },
  ],
};
