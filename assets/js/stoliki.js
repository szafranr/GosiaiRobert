const form = document.querySelector('form');
const guest = document.getElementById('guest');
const result = document.querySelector('[role="status"]');
const submit = form.querySelector('button');
const missing = 'Przepraszamy, nie ma takiego nazwiska wśród zaproszonych gości. Jeżeli to błąd aplikacji, zgłoś się do Państwa Młodych.';
const unavailable = 'Nie udało się sprawdzić stolika. Odśwież stronę lub zgłoś się do Państwa Młodych.';

async function findTable(name) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(name), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(przydzial.salt),
    iterations: przydzial.iterations
  }, key, 256);
  const hash = Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('');
  return przydzial.tables[hash];
}

guest.addEventListener('input', () => {
  result.textContent = '';
  result.classList.remove('found');
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const name = guest.value.normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replaceAll('ł', 'l').trim().replace(/\s+/g, ' ');
  submit.disabled = true;
  guest.readOnly = true;
  result.classList.remove('found');
  result.textContent = 'Szukamy Twojego stolika…';
  try {
    const table = name.includes(' ') ? await findTable(name) : undefined;
    result.classList.toggle('found', Boolean(table));
    result.textContent = table || missing;
    if (table) guest.value = '';
  } catch {
    result.textContent = unavailable;
  } finally {
    guest.readOnly = false;
    submit.disabled = false;
  }
});

if (typeof przydzial === 'undefined' || !window.crypto?.subtle) {
  result.textContent = unavailable;
} else {
  form.hidden = false;
}
