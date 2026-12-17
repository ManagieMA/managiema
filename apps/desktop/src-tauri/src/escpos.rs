//! Minimal ESC/POS encoder for 58/80 mm thermal printers and cash drawers.
//! Bytes are written to a TCP print server (`tcp://host:9100`), a device node
//! (`/dev/usb/lp0`) or a plain file (`file:/tmp/receipt.bin`) for diagnostics.

use std::io::Write;
use std::net::TcpStream;
use std::time::Duration;

pub const ESC: u8 = 0x1B;
pub const GS: u8 = 0x1D;

/// Encode lines as ESC/POS bytes: init, optional UTF-8 text lines, feed, cut, drawer pulse.
pub fn encode(lines: &[String], open_drawer: bool, cut: bool, codepage: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(256 + lines.len() * 32);
    out.extend_from_slice(&[ESC, b'@']); // init
    // Character code table: 16 = WPC1252 (Latin), 22 = CP864 (Arabic), 18 = CP852, 0 = CP437.
    let table: u8 = match codepage.to_ascii_lowercase().as_str() {
        "cp1252" | "latin" => 16,
        "cp864" | "arabic" => 22,
        "cp852" => 18,
        _ => 0,
    };
    if table != 0 {
        out.extend_from_slice(&[ESC, b't', table]);
    }
    for line in lines {
        let clean: String = line.chars().map(|c| if c == '\n' || c == '\r' { ' ' } else { c }).collect();
        out.extend_from_slice(clean.as_bytes());
        out.push(b'\n');
    }
    out.extend_from_slice(&[ESC, b'd', 3]); // feed 3 lines
    if cut {
        out.extend_from_slice(&[GS, b'V', 66, 0]); // partial cut
    }
    if open_drawer {
        out.extend_from_slice(&[ESC, b'p', 0, 25, 250]); // drawer kick pin 2, 50ms on / 500ms off
    }
    out
}

/// Send encoded bytes to the configured target. Returns the number of bytes written.
pub fn send(target: &str, bytes: &[u8]) -> Result<usize, String> {
    if let Some(rest) = target.strip_prefix("tcp://") {
        let addr = if rest.contains(':') { rest.to_string() } else { format!("{rest}:9100") };
        let mut stream = TcpStream::connect(&addr).map_err(|e| format!("printer tcp {addr}: {e}"))?;
        stream.set_write_timeout(Some(Duration::from_secs(5))).ok();
        stream.write_all(bytes).map_err(|e| format!("printer write: {e}"))?;
        stream.flush().ok();
        return Ok(bytes.len());
    }
    let path = target.strip_prefix("file:").unwrap_or(target);
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| format!("printer file {path}: {e}"))?;
    file.write_all(bytes).map_err(|e| format!("printer write: {e}"))?;
    Ok(bytes.len())
}
