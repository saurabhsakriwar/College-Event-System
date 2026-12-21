const app = require('./app');
const config = require('./config');
const db = require('./db');
const { seed } = require('./db/seed');

// First run: put the demo data in place so the API is never empty on a fresh machine.
const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
if (userCount === 0) {
  const result = seed();
  console.log(`[seed] Demo data created: ${result.users} users, ${result.events} events, ${result.registrations} registrations.`);
}

const server = app.listen(config.port, () => {
  console.log('');
  console.log('  College Event & Registration Management System');
  console.log(`  API running at http://localhost:${config.port}`);
  console.log(`  Health check:  http://localhost:${config.port}/api/health`);
  console.log('');
  console.log('  Demo logins (password in brackets):');
  console.log('    admin@college.edu      (Admin@123)      admin');
  console.log('    organizer@college.edu  (Organizer@123)  organizer');
  console.log('    student@college.edu    (Student@123)    student');
  console.log('');
});

function shutdown(signal) {
  console.log(`\n[server] ${signal} received, shutting down.`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
