const { randomUUID } = require('node:crypto');
const { rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

process.env.JWT_SECRET ??= randomUUID() + randomUUID();

if (!process.env.MONGODB_URI && !process.env.VAULT_DATA_FILE) {
  const testFile = join(tmpdir(), `multivault-test-${randomUUID()}.json`);
  process.env.VAULT_DATA_FILE = testFile;
  process.on('exit', () => rmSync(testFile, { force: true }));
}
