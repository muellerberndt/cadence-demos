//! The glue's questions answered by a brain held in the native core (`cadence_core`'s `Brain`,
//! each part under its Python attribute's name, with the spine's moment): the map
//! (`brain.space`), the focus (`brain.orienting.focus`), the arousal's need, the spine's
//! `pending_feedback`, `live`, `act`, `last_arousal` and `say`, the lessons' counts
//! (`brain.learner.updates + brain.basal_ganglia.updates`), the bound records' count and where
//! the said sound came from, and the moment's surprise.

use crate::herd::Space;
use crate::mind::{fault, Answer, Fault, Parts, MODES, ROUTINE};
use crate::senses::{Rays, Sighting, Thing};
use cadence_core::parts::brain::{Brain, Lesson};
use cadence_core::parts::map::Map;

fn missing(part: &str) -> Fault {
    Fault::Error(format!("'Brain' object has no part {part}"))
}

fn map(brain: &mut Brain) -> Answer<&mut Map> {
    brain.space.as_mut().ok_or_else(|| missing("space"))
}

impl Parts for Brain {
    fn space(&mut self) -> Answer<bool> {
        Ok(self.space.is_some())
    }
    fn map_moment(&mut self, seen: &[Sighting], heard: &[[f64; 2]], lit: &Rays) -> Answer<()> {
        Space::moment(map(self)?, seen, heard, lit)
    }
    fn thing_at(&mut self, place: &[f64], body: [f64; 2], heading: f64) -> Answer<Option<Thing>> {
        Space::thing_at(map(self)?, place, body, heading)
    }
    fn sheet(&mut self, kind: i64) -> Answer<Vec<f64>> {
        Space::sheet(map(self)?, kind)
    }
    fn centers(&mut self) -> Answer<Vec<f64>> {
        Ok(Space::centers(map(self)?))
    }
    fn map_looks(&mut self) -> Answer<bool> {
        Ok(map(self)?.groups.len() > 1)
    }
    fn focus(&mut self) -> Answer<Option<(bool, Vec<f64>)>> {
        // `brain.focus`: the orienting's focus, None without orienting
        Ok(self.orienting.as_ref().and_then(|o| o.focus.as_ref()).map(|f| (f.turned, f.place.clone())))
    }
    fn retune_need(&mut self, need: f64) -> Answer<()> {
        // `retune(arousal={"need": need})` installs the need and, for a brain whose recall memory
        // is paid by position (Wild's), changes nothing else; its check of the value is the
        // arousal's (`_real("need", low=0.0)`)
        let arousal = self.arousal.as_mut().ok_or("retune cannot enable or disable arousal; compose it at construction")?;
        if !need.is_finite() || need < 0.0 {
            return Err(Fault::Error("need is outside its range".into()));
        }
        arousal.config.need = need;
        Ok(())
    }
    fn pending_feedback(&mut self) -> Answer<bool> {
        Ok(Brain::pending_feedback(self))
    }
    fn live(&mut self, row: &[f64], reward: Option<f64>, lesson: Option<(i64, f64)>) -> Answer<i64> {
        let action = match lesson {
            None => Brain::live(self, row, reward, None, None, None),
            Some((shown, weight)) => {
                // `lesson=(one_hot(shown), [weight])`, one row of the motor's actions
                let n = self.motor.len(); // one motor slot: a neuron an action
                let mut targets = vec![0.0; n];
                let at = usize::try_from(shown).ok().filter(|&a| a < n)
                    .ok_or_else(|| Fault::Error(format!("no action {shown} to be shown")))?;
                targets[at] = 1.0;
                Brain::live_with_lesson(self, row, reward, None, None, None,
                                        Some(Lesson { targets: &targets, weights: Some(&[weight]) }))
            }
        }.map_err(fault)?;
        action.first().copied().ok_or_else(|| Fault::Error("live gave no action".into()))
    }
    fn act(&mut self, row: &[f64]) -> Answer<i64> {
        let action = Brain::act(self, row, false).map_err(fault)?;
        action.first().copied().ok_or_else(|| Fault::Error("act gave no action".into()))
    }
    fn mode(&mut self) -> Answer<i64> {
        // `(brain.last_arousal or {}).get("mode", "routine")`
        Ok(match self.last_arousal() {
            Some(last) => MODES.iter().position(|m| *m == last.mode).map(|i| i as i64)
                .ok_or_else(|| Fault::Error(format!("no mode {}", last.mode)))?,
            None => ROUTINE,
        })
    }
    fn updates(&mut self) -> Answer<i64> {
        let learner = self.learner.as_ref().ok_or_else(|| missing("learner"))?;
        let actor = self.basal_ganglia.as_ref().ok_or_else(|| missing("basal_ganglia"))?;
        Ok(learner.updates + actor.updates)
    }
    fn say(&mut self, row: &[f64]) -> Answer<(Vec<f64>, Option<i64>)> {
        let code = Brain::say(self, row).map_err(fault)?;
        let from = self.bound.as_ref().and_then(|b| b.said_from.first().copied()).filter(|&f| f >= 0);
        Ok((code, from))
    }
    fn bound(&mut self) -> Answer<Option<i64>> {
        Ok(self.bound.as_ref().map(|b| b.store.count as i64))
    }
    fn surprise(&mut self) -> Answer<Option<f64>> {
        Ok(self.surprise.as_ref().map(|s| s.moment()[0]))
    }
}
