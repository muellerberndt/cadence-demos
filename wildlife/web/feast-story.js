// Feast and Fear's scenes and Story lines (wild/scenarios/feast.py's events), for happenings.js: a
// raid coming (the rumble, the beasts arriving, how it ended), a beast's kill, an animal that
// reaches a hut just in time, a full hut that shoves one out or lets one in, an alarm call, food
// carried into a hut, and a crowd at a feeding site before it fruits. Each line is rate limited so
// a busy raid stays readable.

export function feastStory({ scene, tell, one, edge, caveName, number, cap }) {
  const raid = { kills: 0, sheltered: 0, at: 0, alarms: 0, first: true };
  const hut = (h) => caveName(h).replace(/cave/g, 'hut');
  function event(e) {
    switch (e.what) {
      case 'raid': {
        if (e.phase === 'rumble') {
          raid.kills = 0; raid.sheltered = 0; raid.alarms = 0;
          tell(`The ground rumbles at the ${edge(e.x, e.y)} edge. Raiders are coming.`, { x: e.x, y: e.y });
          scene('raid', 'raid', 8, { x: e.x, y: e.y, cast: [], wide: true, track: 'beasts', radius: 10, caption: 'The ground rumbles: raiders are coming' });
        } else if (e.phase === 'arrive') {
          tell(`The beasts break in from the ${edge(e.x, e.y)} edge.`, { x: e.x, y: e.y });
          scene('raid', 'raid', 9, { x: e.x, y: e.y, cast: [], wide: true, track: 'beasts', radius: 9, caption: 'The beasts break in' });
        } else if (e.phase === 'gone') {
          const k = raid.kills;
          tell(k ? `The raid is over. The beasts killed ${number(k)} ${k === 1 ? 'animal' : 'animals'}.` : 'The raid is over. The beasts caught no one.', { x: e.x, y: e.y });
        }
        break;
      }
      case 'mauled': {
        const caption = e.killed ? `A beast kills ${one(e.uid)}` : `A beast bites ${one(e.uid)}`;
        scene(`maul:${e.uid}`, 'kill', e.killed ? 10 : 8, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, wide: true, track: 'beasts', radius: 5, caption });
        if (e.killed) { raid.kills += 1; tell(`A beast caught ${one(e.uid)} in the open.`, { x: e.x, y: e.y, uid: e.uid }, 'mauled', 4); }
        break;
      }
      case 'sheltered': {
        raid.sheltered += 1;
        scene(`shelter:${e.uid}`, 'shelter', 8, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} reaches ${hut(e.hut)} just in time` });
        tell(`${cap(one(e.uid))} reached ${hut(e.hut)} with a beast ${Math.max(1, Math.round(e.beast))} ${Math.round(e.beast) === 1 ? 'metre' : 'metres'} behind.`, { x: e.x, y: e.y, uid: e.uid }, 'sheltered', 6);
        break;
      }
      case 'shoved_out': {
        scene(`shove:${e.uid}`, 'hut', 7, { x: e.x, y: e.y, cast: [e.by, e.uid], lead: e.by, caption: `${cap(one(e.by))} pushes into ${hut(e.hut)} and shoves ${one(e.uid)} out` });
        tell(`${cap(hut(e.hut))} was full. ${cap(one(e.by))} pushed in and shoved ${one(e.uid)} out.`, { x: e.x, y: e.y, uid: e.uid, cast: [e.by, e.uid] }, 'shoved', 8);
        break;
      }
      case 'let_in': {
        scene(`letin:${e.to}`, 'hut', 6, { x: e.x, y: e.y, cast: [e.uid, e.to], lead: e.to, caption: `${cap(one(e.uid))} leaves ${hut(e.hut)}, and ${one(e.to)} takes its place` });
        tell(`${cap(one(e.uid))} left a full ${hut(e.hut).replace(/^the /, '')}, and ${one(e.to)} took its place.`, { x: e.x, y: e.y, uid: e.to, cast: [e.uid, e.to] }, 'letin', 10);
        break;
      }
      case 'alarm': {
        raid.alarms += 1;
        scene(`alarm:${e.uid}`, 'alarm', raid.alarms === 1 ? 7 : 5, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} calls out as the beasts come` });
        if (raid.alarms === 1) tell(`${cap(one(e.uid))} called out as the ground rumbled.`, { x: e.x, y: e.y, uid: e.uid });
        break;
      }
      case 'hoard': {
        scene(`hoard:${e.uid}`, 'hoard', 4, { x: e.x, y: e.y, cast: [e.uid], lead: e.uid, caption: `${cap(one(e.uid))} carries food into ${hut(e.hut)}` });
        tell(`${cap(one(e.uid))} carried food into ${hut(e.hut)}.`, { x: e.x, y: e.y, uid: e.uid }, 'hoard', 30);
        break;
      }
      case 'crowd': {
        scene(`crowd:${e.site}`, 'crowd', 5 + Math.min(3, e.count / 3), { x: e.x, y: e.y, cast: [], wide: true, radius: 5, caption: `${cap(number(e.count))} animals wait where the berries will come` });
        tell(`${cap(number(e.count))} animals gathered at a feeding site before it fruited.`, { x: e.x, y: e.y }, `crowd:${e.site}`, 90);
        break;
      }
      default: break;
    }
  }
  return { event };
}
