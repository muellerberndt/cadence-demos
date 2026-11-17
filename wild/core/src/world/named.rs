//! Reading a world's scalars from named arrays as Python writes them: a number may cross as an
//! int64 or a float64 (a preset may write `2` or `2.0`), a flag as a bool or an int.

use cadence_core::state::{Array, Error, Kind, Named};

/// A float, from a float64 or an int64 scalar.
pub fn num(named: &Named, name: &str) -> Result<f64, Error> {
    let a = named.get(name)?;
    match a.kind {
        Kind::F64 => a.f64s().and_then(|v| v.first().copied()).ok_or_else(|| Error::Shape(name.into())),
        Kind::I64 => a.i64s().and_then(|v| v.first().copied()).map(|v| v as f64).ok_or_else(|| Error::Shape(name.into())),
        Kind::Bool => a.bools().and_then(|v| v.first().copied()).map(|v| v as i64 as f64).ok_or_else(|| Error::Shape(name.into())),
        Kind::U64 => Err(Error::Shape(name.into())),
    }
}

/// An int, from an int64 scalar or a float64 that holds a whole number.
pub fn int(named: &Named, name: &str) -> Result<i64, Error> {
    let a = named.get(name)?;
    match a.kind {
        Kind::I64 => a.i64s().and_then(|v| v.first().copied()).ok_or_else(|| Error::Shape(name.into())),
        Kind::Bool => a.bools().and_then(|v| v.first().copied()).map(|v| v as i64).ok_or_else(|| Error::Shape(name.into())),
        _ => {
            let x = num(named, name)?;
            if x.fract() == 0.0 {
                Ok(x as i64)
            } else {
                Err(Error::Shape(name.into()))
            }
        }
    }
}

/// A flag, from a bool or an int scalar.
pub fn flag(named: &Named, name: &str) -> Result<bool, Error> {
    let a = named.get(name)?;
    match a.kind {
        Kind::Bool => a.bools().and_then(|v| v.first().copied()).ok_or_else(|| Error::Shape(name.into())),
        _ => Ok(int(named, name)? != 0),
    }
}

/// Text that crosses as an int64 array of its UTF-8 bytes (JSON: events, counts).
pub fn text(named: &Named, name: &str) -> Result<String, Error> {
    let bytes: Vec<u8> = named.i64s(name)?.into_iter().map(|b| b as u8).collect();
    String::from_utf8(bytes).map_err(|_| Error::Name)
}

/// Text as an int64 array of its UTF-8 bytes.
pub fn put_text(out: &mut Named, name: &str, value: &str) {
    let bytes: Vec<i64> = value.bytes().map(|b| b as i64).collect();
    out.put(name, Array::from_i64(&[bytes.len()], &bytes));
}
