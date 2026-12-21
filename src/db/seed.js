const bcrypt = require('bcryptjs');
const db = require('./index');
const Event = require('../models/event.model');
const Registration = require('../models/registration.model');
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

function seed({ force = false } = {}) {
  const existingUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (existingUsers > 0 && !force) {
    return { seeded: false, reason: 'The database already has data. Use "npm run seed -- --force" to reset it.' };
  }

  const run = db.transaction(() => {
    if (force) {
      db.exec('DELETE FROM registrations; DELETE FROM events; DELETE FROM users;');
    }

    const userIds = new Map();
    for (const user of DEMO_USERS) {
      const info = db
        .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
        .run(user.name, user.email, bcrypt.hashSync(user.password, SALT_ROUNDS), user.role);
      userIds.set(user.email, Number(info.lastInsertRowid));
    }

    const organizerId = userIds.get('organizer@college.edu');
    const eventIds = new Map();
    for (const event of DEMO_EVENTS) {
      const created = Event.create({
        organizer_id: organizerId,
        title: event.title,
        description: event.description,
        category: event.category,
        venue: event.venue,
        starts_at: event.starts_at,
        registration_deadline: event.registration_deadline,
        capacity: event.capacity,
      });
      if (event.status === 'cancelled') Event.cancel(created.id);
      eventIds.set(event.title, created.id);
    }

    let registrationCount = 0;
    for (const group of DEMO_REGISTRATIONS) {
      const eventId = eventIds.get(group.event);
      for (const email of group.students) {
        Registration.create(eventId, userIds.get(email));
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

  return run();
}

module.exports = { seed, DEMO_USERS, DEMO_EVENTS };

// `npm run seed` / `npm run seed -- --force`
if (require.main === module) {
  const force = process.argv.includes('--force');
  const result = seed({ force });
  if (!result.seeded) {
    console.log(`[seed] Skipped: ${result.reason}`);
  } else {
    console.log(`[seed] Done: ${result.users} users, ${result.events} events, ${result.registrations} registrations.`);
    console.log('[seed] Demo logins:');
    for (const user of DEMO_USERS) {
      console.log(`  ${user.email.padEnd(24)} ${user.password.padEnd(16)} ${user.role}`);
    }
  }
}
