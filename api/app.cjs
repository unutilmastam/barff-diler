// cPanel / Phusion Passenger startup fayli (docs/DEPLOY.md). Tahrirlamang — build.mjs yaratadi.
import('./server.js').catch((error) => {
  console.error(error);
  process.exit(1);
});
