const button = document.querySelector('header button');
const menu = document.getElementById('menu');

function setOpen(open) {
  button.setAttribute('aria-expanded', String(open));
}

button.hidden = false;
button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
menu.addEventListener('click', () => setOpen(false));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
    setOpen(false);
    button.focus();
  }
});
document.addEventListener('focusin', event => {
  if (!event.target.closest('header')) setOpen(false);
});
document.addEventListener('click', event => {
  if (!event.target.closest('header')) setOpen(false);
});

const countdown = document.getElementById('odliczanie');
if (countdown) {
  const weddingDayStart = Date.parse('2027-01-15T00:00:00+01:00');
  const ceremonyTime = Date.parse('2027-01-15T15:00:00+01:00');
  const weddingDayEnd = Date.parse('2027-01-16T00:00:00+01:00');

  function polishPlural(n, one, few, many) {
    if (n === 1) return one;
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  function createUnit(value, label) {
    const item = document.createElement('span');
    item.className = 'countdown-item';
    const num = document.createElement('span');
    num.className = 'countdown-value';
    num.textContent = String(value);
    const text = document.createElement('span');
    text.className = 'countdown-label';
    text.textContent = label;
    item.append(num, text);
    return item;
  }

  function renderCountdown() {
    const now = Date.now();
    if (now >= weddingDayEnd) {
      countdown.hidden = true;
      countdown.textContent = '';
      return false;
    }
    if (now >= weddingDayStart) {
      countdown.textContent = '';
      const today = document.createElement('p');
      today.className = 'countdown-today';
      today.textContent = 'To już dziś!';
      countdown.append(today);
      countdown.hidden = false;
      return true;
    }
    const totalMinutes = Math.max(0, Math.floor((ceremonyTime - now) / 60000));
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;

    const grid = document.createElement('div');
    grid.className = 'countdown-grid';
    grid.setAttribute('aria-label', `Do ślubu pozostało: ${days} ${polishPlural(days, 'dzień', 'dni', 'dni')}, ${hours} ${polishPlural(hours, 'godzina', 'godziny', 'godzin')}, ${minutes} ${polishPlural(minutes, 'minuta', 'minuty', 'minut')}`);
    grid.append(
      createUnit(days, polishPlural(days, 'dzień', 'dni', 'dni')),
      createUnit(hours, polishPlural(hours, 'godzina', 'godziny', 'godzin')),
      createUnit(minutes, polishPlural(minutes, 'minuta', 'minuty', 'minut'))
    );
    countdown.textContent = '';
    countdown.append(grid);
    countdown.hidden = false;
    return true;
  }

  if (renderCountdown()) {
    const timer = setInterval(() => {
      if (!renderCountdown()) clearInterval(timer);
    }, 15000);
  }
}
