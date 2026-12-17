//! Amount in words in French and Arabic for Moroccan dirhams.

use crate::money::Centimes;

const FR_UNITS: [&str; 20] = [
    "zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix",
    "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit",
    "dix-neuf",
];

const FR_TENS: [&str; 7] = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

fn french_under_100(value: u64) -> String {
    if value < 20 {
        return FR_UNITS[value as usize].to_string();
    }
    if value < 70 {
        let ten = (value / 10) as usize;
        let unit = value % 10;
        let word = FR_TENS[ten];
        if unit == 0 {
            return word.to_string();
        }
        if unit == 1 {
            return format!("{word} et un");
        }
        return format!("{word}-{}", FR_UNITS[unit as usize]);
    }
    if value < 80 {
        let rest = value - 60;
        if rest == 11 {
            return "soixante et onze".to_string();
        }
        return format!("soixante-{}", FR_UNITS[rest as usize]);
    }
    let rest = value - 80;
    if rest == 0 {
        return "quatre-vingts".to_string();
    }
    format!("quatre-vingt-{}", FR_UNITS[rest as usize])
}

fn french_under_1000(value: u64) -> String {
    let hundred = value / 100;
    let rest = value % 100;
    let mut parts: Vec<String> = Vec::new();
    if hundred == 1 {
        parts.push("cent".to_string());
    } else if hundred > 1 {
        let plural = if rest == 0 { "s" } else { "" };
        parts.push(format!("{} cent{plural}", FR_UNITS[hundred as usize]));
    }
    if rest > 0 {
        parts.push(french_under_100(rest));
    }
    parts.join(" ")
}

fn french_integer(value: u64) -> String {
    if value < 1000 {
        return french_under_1000(value);
    }
    let scales: [(u64, &str, &str); 3] = [
        (1_000_000_000, "milliard", "milliards"),
        (1_000_000, "million", "millions"),
        (1_000, "mille", "mille"),
    ];
    let mut remaining = value;
    let mut parts: Vec<String> = Vec::new();
    for (size, one, many) in scales {
        let count = remaining / size;
        remaining %= size;
        if count == 0 {
            continue;
        }
        if size == 1000 {
            if count == 1 {
                parts.push("mille".to_string());
            } else {
                parts.push(format!("{} mille", french_under_1000(count)));
            }
        } else if count == 1 {
            parts.push(format!("un {one}"));
        } else {
            parts.push(format!("{} {many}", french_integer(count)));
        }
    }
    if remaining > 0 {
        parts.push(french_under_1000(remaining));
    }
    parts.join(" ")
}

const AR_UNITS: [&str; 20] = [
    "صفر",
    "واحد",
    "اثنان",
    "ثلاثة",
    "أربعة",
    "خمسة",
    "ستة",
    "سبعة",
    "ثمانية",
    "تسعة",
    "عشرة",
    "أحد عشر",
    "اثنا عشر",
    "ثلاثة عشر",
    "أربعة عشر",
    "خمسة عشر",
    "ستة عشر",
    "سبعة عشر",
    "ثمانية عشر",
    "تسعة عشر",
];

const AR_TENS: [&str; 10] = [
    "", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون",
];

const AR_HUNDREDS: [&str; 10] = [
    "",
    "مائة",
    "مائتان",
    "ثلاثمائة",
    "أربعمائة",
    "خمسمائة",
    "ستمائة",
    "سبعمائة",
    "ثمانمائة",
    "تسعمائة",
];

fn arabic_under_100(value: u64) -> String {
    if value < 20 {
        return AR_UNITS[value as usize].to_string();
    }
    let ten = (value / 10) as usize;
    let unit = value % 10;
    let tens = AR_TENS[ten];
    if unit == 0 {
        return tens.to_string();
    }
    format!("{} و{tens}", AR_UNITS[unit as usize])
}

fn arabic_under_1000(value: u64) -> String {
    let hundred = (value / 100) as usize;
    let rest = value % 100;
    let mut parts: Vec<String> = Vec::new();
    if hundred > 0 {
        parts.push(AR_HUNDREDS[hundred].to_string());
    }
    if rest > 0 {
        parts.push(arabic_under_100(rest));
    }
    parts.join(" و")
}

fn arabic_integer(value: u64) -> String {
    if value < 1000 {
        return arabic_under_1000(value);
    }
    let scales: [(u64, &str, &str, &str, &str); 3] = [
        (1_000_000_000, "مليار", "ملياران", "مليارات", "ملياراً"),
        (1_000_000, "مليون", "مليونان", "ملايين", "مليوناً"),
        (1_000, "ألف", "ألفان", "آلاف", "ألفاً"),
    ];
    let mut remaining = value;
    let mut parts: Vec<String> = Vec::new();
    for (size, one, two, few, many) in scales {
        let count = remaining / size;
        remaining %= size;
        if count == 0 {
            continue;
        }
        if count == 1 {
            parts.push(one.to_string());
        } else if count == 2 {
            parts.push(two.to_string());
        } else if count <= 10 {
            parts.push(format!("{} {few}", arabic_integer(count)));
        } else {
            parts.push(format!("{} {many}", arabic_integer(count)));
        }
    }
    if remaining > 0 {
        parts.push(arabic_under_1000(remaining));
    }
    parts.join(" و")
}

#[derive(Clone, Copy)]
enum Unit {
    Dirham,
    Centime,
}

fn french_currency(amount: u64, unit: Unit) -> String {
    let name = match unit {
        Unit::Dirham => "dirham",
        Unit::Centime => "centime",
    };
    if amount <= 1 {
        if amount == 0 {
            format!("zéro {name}")
        } else {
            format!("un {name}")
        }
    } else {
        format!("{} {name}s", french_integer(amount))
    }
}

fn arabic_currency(amount: u64, unit: Unit) -> String {
    let (singular, dual, plural, accusative) = match unit {
        Unit::Dirham => ("درهم", "درهمان", "دراهم", "درهماً"),
        Unit::Centime => ("سنتيم", "سنتيمان", "سنتيمات", "سنتيماً"),
    };
    if amount == 0 {
        return format!("صفر {singular}");
    }
    if amount == 1 {
        return format!("{singular} واحد");
    }
    if amount == 2 {
        return dual.to_string();
    }
    let word = arabic_integer(amount);
    if amount <= 10 {
        format!("{word} {plural}")
    } else {
        format!("{word} {accusative}")
    }
}

/// Convert an integer amount in centimes to Moroccan dirham words.
#[must_use]
pub fn amount_in_words(locale: &str, amount: Centimes) -> String {
    let raw = amount.value();
    let negative = raw < 0;
    let absolute = raw.unsigned_abs();
    let dirhams = absolute / 100;
    let centimes_part = absolute % 100;
    if locale == "ar" {
        let main = arabic_currency(dirhams, Unit::Dirham);
        let cents = if centimes_part == 0 {
            String::new()
        } else {
            format!(" و{}", arabic_currency(centimes_part, Unit::Centime))
        };
        let prefix = if negative { "سالب " } else { "" };
        return format!("{prefix}{main}{cents}");
    }
    let main = french_currency(dirhams, Unit::Dirham);
    let cents = if centimes_part == 0 {
        String::new()
    } else {
        format!(" et {}", french_currency(centimes_part, Unit::Centime))
    };
    let prefix = if negative { "moins " } else { "" };
    format!("{prefix}{main}{cents}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn french_amounts() {
        assert_eq!(amount_in_words("fr", Centimes(0)), "zéro dirham");
        assert_eq!(amount_in_words("fr", Centimes(100)), "un dirham");
        assert_eq!(amount_in_words("fr", Centimes(200)), "deux dirhams");
        assert_eq!(
            amount_in_words("fr", Centimes(8_050)),
            "quatre-vingts dirhams et cinquante centimes"
        );
        assert_eq!(
            amount_in_words("fr", Centimes(7_111)),
            "soixante et onze dirhams et onze centimes"
        );
        assert_eq!(
            amount_in_words("fr", Centimes(123_456_789)),
            "un million deux cent trente-quatre mille cinq cent soixante-sept dirhams et quatre-vingt-neuf centimes"
        );
        assert_eq!(
            amount_in_words("fr", Centimes(-100)),
            "moins un dirham"
        );
    }

    #[test]
    fn arabic_amounts() {
        assert_eq!(amount_in_words("ar", Centimes(0)), "صفر درهم");
        assert_eq!(amount_in_words("ar", Centimes(100)), "درهم واحد");
        assert_eq!(amount_in_words("ar", Centimes(200)), "درهمان");
        assert_eq!(amount_in_words("ar", Centimes(500)), "خمسة دراهم");
        assert_eq!(
            amount_in_words("ar", Centimes(123_456_789)),
            "مليون ومائتان وأربعة وثلاثون ألفاً وخمسمائة وسبعة وستون درهماً وتسعة وثمانون سنتيماً"
        );
    }
}
