export interface LanguageOption {
  code: string;
  nameId: string;
  nameEn: string;
  nativeName: string;
  speechCode?: string;
  rtl?: boolean;
  region: "Populer" | "Nusantara" | "Asia" | "Eropa" | "Timur Tengah & Afrika" | "Amerika & Oseania" | "Klasik & Lainnya";
}

export const AUTO_DETECT_LANGUAGE: LanguageOption = {
  code: "auto",
  nameId: "Deteksi Otomatis",
  nameEn: "Auto-detect",
  nativeName: "Otomatis",
  region: "Populer",
};

export const WORLD_LANGUAGES: LanguageOption[] = [
  // Populer
  { code: "id", nameId: "Indonesia", nameEn: "Indonesian", nativeName: "Bahasa Indonesia", speechCode: "id-ID", region: "Populer" },
  { code: "en", nameId: "Inggris", nameEn: "English", nativeName: "English", speechCode: "en-US", region: "Populer" },
  { code: "ja", nameId: "Jepang", nameEn: "Japanese", nativeName: "日本語", speechCode: "ja-JP", region: "Populer" },
  { code: "ko", nameId: "Korea", nameEn: "Korean", nativeName: "한국어", speechCode: "ko-KR", region: "Populer" },
  { code: "zh-CN", nameId: "Mandarin (Sederhana)", nameEn: "Chinese (Simplified)", nativeName: "简体中文", speechCode: "zh-CN", region: "Populer" },
  { code: "zh-TW", nameId: "Mandarin (Tradisional)", nameEn: "Chinese (Traditional)", nativeName: "繁體中文", speechCode: "zh-TW", region: "Populer" },
  { code: "ar", nameId: "Arab", nameEn: "Arabic", nativeName: "العربية", speechCode: "ar-SA", rtl: true, region: "Populer" },
  { code: "es", nameId: "Spanyol", nameEn: "Spanish", nativeName: "Español", speechCode: "es-ES", region: "Populer" },
  { code: "fr", nameId: "Prancis", nameEn: "French", nativeName: "Français", speechCode: "fr-FR", region: "Populer" },
  { code: "de", nameId: "Jerman", nameEn: "German", nativeName: "Deutsch", speechCode: "de-DE", region: "Populer" },
  { code: "pt", nameId: "Portugis", nameEn: "Portuguese", nativeName: "Português", speechCode: "pt-BR", region: "Populer" },
  { code: "ru", nameId: "Rusia", nameEn: "Russian", nativeName: "Русский", speechCode: "ru-RU", region: "Populer" },
  { code: "hi", nameId: "Hindi", nameEn: "Hindi", nativeName: "हिन्दी", speechCode: "hi-IN", region: "Populer" },
  { code: "it", nameId: "Italia", nameEn: "Italian", nativeName: "Italiano", speechCode: "it-IT", region: "Populer" },
  { code: "nl", nameId: "Belanda", nameEn: "Dutch", nativeName: "Nederlands", speechCode: "nl-NL", region: "Populer" },
  { code: "tr", nameId: "Turki", nameEn: "Turkish", nativeName: "Türkçe", speechCode: "tr-TR", region: "Populer" },

  // Nusantara & Melayu
  { code: "jv", nameId: "Jawa", nameEn: "Javanese", nativeName: "Basa Jawa", speechCode: "jv-ID", region: "Nusantara" },
  { code: "su", nameId: "Sunda", nameEn: "Sundanese", nativeName: "Basa Sunda", speechCode: "su-ID", region: "Nusantara" },
  { code: "ms", nameId: "Melayu", nameEn: "Malay", nativeName: "Bahasa Melayu", speechCode: "ms-MY", region: "Nusantara" },
  { code: "ban", nameId: "Bali", nameEn: "Balinese", nativeName: "Basa Bali", region: "Nusantara" },
  { code: "min", nameId: "Minangkabau", nameEn: "Minangkabau", nativeName: "Baso Minangkabau", region: "Nusantara" },
  { code: "bug", nameId: "Bugis", nameEn: "Buginese", nativeName: "Basa Ugi", region: "Nusantara" },
  { code: "ace", nameId: "Aceh", nameEn: "Acehnese", nativeName: "Bahsa Acèh", region: "Nusantara" },
  { code: "mad", nameId: "Madura", nameEn: "Madurese", nativeName: "Bhâsa Madhurâ", region: "Nusantara" },
  { code: "bjn", nameId: "Banjar", nameEn: "Banjarese", nativeName: "Bahasa Banjar", region: "Nusantara" },
  { code: "mak", nameId: "Makassar", nameEn: "Makassarese", nativeName: "Basa Mangkasara'", region: "Nusantara" },
  { code: "bbc", nameId: "Batak Toba", nameEn: "Batak Toba", nativeName: "Hata Batak Toba", region: "Nusantara" },
  { code: "bew", nameId: "Betawi", nameEn: "Betawi", nativeName: "Bahasa Betawi", region: "Nusantara" },

  // Asia
  { code: "yue", nameId: "Kanton", nameEn: "Cantonese", nativeName: "廣東話", speechCode: "zh-HK", region: "Asia" },
  { code: "vi", nameId: "Vietnam", nameEn: "Vietnamese", nativeName: "Tiếng Việt", speechCode: "vi-VN", region: "Asia" },
  { code: "th", nameId: "Thailand", nameEn: "Thai", nativeName: "ไทย", speechCode: "th-TH", region: "Asia" },
  { code: "tl", nameId: "Tagalog / Filipino", nameEn: "Filipino", nativeName: "Filipino", speechCode: "fil-PH", region: "Asia" },
  { code: "ceb", nameId: "Cebuano", nameEn: "Cebuano", nativeName: "Sinugboanon", region: "Asia" },
  { code: "my", nameId: "Myanmar (Burma)", nameEn: "Burmese", nativeName: "မြန်မာ", region: "Asia" },
  { code: "km", nameId: "Khmer (Kamboja)", nameEn: "Khmer", nativeName: "ខ្មែរ", region: "Asia" },
  { code: "lo", nameId: "Lao", nameEn: "Lao", nativeName: "ລາວ", region: "Asia" },
  { code: "bn", nameId: "Bengali", nameEn: "Bengali", nativeName: "বাংলা", speechCode: "bn-BD", region: "Asia" },
  { code: "ur", nameId: "Urdu", nameEn: "Urdu", nativeName: "اردو", speechCode: "ur-PK", rtl: true, region: "Asia" },
  { code: "ta", nameId: "Tamil", nameEn: "Tamil", nativeName: "தமிழ்", speechCode: "ta-IN", region: "Asia" },
  { code: "te", nameId: "Telugu", nameEn: "Telugu", nativeName: "తెలుగు", speechCode: "te-IN", region: "Asia" },
  { code: "mr", nameId: "Marathi", nameEn: "Marathi", nativeName: "मराठी", speechCode: "mr-IN", region: "Asia" },
  { code: "gu", nameId: "Gujarati", nameEn: "Gujarati", nativeName: "ગુજરાતી", speechCode: "gu-IN", region: "Asia" },
  { code: "pa", nameId: "Punjabi", nameEn: "Punjabi", nativeName: "ਪੰਜਾਬੀ", region: "Asia" },
  { code: "kn", nameId: "Kannada", nameEn: "Kannada", nativeName: "ಕನ್ನಡ", region: "Asia" },
  { code: "ml", nameId: "Malayalam", nameEn: "Malayalam", nativeName: "മലയാളം", region: "Asia" },
  { code: "ne", nameId: "Nepali", nameEn: "Nepali", nativeName: "नेपाली", region: "Asia" },
  { code: "si", nameId: "Sinhala", nameEn: "Sinhala", nativeName: "සිංහල", region: "Asia" },
  { code: "mn", nameId: "Mongolia", nameEn: "Mongolian", nativeName: "Монгол", region: "Asia" },
  { code: "bo", nameId: "Tibet", nameEn: "Tibetan", nativeName: "བོད་ཡིག", region: "Asia" },
  { code: "kk", nameId: "Kazakh", nameEn: "Kazakh", nativeName: "Қазақ тілі", region: "Asia" },
  { code: "uz", nameId: "Uzbek", nameEn: "Uzbek", nativeName: "O'zbekcha", region: "Asia" },
  { code: "ky", nameId: "Kyrgyz", nameEn: "Kyrgyz", nativeName: "Кыргызча", region: "Asia" },
  { code: "tg", nameId: "Tajik", nameEn: "Tajik", nativeName: "Тоҷикӣ", region: "Asia" },
  { code: "tk", nameId: "Turkmen", nameEn: "Turkmen", nativeName: "Türkmençe", region: "Asia" },
  { code: "az", nameId: "Azerbaijan", nameEn: "Azerbaijani", nativeName: "Azərbaycan dili", region: "Asia" },
  { code: "hy", nameId: "Armenia", nameEn: "Armenian", nativeName: "Հայերեն", region: "Asia" },
  { code: "ka", nameId: "Georgia", nameEn: "Georgian", nativeName: "ქართული", region: "Asia" },
  { code: "ps", nameId: "Pashto", nameEn: "Pashto", nativeName: "پښتو", rtl: true, region: "Asia" },
  { code: "ug", nameId: "Uyghur", nameEn: "Uyghur", nativeName: "ئۇيغۇرچە", rtl: true, region: "Asia" },
  { code: "sd", nameId: "Sindhi", nameEn: "Sindhi", nativeName: "سنڌي", rtl: true, region: "Asia" },
  { code: "dv", nameId: "Dhivehi (Maladewa)", nameEn: "Dhivehi", nativeName: "ދިވެހި", rtl: true, region: "Asia" },
  { code: "hmn", nameId: "Hmong", nameEn: "Hmong", nativeName: "Hmoob", region: "Asia" },

  // Eropa
  { code: "pl", nameId: "Polandia", nameEn: "Polish", nativeName: "Polski", speechCode: "pl-PL", region: "Eropa" },
  { code: "uk", nameId: "Ukraina", nameEn: "Ukrainian", nativeName: "Українська", speechCode: "uk-UA", region: "Eropa" },
  { code: "sv", nameId: "Swedia", nameEn: "Swedish", nativeName: "Svenska", speechCode: "sv-SE", region: "Eropa" },
  { code: "no", nameId: "Norwegia", nameEn: "Norwegian", nativeName: "Norsk", speechCode: "nb-NO", region: "Eropa" },
  { code: "da", nameId: "Denmark", nameEn: "Danish", nativeName: "Dansk", speechCode: "da-DK", region: "Eropa" },
  { code: "fi", nameId: "Finlandia", nameEn: "Finnish", nativeName: "Suomi", speechCode: "fi-FI", region: "Eropa" },
  { code: "is", nameId: "Islandia", nameEn: "Icelandic", nativeName: "Íslenska", region: "Eropa" },
  { code: "el", nameId: "Yunani", nameEn: "Greek", nativeName: "Ελληνικά", speechCode: "el-GR", region: "Eropa" },
  { code: "cs", nameId: "Ceko", nameEn: "Czech", nativeName: "Čeština", speechCode: "cs-CZ", region: "Eropa" },
  { code: "sk", nameId: "Slovakia", nameEn: "Slovak", nativeName: "Slovenčina", speechCode: "sk-SK", region: "Eropa" },
  { code: "hu", nameId: "Hungaria", nameEn: "Hungarian", nativeName: "Magyar", speechCode: "hu-HU", region: "Eropa" },
  { code: "ro", nameId: "Rumania", nameEn: "Romanian", nativeName: "Română", speechCode: "ro-RO", region: "Eropa" },
  { code: "bg", nameId: "Bulgaria", nameEn: "Bulgarian", nativeName: "Български", speechCode: "bg-BG", region: "Eropa" },
  { code: "hr", nameId: "Kroasia", nameEn: "Croatian", nativeName: "Hrvatski", region: "Eropa" },
  { code: "sr", nameId: "Serbia", nameEn: "Serbian", nativeName: "Српски", region: "Eropa" },
  { code: "sl", nameId: "Slovenia", nameEn: "Slovenian", nativeName: "Slovenščina", region: "Eropa" },
  { code: "bs", nameId: "Bosnia", nameEn: "Bosnian", nativeName: "Bosanski", region: "Eropa" },
  { code: "mk", nameId: "Makedonia", nameEn: "Macedonian", nativeName: "Македонски", region: "Eropa" },
  { code: "sq", nameId: "Albania", nameEn: "Albanian", nativeName: "Shqip", region: "Eropa" },
  { code: "lt", nameId: "Lituania", nameEn: "Lithuanian", nativeName: "Lietuvių", region: "Eropa" },
  { code: "lv", nameId: "Latvia", nameEn: "Latvian", nativeName: "Latviešu", region: "Eropa" },
  { code: "et", nameId: "Estonia", nameEn: "Estonian", nativeName: "Eesti", region: "Eropa" },
  { code: "be", nameId: "Belarusia", nameEn: "Belarusian", nativeName: "Беларуская", region: "Eropa" },
  { code: "ca", nameId: "Katalan", nameEn: "Catalan", nativeName: "Català", region: "Eropa" },
  { code: "eu", nameId: "Basque", nameEn: "Basque", nativeName: "Euskara", region: "Eropa" },
  { code: "gl", nameId: "Galisia", nameEn: "Galician", nativeName: "Galego", region: "Eropa" },
  { code: "cy", nameId: "Welsh", nameEn: "Welsh", nativeName: "Cymraeg", region: "Eropa" },
  { code: "ga", nameId: "Irlandia", nameEn: "Irish", nativeName: "Gaeilge", region: "Eropa" },
  { code: "gd", nameId: "Gaelik Skotlandia", nameEn: "Scottish Gaelic", nativeName: "Gàidhlig", region: "Eropa" },
  { code: "mt", nameId: "Malta", nameEn: "Maltese", nativeName: "Malti", region: "Eropa" },
  { code: "lb", nameId: "Luksemburg", nameEn: "Luxembourgish", nativeName: "Lëtzebuergesch", region: "Eropa" },

  // Timur Tengah & Afrika
  { code: "fa", nameId: "Persia (Farsi)", nameEn: "Persian", nativeName: "فارسی", speechCode: "fa-IR", rtl: true, region: "Timur Tengah & Afrika" },
  { code: "he", nameId: "Ibrani", nameEn: "Hebrew", nativeName: "עברית", speechCode: "he-IL", rtl: true, region: "Timur Tengah & Afrika" },
  { code: "ku", nameId: "Kurdi", nameEn: "Kurdish", nativeName: "Kurdî", region: "Timur Tengah & Afrika" },
  { code: "sw", nameId: "Swahili", nameEn: "Swahili", nativeName: "Kiswahili", speechCode: "sw-KE", region: "Timur Tengah & Afrika" },
  { code: "af", nameId: "Afrikaans", nameEn: "Afrikaans", nativeName: "Afrikaans", speechCode: "af-ZA", region: "Timur Tengah & Afrika" },
  { code: "am", nameId: "Amharik", nameEn: "Amharic", nativeName: "አማርኛ", region: "Timur Tengah & Afrika" },
  { code: "ha", nameId: "Hausa", nameEn: "Hausa", nativeName: "Hausa", region: "Timur Tengah & Afrika" },
  { code: "yo", nameId: "Yoruba", nameEn: "Yoruba", nativeName: "Yorùbá", region: "Timur Tengah & Afrika" },
  { code: "ig", nameId: "Igbo", nameEn: "Igbo", nativeName: "Igbo", region: "Timur Tengah & Afrika" },
  { code: "zu", nameId: "Zulu", nameEn: "Zulu", nativeName: "isiZulu", region: "Timur Tengah & Afrika" },
  { code: "xh", nameId: "Xhosa", nameEn: "Xhosa", nativeName: "isiXhosa", region: "Timur Tengah & Afrika" },
  { code: "so", nameId: "Somali", nameEn: "Somali", nativeName: "Soomaali", region: "Timur Tengah & Afrika" },
  { code: "mg", nameId: "Malagasi", nameEn: "Malagasy", nativeName: "Malagasy", region: "Timur Tengah & Afrika" },
  { code: "sn", nameId: "Shona", nameEn: "Shona", nativeName: "chiShona", region: "Timur Tengah & Afrika" },
  { code: "rw", nameId: "Kinyarwanda", nameEn: "Kinyarwanda", nativeName: "Ikinyarwanda", region: "Timur Tengah & Afrika" },
  { code: "ti", nameId: "Tigrinya", nameEn: "Tigrinya", nativeName: "ትግርኛ", region: "Timur Tengah & Afrika" },
  { code: "ny", nameId: "Chichewa", nameEn: "Chichewa", nativeName: "Chichewa", region: "Timur Tengah & Afrika" },

  // Amerika & Oseania
  { code: "ht", nameId: "Kreol Haiti", nameEn: "Haitian Creole", nativeName: "Kreyòl Ayisyen", region: "Amerika & Oseania" },
  { code: "qu", nameId: "Quechua", nameEn: "Quechua", nativeName: "Runasimi", region: "Amerika & Oseania" },
  { code: "gn", nameId: "Guarani", nameEn: "Guarani", nativeName: "Avañe'ẽ", region: "Amerika & Oseania" },
  { code: "haw", nameId: "Hawaii", nameEn: "Hawaiian", nativeName: "ʻŌlelo Hawaiʻi", region: "Amerika & Oseania" },
  { code: "mi", nameId: "Maori", nameEn: "Maori", nativeName: "Te Reo Māori", region: "Amerika & Oseania" },
  { code: "sm", nameId: "Samoa", nameEn: "Samoan", nativeName: "Gagana Samoa", region: "Amerika & Oseania" },
  { code: "fj", nameId: "Fiji", nameEn: "Fijian", nativeName: "Vosa Vakaviti", region: "Amerika & Oseania" },

  // Klasik & Buatan
  { code: "la", nameId: "Latin", nameEn: "Latin", nativeName: "Latina", region: "Klasik & Lainnya" },
  { code: "sa", nameId: "Sanskerta", nameEn: "Sanskrit", nativeName: "संस्कृतम्", region: "Klasik & Lainnya" },
  { code: "eo", nameId: "Esperanto", nameEn: "Esperanto", nativeName: "Esperanto", region: "Klasik & Lainnya" },
  { code: "yi", nameId: "Yiddish", nameEn: "Yiddish", nativeName: "ייִדיש", rtl: true, region: "Klasik & Lainnya" },
  { code: "fy", nameId: "Frisia", nameEn: "Frisian", nativeName: "Frysk", region: "Klasik & Lainnya" },
];

export function filterLanguages(query: string, includeAuto = false): LanguageOption[] {
  const pool = includeAuto ? [AUTO_DETECT_LANGUAGE, ...WORLD_LANGUAGES] : WORLD_LANGUAGES;
  const q = query.trim().toLowerCase();
  if (!q) return pool;
  return pool.filter(
    (lang) =>
      lang.nameId.toLowerCase().includes(q) ||
      lang.nameEn.toLowerCase().includes(q) ||
      lang.nativeName.toLowerCase().includes(q) ||
      lang.code.toLowerCase().includes(q) ||
      lang.region.toLowerCase().includes(q)
  );
}

export function findLanguageByCode(code: string): LanguageOption | undefined {
  if (code === "auto") return AUTO_DETECT_LANGUAGE;
  return WORLD_LANGUAGES.find((l) => l.code === code);
}

export function resolveLanguageLabel(codeOrCustom: string): string {
  const found = findLanguageByCode(codeOrCustom);
  if (found) return found.code === "auto" ? "auto" : `${found.nameEn} (${found.nativeName})`;
  return codeOrCustom;
}

export function resolveLanguageDisplay(codeOrCustom: string): string {
  const found = findLanguageByCode(codeOrCustom);
  if (found) return found.nameId;
  return codeOrCustom;
}

export interface SamplePhrase {
  label: string;
  sourceLang: string;
  targetLang: string;
  text: string;
}

export const SAMPLE_PHRASES: SamplePhrase[] = [
  {
    label: "Sapaan Bisnis",
    sourceLang: "id",
    targetLang: "en",
    text: "Selamat pagi, terima kasih telah meluangkan waktu untuk berdiskusi mengenai kerja sama proyek kuartal depan. Saya telah melampirkan ringkasan dokumen dan jadwal implementasi.",
  },
  {
    label: "Wisata ke Jepang",
    sourceLang: "id",
    targetLang: "ja",
    text: "Permisi, di mana stasiun kereta terdekat menuju Shibuya? Apakah saya bisa membayar tiket menggunakan kartu transportasi?",
  },
  {
    label: "Bahasa Jawa Halus",
    sourceLang: "id",
    targetLang: "jv",
    text: "Halo, kabar saya baik. Semoga keluarga di rumah selalu sehat dan dilancarkan rezekinya.",
  },
  {
    label: "Arab ke Indonesia",
    sourceLang: "auto",
    targetLang: "id",
    text: "التكنولوجيا الحديثة تتيح للناس التواصل وتبادل المعرفة عبر جميع اللغات في الوقت الفعلي.",
  },
];
