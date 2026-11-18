//! JSON text as Python's `json.dumps` writes it (``", "`` and ``": "`` between items, a float as
//! its `repr`), for the record a world's state carries (`World.state`'s ``record``), so a world
//! made in the crate keeps the same bytes as one made in Python.

use serde_json::Value;

/// `repr(x)` of a float: the shortest digits that read back to ``x``, in fixed notation where the
/// decimal point falls within 16 digits of them (with ``.0`` for a whole number), else as
/// ``d.ddde±XX``.
pub fn float_repr(x: f64) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    if x.is_infinite() {
        return if x > 0.0 { "Infinity".into() } else { "-Infinity".into() };
    }
    if x == 0.0 {
        return if x.is_sign_negative() { "-0.0".into() } else { "0.0".into() };
    }
    let sci = format!("{:e}", x.abs());
    let (mantissa, exp) = sci.split_once('e').unwrap();
    let exp: i32 = exp.parse().unwrap();
    let digits: String = mantissa.chars().filter(|c| *c != '.').collect();
    let decpt = exp + 1;
    let n = digits.len() as i32;
    let body = if decpt <= -4 || decpt > 16 {
        let mut s = digits[..1].to_string();
        if n > 1 {
            s.push('.');
            s.push_str(&digits[1..]);
        }
        let e = decpt - 1;
        format!("{s}e{}{:02}", if e < 0 { '-' } else { '+' }, e.abs())
    } else if decpt <= 0 {
        format!("0.{}{}", "0".repeat((-decpt) as usize), digits)
    } else if decpt >= n {
        format!("{}{}.0", digits, "0".repeat((decpt - n) as usize))
    } else {
        format!("{}.{}", &digits[..decpt as usize], &digits[decpt as usize..])
    };
    if x < 0.0 { format!("-{body}") } else { body }
}

/// A string as `json.dumps` escapes it (``ensure_ascii``).
pub fn string(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '\u{08}' => out.push_str("\\b"),
            '\u{0c}' => out.push_str("\\f"),
            c if (c as u32) < 0x20 || (c as u32) > 0x7e => {
                let mut buf = [0u16; 2];
                for unit in c.encode_utf16(&mut buf) {
                    out.push_str(&format!("\\u{unit:04x}"));
                }
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// `json.dumps(value, sort_keys=True)`.
pub fn dumps_sorted(v: &Value) -> String {
    match v {
        Value::Array(items) => format!("[{}]", items.iter().map(dumps_sorted).collect::<Vec<_>>().join(", ")),
        Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort();
            format!("{{{}}}", keys.iter().map(|k| format!("{}: {}", string(k), dumps_sorted(&map[*k]))).collect::<Vec<_>>().join(", "))
        }
        _ => dumps(v),
    }
}

/// `json.dumps(value)`.
pub fn dumps(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => if *b { "true".into() } else { "false".into() },
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                i.to_string()
            } else if let Some(u) = n.as_u64() {
                u.to_string()
            } else {
                float_repr(n.as_f64().unwrap_or(f64::NAN))
            }
        }
        Value::String(s) => string(s),
        Value::Array(items) => format!("[{}]", items.iter().map(dumps).collect::<Vec<_>>().join(", ")),
        Value::Object(map) => format!("{{{}}}", map.iter().map(|(k, v)| format!("{}: {}", string(k), dumps(v)))
            .collect::<Vec<_>>().join(", ")),
    }
}

#[cfg(test)]
mod tests {
    use super::float_repr;

    #[test]
    fn floats_read_as_python_writes_them() {
        for (x, s) in [(1e-05, "1e-05"), (0.0001, "0.0001"), (1e16, "1e+16"), (1234567890123456.0, "1234567890123456.0"),
                       (240.0, "240.0"), (0.2, "0.2"), (-3.5, "-3.5"), (0.1 + 0.2, "0.30000000000000004"),
                       (1.5e-07, "1.5e-07"), (123456789012345678.0, "1.2345678901234568e+17"), (0.0, "0.0")] {
            assert_eq!(float_repr(x), s, "{x}");
        }
    }
}
