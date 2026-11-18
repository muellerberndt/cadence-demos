// The labyrinth's scenes and Story lines (wild/scenarios/labyrinth.py's events), for happenings.js:
// the first to reach the garden at the centre, a young one that follows its parent through the
// maze, a body lost in a dead end, a new shortcut through a tunnel, the minotaur's catch, and the
// garden moving. Each line is rate limited so a busy maze stays readable.

export function labyrinthStory({ scene, tell, one, number, cap }) {
  const span = (s) => (s < 90 ? `${Math.max(1, Math.round(s))} seconds` : `${Math.round(s / 60)} minutes`);
  function event(e) {
    switch (e.what) {
      case 'goal': {
        if (e.first) {
          tell(`${cap(one(e.uid))} is the first to reach the garden at the centre, at ${span(e.age)} old.`, { x: e.x, y: e.y, uid: e.uid });
          scene(`goal:${e.uid}`, 'goal', 9, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} reaches the centre first` });
        } else {
          scene(`goal:${e.uid}`, 'goal', 5, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} finds the garden, at ${span(e.age)} old` });
          tell(`${cap(one(e.uid))} finds its way to the garden at ${span(e.age)} old.`, { x: e.x, y: e.y, uid: e.uid }, 'goal', 25);
        }
        break;
      }
      case 'follow': {
        scene(`follow:${e.uid}`, 'follow', 8, { x: e.x, y: e.y, cast: [e.uid, e.parent], lead: e.uid, caption: `A young one follows its parent through the maze` });
        tell(`A young one, ${one(e.uid)}, follows its parent through the maze.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.uid, e.parent] }, 'follow', 20);
        break;
      }
      case 'lost': {
        scene(`lost:${e.uid}`, 'lost', 6, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} is lost in a dead end` });
        tell(`${cap(one(e.uid))} is lost in a dead end, and hungry.`, { x: e.x, y: e.y, uid: e.uid }, 'lost', 30);
        break;
      }
      case 'shortcut': {
        scene(`short:${e.uid}`, 'shortcut', 8, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} squeezes through a tunnel` });
        tell(`${cap(one(e.uid))} squeezes through a narrow tunnel: a new shortcut.`, { x: e.x, y: e.y, uid: e.uid });
        break;
      }
      case 'gored': {
        scene(`gored:${e.uid}`, 'kill', e.killed ? 10 : 7, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, wide: true, track: 'minotaur', radius: 5, caption: e.killed ? `The minotaur catches ${one(e.uid)}` : `The minotaur gores ${one(e.uid)}` });
        if (e.killed) tell(`The minotaur catches ${one(e.uid)} in a corridor.`, { x: e.x, y: e.y, uid: e.uid }, 'gored', 10);
        break;
      }
      case 'garden': tell('The garden moves to another part of the maze.', { x: e.x, y: e.y }); break;
      default: break;
    }
  }
  return { event };
}
