//! A recorded moment, replayed: the Python's `Mind.moment` recorded what it asked of the brain,
//! the map and the store of kept words, with what each answered (`core/check/replay.py`). The
//! glue here lives the same moment against those answers; every argument it gives is compared
//! with the one the Python gave, entry by entry, and what it gives back and the mind it leaves
//! are returned for the check to compare.

use std::collections::BTreeMap;

use crate::herd::Space;
use crate::mind::{Answer, Fault, Mind, Parts, Store};
use cadence_core::parts::longterm::LongTerm;
use cadence_core::parts::map::Map;
use crate::senses::{Rays, Request, Sighting, Span, Thing};
use cadence_core::state::{Array, Error, Named};

/// The gaps of every comparison, by entry: 0 for one to the bit, the largest difference for one
/// apart in the last bits (at least the smallest normal number, so a signed zero shows), and
/// infinity for a shape, a count, a flag or an integer that differs.
#[derive(Default)]
pub struct Tally {
    pub gaps: BTreeMap<String, Vec<f64>>,
}

impl Tally {
    pub fn floats(&mut self, entry: &str, ours: &[f64], theirs: &[f64]) {
        let gap = if ours.len() != theirs.len() {
            f64::INFINITY
        } else {
            let mut gap = 0.0f64;
            for (a, b) in ours.iter().zip(theirs) {
                if a.to_bits() != b.to_bits() {
                    let d = (a - b).abs();
                    gap = gap.max(if d.is_nan() { f64::INFINITY } else { d.max(f64::MIN_POSITIVE) });
                }
            }
            gap
        };
        self.gaps.entry(entry.to_string()).or_default().push(gap);
    }

    pub fn same<T: PartialEq>(&mut self, entry: &str, ours: T, theirs: T) {
        self.gaps.entry(entry.to_string()).or_default().push(if ours == theirs { 0.0 } else { f64::INFINITY });
    }
}

/// The recorded answers of one moment, and the comparisons of the glue's questions with the
/// Python's.
pub struct Recorded<'a> {
    pub e: &'a Named,
    pub tally: Tally,
    pub layout: Vec<(String, Span)>,
    counts: BTreeMap<&'static str, usize>,
    updates: usize,
    /// Each place the crate's eyes judge otherwise than the Python's: the place, the body,
    /// the crate's angle and distance to it, and its answer; and the rays of that moment.
    pub flips: Vec<f64>,
    pub flip_rays: Vec<f64>,
}

impl<'a> Recorded<'a> {
    pub fn new(e: &'a Named, mind: &Mind) -> Recorded<'a> {
        Recorded { e, tally: Tally::default(), layout: mind.layout.senses.clone(), counts: BTreeMap::new(),
                   updates: 0, flips: Vec::new(), flip_rays: Vec::new() }
    }

    /// The next recorded call of `what`: its index, or an error once the Python made no more.
    fn next(&mut self, what: &'static str) -> Answer<usize> {
        let made = self.e.i64(&format!("{what}.count")).unwrap_or(0) as usize;
        let k = self.counts.entry(what).or_insert(0);
        let at = *k;
        *k += 1;
        if at >= made {
            self.tally.same(&format!("calls.{what}"), at + 1, made);
            return Err(Fault::Error(format!("the Python made {made} calls of {what}")));
        }
        Ok(at)
    }

    fn f64s(&self, name: &str) -> Vec<f64> {
        self.e.f64s(name).unwrap_or_default()
    }

    fn flag(&self, name: &str) -> bool {
        self.e.bools(name).ok().and_then(|v| v.first().copied()).unwrap_or(false)
    }

    /// A row of the brain's width, compared sense by sense.
    fn row(&mut self, entry: &str, ours: &[f64], theirs: &[f64]) {
        if ours.len() != theirs.len() {
            self.tally.floats(entry, ours, theirs);
            return;
        }
        for (name, span) in self.layout.clone() {
            let (a, b) = match &span {
                Span::Columns(a, b) => (*a, *b),
                Span::Fields(f) => (f.first().map_or(0, |x| x.1), f.last().map_or(0, |x| x.2)),
            };
            self.tally.floats(&format!("{entry}.{name}"), &ours[a..b], &theirs[a..b]);
        }
    }

    fn thing(&self, at: &str) -> Option<Thing> {
        if !self.flag(&format!("{at}.found")) {
            return None;
        }
        Some(Thing {
            kind: self.e.i64(&format!("{at}.kind")).unwrap_or(0),
            hue: self.flag(&format!("{at}.has_hue")).then(|| self.f64s(&format!("{at}.hue"))),
            look: self.flag(&format!("{at}.has_look")).then(|| self.f64s(&format!("{at}.look"))),
            place: self.f64s(&format!("{at}.place_out")),
            bearing: self.e.f64(&format!("{at}.bearing")).unwrap_or(f64::NAN),
            distance: self.e.f64(&format!("{at}.distance")).unwrap_or(f64::NAN),
        })
    }
}

impl Parts for Recorded<'_> {
    fn space(&mut self) -> Answer<bool> {
        Ok(self.flag("space"))
    }

    fn map_moment(&mut self, seen: &[Sighting], heard: &[[f64; 2]], lit: &Rays) -> Answer<()> {
        let k = self.next("map")?;
        let kinds = self.e.i64s(&format!("map.{k}.seen_kind")).unwrap_or_default();
        let has = self.e.bools(&format!("map.{k}.seen_has_hue")).unwrap_or_default();
        self.tally.same("map.seen_kind", seen.iter().map(|s| s.kind).collect::<Vec<_>>(), kinds);
        self.tally.same("map.seen_has_hue", seen.iter().map(|s| s.hue.is_some()).collect::<Vec<_>>(), has);
        let places: Vec<f64> = seen.iter().flat_map(|s| s.place).collect();
        self.tally.floats("map.seen_place", &places, &self.f64s(&format!("map.{k}.seen_place")));
        let hues: Vec<f64> = seen.iter().flat_map(|s| s.hue.unwrap_or([0.0; 4])).collect();
        self.tally.floats("map.seen_hue", &hues, &self.f64s(&format!("map.{k}.seen_hue")));
        if self.e.has(&format!("map.{k}.seen_has_look")) {
            let has = self.e.bools(&format!("map.{k}.seen_has_look")).unwrap_or_default();
            self.tally.same("map.seen_has_look", seen.iter().map(|s| s.look.is_some()).collect::<Vec<_>>(), has);
            let looks: Vec<f64> = seen.iter().flat_map(|s| s.look.unwrap_or([0.0; 4])).collect();
            self.tally.floats("map.seen_look", &looks, &self.f64s(&format!("map.{k}.seen_look")));
        }
        let heard: Vec<f64> = heard.iter().flatten().copied().collect();
        self.tally.floats("map.heard", &heard, &self.f64s(&format!("map.{k}.heard")));
        let looks = self.e.i64(&format!("map.{k}.lit.count")).unwrap_or(0);
        for j in 0..looks {
            let points = self.f64s(&format!("map.{k}.lit.{j}.points"));
            let places: Vec<[f64; 2]> = points.chunks_exact(2).map(|p| [p[0], p[1]]).collect();
            let theirs = self.e.bools(&format!("map.{k}.lit.{j}.answer")).unwrap_or_default();
            let ours = lit.lit(&places);
            let wrong = ours.iter().zip(&theirs).filter(|(a, b)| a != b).count();
            self.tally.same("map.lit", (ours.len(), wrong), (theirs.len(), 0));
            for (i, (x, y)) in ours.iter().zip(&theirs).enumerate() {
                if x != y {
                    // what the crate computed for a place it judges otherwise, for the check to show
                    let (dx, dy) = (points[2 * i] - lit.pose[0], points[2 * i + 1] - lit.pose[1]);
                    self.flips.extend([points[2 * i], points[2 * i + 1], lit.pose[0], lit.pose[1],
                                       cadence_core::np::atan2(dy, dx), cadence_core::np::hypot(dx, dy), *x as i64 as f64]);
                    self.flip_rays.extend_from_slice(lit.rays);
                }
            }
        }
        Ok(())
    }

    fn thing_at(&mut self, place: &[f64], body: [f64; 2], heading: f64) -> Answer<Option<Thing>> {
        let k = self.next("thing_at")?;
        let at = format!("thing_at.{k}");
        self.tally.floats("thing_at.place", place, &self.f64s(&format!("{at}.place")));
        self.tally.floats("thing_at.body", &body, &self.f64s(&format!("{at}.body")));
        self.tally.floats("thing_at.heading", &[heading], &self.f64s(&format!("{at}.heading")));
        Ok(self.thing(&at))
    }

    fn sheet(&mut self, kind: i64) -> Answer<Vec<f64>> {
        let k = self.next("sheet")?;
        self.tally.same("sheet.kind", kind, self.e.i64(&format!("sheet.{k}.kind")).unwrap_or(-1));
        Ok(self.f64s(&format!("sheet.{k}.out")))
    }

    fn centers(&mut self) -> Answer<Vec<f64>> {
        Ok(self.f64s("centers"))
    }

    fn map_looks(&mut self) -> Answer<bool> {
        Ok(self.flag("map_looks"))
    }


    fn focus(&mut self) -> Answer<Option<(bool, Vec<f64>)>> {
        Ok(self.flag("focus.held").then(|| (self.flag("focus.turned"), self.f64s("focus.place"))))
    }

    fn retune_need(&mut self, need: f64) -> Answer<()> {
        let k = self.next("retune")?;
        self.tally.floats("retune.need", &[need], &self.f64s(&format!("retune.{k}.need")));
        Ok(())
    }

    fn pending_feedback(&mut self) -> Answer<bool> {
        Ok(self.flag("act.0.pending"))
    }

    fn live(&mut self, row: &[f64], reward: Option<f64>, lesson: Option<(i64, f64)>) -> Answer<i64> {
        let k = self.next("act")?;
        let at = format!("act.{k}");
        self.tally.same("act.frozen", false, self.flag(&format!("{at}.frozen")));
        let theirs = self.f64s(&format!("{at}.row"));
        self.row("live.row", row, &theirs);
        self.tally.same("live.feedback", reward.is_some(), self.flag(&format!("{at}.has_reward")));
        if let Some(reward) = reward {
            self.tally.floats("live.reward", &[reward], &self.f64s(&format!("{at}.reward")));
        }
        self.tally.same("live.lesson", lesson.map(|l| l.0), self.e.i64(&format!("{at}.lesson_action")).ok());
        if let Some((_, weight)) = lesson {
            self.tally.floats("live.lesson_weight", &[weight], &self.f64s(&format!("{at}.lesson_weight")));
        }
        if self.flag(&format!("{at}.refused")) {
            return Err(Fault::Refused("refused".into()));
        }
        Ok(self.e.i64(&format!("{at}.action")).unwrap_or(-1))
    }

    fn act(&mut self, row: &[f64]) -> Answer<i64> {
        let k = self.next("act")?;
        let at = format!("act.{k}");
        self.tally.same("act.frozen", true, self.flag(&format!("{at}.frozen")));
        let theirs = self.f64s(&format!("{at}.row"));
        self.row("act.row", row, &theirs);
        if self.flag(&format!("{at}.refused")) {
            return Err(Fault::Refused("refused".into()));
        }
        Ok(self.e.i64(&format!("{at}.action")).unwrap_or(-1))
    }

    fn mode(&mut self) -> Answer<i64> {
        Ok(self.e.i64("act.0.mode").unwrap_or(0))
    }

    fn updates(&mut self) -> Answer<i64> {
        let v = self.e.i64s("updates").unwrap_or_default();
        let at = self.updates;
        self.updates += 1;
        Ok(v.get(at).copied().unwrap_or(0))
    }

    fn say(&mut self, row: &[f64]) -> Answer<(Vec<f64>, Option<i64>)> {
        let k = self.next("say")?;
        let at = format!("say.{k}");
        let theirs = self.f64s(&format!("{at}.row"));
        self.row("say.row", row, &theirs);
        if self.flag(&format!("{at}.refused")) {
            return Err(Fault::Refused("refused".into()));
        }
        let from = self.e.i64(&format!("{at}.from")).unwrap_or(-1);
        Ok((self.f64s(&format!("{at}.code")), (from >= 0).then_some(from)))
    }

    fn bound(&mut self) -> Answer<Option<i64>> {
        let v = self.e.i64("end.bound").unwrap_or(-1);
        Ok((v >= 0).then_some(v))
    }

    fn surprise(&mut self) -> Answer<Option<f64>> {
        Ok(self.flag("end.has_surprise").then(|| self.e.f64("end.surprise").unwrap_or(f64::NAN)))
    }
}

impl Store for Recorded<'_> {
    fn moment(&mut self) -> Answer<()> {
        self.next("store.moment").map(|_| ())
    }

    fn write(&mut self, code: &[f64]) -> Answer<()> {
        let k = self.next("store.write")?;
        self.tally.floats("store.write", code, &self.f64s(&format!("store.write.{k}.code")));
        Ok(())
    }

    fn held(&mut self) -> Answer<Vec<(Vec<f64>, f64)>> {
        let k = self.next("store.held")?;
        let values = self.f64s(&format!("store.held.{k}.values"));
        let deep = self.f64s(&format!("store.held.{k}.deep"));
        let width = if deep.is_empty() { 0 } else { values.len() / deep.len() };
        Ok(deep.iter().enumerate().map(|(i, &d)| (values[i * width..(i + 1) * width].to_vec(), d)).collect())
    }

    fn count(&mut self) -> Answer<i64> {
        Ok(self.e.i64("end.voice").unwrap_or(0))
    }
}

/// One animal's request from named arrays (`wild.core.request_of`), under `prefix.`.
pub fn request(s: &Named, prefix: &str) -> Result<Request, Error> {
    let f = |name: &str| s.f64s(&format!("{prefix}.{name}"));
    let pose = f("pose")?;
    if pose.len() != 3 {
        return Err(Error::Shape("pose".into()));
    }
    Ok(Request {
        uid: s.i64(&format!("{prefix}.uid"))?,
        near: f("near")?,
        colour: f("colour")?,
        ears: f("ears")?,
        heard: f("heard")?,
        body: f("body")?,
        reward: s.f64(&format!("{prefix}.reward"))?,
        pose: [pose[0], pose[1], pose[2]],
        rays: f("rays")?,
        seen: f("seen")?,
        seen_width: s.get(&format!("{prefix}.seen")).map(|a| if a.shape.len() == 2 { a.shape[1] } else { 4 })?,
        sounds: f("sounds")?,
        holding: f("holding")?,
        observed: s.i64(&format!("{prefix}.observed")).unwrap_or(-1),
        observed_weight: s.f64(&format!("{prefix}.observed_weight")).unwrap_or(0.0),
        taught_say: s.f64s(&format!("{prefix}.taught_say")).map(|v| v.iter().map(|&x| x as i64).collect()).unwrap_or_default(),
        taught_strength: s.f64(&format!("{prefix}.taught_strength")).unwrap_or(0.0),
        taught_lesson: s.f64(&format!("{prefix}.taught_lesson")).ok().is_none_or(|v| v != 0.0),
        taught_hear: s.f64(&format!("{prefix}.taught_hear")).map_or(-1, |v| v as i64),
        taught_listen: s.f64(&format!("{prefix}.taught_listen")).unwrap_or(0.0),
    })
}

/// Replay one recorded moment: `mind.*` the mind before, `r.*` its request, the rest the
/// recorded answers. Gives `reply.*`, `after.*` (the mind after) and `gap.<entry>` for every
/// comparison of the glue's questions with the Python's.
pub fn replay(input: &Named) -> Result<Named, Error> {
    let mut mind = Mind::import(&input.under("mind"))?;
    let r = request(input, "r")?;
    let has_brain = input.bools("brain").ok().and_then(|v| v.first().copied()).unwrap_or(false);
    // with the map's and the kept words' states recorded, the core's own map and store answer,
    // and their answers are compared with the recorded ones
    let map = if input.holds("space_before") { Some(Map::import(&input.under("space_before"))?) } else { None };
    let words = if input.holds("voice_before") { Some(LongTerm::import(&input.under("voice_before"))?) } else { None };
    let mut rec = WithMap { rec: Recorded::new(input, &mind), map, mid: None };
    let mut store = WithWords { rec: Recorded::new(input, &mind), words };
    let reply = {
        let brain: Option<&mut dyn Parts> = if has_brain { Some(&mut rec) } else { None };
        let voice: Option<&mut dyn Store> = if mind.voice { Some(&mut store) } else { None };
        mind.moment(&r, brain, voice)
    };
    rec.rec.finish_parts();
    store.rec.finish_store();
    let mut out = Named::new();
    match reply {
        Ok(reply) => {
            out.put("reply.error", Array::from_bool(&[], &[false]));
            out.put("reply.action", Array::scalar_i64(reply.action));
            let call = reply.call.clone().unwrap_or_default();
            out.put("reply.has_call", Array::from_bool(&[], &[reply.call.is_some()]));
            out.put("reply.call", Array::from_i64(&[call.len()], &call));
            out.put("reply.lessons", Array::scalar_i64(reply.lessons));
            out.put("reply.records", Array::scalar_i64(reply.records));
            out.put("reply.mode", Array::scalar_i64(reply.mode));
        }
        Err(e) => {
            out.put("reply.error", Array::from_bool(&[], &[true]));
            let text: Vec<i64> = e.bytes().map(|b| b as i64).collect();
            out.put("reply.error_text", Array::from_i64(&[text.len()], &text));
        }
    }
    if !rec.rec.flips.is_empty() {
        let (flips, rays) = (&rec.rec.flips, &rec.rec.flip_rays);
        out.put("flips", Array::from_f64(&[flips.len() / 7, 7], flips));
        out.put("flip_rays", Array::from_f64(&[rays.len() / 3, 3], rays));
    }
    let mut after = Named::new();
    mind.export(&mut after);
    out.put_under("after", &after);
    if let Some(mid) = &rec.mid {
        out.put_under("space_mid", mid);
    }
    if let Some(words) = &store.words {
        let mut part = Named::new();
        words.export(&mut part);
        out.put_under("voice_after", &part);
    }
    for tally in [&rec.rec.tally, &store.rec.tally] {
        for (entry, gaps) in &tally.gaps {
            out.put(&format!("gap.{entry}"), Array::from_f64(&[gaps.len()], gaps));
        }
    }
    Ok(out)
}

/// The recorded brain with the core's map answering for `brain.space`: each of the map's
/// answers compared with the recorded one, and the map's state taken before the brain lives.
pub struct WithMap<'a> {
    pub rec: Recorded<'a>,
    pub map: Option<Map>,
    pub mid: Option<Named>,
}

impl WithMap<'_> {
    fn things(&mut self, entry: &str, ours: &Option<Thing>, theirs: &Option<Thing>) {
        let t = &mut self.rec.tally;
        t.same(&format!("{entry}.found"), ours.is_some(), theirs.is_some());
        if let (Some(a), Some(b)) = (ours, theirs) {
            t.same(&format!("{entry}.kind"), a.kind, b.kind);
            t.floats(&format!("{entry}.hue"), a.hue.as_deref().unwrap_or(&[]), b.hue.as_deref().unwrap_or(&[]));
            t.floats(&format!("{entry}.place"), &a.place, &b.place);
            t.floats(&format!("{entry}.bearing"), &[a.bearing], &[b.bearing]);
            t.floats(&format!("{entry}.distance"), &[a.distance], &[b.distance]);
        }
    }
}

impl Parts for WithMap<'_> {
    fn space(&mut self) -> Answer<bool> {
        self.rec.space()
    }
    fn map_moment(&mut self, seen: &[Sighting], heard: &[[f64; 2]], lit: &Rays) -> Answer<()> {
        self.rec.map_moment(seen, heard, lit)?;
        match self.map.as_mut() {
            Some(map) => Space::moment(map, seen, heard, lit),
            None => Ok(()),
        }
    }
    fn thing_at(&mut self, place: &[f64], body: [f64; 2], heading: f64) -> Answer<Option<Thing>> {
        let theirs = self.rec.thing_at(place, body, heading)?;
        let Some(map) = self.map.as_mut() else { return Ok(theirs) };
        let ours = Space::thing_at(map, place, body, heading)?;
        self.things("map.thing_at", &ours, &theirs);
        Ok(ours)
    }
    fn sheet(&mut self, kind: i64) -> Answer<Vec<f64>> {
        let theirs = self.rec.sheet(kind)?;
        let Some(map) = self.map.as_mut() else { return Ok(theirs) };
        let ours = Space::sheet(map, kind)?;
        self.rec.tally.floats("map.sheet", &ours, &theirs);
        Ok(ours)
    }
    fn centers(&mut self) -> Answer<Vec<f64>> {
        let theirs = self.rec.centers()?;
        let Some(map) = self.map.as_ref() else { return Ok(theirs) };
        let ours = Space::centers(map);
        self.rec.tally.floats("map.centers", &ours, &theirs);
        Ok(ours)
    }
    fn map_looks(&mut self) -> Answer<bool> {
        let theirs = self.rec.map_looks()?;
        if let Some(map) = self.map.as_ref() {
            self.rec.tally.same("map.looks", map.groups.len() > 1, theirs);
        }
        Ok(theirs)
    }
    fn focus(&mut self) -> Answer<Option<(bool, Vec<f64>)>> {
        self.rec.focus()
    }
    fn retune_need(&mut self, need: f64) -> Answer<()> {
        self.rec.retune_need(need)
    }
    fn pending_feedback(&mut self) -> Answer<bool> {
        self.rec.pending_feedback()
    }
    fn live(&mut self, row: &[f64], reward: Option<f64>, lesson: Option<(i64, f64)>) -> Answer<i64> {
        self.rec.live(row, reward, lesson)
    }
    fn act(&mut self, row: &[f64]) -> Answer<i64> {
        self.rec.act(row)
    }
    fn mode(&mut self) -> Answer<i64> {
        self.rec.mode()
    }
    fn updates(&mut self) -> Answer<i64> {
        if self.mid.is_none() {
            if let Some(map) = &self.map {
                // the map as the glue leaves it, before the brain lives the moment
                let mut part = Named::new();
                map.export(&mut part);
                self.mid = Some(part);
            }
        }
        self.rec.updates()
    }
    fn say(&mut self, row: &[f64]) -> Answer<(Vec<f64>, Option<i64>)> {
        self.rec.say(row)
    }
    fn bound(&mut self) -> Answer<Option<i64>> {
        self.rec.bound()
    }
    fn surprise(&mut self) -> Answer<Option<f64>> {
        self.rec.surprise()
    }
}

/// The recorded store with the core's `LongTerm` answering: the words written compared with the
/// recorded ones, the words held and the count compared with the recorded ones.
pub struct WithWords<'a> {
    pub rec: Recorded<'a>,
    pub words: Option<LongTerm>,
}

impl Store for WithWords<'_> {
    fn moment(&mut self) -> Answer<()> {
        self.rec.moment()?;
        match self.words.as_mut() {
            Some(w) => Store::moment(w),
            None => Ok(()),
        }
    }
    fn write(&mut self, code: &[f64]) -> Answer<()> {
        self.rec.write(code)?;
        match self.words.as_mut() {
            Some(w) => Store::write(w, code),
            None => Ok(()),
        }
    }
    fn held(&mut self) -> Answer<Vec<(Vec<f64>, f64)>> {
        let theirs = self.rec.held()?;
        let Some(w) = self.words.as_mut() else { return Ok(theirs) };
        let ours = Store::held(w)?;
        let flat = |h: &Vec<(Vec<f64>, f64)>| -> (Vec<f64>, Vec<f64>) {
            (h.iter().flat_map(|(v, _)| v.clone()).collect(), h.iter().map(|(_, d)| *d).collect())
        };
        let ((ov, od), (tv, td)) = (flat(&ours), flat(&theirs));
        self.rec.tally.floats("voice.held.values", &ov, &tv);
        self.rec.tally.floats("voice.held.deep", &od, &td);
        Ok(ours)
    }
    fn count(&mut self) -> Answer<i64> {
        let theirs = self.rec.count()?;
        let Some(w) = self.words.as_mut() else { return Ok(theirs) };
        let ours = Store::count(w)?;
        self.rec.tally.same("voice.count", ours, theirs);
        Ok(ours)
    }
}

impl Recorded<'_> {
    fn finish_parts(&mut self) {
        for what in ["map", "thing_at", "sheet", "retune", "act", "say"] {
            self.made(what);
        }
    }

    fn finish_store(&mut self) {
        for what in ["store.moment", "store.write", "store.held"] {
            self.made(what);
        }
    }

    fn made(&mut self, what: &'static str) {
        let made = self.e.i64(&format!("{what}.count")).unwrap_or(0) as usize;
        let ours = self.counts.get(what).copied().unwrap_or(0);
        self.tally.same(&format!("calls.{what}"), ours, made);
    }
}
