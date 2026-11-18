//! What a world logs as it steps (`World.events`, `World.counts`): events as JSON objects in
//! the order the Python appends them, and the counts as `World._zero_counts` lays them out
//! (numbers, a dict of deaths by cause, the ages at death, arrays by mind and action), added to
//! as the Python adds. Both cross as JSON; a replay compares them by value.

use serde_json::{json, Map, Value};

use super::genes::ZERO_COUNTS;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Log {
    pub events: Vec<Value>,
    pub counts: Value,
}

impl Log {
    /// An empty log: no events, the counts at zero for a world of ``kinds`` plant kinds.
    pub fn new(kinds: usize) -> Log {
        Log { events: Vec::new(), counts: zero_counts(kinds) }
    }

    /// One event: its fields in order (``what`` first, as the Python writes it).
    pub fn event(&mut self, fields: Vec<(&str, Value)>) {
        let mut map = Map::new();
        for (k, v) in fields {
            map.insert(k.to_string(), v);
        }
        self.events.push(Value::Object(map));
    }

    /// An integer count added to (``counts[name] += by``).
    pub fn add(&mut self, name: &str, by: i64) {
        let v = self.counts.get_mut(name).expect("a count the Python keeps");
        *v = json!(v.as_i64().unwrap_or(0) + by);
    }

    /// A float count added to, in the Python's order (``counts[name] += by``).
    pub fn add_f(&mut self, name: &str, by: f64) {
        let v = self.counts.get_mut(name).expect("a count the Python keeps");
        *v = json!(v.as_f64().unwrap_or(0.0) + by);
    }

    /// An entry of an array count added to (``counts[name][index...] += by``), int or float as
    /// the array holds.
    pub fn add_at(&mut self, name: &str, index: &[usize], by: f64) {
        let mut v = self.counts.get_mut(name).expect("a count the Python keeps");
        for &i in index {
            v = v.get_mut(i).expect("an index inside the count");
        }
        *v = if v.is_i64() || v.is_u64() { json!(v.as_i64().unwrap_or(0) + by as i64) } else { json!(v.as_f64().unwrap_or(0.0) + by) };
    }

    /// A death counted by its cause.
    pub fn died(&mut self, cause: &str) {
        let v = &mut self.counts["deaths"][cause];
        *v = json!(v.as_i64().unwrap_or(0) + 1);
    }

    /// An age at death kept.
    pub fn age(&mut self, seconds: f64) {
        if let Some(a) = self.counts["ages"].as_array_mut() {
            a.push(json!(seconds));
        }
    }

    /// The events taken (``take_events``).
    pub fn take_events(&mut self) -> Vec<Value> {
        std::mem::take(&mut self.events)
    }
}

/// `World._zero_counts` for ``kinds`` plant kinds (its ``bites``: three minds by kinds).
pub fn zero_counts(kinds: usize) -> Value {
    let mut v: Value = serde_json::from_str(ZERO_COUNTS).expect("the counts' layout");
    v["bites"] = json!(vec![vec![0i64; kinds]; 3]);
    v
}
