const path = require('path');
module.exports = {
  apps: [{
    name: 'pos-backend',
    script: path.join(__dirname, 'dist', 'index.js'),
    env: {
      NODE_ENV: 'development',
    },
    env_production: {
      NODE_ENV: 'production',
    },
  }],
};
