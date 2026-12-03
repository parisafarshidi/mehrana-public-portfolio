// cPanel Passenger loads the startup entry as CommonJS. Import the ESM server
// asynchronously so its top-level database migrations finish before it listens.
import('./index.js').catch(error => {
  console.error('Failed to start Mehrana:', error);
  process.exit(1);
});
