//! Minimal ESC/POS encoder for 58/80 mm thermal printers and cash drawers.
//!
//! Supported transports:
//! - `tcp://host[:port]` (default port 9100, bounded connect/read/write timeouts)
//! - allow-listed Linux device nodes (`/dev/usb/lpN`, `/dev/lpN`, `/dev/ttyUSBN`, `/dev/ttySN`)
//! - `file:...` for diagnostics only in debug/test builds (never in release)

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::net::{Shutdown, SocketAddr, TcpStream, ToSocketAddrs};
use std::path::PathBuf;
use std::time::Duration;

pub const ESC: u8 = 0x1B;
pub const GS: u8 = 0x1D;

pub const MAX_LINES: usize = 256;
pub const MAX_LINE_BYTES: usize = 2048;
pub const MAX_TARGET_LEN: usize = 512;

const MAX_LOGO_WIDTH: u32 = 576;
const MAX_LOGO_HEIGHT: u32 = 1024;
const MAX_LOGO_BASE64_LEN: usize = 160_000;
const TCP_CONNECT_TIMEOUT: Duration = Duration::from_secs(3);
const TCP_IO_TIMEOUT: Duration = Duration::from_secs(5);

/// 1-bit packed MSB-first row-major monochrome raster image.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RasterImage {
    pub width: u32,
    pub height: u32,
    pub data_base64: String,
}

/// Parsed, validated printer transport target.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PrinterTarget {
    Tcp {
        host: String,
        port: u16,
    },
    Device(PathBuf),
    #[cfg(any(test, debug_assertions))]
    File(PathBuf),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Codepage {
    Cp1252,
    Cp864,
    Cp852,
}

impl Codepage {
    fn parse(name: &str) -> Result<Self, String> {
        let normalized = name.trim().to_ascii_lowercase();
        match normalized.as_str() {
            "cp1252" | "windows-1252" | "windows1252" | "latin" | "latin1" => Ok(Self::Cp1252),
            "cp864" | "ibm864" | "arabic" => Ok(Self::Cp864),
            "cp852" | "ibm852" | "latin2" => Ok(Self::Cp852),
            _ => Err(format!(
                "unsupported codepage '{name}' (supported: cp1252, cp864, cp852)"
            )),
        }
    }

    /// ESC t n character table selector (0 = CP437, which we deliberately do not fall back to).
    fn escpos_table(self) -> u8 {
        match self {
            Self::Cp1252 => 16,
            Self::Cp864 => 22,
            Self::Cp852 => 18,
        }
    }

    fn encode_char(self, ch: char) -> u8 {
        match self {
            Self::Cp1252 => encode_cp1252(ch),
            Self::Cp864 => encode_cp864(ch),
            Self::Cp852 => lookup_table(CP852_TABLE, ch).unwrap_or(b'?'),
        }
    }
}

fn lookup_table(table: &[(u32, u8)], ch: char) -> Option<u8> {
    let cp = ch as u32;
    table
        .binary_search_by_key(&cp, |&(codepoint, _)| codepoint)
        .ok()
        .map(|idx| table[idx].1)
}

/// Transcode a single character to Windows-1252 using encoding_rs.
/// Unrepresentable characters become `?` (never numeric character references).
fn encode_cp1252(ch: char) -> u8 {
    if ch.is_ascii() {
        return ch as u8;
    }
    let mut utf8 = [0u8; 4];
    let s = ch.encode_utf8(&mut utf8);
    let (encoded, _encoding, had_errors) = encoding_rs::WINDOWS_1252.encode(s);
    if had_errors || encoded.len() != 1 {
        b'?'
    } else {
        encoded[0]
    }
}

/// CP864 (Arabic) single-byte mapping. Exact table derived from the IBM864 code page,
/// plus aliases for unshaped Arabic base letters to their isolated CP864 presentation forms.
fn encode_cp864(ch: char) -> u8 {
    // CP864's byte 0x25 is the Arabic percent sign glyph; use it for ASCII '%' too.
    if ch == '%' {
        return 0x25;
    }
    if let Some(byte) = cp864_base_arabic(ch) {
        return byte;
    }
    lookup_table(CP864_TABLE, ch).unwrap_or(b'?')
}

/// Map standard Arabic letters (U+0621..U+064A) to the CP864 byte holding their
/// isolated presentation form (or the closest available form in the code page).
fn cp864_base_arabic(ch: char) -> Option<u8> {
    Some(match ch {
        '\u{0621}' => 0xC1, // ء -> FE80
        '\u{0622}' => 0xC2, // آ -> FE81
        '\u{0623}' => 0xC3, // أ -> FE83
        '\u{0624}' => 0xC4, // ؤ -> FE85
        // CP864 has no presentation form for إ; fall back to isolated alef.
        '\u{0625}' => 0xC7,
        // CP864 only has the initial form of ئ (FE8B).
        '\u{0626}' => 0xC6,
        '\u{0627}' => 0xC7, // ا -> FE8D
        '\u{0628}' => 0xA9, // ب -> FE8F
        '\u{0629}' => 0xC9, // ة -> FE93
        '\u{062A}' => 0xAA, // ت -> FE95
        '\u{062B}' => 0xAB, // ث -> FE99
        '\u{062C}' => 0xAD, // ج -> FE9D
        '\u{062D}' => 0xAE, // ح -> FEA1
        '\u{062E}' => 0xAF, // خ -> FEA5
        '\u{062F}' => 0xCF, // د -> FEA9
        '\u{0630}' => 0xD0, // ذ -> FEAB
        '\u{0631}' => 0xD1, // ر -> FEAD
        '\u{0632}' => 0xD2, // ز -> FEAF
        '\u{0633}' => 0xBC, // س -> FEB1
        '\u{0634}' => 0xBD, // ش -> FEB5
        '\u{0635}' => 0xBE, // ص -> FEB9
        '\u{0636}' => 0xEB, // ض -> FEBD
        '\u{0637}' => 0xD7, // ط -> FEC1
        '\u{0638}' => 0xD8, // ظ -> FEC5
        '\u{0639}' => 0xDF, // ع -> FEC9
        '\u{063A}' => 0xEE, // غ -> FECD
        '\u{0641}' => 0xBA, // ف -> FED1
        '\u{0642}' => 0xF8, // ق -> FED5
        '\u{0643}' => 0xFC, // ك -> FED9
        '\u{0644}' => 0xFB, // ل -> FEDD
        '\u{0645}' => 0xEF, // م -> FEE1
        '\u{0646}' => 0xF2, // ن -> FEE5
        '\u{0647}' => 0xF3, // ه -> FEE9
        '\u{0648}' => 0xE8, // و -> FEED
        '\u{0649}' => 0xE9, // ى -> FEEF
        '\u{064A}' => 0xFD, // ي -> FEF1
        _ => return None,
    })
}

/// Replace control characters (C0 0x00..=0x1F, DEL 0x7F, C1 0x80..=0x9F) with spaces so
/// user-provided text cannot inject ESC/POS command bytes into the stream.
fn sanitize_line(line: &str) -> String {
    line.chars()
        .map(|ch| {
            let cp = ch as u32;
            if cp <= 0x1F || cp == 0x7F || (0x80..=0x9F).contains(&cp) {
                ' '
            } else {
                ch
            }
        })
        .collect()
}

/// Encode a 1-bit raster logo as a centered `GS v 0` raster command.
pub fn encode_raster_logo(logo: &RasterImage) -> Result<Vec<u8>, String> {
    if logo.width == 0 || logo.width > MAX_LOGO_WIDTH {
        return Err(format!(
            "logo width must be 1..={MAX_LOGO_WIDTH} (got {})",
            logo.width
        ));
    }
    if logo.height == 0 || logo.height > MAX_LOGO_HEIGHT {
        return Err(format!(
            "logo height must be 1..={MAX_LOGO_HEIGHT} (got {})",
            logo.height
        ));
    }
    if logo.data_base64.len() > MAX_LOGO_BASE64_LEN {
        return Err("logo payload is too large".into());
    }
    let width_bytes = (logo.width as usize + 7) / 8;
    let expected_len = width_bytes
        .checked_mul(logo.height as usize)
        .ok_or_else(|| "logo dimensions overflow".to_string())?;
    let data = base64::engine::general_purpose::STANDARD
        .decode(logo.data_base64.as_bytes())
        .map_err(|e| format!("invalid logo base64: {e}"))?;
    if data.len() != expected_len {
        return Err(format!(
            "logo payload length is {} bytes, expected {expected_len} bytes for {}x{} (1-bit packed)",
            data.len(),
            logo.width,
            logo.height
        ));
    }

    let width_bytes_u16 = width_bytes as u16;
    let height_u16 = logo.height as u16;
    let mut out = Vec::with_capacity(11 + data.len());
    out.extend_from_slice(&[ESC, b'a', 1]); // center alignment
    out.extend_from_slice(&[
        GS,
        b'v',
        b'0',
        0,
        (width_bytes_u16 & 0xFF) as u8,
        (width_bytes_u16 >> 8) as u8,
        (height_u16 & 0xFF) as u8,
        (height_u16 >> 8) as u8,
    ]);
    out.extend_from_slice(&data);
    out.extend_from_slice(&[ESC, b'a', 0]); // left alignment for text
    Ok(out)
}

/// Encode lines as ESC/POS bytes: init, codepage select, optional logo, text lines, feed,
/// cut, and optional drawer pulse. Returns an error for unsupported codepages or oversized input.
pub fn encode(
    lines: &[String],
    open_drawer: bool,
    cut: bool,
    codepage: &str,
    logo: Option<&RasterImage>,
) -> Result<Vec<u8>, String> {
    if lines.len() > MAX_LINES {
        return Err(format!(
            "too many lines ({} > maximum {MAX_LINES})",
            lines.len()
        ));
    }
    let codepage = Codepage::parse(codepage)?;
    let logo_bytes = match logo {
        Some(image) => Some(encode_raster_logo(image)?),
        None => None,
    };

    let mut out =
        Vec::with_capacity(256 + lines.len() * 32 + logo_bytes.as_ref().map_or(0, Vec::len));
    out.extend_from_slice(&[ESC, b'@']); // init
    out.extend_from_slice(&[ESC, b't', codepage.escpos_table()]);

    if let Some(logo_bytes) = logo_bytes {
        out.extend_from_slice(&logo_bytes);
    }

    for line in lines {
        if line.len() > MAX_LINE_BYTES {
            return Err(format!(
                "line too long ({} bytes > maximum {MAX_LINE_BYTES})",
                line.len()
            ));
        }
        for ch in sanitize_line(line).chars() {
            out.push(codepage.encode_char(ch));
        }
        out.push(b'\n');
    }

    out.extend_from_slice(&[ESC, b'd', 3]); // feed 3 lines
    if cut {
        out.extend_from_slice(&[GS, b'V', 66, 0]); // partial cut
    }
    if open_drawer {
        out.extend_from_slice(&[ESC, b'p', 0, 25, 250]); // drawer kick pin 2, 50ms on / 500ms off
    }
    Ok(out)
}

/// Build a standalone drawer pulse: ESC @ (init) + ESC p pin on_ms off_ms, with no feed.
pub fn encode_drawer_pulse(pin: u8, on_ms: u8, off_ms: u8) -> Result<Vec<u8>, String> {
    if pin > 1 {
        return Err(format!("drawer pin must be 0 or 1 (got {pin})"));
    }
    if on_ms == 0 || off_ms == 0 {
        return Err("drawer pulse timings must be between 1 and 255 (2ms units)".into());
    }
    Ok(vec![ESC, b'@', ESC, b'p', pin, on_ms, off_ms])
}

pub const DEFAULT_DRAWER_PIN: u8 = 0;
pub const DEFAULT_DRAWER_ON_MS: u8 = 25;
pub const DEFAULT_DRAWER_OFF_MS: u8 = 250;

/// Send only init + drawer pulse to the printer target. Returns the number of bytes written.
pub fn open_drawer_pulse(target: &str, pin: u8, on_ms: u8, off_ms: u8) -> Result<usize, String> {
    let bytes = encode_drawer_pulse(pin, on_ms, off_ms)?;
    send(target, &bytes)
}

fn validate_target_text(target: &str) -> Result<&str, String> {
    if target.len() > MAX_TARGET_LEN {
        return Err(format!(
            "printer target is too long ({} bytes > maximum {MAX_TARGET_LEN})",
            target.len()
        ));
    }
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return Err("printer target is empty".into());
    }
    if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("printer target contains invalid whitespace or control characters".into());
    }
    Ok(trimmed)
}

fn is_allowed_device_path(path: &str) -> bool {
    let rest = if let Some(r) = path.strip_prefix("/dev/usb/lp") {
        r
    } else if let Some(r) = path.strip_prefix("/dev/ttyUSB") {
        r
    } else if let Some(r) = path.strip_prefix("/dev/ttyS") {
        r
    } else if let Some(r) = path.strip_prefix("/dev/lp") {
        r
    } else {
        return false;
    };
    !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit())
}

fn is_valid_hostname(host: &str) -> bool {
    if host.is_empty() || host.len() > 253 {
        return false;
    }
    if host.starts_with('.') || host.ends_with('.') || host.contains("..") {
        return false;
    }
    host.bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-' || b == b'_')
}

fn is_valid_ipv6_literal(host: &str) -> bool {
    !host.is_empty()
        && host.len() <= 45
        && host
            .bytes()
            .all(|b| b.is_ascii_hexdigit() || b == b':' || b == b'.')
}

fn parse_tcp_target(rest: &str) -> Result<PrinterTarget, String> {
    if rest.is_empty() {
        return Err("tcp target is missing a host".into());
    }
    if rest
        .chars()
        .any(|c| c.is_whitespace() || c.is_control() || matches!(c, '/' | '?' | '#' | '@' | '\\'))
    {
        return Err("tcp target contains an invalid character".into());
    }

    let (host, port_str) = if let Some(after_bracket) = rest.strip_prefix('[') {
        let end = after_bracket
            .find(']')
            .ok_or_else(|| "tcp target has an unterminated IPv6 host".to_string())?;
        let host = &after_bracket[..end];
        if !is_valid_ipv6_literal(host) {
            return Err(format!("invalid tcp host '{host}'"));
        }
        let remainder = &after_bracket[end + 1..];
        if remainder.is_empty() {
            (host, None)
        } else if let Some(port) = remainder.strip_prefix(':') {
            (host, Some(port))
        } else {
            return Err("tcp target has invalid characters after ']'".into());
        }
    } else if let Some((host, port)) = rest.rsplit_once(':') {
        if host.is_empty() {
            return Err("tcp target is missing a host".into());
        }
        if host.contains(':') {
            return Err("tcp target has too many ':' separators (bracket IPv6 addresses)".into());
        }
        if !is_valid_hostname(host) {
            return Err(format!("invalid tcp host '{host}'"));
        }
        (host, Some(port))
    } else {
        if !is_valid_hostname(rest) {
            return Err(format!("invalid tcp host '{rest}'"));
        }
        (rest, None)
    };

    let port: u16 = match port_str {
        Some(p) => {
            if p.is_empty() || p.len() > 5 || !p.bytes().all(|b| b.is_ascii_digit()) {
                return Err(format!("invalid tcp port '{p}'"));
            }
            let parsed: u32 = p.parse().map_err(|_| format!("invalid tcp port '{p}'"))?;
            if !(1..=65535).contains(&parsed) {
                return Err(format!("tcp port must be in 1..=65535 (got {parsed})"));
            }
            parsed as u16
        }
        None => 9100,
    };

    Ok(PrinterTarget::Tcp {
        host: host.to_string(),
        port,
    })
}

fn parse_target_with(target: &str, allow_file: bool) -> Result<PrinterTarget, String> {
    let trimmed = validate_target_text(target)?;

    if let Some(rest) = trimmed.strip_prefix("tcp://") {
        return parse_tcp_target(rest);
    }

    if trimmed.starts_with("file:") {
        #[cfg(any(test, debug_assertions))]
        {
            if allow_file {
                let path = &trimmed["file:".len()..];
                if path.is_empty() {
                    return Err("file target is missing a path".into());
                }
                return Ok(PrinterTarget::File(PathBuf::from(path)));
            }
        }
        let _ = allow_file;
        return Err(
            "file: printer targets are disabled in release builds; use tcp://host[:port] or an allow-listed device path"
                .into(),
        );
    }

    if is_allowed_device_path(trimmed) {
        return Ok(PrinterTarget::Device(PathBuf::from(trimmed)));
    }

    Err(format!(
        "unsupported printer target '{trimmed}': expected tcp://host[:port] or an allowed device (/dev/usb/lpN, /dev/lpN, /dev/ttyUSBN, /dev/ttySN)"
    ))
}

/// Parse and validate a printer target string.
pub fn parse_target(target: &str) -> Result<PrinterTarget, String> {
    parse_target_with(target, cfg!(any(test, debug_assertions)))
}

fn tcp_connect(host: &str, port: u16) -> Result<TcpStream, String> {
    let addrs: Vec<SocketAddr> = (host, port)
        .to_socket_addrs()
        .map_err(|e| format!("printer tcp cannot resolve {host}:{port}: {e}"))?
        .collect();
    if addrs.is_empty() {
        return Err(format!(
            "printer tcp {host}:{port} resolved to no addresses"
        ));
    }
    let mut last_error = None;
    for addr in addrs {
        match TcpStream::connect_timeout(&addr, TCP_CONNECT_TIMEOUT) {
            Ok(stream) => return Ok(stream),
            Err(e) => last_error = Some(format!("{addr}: {e}")),
        }
    }
    Err(format!(
        "printer tcp {host}:{port} connection failed: {}",
        last_error.unwrap_or_else(|| "unknown error".to_string())
    ))
}

fn send_tcp(host: &str, port: u16, bytes: &[u8]) -> Result<usize, String> {
    let mut stream = tcp_connect(host, port)?;
    stream
        .set_write_timeout(Some(TCP_IO_TIMEOUT))
        .map_err(|e| format!("printer tcp set write timeout: {e}"))?;
    stream
        .set_read_timeout(Some(TCP_IO_TIMEOUT))
        .map_err(|e| format!("printer tcp set read timeout: {e}"))?;
    stream
        .write_all(bytes)
        .map_err(|e| format!("printer write {host}:{port}: {e}"))?;
    stream
        .flush()
        .map_err(|e| format!("printer flush {host}:{port}: {e}"))?;
    stream
        .shutdown(Shutdown::Write)
        .map_err(|e| format!("printer shutdown {host}:{port}: {e}"))?;
    Ok(bytes.len())
}

fn send_device(path: &std::path::Path, bytes: &[u8]) -> Result<usize, String> {
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .open(path)
        .map_err(|e| format!("printer device {}: {e}", path.display()))?;
    file.write_all(bytes)
        .map_err(|e| format!("printer write {}: {e}", path.display()))?;
    file.flush()
        .map_err(|e| format!("printer flush {}: {e}", path.display()))?;
    Ok(bytes.len())
}

#[cfg(any(test, debug_assertions))]
fn send_debug_file(path: &std::path::Path, bytes: &[u8]) -> Result<usize, String> {
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| format!("printer file {}: {e}", path.display()))?;
    file.write_all(bytes)
        .map_err(|e| format!("printer write {}: {e}", path.display()))?;
    file.flush()
        .map_err(|e| format!("printer flush {}: {e}", path.display()))?;
    Ok(bytes.len())
}

/// Send encoded bytes to the configured target. Returns the number of bytes written.
pub fn send(target: &str, bytes: &[u8]) -> Result<usize, String> {
    match parse_target(target)? {
        PrinterTarget::Tcp { host, port } => send_tcp(&host, port, bytes),
        PrinterTarget::Device(path) => send_device(&path, bytes),
        #[cfg(any(test, debug_assertions))]
        PrinterTarget::File(path) => send_debug_file(&path, bytes),
    }
}

/// CP864 (IBM864) Unicode -> byte table (sorted by Unicode code point).
const CP864_TABLE: &[(u32, u8)] = &[
    (0x0020, 0x20),
    (0x0021, 0x21),
    (0x0022, 0x22),
    (0x0023, 0x23),
    (0x0024, 0x24),
    (0x0026, 0x26),
    (0x0027, 0x27),
    (0x0028, 0x28),
    (0x0029, 0x29),
    (0x002A, 0x2A),
    (0x002B, 0x2B),
    (0x002C, 0x2C),
    (0x002D, 0x2D),
    (0x002E, 0x2E),
    (0x002F, 0x2F),
    (0x0030, 0x30),
    (0x0031, 0x31),
    (0x0032, 0x32),
    (0x0033, 0x33),
    (0x0034, 0x34),
    (0x0035, 0x35),
    (0x0036, 0x36),
    (0x0037, 0x37),
    (0x0038, 0x38),
    (0x0039, 0x39),
    (0x003A, 0x3A),
    (0x003B, 0x3B),
    (0x003C, 0x3C),
    (0x003D, 0x3D),
    (0x003E, 0x3E),
    (0x003F, 0x3F),
    (0x0040, 0x40),
    (0x0041, 0x41),
    (0x0042, 0x42),
    (0x0043, 0x43),
    (0x0044, 0x44),
    (0x0045, 0x45),
    (0x0046, 0x46),
    (0x0047, 0x47),
    (0x0048, 0x48),
    (0x0049, 0x49),
    (0x004A, 0x4A),
    (0x004B, 0x4B),
    (0x004C, 0x4C),
    (0x004D, 0x4D),
    (0x004E, 0x4E),
    (0x004F, 0x4F),
    (0x0050, 0x50),
    (0x0051, 0x51),
    (0x0052, 0x52),
    (0x0053, 0x53),
    (0x0054, 0x54),
    (0x0055, 0x55),
    (0x0056, 0x56),
    (0x0057, 0x57),
    (0x0058, 0x58),
    (0x0059, 0x59),
    (0x005A, 0x5A),
    (0x005B, 0x5B),
    (0x005C, 0x5C),
    (0x005D, 0x5D),
    (0x005E, 0x5E),
    (0x005F, 0x5F),
    (0x0060, 0x60),
    (0x0061, 0x61),
    (0x0062, 0x62),
    (0x0063, 0x63),
    (0x0064, 0x64),
    (0x0065, 0x65),
    (0x0066, 0x66),
    (0x0067, 0x67),
    (0x0068, 0x68),
    (0x0069, 0x69),
    (0x006A, 0x6A),
    (0x006B, 0x6B),
    (0x006C, 0x6C),
    (0x006D, 0x6D),
    (0x006E, 0x6E),
    (0x006F, 0x6F),
    (0x0070, 0x70),
    (0x0071, 0x71),
    (0x0072, 0x72),
    (0x0073, 0x73),
    (0x0074, 0x74),
    (0x0075, 0x75),
    (0x0076, 0x76),
    (0x0077, 0x77),
    (0x0078, 0x78),
    (0x0079, 0x79),
    (0x007A, 0x7A),
    (0x007B, 0x7B),
    (0x007C, 0x7C),
    (0x007D, 0x7D),
    (0x007E, 0x7E),
    (0x00A0, 0xA0),
    (0x00A2, 0xC0),
    (0x00A3, 0xA3),
    (0x00A4, 0xA4),
    (0x00A6, 0xDB),
    (0x00AB, 0x97),
    (0x00AC, 0xDC),
    (0x00AD, 0xA1),
    (0x00B0, 0x80),
    (0x00B1, 0x93),
    (0x00B7, 0x81),
    (0x00BB, 0x98),
    (0x00BC, 0x95),
    (0x00BD, 0x94),
    (0x00D7, 0xDE),
    (0x00F7, 0xDD),
    (0x03B2, 0x90),
    (0x03C6, 0x92),
    (0x060C, 0xAC),
    (0x061B, 0xBB),
    (0x061F, 0xBF),
    (0x0640, 0xE0),
    (0x0651, 0xF1),
    (0x0660, 0xB0),
    (0x0661, 0xB1),
    (0x0662, 0xB2),
    (0x0663, 0xB3),
    (0x0664, 0xB4),
    (0x0665, 0xB5),
    (0x0666, 0xB6),
    (0x0667, 0xB7),
    (0x0668, 0xB8),
    (0x0669, 0xB9),
    (0x066A, 0x25),
    (0x2219, 0x82),
    (0x221A, 0x83),
    (0x221E, 0x91),
    (0x2248, 0x96),
    (0x2500, 0x85),
    (0x2502, 0x86),
    (0x250C, 0x8D),
    (0x2510, 0x8C),
    (0x2514, 0x8E),
    (0x2518, 0x8F),
    (0x251C, 0x8A),
    (0x2524, 0x88),
    (0x252C, 0x89),
    (0x2534, 0x8B),
    (0x253C, 0x87),
    (0x2592, 0x84),
    (0x25A0, 0xFE),
    (0xFE7D, 0xF0),
    (0xFE80, 0xC1),
    (0xFE81, 0xC2),
    (0xFE82, 0xA2),
    (0xFE83, 0xC3),
    (0xFE84, 0xA5),
    (0xFE85, 0xC4),
    (0xFE8B, 0xC6),
    (0xFE8D, 0xC7),
    (0xFE8E, 0xA8),
    (0xFE8F, 0xA9),
    (0xFE91, 0xC8),
    (0xFE93, 0xC9),
    (0xFE95, 0xAA),
    (0xFE97, 0xCA),
    (0xFE99, 0xAB),
    (0xFE9B, 0xCB),
    (0xFE9D, 0xAD),
    (0xFE9F, 0xCC),
    (0xFEA1, 0xAE),
    (0xFEA3, 0xCD),
    (0xFEA5, 0xAF),
    (0xFEA7, 0xCE),
    (0xFEA9, 0xCF),
    (0xFEAB, 0xD0),
    (0xFEAD, 0xD1),
    (0xFEAF, 0xD2),
    (0xFEB1, 0xBC),
    (0xFEB3, 0xD3),
    (0xFEB5, 0xBD),
    (0xFEB7, 0xD4),
    (0xFEB9, 0xBE),
    (0xFEBB, 0xD5),
    (0xFEBD, 0xEB),
    (0xFEBF, 0xD6),
    (0xFEC1, 0xD7),
    (0xFEC5, 0xD8),
    (0xFEC9, 0xDF),
    (0xFECA, 0xC5),
    (0xFECB, 0xD9),
    (0xFECC, 0xEC),
    (0xFECD, 0xEE),
    (0xFECE, 0xED),
    (0xFECF, 0xDA),
    (0xFED0, 0xF7),
    (0xFED1, 0xBA),
    (0xFED3, 0xE1),
    (0xFED5, 0xF8),
    (0xFED7, 0xE2),
    (0xFED9, 0xFC),
    (0xFEDB, 0xE3),
    (0xFEDD, 0xFB),
    (0xFEDF, 0xE4),
    (0xFEE1, 0xEF),
    (0xFEE3, 0xE5),
    (0xFEE5, 0xF2),
    (0xFEE7, 0xE6),
    (0xFEE9, 0xF3),
    (0xFEEB, 0xE7),
    (0xFEEC, 0xF4),
    (0xFEED, 0xE8),
    (0xFEEF, 0xE9),
    (0xFEF0, 0xF5),
    (0xFEF1, 0xFD),
    (0xFEF2, 0xF6),
    (0xFEF3, 0xEA),
    (0xFEF5, 0xF9),
    (0xFEF6, 0xFA),
    (0xFEF7, 0x99),
    (0xFEF8, 0x9A),
    (0xFEFB, 0x9D),
    (0xFEFC, 0x9E),
];

/// CP852 (Latin-2) Unicode -> byte table (sorted by Unicode code point).
const CP852_TABLE: &[(u32, u8)] = &[
    (0x0020, 0x20),
    (0x0021, 0x21),
    (0x0022, 0x22),
    (0x0023, 0x23),
    (0x0024, 0x24),
    (0x0025, 0x25),
    (0x0026, 0x26),
    (0x0027, 0x27),
    (0x0028, 0x28),
    (0x0029, 0x29),
    (0x002A, 0x2A),
    (0x002B, 0x2B),
    (0x002C, 0x2C),
    (0x002D, 0x2D),
    (0x002E, 0x2E),
    (0x002F, 0x2F),
    (0x0030, 0x30),
    (0x0031, 0x31),
    (0x0032, 0x32),
    (0x0033, 0x33),
    (0x0034, 0x34),
    (0x0035, 0x35),
    (0x0036, 0x36),
    (0x0037, 0x37),
    (0x0038, 0x38),
    (0x0039, 0x39),
    (0x003A, 0x3A),
    (0x003B, 0x3B),
    (0x003C, 0x3C),
    (0x003D, 0x3D),
    (0x003E, 0x3E),
    (0x003F, 0x3F),
    (0x0040, 0x40),
    (0x0041, 0x41),
    (0x0042, 0x42),
    (0x0043, 0x43),
    (0x0044, 0x44),
    (0x0045, 0x45),
    (0x0046, 0x46),
    (0x0047, 0x47),
    (0x0048, 0x48),
    (0x0049, 0x49),
    (0x004A, 0x4A),
    (0x004B, 0x4B),
    (0x004C, 0x4C),
    (0x004D, 0x4D),
    (0x004E, 0x4E),
    (0x004F, 0x4F),
    (0x0050, 0x50),
    (0x0051, 0x51),
    (0x0052, 0x52),
    (0x0053, 0x53),
    (0x0054, 0x54),
    (0x0055, 0x55),
    (0x0056, 0x56),
    (0x0057, 0x57),
    (0x0058, 0x58),
    (0x0059, 0x59),
    (0x005A, 0x5A),
    (0x005B, 0x5B),
    (0x005C, 0x5C),
    (0x005D, 0x5D),
    (0x005E, 0x5E),
    (0x005F, 0x5F),
    (0x0060, 0x60),
    (0x0061, 0x61),
    (0x0062, 0x62),
    (0x0063, 0x63),
    (0x0064, 0x64),
    (0x0065, 0x65),
    (0x0066, 0x66),
    (0x0067, 0x67),
    (0x0068, 0x68),
    (0x0069, 0x69),
    (0x006A, 0x6A),
    (0x006B, 0x6B),
    (0x006C, 0x6C),
    (0x006D, 0x6D),
    (0x006E, 0x6E),
    (0x006F, 0x6F),
    (0x0070, 0x70),
    (0x0071, 0x71),
    (0x0072, 0x72),
    (0x0073, 0x73),
    (0x0074, 0x74),
    (0x0075, 0x75),
    (0x0076, 0x76),
    (0x0077, 0x77),
    (0x0078, 0x78),
    (0x0079, 0x79),
    (0x007A, 0x7A),
    (0x007B, 0x7B),
    (0x007C, 0x7C),
    (0x007D, 0x7D),
    (0x007E, 0x7E),
    (0x00A0, 0xFF),
    (0x00A4, 0xCF),
    (0x00A7, 0xF5),
    (0x00A8, 0xF9),
    (0x00AB, 0xAE),
    (0x00AC, 0xAA),
    (0x00AD, 0xF0),
    (0x00B0, 0xF8),
    (0x00B4, 0xEF),
    (0x00B8, 0xF7),
    (0x00BB, 0xAF),
    (0x00C1, 0xB5),
    (0x00C2, 0xB6),
    (0x00C4, 0x8E),
    (0x00C7, 0x80),
    (0x00C9, 0x90),
    (0x00CB, 0xD3),
    (0x00CD, 0xD6),
    (0x00CE, 0xD7),
    (0x00D3, 0xE0),
    (0x00D4, 0xE2),
    (0x00D6, 0x99),
    (0x00D7, 0x9E),
    (0x00DA, 0xE9),
    (0x00DC, 0x9A),
    (0x00DD, 0xED),
    (0x00DF, 0xE1),
    (0x00E1, 0xA0),
    (0x00E2, 0x83),
    (0x00E4, 0x84),
    (0x00E7, 0x87),
    (0x00E9, 0x82),
    (0x00EB, 0x89),
    (0x00ED, 0xA1),
    (0x00EE, 0x8C),
    (0x00F3, 0xA2),
    (0x00F4, 0x93),
    (0x00F6, 0x94),
    (0x00F7, 0xF6),
    (0x00FA, 0xA3),
    (0x00FC, 0x81),
    (0x00FD, 0xEC),
    (0x0102, 0xC6),
    (0x0103, 0xC7),
    (0x0104, 0xA4),
    (0x0105, 0xA5),
    (0x0106, 0x8F),
    (0x0107, 0x86),
    (0x010C, 0xAC),
    (0x010D, 0x9F),
    (0x010E, 0xD2),
    (0x010F, 0xD4),
    (0x0110, 0xD1),
    (0x0111, 0xD0),
    (0x0118, 0xA8),
    (0x0119, 0xA9),
    (0x011A, 0xB7),
    (0x011B, 0xD8),
    (0x0139, 0x91),
    (0x013A, 0x92),
    (0x013D, 0x95),
    (0x013E, 0x96),
    (0x0141, 0x9D),
    (0x0142, 0x88),
    (0x0143, 0xE3),
    (0x0144, 0xE4),
    (0x0147, 0xD5),
    (0x0148, 0xE5),
    (0x0150, 0x8A),
    (0x0151, 0x8B),
    (0x0154, 0xE8),
    (0x0155, 0xEA),
    (0x0158, 0xFC),
    (0x0159, 0xFD),
    (0x015A, 0x97),
    (0x015B, 0x98),
    (0x015E, 0xB8),
    (0x015F, 0xAD),
    (0x0160, 0xE6),
    (0x0161, 0xE7),
    (0x0162, 0xDD),
    (0x0163, 0xEE),
    (0x0164, 0x9B),
    (0x0165, 0x9C),
    (0x016E, 0xDE),
    (0x016F, 0x85),
    (0x0170, 0xEB),
    (0x0171, 0xFB),
    (0x0179, 0x8D),
    (0x017A, 0xAB),
    (0x017B, 0xBD),
    (0x017C, 0xBE),
    (0x017D, 0xA6),
    (0x017E, 0xA7),
    (0x02C7, 0xF3),
    (0x02D8, 0xF4),
    (0x02D9, 0xFA),
    (0x02DB, 0xF2),
    (0x02DD, 0xF1),
    (0x2500, 0xC4),
    (0x2502, 0xB3),
    (0x250C, 0xDA),
    (0x2510, 0xBF),
    (0x2514, 0xC0),
    (0x2518, 0xD9),
    (0x251C, 0xC3),
    (0x2524, 0xB4),
    (0x252C, 0xC2),
    (0x2534, 0xC1),
    (0x253C, 0xC5),
    (0x2550, 0xCD),
    (0x2551, 0xBA),
    (0x2554, 0xC9),
    (0x2557, 0xBB),
    (0x255A, 0xC8),
    (0x255D, 0xBC),
    (0x2560, 0xCC),
    (0x2563, 0xB9),
    (0x2566, 0xCB),
    (0x2569, 0xCA),
    (0x256C, 0xCE),
    (0x2580, 0xDF),
    (0x2584, 0xDC),
    (0x2588, 0xDB),
    (0x2591, 0xB0),
    (0x2592, 0xB1),
    (0x2593, 0xB2),
    (0x25A0, 0xFE),
];

/// Maximum ticket raster height (dots) accepted from the UI (guard against abuse).
pub const MAX_TICKET_HEIGHT: u32 = 24_000;
/// Maximum base64 payload accepted for a ticket raster.
pub const MAX_TICKET_BASE64_LEN: usize = 6_000_000;
/// Rows per `GS v 0` band (keeps each printer buffer write small; large images are chunked).
pub const RASTER_BAND_ROWS: u32 = 64;
/// Maximum copies per print job.
pub const MAX_COPIES: u8 = 5;

/// Options for printing a full-page 1-bit ticket raster.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RasterTicketOptions {
    pub cut: bool,
    pub open_drawer: bool,
    pub drawer_pin: u8,
    pub drawer_on_ms: u8,
    pub drawer_off_ms: u8,
    pub copies: u8,
}

impl Default for RasterTicketOptions {
    fn default() -> Self {
        Self {
            cut: true,
            open_drawer: false,
            drawer_pin: DEFAULT_DRAWER_PIN,
            drawer_on_ms: DEFAULT_DRAWER_ON_MS,
            drawer_off_ms: DEFAULT_DRAWER_OFF_MS,
            copies: 1,
        }
    }
}

fn decode_ticket_raster(image: &RasterImage) -> Result<(usize, usize, Vec<u8>), String> {
    if image.width == 0 || image.width > MAX_LOGO_WIDTH {
        return Err(format!(
            "ticket width must be 1..={MAX_LOGO_WIDTH} dots (got {})",
            image.width
        ));
    }
    if image.height == 0 || image.height > MAX_TICKET_HEIGHT {
        return Err(format!(
            "ticket height must be 1..={MAX_TICKET_HEIGHT} dots (got {})",
            image.height
        ));
    }
    if image.data_base64.len() > MAX_TICKET_BASE64_LEN {
        return Err("ticket raster payload is too large".into());
    }
    let width_bytes = (image.width as usize + 7) / 8;
    let expected = width_bytes
        .checked_mul(image.height as usize)
        .ok_or_else(|| "ticket dimensions overflow".to_string())?;
    let data = base64::engine::general_purpose::STANDARD
        .decode(image.data_base64.as_bytes())
        .map_err(|e| format!("invalid ticket base64: {e}"))?;
    if data.len() != expected {
        return Err(format!(
            "ticket payload length is {} bytes, expected {expected} for {}x{}",
            data.len(),
            image.width,
            image.height
        ));
    }
    Ok((width_bytes, image.height as usize, data))
}

/// Encode a full ticket raster as ESC/POS: init, chunked `GS v 0` bands, feed,
/// cut, copies and an optional drawer kick after the last copy.
pub fn encode_raster_ticket(
    image: &RasterImage,
    opts: &RasterTicketOptions,
) -> Result<Vec<u8>, String> {
    if opts.copies == 0 || opts.copies > MAX_COPIES {
        return Err(format!(
            "copies must be 1..={MAX_COPIES} (got {})",
            opts.copies
        ));
    }
    if opts.drawer_pin > 1 {
        return Err("drawer pin must be 0 or 1".into());
    }
    if opts.drawer_on_ms == 0 || opts.drawer_off_ms == 0 {
        return Err("drawer pulse timings must be between 1 and 255".into());
    }
    let (width_bytes, height, data) = decode_ticket_raster(image)?;
    let band_rows = RASTER_BAND_ROWS as usize;
    let mut out =
        Vec::with_capacity(64 + data.len() + data.len() / 64 * 8 + opts.copies as usize * 32);
    out.extend_from_slice(&[ESC, b'@']);
    out.extend_from_slice(&[ESC, b'a', 0]);
    for _copy in 0..opts.copies {
        let mut row = 0usize;
        while row < height {
            let rows = band_rows.min(height - row);
            let width_u16 = width_bytes as u16;
            let rows_u16 = rows as u16;
            out.extend_from_slice(&[
                GS,
                b'v',
                b'0',
                0,
                (width_u16 & 0xFF) as u8,
                (width_u16 >> 8) as u8,
                (rows_u16 & 0xFF) as u8,
                (rows_u16 >> 8) as u8,
            ]);
            let start = row * width_bytes;
            out.extend_from_slice(&data[start..start + rows * width_bytes]);
            row += rows;
        }
        out.extend_from_slice(&[ESC, b'd', 3]);
        if opts.cut {
            out.extend_from_slice(&[GS, b'V', 66, 0]);
        }
    }
    if opts.open_drawer {
        out.extend_from_slice(&[
            ESC,
            b'p',
            opts.drawer_pin,
            opts.drawer_on_ms,
            opts.drawer_off_ms,
        ]);
    }
    Ok(out)
}

/// Decode the raster bands emitted by `encode_raster_ticket` (used by tests and diagnostic tools).
/// Returns one reconstructed image per copy.
pub fn decode_raster_ticket(bytes: &[u8]) -> Result<Vec<RasterImage>, String> {
    if bytes.len() < 2 || bytes[0] != ESC || bytes[1] != b'@' {
        return Err("missing ESC @ init".into());
    }
    let mut copies: Vec<(u32, Vec<u8>)> = Vec::new();
    let mut current_rows: Vec<u8> = Vec::new();
    let mut current_width_bytes: usize = 0;
    let mut band_rows_total: u32 = 0;
    let mut i = 2usize;
    while i < bytes.len() {
        if bytes[i] == GS && i + 7 < bytes.len() && bytes[i + 1] == b'v' && bytes[i + 2] == b'0' {
            if bytes[i + 3] != 0 {
                return Err("unsupported raster mode".into());
            }
            let wb = u16::from_le_bytes([bytes[i + 4], bytes[i + 5]]) as usize;
            let rows = u16::from_le_bytes([bytes[i + 6], bytes[i + 7]]) as usize;
            if current_width_bytes == 0 {
                current_width_bytes = wb;
            } else if current_width_bytes != wb {
                return Err("band width mismatch".into());
            }
            let start = i + 8;
            let end = start + wb * rows;
            if end > bytes.len() {
                return Err("truncated raster band".into());
            }
            current_rows.extend_from_slice(&bytes[start..end]);
            band_rows_total += rows as u32;
            i = end;
        } else if bytes[i] == ESC && i + 1 < bytes.len() && bytes[i + 1] == b'd' {
            if current_width_bytes > 0 && !current_rows.is_empty() {
                copies.push((band_rows_total, std::mem::take(&mut current_rows)));
            }
            current_width_bytes = 0;
            band_rows_total = 0;
            i += 3;
        } else if bytes[i] == GS && i + 4 <= bytes.len() && bytes[i + 1] == b'V' {
            i += 4;
        } else if bytes[i] == ESC && i + 5 <= bytes.len() && bytes[i + 1] == b'p' {
            i += 5;
        } else {
            i += 1;
        }
    }
    let mut out = Vec::with_capacity(copies.len());
    for (height, data) in copies {
        let width = ((current_width_hint(&bytes)) * 8) as u32;
        out.push(RasterImage {
            width,
            height,
            data_base64: base64::engine::general_purpose::STANDARD.encode(&data),
        });
    }
    Ok(out)
}

fn current_width_hint(bytes: &[u8]) -> usize {
    // First GS v 0 header width bytes.
    let mut i = 0;
    while i + 7 < bytes.len() {
        if bytes[i] == GS && bytes[i + 1] == b'v' && bytes[i + 2] == b'0' {
            return u16::from_le_bytes([bytes[i + 4], bytes[i + 5]]) as usize;
        }
        i += 1;
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn encodes_init_text_cut_and_drawer() {
        let bytes = encode(
            &["Ticket 1".into(), "Total 12,00".into()],
            true,
            true,
            "cp1252",
            None,
        )
        .unwrap();
        assert_eq!(&bytes[..3], &[ESC, b'@', ESC]);
        assert!(bytes.windows(8).any(|w| w == b"Ticket 1"));
        assert!(bytes.windows(5).any(|w| w == [ESC, b'p', 0, 25, 250]));
        assert!(bytes.windows(4).any(|w| w == [GS, b'V', 66, 0]));
        // cut comes before the drawer kick
        let cut_pos = bytes
            .windows(4)
            .position(|w| w == [GS, b'V', 66, 0])
            .unwrap();
        let drawer_pos = bytes
            .windows(5)
            .position(|w| w == [ESC, b'p', 0, 25, 250])
            .unwrap();
        assert!(cut_pos < drawer_pos);
    }

    #[test]
    fn cp1252_transcodes_accents_not_utf8() {
        let bytes = encode(&["éç".into()], false, false, "cp1252", None).unwrap();
        // ESC @, ESC t 16, then bytes e9 e7, newline
        assert_eq!(bytes[0..5], [ESC, b'@', ESC, b't', 16]);
        assert_eq!(bytes[5], 0xE9);
        assert_eq!(bytes[6], 0xE7);
        assert_eq!(bytes[7], b'\n');
        assert!(!bytes.windows(2).any(|w| w == [0xC3, 0xA9])); // not UTF-8 é
    }

    #[test]
    fn cp1252_replaces_unrepresentable_with_question_mark() {
        let bytes = encode(&["A中B".into()], false, false, "cp1252", None).unwrap();
        assert_eq!(&bytes[5..9], &[b'A', b'?', b'B', b'\n']);
        // encoding_rs must not emit numeric character references
        assert!(!bytes.windows(4).any(|w| w == b"&#20"));
    }

    #[test]
    fn cp864_encodes_arabic_and_replaces_unknown() {
        let bytes = encode(&["سلام 123".into()], false, false, "cp864", None).unwrap();
        assert_eq!(bytes[0..5], [ESC, b'@', ESC, b't', 22]);
        // س ل ا م -> isolated CP864 presentation forms
        assert_eq!(&bytes[5..9], &[0xBC, 0xFB, 0xC7, 0xEF]);
        assert_eq!(&bytes[9..13], b" 123");
        // unrepresentable character becomes '?'
        let bytes = encode(&["é中".into()], false, false, "cp864", None).unwrap();
        assert_eq!(&bytes[5..8], &[b'?', b'?', b'\n']);
        // Arabic-Indic digits and percent sign
        let bytes = encode(&["٪١٢".into()], false, false, "cp864", None).unwrap();
        assert_eq!(&bytes[5..8], &[0x25, 0xB1, 0xB2]);
    }

    #[test]
    fn cp852_encodes_central_european_text() {
        let bytes = encode(&["č".into()], false, false, "cp852", None).unwrap();
        assert_eq!(bytes[0..5], [ESC, b'@', ESC, b't', 18]);
        assert_eq!(bytes[5], 0x9F);
    }

    #[test]
    fn control_characters_are_sanitized_from_text() {
        let bytes = encode(
            &["hi\x1b@\x1d\x00\x7f\nnext\x1bt".into()],
            false,
            false,
            "cp1252",
            None,
        )
        .unwrap();
        // Protocol prefix is init (ESC @) + codepage select (ESC t 16); the rest must be text
        // plus the final feed command.
        assert_eq!(&bytes[..5], &[ESC, b'@', ESC, b't', 16]);
        let text = &bytes[5..bytes.len() - 3]; // strip feed [ESC d 3]
        assert_eq!(&bytes[bytes.len() - 3..], &[ESC, b'd', 3]);
        assert!(
            text.iter()
                .all(|&b| b == b'\n' || (0x20..0x7F).contains(&b))
        );
        assert!(!text.contains(&ESC));
        assert!(!bytes.contains(&0x00));
        assert!(!bytes.contains(&0x7F));
    }

    #[test]
    fn codepage_tables_are_sorted_and_unique() {
        for table in [CP864_TABLE, CP852_TABLE] {
            assert!(table.windows(2).all(|pair| pair[0].0 < pair[1].0));
        }
    }

    #[test]
    fn unknown_codepage_is_an_error() {
        let err = encode(&["test".into()], false, false, "cp437", None).unwrap_err();
        assert!(err.contains("unsupported codepage"));
        let err = encode(&["test".into()], false, false, "klingon", None).unwrap_err();
        assert!(err.contains("unsupported codepage"));
    }

    #[test]
    fn caps_line_count_and_line_size() {
        let too_many: Vec<String> = (0..=MAX_LINES).map(|_| "x".into()).collect();
        assert!(encode(&too_many, false, false, "cp1252", None).is_err());
        let long = "x".repeat(MAX_LINE_BYTES + 1);
        assert!(encode(&[long], false, false, "cp1252", None).is_err());
    }

    #[test]
    fn drawer_pulse_has_no_feed() {
        let bytes = encode_drawer_pulse(0, 25, 250).unwrap();
        assert_eq!(bytes, vec![ESC, b'@', ESC, b'p', 0, 25, 250]);
        assert!(!bytes.windows(3).any(|w| w == [ESC, b'd', 3]));
        assert!(encode_drawer_pulse(2, 25, 250).is_err());
        assert!(encode_drawer_pulse(0, 0, 250).is_err());
        // open_cash_drawer default pulse should also be init + ESC p only
        let bytes = encode_drawer_pulse(
            DEFAULT_DRAWER_PIN,
            DEFAULT_DRAWER_ON_MS,
            DEFAULT_DRAWER_OFF_MS,
        )
        .unwrap();
        assert_eq!(bytes.len(), 7);
    }

    #[test]
    fn raster_logo_header_and_payload() {
        // 9x2 image => width bytes = 2, payload = 4 bytes
        let payload = [0b1010_1010u8, 0b0101_0101, 0b1111_0000, 0b0000_1111];
        let logo = RasterImage {
            width: 9,
            height: 2,
            data_base64: base64::engine::general_purpose::STANDARD.encode(payload),
        };
        let bytes = encode(&["after".into()], false, false, "cp1252", Some(&logo)).unwrap();
        // init + codepage + center align + GS v 0 header + payload + left align + text
        let prefix = [
            ESC, b'@', ESC, b't', 16, ESC, b'a', 1, GS, b'v', b'0', 0, 2, 0, 2, 0,
        ];
        assert_eq!(&bytes[..prefix.len()], &prefix);
        assert_eq!(&bytes[prefix.len()..prefix.len() + 4], &payload);
        assert_eq!(&bytes[prefix.len() + 4..prefix.len() + 7], &[ESC, b'a', 0]);
        assert!(bytes.windows(5).any(|w| w == b"after"));
    }

    #[test]
    fn raster_logo_rejects_malformed_data() {
        let bad_b64 = RasterImage {
            width: 8,
            height: 1,
            data_base64: "not base64!!".into(),
        };
        assert!(encode(&[], false, false, "cp1252", Some(&bad_b64)).is_err());

        let wrong_len = RasterImage {
            width: 16,
            height: 2,
            data_base64: base64::engine::general_purpose::STANDARD.encode([0u8; 2]),
        };
        assert!(encode(&[], false, false, "cp1252", Some(&wrong_len)).is_err());

        let zero_width = RasterImage {
            width: 0,
            height: 1,
            data_base64: String::new(),
        };
        assert!(encode(&[], false, false, "cp1252", Some(&zero_width)).is_err());

        let too_wide = RasterImage {
            width: 577,
            height: 1,
            data_base64: base64::engine::general_purpose::STANDARD.encode([0u8; 74]),
        };
        assert!(encode(&[], false, false, "cp1252", Some(&too_wide)).is_err());

        let too_tall = RasterImage {
            width: 8,
            height: 1025,
            data_base64: String::new(),
        };
        assert!(encode(&[], false, false, "cp1252", Some(&too_tall)).is_err());
    }

    #[test]
    fn parses_valid_targets() {
        assert_eq!(
            parse_target("tcp://192.168.1.50").unwrap(),
            PrinterTarget::Tcp {
                host: "192.168.1.50".into(),
                port: 9100
            }
        );
        assert_eq!(
            parse_target("tcp://printer.local:9101").unwrap(),
            PrinterTarget::Tcp {
                host: "printer.local".into(),
                port: 9101
            }
        );
        assert_eq!(
            parse_target("tcp://[::1]:9100").unwrap(),
            PrinterTarget::Tcp {
                host: "::1".into(),
                port: 9100
            }
        );
        for device in [
            "/dev/usb/lp0",
            "/dev/usb/lp12",
            "/dev/lp0",
            "/dev/ttyUSB3",
            "/dev/ttyS1",
        ] {
            assert_eq!(
                parse_target(device).unwrap(),
                PrinterTarget::Device(PathBuf::from(device))
            );
        }
    }

    #[test]
    fn rejects_malformed_targets() {
        for bad in [
            "",
            "   ",
            "tcp://",
            "tcp://host name:9100",
            "tcp://host/path",
            "tcp://host?q=1",
            "tcp://user@host:9100",
            "tcp://host:0",
            "tcp://host:65536",
            "tcp://host:abc",
            "tcp://host:",
            "tcp://:9100",
            "tcp://host:9100:1",
            "tcp://[::1",
            "/dev/sda",
            "/dev/usb/lp",
            "/dev/usb/lp0/extra",
            "/dev/../dev/usb/lp0",
            "relative/path.bin",
            "/tmp/receipt.bin",
        ] {
            assert!(parse_target(bad).is_err(), "should reject {bad:?}");
        }
        let long = format!("tcp://{}", "a".repeat(MAX_TARGET_LEN));
        assert!(parse_target(&long).is_err());
    }

    #[test]
    fn file_targets_are_debug_only() {
        #[cfg(any(test, debug_assertions))]
        {
            assert!(parse_target("file:/tmp/receipt.bin").is_ok());
            assert!(parse_target("file:").is_err());
        }
        // Simulate release mode: file targets must be rejected.
        let err = parse_target_with("file:/tmp/receipt.bin", false).unwrap_err();
        assert!(err.contains("disabled in release"));
    }

    #[test]
    fn writes_to_file_target() {
        let path = std::env::temp_dir().join(format!(
            "managie-escpos-{}-{}.bin",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let target = format!("file:{}", path.display());
        let bytes = encode(&["hello".into()], false, false, "cp1252", None).unwrap();
        let written = send(&target, &bytes).unwrap();
        assert_eq!(written, bytes.len());
        let on_disk = std::fs::read(&path).unwrap();
        let _ = std::fs::remove_file(&path);
        assert_eq!(on_disk, bytes);
    }

    #[test]
    fn sends_over_tcp_with_shutdown() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut received = Vec::new();
            stream.read_to_end(&mut received).unwrap();
            received
        });
        let payload = b"hello escpos";
        let written = send(&format!("tcp://127.0.0.1:{}", addr.port()), payload).unwrap();
        assert_eq!(written, payload.len());
        assert_eq!(server.join().unwrap(), payload);
    }

    #[test]
    fn raster_ticket_roundtrip_chunking_cut_and_drawer() {
        // 40x130 raster: 3 bands (64 + 64 + 2 rows), width bytes = 5.
        let width = 40u32;
        let height = 130u32;
        let width_bytes = (width as usize + 7) / 8;
        let mut data = vec![0u8; width_bytes * height as usize];
        for (i, b) in data.iter_mut().enumerate() {
            *b = ((i * 37) % 251) as u8;
        }
        let image = RasterImage {
            width,
            height,
            data_base64: base64::engine::general_purpose::STANDARD.encode(&data),
        };
        let opts = RasterTicketOptions {
            cut: true,
            open_drawer: true,
            drawer_pin: 1,
            drawer_on_ms: 30,
            drawer_off_ms: 200,
            copies: 2,
        };
        let bytes = encode_raster_ticket(&image, &opts).unwrap();
        // Init at start.
        assert_eq!(&bytes[..2], &[ESC, b'@']);
        // Three bands per copy.
        let band_count = bytes.windows(3).filter(|w| w == &[GS, b'v', b'0']).count();
        assert_eq!(band_count, 6);
        // Cut (2 copies) + drawer pulse once at the end.
        let cuts = bytes.windows(4).filter(|w| w == &[GS, b'V', 66, 0]).count();
        assert_eq!(cuts, 2);
        assert!(bytes.ends_with(&[ESC, b'p', 1, 30, 200]));
        // Reconstruct every copy and compare pixel rows with the original.
        let decoded = decode_raster_ticket(&bytes).unwrap();
        assert_eq!(decoded.len(), 2);
        for copy in &decoded {
            assert_eq!(copy.height, height);
            let raw = base64::engine::general_purpose::STANDARD
                .decode(copy.data_base64.as_bytes())
                .unwrap();
            assert_eq!(raw, data);
        }
    }

    #[test]
    fn raster_ticket_rejects_bad_inputs() {
        let ok = RasterImage {
            width: 8,
            height: 1,
            data_base64: base64::engine::general_purpose::STANDARD.encode([1u8]),
        };
        // Zero copies, too many copies, bad drawer pin.
        let mut opts = RasterTicketOptions::default();
        opts.copies = 0;
        assert!(encode_raster_ticket(&ok, &opts).is_err());
        opts.copies = 6;
        assert!(encode_raster_ticket(&ok, &opts).is_err());
        opts.copies = 1;
        opts.drawer_pin = 2;
        assert!(encode_raster_ticket(&ok, &opts).is_err());
        // Too wide for a thermal head.
        let wide = RasterImage {
            width: 577,
            height: 1,
            data_base64: base64::engine::general_purpose::STANDARD.encode(vec![0u8; 73]),
        };
        assert!(encode_raster_ticket(&wide, &RasterTicketOptions::default()).is_err());
        // Wrong payload length.
        let bad = RasterImage {
            width: 16,
            height: 2,
            data_base64: base64::engine::general_purpose::STANDARD.encode([0u8; 2]),
        };
        assert!(encode_raster_ticket(&bad, &RasterTicketOptions::default()).is_err());
        // Cut disabled + drawer disabled emit no cut / drawer bytes.
        let plain = encode_raster_ticket(
            &ok,
            &RasterTicketOptions {
                cut: false,
                open_drawer: false,
                ..RasterTicketOptions::default()
            },
        )
        .unwrap();
        assert!(!plain.windows(2).any(|w| w == [GS, b'V']));
        assert!(!plain.windows(2).any(|w| w == [ESC, b'p']));
    }
}
