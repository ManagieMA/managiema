//! CSV export with spreadsheet formula-injection protection.

/// Neutralize a spreadsheet cell: values starting with `= + - @ tab CR`
/// (after trimming leading whitespace) are prefixed with a single quote.
#[must_use]
pub fn neutralize_spreadsheet_cell(value: &str) -> String {
    let trimmed = value.trim_start();
    if trimmed.starts_with(['=', '+', '-', '@', '\t', '\r']) {
        format!("'{value}")
    } else {
        value.to_string()
    }
}

fn escape_csv_cell(value: &str) -> String {
    let safe = neutralize_spreadsheet_cell(value);
    if safe.contains([',', '"', '\r', '\n']) {
        format!("\"{}\"", safe.replace('"', "\"\""))
    } else {
        safe
    }
}

/// Render rows as CSV with CRLF line endings and neutralized cells.
#[must_use]
pub fn to_csv(rows: &[Vec<String>]) -> String {
    rows.iter()
        .map(|row| {
            row.iter()
                .map(|cell| escape_csv_cell(cell))
                .collect::<Vec<_>>()
                .join(",")
        })
        .collect::<Vec<_>>()
        .join("\r\n")
}

/// A parsed CSV row with its 1-based source line number.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct CsvRecord {
    /// 1-based start line in the source.
    pub line: usize,
    /// Cells in order.
    pub cells: Vec<String>,
}

/// Parse CSV text (RFC 4180 style: quoted cells, doubled quotes, CRLF/LF).
/// Returns an error with the line number for malformed quoting or unterminated quotes.
pub fn parse_csv(input: &str) -> Result<Vec<CsvRecord>, String> {
    let mut records: Vec<CsvRecord> = Vec::new();
    let mut cells: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut line = 1_usize;
    let mut record_line = 1_usize;
    let mut chars = input.chars().peekable();
    let mut field_started = false;

    while let Some(ch) = chars.next() {
        if in_quotes {
            match ch {
                '"' => {
                    if chars.peek() == Some(&'"') {
                        chars.next();
                        field.push('"');
                    } else {
                        in_quotes = false;
                    }
                }
                '\n' => {
                    line += 1;
                    field.push(ch);
                }
                other => field.push(other),
            }
            continue;
        }
        match ch {
            '"' => {
                if !field.is_empty() || field_started {
                    return Err(format!("unexpected quote at line {line}"));
                }
                in_quotes = true;
                field_started = true;
            }
            ',' => {
                cells.push(std::mem::take(&mut field));
                field_started = false;
            }
            '\r' => {
                if chars.peek() == Some(&'\n') {
                    chars.next();
                }
                cells.push(std::mem::take(&mut field));
                records.push(CsvRecord {
                    line: record_line,
                    cells: std::mem::take(&mut cells),
                });
                line += 1;
                record_line = line;
                field_started = false;
            }
            '\n' => {
                cells.push(std::mem::take(&mut field));
                records.push(CsvRecord {
                    line: record_line,
                    cells: std::mem::take(&mut cells),
                });
                line += 1;
                record_line = line;
                field_started = false;
            }
            other => {
                field.push(other);
                field_started = true;
            }
        }
    }
    if in_quotes {
        return Err(format!("unterminated quoted field starting near line {record_line}"));
    }
    if !field.is_empty() || !cells.is_empty() || field_started {
        cells.push(field);
        records.push(CsvRecord {
            line: record_line,
            cells,
        });
    }
    Ok(records)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn neutralizes_formulas() {
        assert_eq!(neutralize_spreadsheet_cell("=SUM(A1)"), "'=SUM(A1)");
        assert_eq!(neutralize_spreadsheet_cell("  +1"), "'  +1");
        assert_eq!(neutralize_spreadsheet_cell("normal"), "normal");
        assert_eq!(neutralize_spreadsheet_cell("12"), "12");
    }

    #[test]
    fn renders_csv() {
        let rows = vec![
            vec!["name".to_string(), "note".to_string()],
            vec!["Thé, 200g".to_string(), "=cmd|' /C calc'!A0".to_string()],
        ];
        let csv = to_csv(&rows);
        assert_eq!(csv, "name,note\r\n\"Thé, 200g\",'=cmd|' /C calc'!A0");
    }

    #[test]
    fn parses_quoted_csv() {
        let parsed = parse_csv("a,b\r\n\"hello, \"\"world\"\"\",2\r\n").unwrap();
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[1].cells, vec!["hello, \"world\"".to_string(), "2".to_string()]);
        assert!(parse_csv("\"unterminated").is_err());
        assert!(parse_csv("a\"b,c").is_err());
    }
}
