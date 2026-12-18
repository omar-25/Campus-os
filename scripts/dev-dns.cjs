const { setServers } = require('node:dns');
const { relative, resolve } = require('node:path');

// Opt in with NODE_OPTIONS. Scope the resolver to Auth's development process.
const authDirectory = resolve(__dirname, '../services/auth');
if (process.env.NODE_ENV === 'development' && relative(authDirectory, process.cwd()) === '') {
  setServers(['8.8.8.8', '8.8.4.4']);
}
