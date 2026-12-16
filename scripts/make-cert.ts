/**
 * Creates a self-signed HTTPS certificate for local testing (NFR-02: credentials over HTTPS).
 *
 *   npm run cert
 *
 * Writes certs/localhost-key.pem and certs/localhost-cert.pem. Then add to .env:
 *   HTTPS_KEY_FILE=certs/localhost-key.pem
 *   HTTPS_CERT_FILE=certs/localhost-cert.pem
 * and open https://localhost:3000. The browser warns once because the certificate
 * is self-signed; choose "Advanced" → "Proceed". A real deployment uses a certificate
 * from a trusted authority (e.g. Let's Encrypt) instead.
 */
import fs from 'node:fs';
import path from 'node:path';
import selfsigned from 'selfsigned';

const outDir = path.resolve('certs');
fs.mkdirSync(outDir, {recursive: true});

const pems = await selfsigned.generate([{name: 'commonName', value: 'localhost'}], {
  keySize: 2048,
  algorithm: 'sha256',
  extensions: [
    {
      name: 'subjectAltName',
      altNames: [
        {type: 2, value: 'localhost'},
        {type: 7, ip: '127.0.0.1'},
      ],
    },
  ],
});

fs.writeFileSync(path.join(outDir, 'localhost-key.pem'), pems.private);
fs.writeFileSync(path.join(outDir, 'localhost-cert.pem'), pems.cert);

console.log('Created certs/localhost-key.pem and certs/localhost-cert.pem');
console.log('Add these two lines to your .env, then restart with npm run dev:');
console.log('  HTTPS_KEY_FILE=certs/localhost-key.pem');
console.log('  HTTPS_CERT_FILE=certs/localhost-cert.pem');
