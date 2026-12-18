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
