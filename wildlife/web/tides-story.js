// Tides and islands' scenes and Story lines (wild/scenarios/tides.py's events), for happenings.js:
// the tide going out and coming in, a land bridge drying or flooding, an animal crossing to another
// island (dry or with a swim), one caught on a bridge as it floods, one that drowns, and a parent
// and its young split by the tide. Each line is rate limited so a busy tide stays readable.

export function tidesStory({ scene, tell, one, number, cap, state }) {
  const tide = { crossed: 0, drowned: 0 };
  function island(k) {  // the north island, the south-west island
    const t = (state.snapshot && state.snapshot.extra && state.snapshot.extra.tides) || null;
    const g = state.ground || { width: 48, height: 48 };
    if (!t || !t.islands[k]) return 'an island';
    const [x, y] = t.islands[k]; const dx = x - g.width / 2, dy = y - g.height / 2;
    const names = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];
    return `the ${names[Math.round(((Math.atan2(dy, dx) / (Math.PI * 2)) * 8 + 8)) % 8]} island`;
  }
  function event(e) {
    switch (e.what) {
      case 'tide': {
        if (e.phase === 'low') {
          tide.crossed = 0; tide.drowned = 0;
          tell('The tide goes out. The first land bridge rises out of the sea.', {}, 'tide-low', 60);
        } else {
          const n = tide.crossed;
          tell(n ? `The tide comes in and the last bridge floods. ${cap(number(n))} ${n === 1 ? 'animal' : 'animals'} crossed this time.`
                 : 'The tide comes in and the last bridge floods. No one crossed this time.', {}, 'tide-high', 60);
        }
        break;
      }
      case 'bridge': {
        if (e.open) scene(`bridge:${e.bridge}`, 'tide', 5, { x: e.x, y: e.y, cast: [], wide: true, radius: 8, caption: 'A land bridge rises out of the sea' });
        else scene(`bridge:${e.bridge}`, 'tide', 5, { x: e.x, y: e.y, cast: [], wide: true, radius: 8, caption: 'The sea covers a land bridge' });
        break;
      }
      case 'crossing': {
        tide.crossed += 1;
        const caption = e.swam ? `${cap(one(e.uid))} swims to ${island(e.to)}` : `${cap(one(e.uid))} crosses to ${island(e.to)}`;
        scene(`cross:${e.uid}`, 'migration', e.swam ? 7 : 5, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption });
        if (e.swam) tell(`${cap(one(e.uid))} swam from ${island(e.from)} to ${island(e.to)}.`, { x: e.x, y: e.y, uid: e.uid }, 'swam', 20);
        else tell(`${cap(one(e.uid))} crossed from ${island(e.from)} to ${island(e.to)}.`, { x: e.x, y: e.y, uid: e.uid }, 'crossed', 30);
        break;
      }
      case 'caught': {
        scene(`caught:${e.uid}`, 'danger', 8, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `The sea rises around ${one(e.uid)} on the bridge` });
        tell(`The sea rose around ${one(e.uid)} halfway across a bridge.`, { x: e.x, y: e.y, uid: e.uid }, 'caught', 12);
        break;
      }
      case 'drowned': {
        tide.drowned += 1;
        scene(`drown:${e.uid}`, 'kill', 9, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} drowns` });
        tell(`${cap(one(e.uid))} drowned in the sea.`, { x: e.x, y: e.y, uid: e.uid }, 'drowned', 10);
        break;
      }
      case 'split': {
        scene(`split:${e.uid}`, 'family', 6, { x: e.x, y: e.y, cast: [e.uid, e.young], lead: e.young, caption: `The tide parts ${one(e.young)} from its parent` });
        tell(`The tide parted ${one(e.young)} on ${island(e.b)} from its parent on ${island(e.a)}.`, { x: e.x, y: e.y, uid: e.young, cast: [e.uid, e.young] }, 'split', 60);
        break;
      }
      default: break;
    }
  }
  return { event };
}
