const side = document.getElementById('side'), frame = side.querySelector('iframe');
const pet = document.getElementById('native'), menu = document.getElementById('pet-menu');
let launcher;

function menuOpen(open) {
    menu.hidden = !open;
    pet.setAttribute('aria-expanded', open);
    if (open) menu.querySelector('button').focus();
}

pet.addEventListener('contextmenu', event => { event.preventDefault(); menuOpen(true); });
pet.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') {
        event.preventDefault();
        menuOpen(true);
    }
});
pet.addEventListener('click', () => pet.animate([{ translate: '0 0' }, { translate: '0 -4px' }, { translate: '0 0' }], 200));
menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') { menuOpen(false); pet.focus(); }
});
document.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target) && !pet.contains(event.target)) menuOpen(false);
});

function focusGame() {
    const control = frame.contentDocument?.querySelector('#deck button');
    if (!control) {
        frame.addEventListener('load', () => { if (!side.hidden) focusGame(); }, { once: true });
        return;
    }
    frame.contentWindow.focus();
    control.focus({ preventScroll: true });
}

function openGame(from) {
    launcher = menu.contains(from) ? pet : from;
    menuOpen(false);
    pet.hidden = true;
    side.hidden = false;
    focusGame();
}

for (const button of document.querySelectorAll('[data-open]')) button.onclick = () => openGame(button);
document.getElementById('close').onclick = () => {
    side.hidden = true;
    pet.hidden = false;
    launcher.focus();
};
document.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const input = event.currentTarget.querySelector('input');
    if (input.value.trim().toLowerCase() === '/blobby-tamagotchi') {
        input.value = '';
        openGame(input);
    }
};
for (const button of document.querySelectorAll('button[data-scene]')) {
    button.onclick = () => {
        const scene = button.dataset.scene;
        document.querySelector('.chat').dataset.scene = scene;
        document.getElementById('peer').textContent = `${scene === 'waiting' ? '◆' : '○'} Check release artifacts`;
        document.querySelectorAll('button[data-scene]').forEach(b => b.setAttribute('aria-pressed', b === button));
    };
}
