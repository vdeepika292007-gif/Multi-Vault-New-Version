const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

const embeddedFile = process.env.VAULT_DATA_FILE || path.join(__dirname, '..', '..', 'data', 'multivault_db.json');
const dbState = { connected: false, mode: 'uninitialized' };
let connectionAttempt;

function useEmbeddedStorage() {
  fs.mkdirSync(path.dirname(embeddedFile), { recursive: true });
  Object.assign(dbState, { connected: true, mode: 'embedded' });
}

async function initialize() {
  const uri = process.env.MONGODB_URI;
  const production = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
  if (!uri && production) throw new Error('MONGODB_URI is required in production.');
  if (!production && process.env.VAULT_DATA_FILE) {
    useEmbeddedStorage();
    return dbState;
  }

  try {
    await mongoose.connect(uri || 'mongodb://127.0.0.1:27017/multivault', {
      serverSelectionTimeoutMS: production ? 5000 : 2000
    });
    Object.assign(dbState, { connected: true, mode: 'mongodb' });
    console.log('[Database] Connected to MongoDB.');
  } catch (error) {
    if (production || uri) throw error;
    useEmbeddedStorage();
    console.info('[Database] Using local embedded storage.');
  }
  return dbState;
}

function connectDB() {
  connectionAttempt ??= initialize().catch(error => {
    connectionAttempt = undefined;
    throw error;
  });
  return connectionAttempt;
}

function getDbStatus() {
  return { ...dbState, connected: dbState.mode === 'mongodb'
    ? mongoose.connection.readyState === 1
    : dbState.connected };
}

module.exports = { connectDB, getDbStatus, dbState, embeddedFile };
