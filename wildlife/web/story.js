// The Story: plain sentences about what happens in the world, newest first (happenings.js writes
// them). Each is a button: the camera goes there and opens its animal (director.js `jump`).

export function mountStory({ jump }) {
  const list = document.getElementById('story'); const empty = document.getElementById('story-empty');
  const lines = [];
  function add(line) {
    lines.unshift(line); if (lines.length > 150) lines.pop();
    if (!list) return;
    const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button'; b.className = 'story-line';
    const t = Math.max(0, Math.floor(line.seconds || 0));
    const time = document.createElement('time'); time.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const text = document.createElement('span'); text.textContent = line.text;
    b.append(time, text);
    if (line.x === undefined && (line.uid === null || line.uid === undefined)) b.disabled = true;
    else b.title = 'Go there';
    b.addEventListener('click', () => jump(line));
    li.appendChild(b); li.className = 'fresh'; list.prepend(li);
    setTimeout(() => li.classList.remove('fresh'), 2500);
    while (list.children.length > 150) list.lastChild.remove();
    if (empty) empty.hidden = true;
  }
  function reset() { lines.length = 0; if (list) list.textContent = ''; if (empty) empty.hidden = false; }
  window.wildStory = lines;  // for the page's own checks
  return { add, reset, lines };
}
