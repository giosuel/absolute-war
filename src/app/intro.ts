/*
 * The first-launch joke (D-10): an anime commander slides in from the side with a speech bubble,
 * says her piece and leaves. Drawn as inline SVG so it ships without image files.
 */

const COMMANDER = /* svg */ `
<svg viewBox="0 0 200 260" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="hair" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ff9ccf"/><stop offset="1" stop-color="#d4579a"/>
    </linearGradient>
    <linearGradient id="iris" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1b3a8a"/><stop offset="0.6" stop-color="#3fa0ff"/><stop offset="1" stop-color="#b8ecff"/>
    </linearGradient>
  </defs>
  <!-- twin tails behind -->
  <path d="M38 92 C0 130 6 200 26 236 C30 200 40 160 56 128 Z" fill="url(#hair)"/>
  <path d="M162 92 C200 130 194 200 174 236 C170 200 160 160 144 128 Z" fill="url(#hair)"/>
  <!-- uniform -->
  <path d="M46 260 C48 214 70 196 100 194 C130 196 152 214 154 260 Z" fill="#4b5a3a"/>
  <path d="M86 196 L100 222 L114 196 Z" fill="#e9e4d4"/>
  <path d="M96 204 L100 236 L104 204 Z" fill="#c0392b"/>
  <circle cx="72" cy="226" r="5" fill="#f2c230"/>
  <rect x="58" y="212" width="18" height="5" rx="1" fill="#c0392b"/>
  <!-- neck and face -->
  <rect x="90" y="170" width="20" height="28" fill="#f7d7c4"/>
  <path d="M52 108 C52 160 76 186 100 186 C124 186 148 160 148 108 Z" fill="#fde5d6"/>
  <!-- hair back and bangs -->
  <path d="M44 112 C40 56 70 34 100 34 C130 34 160 56 156 112 C150 92 140 80 128 74 C122 92 108 98 96 96 C104 88 104 80 100 74 C92 88 74 96 58 98 C54 102 48 106 44 112 Z" fill="url(#hair)"/>
  <path d="M52 108 C50 130 54 150 60 162 C56 140 58 122 64 106 Z" fill="url(#hair)"/>
  <path d="M148 108 C150 130 146 150 140 162 C144 140 142 122 136 106 Z" fill="url(#hair)"/>
  <!-- officer cap -->
  <path d="M48 70 C56 30 144 30 152 70 C130 62 70 62 48 70 Z" fill="#3f4c30"/>
  <path d="M44 72 C70 60 130 60 156 72 L152 80 C130 70 70 70 48 80 Z" fill="#2b3421"/>
  <path d="M60 78 C80 90 120 90 140 78 C124 84 76 84 60 78 Z" fill="#151a10"/>
  <path d="M92 44 L100 36 L108 44 L104 54 L96 54 Z" fill="#f2c230"/>
  <!-- eyes -->
  <g>
    <ellipse cx="78" cy="128" rx="14" ry="17" fill="#fff"/>
    <ellipse cx="79" cy="130" rx="11" ry="14" fill="url(#iris)"/>
    <ellipse cx="79" cy="132" rx="5" ry="7" fill="#0b1a40"/>
    <circle cx="74" cy="123" r="4.5" fill="#fff"/><circle cx="84" cy="137" r="2" fill="#fff"/>
    <path d="M62 116 C70 108 88 108 94 116" stroke="#3a1c2a" stroke-width="3.5" fill="none" stroke-linecap="round"/>
    <ellipse cx="122" cy="128" rx="14" ry="17" fill="#fff"/>
    <ellipse cx="121" cy="130" rx="11" ry="14" fill="url(#iris)"/>
    <ellipse cx="121" cy="132" rx="5" ry="7" fill="#0b1a40"/>
    <circle cx="116" cy="123" r="4.5" fill="#fff"/><circle cx="126" cy="137" r="2" fill="#fff"/>
    <path d="M106 116 C112 108 130 108 138 116" stroke="#3a1c2a" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  </g>
  <!-- annoyed brows, blush, pout -->
  <path d="M66 104 L88 110" stroke="#b44a82" stroke-width="3" stroke-linecap="round"/>
  <path d="M134 104 L112 110" stroke="#b44a82" stroke-width="3" stroke-linecap="round"/>
  <ellipse cx="66" cy="152" rx="9" ry="4" fill="#ff8fa8" opacity="0.6"/>
  <ellipse cx="134" cy="152" rx="9" ry="4" fill="#ff8fa8" opacity="0.6"/>
  <path d="M93 162 Q100 157 107 162" stroke="#8a2b45" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <!-- anger mark -->
  <path d="M150 50 l6 6 m0 -6 l-6 6 M160 46 l4 -4 m-14 0 l4 4" stroke="#ff3355" stroke-width="3" stroke-linecap="round"/>
</svg>`;

const LINES = [
  "H-hey! You actually downloaded the game from the ads?!",
  "Listen up, recruit: no ads, no gems, no energy timers. Just gates and a very large army.",
  "It's not like I made this for you or anything. ...Now move out!",
];

/** Shows the commander; resolves when the player has tapped through. */
export function showIntro(root: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'intro';
    el.innerHTML = `<div class="commander">${COMMANDER}</div><div class="bubble"><p></p><small>tap to continue</small></div>`;
    root.appendChild(el);
    const text = el.querySelector('p')!;
    let i = 0;
    text.textContent = LINES[0];
    requestAnimationFrame(() => el.classList.add('in'));
    const next = () => {
      i++;
      if (i < LINES.length) {
        text.textContent = LINES[i];
        return;
      }
      el.removeEventListener('pointerup', next);
      el.classList.remove('in');
      setTimeout(() => {
        el.remove();
        resolve();
      }, 450);
    };
    el.addEventListener('pointerup', next);
  });
}
