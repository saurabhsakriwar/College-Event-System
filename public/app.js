/*
 * Small front end for the Assignment 3 API.
 * Plain JavaScript, no build step, no framework: it just calls the same REST
 * endpoints the README documents and paints the result.
 */

const DEMO_ACCOUNTS = [
  { label: 'Student', email: 'student@college.edu', password: 'Student@123' },
  { label: 'Student (Aisha)', email: 'aisha@college.edu', password: 'Student@123' },
  { label: 'Student (Karan)', email: 'karan@college.edu', password: 'Student@123' },
  { label: 'Organizer', email: 'organizer@college.edu', password: 'Organizer@123' },
  { label: 'Admin', email: 'admin@college.edu', password: 'Admin@123' },
];

/* Friendly text for the API's error codes. */
const ERROR_TEXT = {
  EVENT_FULL: 'This event is full.',
  ALREADY_REGISTERED: 'You are already registered for this event.',
  REGISTRATION_CLOSED: 'Registration has closed for this event.',
  EVENT_CANCELLED: 'This event was cancelled.',
  EVENT_STARTED: 'This event has already started.',
  CANCELLATION_CLOSED: 'The event has started, so the registration can no longer be cancelled.',
  ALREADY_CANCELLED: 'That registration is already cancelled.',
  INVALID_CREDENTIALS: 'Wrong email or password.',
  UNAUTHORIZED: 'Your session expired. Please sign in again.',
  FORBIDDEN: 'Your role is not allowed to do that.',
  EMAIL_TAKEN: 'That email already has an account.',
};

const state = { token: null, user: null, openEventId: null };

const $ = (id) => document.getElementById(id);
const show = (node, visible) => node.classList.toggle('hidden', !visible);

function setMessage(node, text, kind = 'error') {
  node.textContent = text || '';
  node.className = `message ${kind}${text ? '' : ' hidden'}`;
}

function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return date.toLocaleString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit',
  });
}

async function api(path, options = {}) {
  const headers = {};
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (options.body) headers['Content-Type'] = 'application/json';

  const response = await fetch(`/api${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const code = data && data.error ? data.error.code : 'ERROR';
    const error = new Error((data && data.error && data.error.message) || 'Request failed');
    error.code = code;
    error.status = response.status;
    throw error;
  }
  return data;
}

function errorText(error) {
  return ERROR_TEXT[error.code] || error.message || 'Something went wrong.';
}

/* ---------------------------------------------------------------- session */

function saveSession() {
  sessionStorage.setItem('college-events-session', JSON.stringify({ token: state.token, user: state.user }));
}

function clearSession() {
  state.token = null;
  state.user = null;
  state.openEventId = null;
  sessionStorage.removeItem('college-events-session');
}

function renderShell() {
  const signedIn = Boolean(state.user);
  show($('login-view'), !signedIn);
  show($('session'), signedIn);

  if (!signedIn) {
    show($('student-view'), false);
    show($('organizer-view'), false);
    return;
  }

  $('who').textContent = `${state.user.name} · ${state.user.role}`;
  const isStudent = state.user.role === 'student';
  show($('student-view'), isStudent);
  show($('organizer-view'), !isStudent);
  $('organizer-title').textContent = state.user.role === 'admin' ? 'All events' : 'My events';
}

/* ------------------------------------------------------------------ login */

function renderDemoAccounts() {
  const box = $('demo-accounts');
  box.innerHTML = '';
  for (const account of DEMO_ACCOUNTS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'demo';
    button.textContent = account.label;
    button.addEventListener('click', () => {
      $('email').value = account.email;
      $('password').value = account.password;
      signIn(account.email, account.password);
    });
    box.appendChild(button);
  }
}

async function signIn(email, password) {
  setMessage($('login-error'), '');
  try {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    state.token = data.token;
    state.user = data.user;
    saveSession();
    $('password').value = '';
    renderShell();
    if (state.user.role === 'student') await loadStudent();
    else await loadOrganizer();
  } catch (error) {
    setMessage($('login-error'), errorText(error));
  }
}

function signOut() {
  clearSession();
  renderShell();
  setMessage($('login-error'), '');
  $('email').value = '';
  $('password').value = '';
}

/* ---------------------------------------------------------------- student */

function eventCard(event, registrationStatus) {
  const card = document.createElement('article');
  card.className = 'card event';

  const title = document.createElement('h3');
  title.textContent = event.title;
  card.appendChild(title);

  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.innerHTML = '';
  const lines = [event.venue, formatDate(event.starts_at), `Register by ${formatDate(event.registration_deadline)}`];
  for (const line of lines) {
    const span = document.createElement('span');
    span.textContent = line;
    meta.appendChild(span);
  }
  card.appendChild(meta);

  const cancelled = event.status === 'cancelled';
  const badge = document.createElement('span');
  badge.className = `badge ${cancelled ? 'cancelled' : event.is_full ? 'full' : ''}`;
  badge.textContent = cancelled ? 'cancelled' : event.is_full ? 'full' : event.category;
  card.appendChild(badge);

  const foot = document.createElement('div');
  foot.className = 'foot';

  const seats = document.createElement('span');
  seats.className = `seats ${event.available_seats <= 3 ? 'low' : ''}`;
  seats.textContent = event.is_full
    ? 'No seats left'
    : `${event.available_seats} of ${event.capacity} seats left`;
  foot.appendChild(seats);

  const closed = new Date(event.registration_deadline).getTime() < Date.now();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'action';

  if (cancelled) {
    button.textContent = 'Cancelled';
    button.disabled = true;
  } else if (registrationStatus === 'confirmed') {
    button.textContent = 'Registered';
    button.disabled = true;
  } else if (event.is_full) {
    button.textContent = 'Full';
    button.disabled = true;
  } else if (closed) {
    button.textContent = 'Closed';
    button.disabled = true;
  } else {
    button.textContent = registrationStatus === 'cancelled' ? 'Register again' : 'Register';
    button.addEventListener('click', () => register(event, button));
  }

  foot.appendChild(button);
  card.appendChild(foot);
  return card;
}

async function register(event, button) {
  button.disabled = true;
  button.textContent = 'Registering...';
  try {
    const result = await api(`/events/${event.id}/register`, { method: 'POST' });
    setMessage($('student-message'), `Registered for ${event.title}. ${result.event.available_seats} seats left.`, 'ok');
  } catch (error) {
    setMessage($('student-message'), `${event.title}: ${errorText(error)}`);
  }
  await loadStudent();
}

async function cancelRegistration(registration) {
  try {
    await api(`/registrations/${registration.id}`, { method: 'DELETE' });
    setMessage($('student-message'), `Cancelled your registration for ${registration.event.title}.`, 'ok');
  } catch (error) {
    setMessage($('student-message'), errorText(error));
  }
  await loadStudent();
}

async function loadStudent() {
  const eventsBox = $('event-list');
  const mineBox = $('my-list');

  try {
    const [events, mine] = await Promise.all([
      api('/events?scope=upcoming&limit=50'),
      api('/registrations/my'),
    ]);

    const byEvent = new Map();
    for (const registration of mine.registrations) byEvent.set(registration.event_id, registration.status);

    eventsBox.innerHTML = '';
    if (events.events.length === 0) {
      eventsBox.innerHTML = '<p class="empty">No upcoming events yet.</p>';
    }
    for (const event of events.events) {
      eventsBox.appendChild(eventCard(event, byEvent.get(event.id)));
    }

    mineBox.innerHTML = '';
    if (mine.registrations.length === 0) {
      mineBox.innerHTML = '<p class="empty">You have not registered for anything yet.</p>';
    }
    for (const registration of mine.registrations) {
      const card = document.createElement('article');
      card.className = 'card event';

      const title = document.createElement('h3');
      title.textContent = registration.event.title;
      card.appendChild(title);

      const meta = document.createElement('div');
      meta.className = 'meta';
      const when = document.createElement('span');
      when.textContent = `${registration.event.venue} · ${formatDate(registration.event.starts_at)}`;
      meta.appendChild(when);
      card.appendChild(meta);

      const badge = document.createElement('span');
      badge.className = `badge ${registration.status === 'confirmed' ? 'confirmed' : 'cancelled'}`;
      badge.textContent = registration.status === 'confirmed' ? 'confirmed' : 'cancelled';
      card.appendChild(badge);

      const foot = document.createElement('div');
      foot.className = 'foot';
      const note = document.createElement('span');
      note.className = 'seats';
      note.textContent = registration.status === 'confirmed' ? 'Seat booked' : 'Cancelled';
      foot.appendChild(note);

      if (registration.status === 'confirmed' && new Date(registration.event.starts_at).getTime() > Date.now()) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'action secondary';
        button.textContent = 'Cancel';
        button.addEventListener('click', () => cancelRegistration(registration));
        foot.appendChild(button);
      }

      card.appendChild(foot);
      mineBox.appendChild(card);
    }
  } catch (error) {
    if (error.code === 'UNAUTHORIZED') return signOut();
    setMessage($('student-message'), errorText(error));
  }
}

/* -------------------------------------------------------------- organizer */

async function loadOrganizer() {
  const box = $('organizer-list');
  try {
    const data = await api('/organizer/dashboard');
    box.innerHTML = '';
    if (data.events.length === 0) {
      box.innerHTML = '<p class="empty">No events yet.</p>';
    }

    for (const event of data.events) {
      const card = document.createElement('article');
      card.className = 'card event';

      const title = document.createElement('h3');
      title.textContent = event.title;
      card.appendChild(title);

      const meta = document.createElement('div');
      meta.className = 'meta';
      for (const line of [event.venue, formatDate(event.starts_at)]) {
        const span = document.createElement('span');
        span.textContent = line;
        meta.appendChild(span);
      }
      card.appendChild(meta);

      const badge = document.createElement('span');
      badge.className = `badge ${event.status === 'cancelled' ? 'cancelled' : ''}`;
      badge.textContent = event.status === 'cancelled' ? 'cancelled' : event.timing;
      card.appendChild(badge);

      const foot = document.createElement('div');
      foot.className = 'foot';

      const seats = document.createElement('span');
      seats.className = `seats ${event.available_seats === 0 ? 'low' : ''}`;
      seats.textContent = `${event.registered_count} of ${event.capacity} seats taken`;
      foot.appendChild(seats);

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action';
      button.textContent = 'View students';
      button.addEventListener('click', () => openRoster(event));
      foot.appendChild(button);

      card.appendChild(foot);
      box.appendChild(card);
    }
  } catch (error) {
    if (error.code === 'UNAUTHORIZED') return signOut();
    setMessage($('organizer-message'), errorText(error));
  }
}

async function openRoster(event) {
  state.openEventId = event.id;
  state.rosterSearch = '';
  show($('roster'), true);
  $('roster-title').textContent = `${event.title} - registered students`;
  $('roster-search').value = '';
  await loadRoster();
  $('roster').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRoster() {
  if (!state.openEventId) return;
  const list = $('roster-list');
  const search = $('roster-search').value.trim();
  const query = search ? `?search=${encodeURIComponent(search)}` : '';

  try {
    const data = await api(`/events/${state.openEventId}/registrations${query}`);
    $('roster-count').textContent =
      `${data.event.registered_count} of ${data.event.capacity} seats taken · ` +
      `${data.event.available_seats} left · showing ${data.count} ${data.count === 1 ? 'student' : 'students'}`;

    list.innerHTML = '';
    if (data.registrations.length === 0) {
      list.innerHTML = '<p class="empty">No students match that search.</p>';
      return;
    }

    for (const registration of data.registrations) {
      const row = document.createElement('div');
      row.className = 'roster-row';

      const who = document.createElement('div');
      who.className = 'who';
      who.textContent = registration.student.name;
      const email = document.createElement('div');
      email.className = 'when';
      email.textContent = registration.student.email;

      const side = document.createElement('div');
      side.className = 'when';
      side.textContent = registration.status === 'confirmed' ? 'registered' : 'cancelled';

      const left = document.createElement('div');
      left.appendChild(who);
      left.appendChild(email);

      row.appendChild(left);
      row.appendChild(side);
      list.appendChild(row);
    }
  } catch (error) {
    setMessage($('organizer-message'), errorText(error));
  }
}

/* ------------------------------------------------------------------- boot */

function debounce(fn, wait) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function wireEvents() {
  $('login-form').addEventListener('submit', (event) => {
    event.preventDefault();
    signIn($('email').value.trim(), $('password').value);
  });

  $('signout').addEventListener('click', signOut);
  $('refresh-student').addEventListener('click', loadStudent);
  $('refresh-organizer').addEventListener('click', loadOrganizer);
  $('roster-search').addEventListener('input', debounce(loadRoster, 250));
}

async function boot() {
  renderDemoAccounts();
  wireEvents();

  const saved = sessionStorage.getItem('college-events-session');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      state.token = parsed.token;
      state.user = parsed.user;
      const me = await api('/auth/me');
      state.user = me.user;
      renderShell();
      if (state.user.role === 'student') await loadStudent();
      else await loadOrganizer();
      return;
    } catch {
      clearSession();
    }
  }

  renderShell();
}

boot();
