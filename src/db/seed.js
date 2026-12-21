const bcrypt = require('bcryptjs');
const db = require('./index');
const { SALT_ROUNDS } = require('../utils/password');

/**
 * Demo data for the assignment: one admin, one organizer, three students and a
 * spread of events (upcoming, full, past, cancelled) with some registrations.
 * Dates are relative to the day you run it, so the demo never looks out of date.
 */
const DEMO_USERS = [
  { name: 'Dr. Meera Rao', email: 'admin@college.edu', password: 'Admin@123', role: 'admin' },
  { name: 'Priya Sharma', email: 'organizer@college.edu', password: 'Organizer@123', role: 'organizer' },
  { name: 'Rahul Verma', email: 'student@college.edu', password: 'Student@123', role: 'student' },
  { name: 'Aisha Khan', email: 'aisha@college.edu', password: 'Student@123', role: 'student' },
  { name: 'Karan Patel', email: 'karan@college.edu', password: 'Student@123', role: 'student' },
];

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days) => new Date(Date.now() + days * DAY).toISOString();

const DEMO_EVENTS = [
  {
    title: 'AI & ML Seminar',
    description: 'Guest talk on applied machine learning by alumni working in industry, followed by a Q&A.',
    category: 'seminar',
    venue: 'Seminar Hall 1, Block A',
    starts_at: inDays(5),
    registration_deadline: inDays(3),
    capacity: 60,
  },
  {
    title: 'Robotics Workshop',
    description: 'Hands-on line-follower robot build. Only three kits available, so seats are limited.',
    category: 'workshop',
    venue: 'Robotics Lab, Block B',
    starts_at: inDays(8),
    registration_deadline: inDays(6),
    capacity: 3,
  },
  {
    title: 'TechSprint 2026 - 24 Hour Hackathon',
    description: 'Overnight hackathon with problem statements from local startups. Teams of up to four.',
    category: 'technical',
    venue: 'Innovation Lab, Block C',
    starts_at: inDays(12),
    registration_deadline: inDays(9),
    capacity: 40,
  },
  {
    title: 'Annual Cultural Fest - Rhythms',
    description: 'Two stages, 18 performances and a food street. Open to the whole college.',
    category: 'cultural',
    venue: 'Main Auditorium',
    starts_at: inDays(25),
    registration_deadline: inDays(20),
    capacity: 200,
  },
  {
    title: 'Startup Pitch Night',
    description: 'Pitch your idea to a panel of investors and alumni founders. Ten slots only.',
    category: 'seminar',
    venue: 'Incubation Centre, Block D',
    starts_at: inDays(3),
    registration_deadline: inDays(1),
    capacity: 25,
  },
  {
    title: 'Sports Meet - Track & Field',
    description: 'Annual athletics meet: 100m, 200m, relay, long jump and shot put.',
    category: 'sports',
    venue: 'College Ground',
    starts_at: inDays(-10),
    registration_deadline: inDays(-13),
    capacity: 120,
  },
  {
    title: 'Photography Walk - Campus Edition',
    description: 'Cancelled because the guest photographer is unavailable this semester.',
    category: 'cultural',
    venue: 'Meet at Library Steps',
    starts_at: inDays(15),
    registration_deadline: inDays(12),
    capacity: 20,
    status: 'cancelled',
  },
];

/** Which demo students are registered for which demo event. */
const DEMO_REGISTRATIONS = [
  { event: 'AI & ML Seminar', students: ['student@college.edu', 'aisha@college.edu'] },
  // Three students on a three-seat event: this one is FULL.
  { event: 'Robotics Workshop', students: ['student@college.edu', 'aisha@college.edu', 'karan@college.edu'] },
  { event: 'Annual Cultural Fest - Rhythms', students: ['karan@college.edu'] },
  // A past event, so "past registrations" can be demonstrated.
  { event: 'Sports Meet - Track & Field', students: ['student@college.edu'] },
  { event: 'Photography Walk - Campus Edition', students: ['aisha@college.edu'] },
];

async function seed({ force = false } = {}) {
  await db.ready;

  const existing = await db.get('SELECT COUNT(*) AS count FROM users');
  if (Number(existing.count) > 0 && !force) {
    return { seeded: false, reason: 'The database already has data. Use "npm run seed -- --force" to reset it.' };
  }

  return db.tx(async (exec) => {
    if (force) {
      await db.run('DELETE FROM registrations', [], exec);
      await db.run('DELETE FROM events', [], exec);
      await db.run('DELETE FROM users', [], exec);
    }

    const userIds = new Map();
    for (const user of DEMO_USERS) {
      const inserted = await db.get(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?) RETURNING id',
        [user.name, user.email, bcrypt.hashSync(user.password, SALT_ROUNDS), user.role],
        exec
      );
      userIds.set(user.email, inserted.id);
    }

    const organizerId = userIds.get('organizer@college.edu');
    const eventIds = new Map();
    for (const event of DEMO_EVENTS) {
      const inserted = await db.get(
        `INSERT INTO events
           (organizer_id, title, description, category, venue, starts_at, registration_deadline, capacity, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id`,
        [
          organizerId,
          event.title,
          event.description,
          event.category,
          event.venue,
          event.starts_at,
          event.registration_deadline,
          event.capacity,
          event.status || 'published',
        ],
        exec
      );
      eventIds.set(event.title, inserted.id);
    }

    let registrationCount = 0;
    for (const group of DEMO_REGISTRATIONS) {
      const eventId = eventIds.get(group.event);
      for (const email of group.students) {
        await db.run(
          "INSERT INTO registrations (event_id, student_id, status) VALUES (?, ?, 'confirmed')",
          [eventId, userIds.get(email)],
          exec
        );
        registrationCount += 1;
      }
    }

    return {
      seeded: true,
      users: DEMO_USERS.length,
      events: DEMO_EVENTS.length,
      registrations: registrationCount,
    };
  });
}

module.exports = { seed, DEMO_USERS, DEMO_EVENTS };

// `npm run seed` / `npm run seed -- --force`
if (require.main === module) {
  const force = process.argv.includes('--force');
  seed({ force })
    .then((result) => {
      if (!result.seeded) {
        console.log(`[seed] Skipped: ${result.reason}`);
        return;
      }
      console.log(`[seed] Done: ${result.users} users, ${result.events} events, ${result.registrations} registrations.`);
      console.log('[seed] Demo logins:');
      for (const user of DEMO_USERS) {
        console.log(`  ${user.email.padEnd(24)} ${user.password.padEnd(16)} ${user.role}`);
      }
    })
    .catch((error) => {
      console.error('[seed] Failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => db.close());
}
