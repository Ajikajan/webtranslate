import { useState, useRef, useEffect, useMemo } from "react";
import { ChevronDown, Search, Check, X } from "lucide-react";
import {
  filterLanguages,
  resolveLanguageDisplay,
  findLanguageByCode,
  type LanguageOption,
} from "../data/languages";

interface LanguagePickerProps {
  value: string;
  onChange: (value: string) => void;
  includeAuto?: boolean;
  label: string;
  id?: string;
}

export default function LanguagePicker({
  value,
  onChange,
  includeAuto = false,
  label,
  id,
}: LanguagePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedObj = useMemo(() => findLanguageByCode(value), [value]);
  const displayName = resolveLanguageDisplay(value);

  const filtered = useMemo(() => filterLanguages(query, includeAuto), [query, includeAuto]);

  const grouped = useMemo(() => {
    const groups = new Map<string, LanguageOption[]>();
    for (const lang of filtered) {
      const list = groups.get(lang.region) || [];
      list.push(lang);
      groups.set(lang.region, list);
    }
    return Array.from(groups.entries());
  }, [filtered]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    const t = setTimeout(() => searchInputRef.current?.focus(), 20);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      clearTimeout(t);
    };
  }, [open]);

  const handleSelect = (codeOrCustom: string) => {
    onChange(codeOrCustom);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${displayName}`}
        onClick={() => setOpen((prev) => !prev)}
        className="group flex items-center gap-1.5 sm:gap-2 h-10 px-2 sm:px-3 rounded-lg border border-transparent hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/40 transition-colors max-w-[148px] sm:max-w-[230px]"
      >
        <span className="text-sm font-semibold text-slate-900 truncate whitespace-nowrap">
          {displayName}
        </span>
        {selectedObj && selectedObj.code !== "auto" && selectedObj.nativeName !== selectedObj.nameId && (
          <span className="hidden sm:inline text-xs text-slate-500 truncate max-w-[84px]">
            {selectedObj.nativeName}
          </span>
        )}
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-[#1D4ED8]" : "group-hover:text-slate-600"
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`Pilih ${label}`}
          className="absolute left-0 top-full mt-2 z-50 w-[300px] sm:w-[340px] bg-white border border-slate-200 rounded-xl shadow-[0_12px_36px_rgba(15,23,42,0.12)] overflow-hidden"
        >
          <div className="p-2.5 border-b border-slate-100">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari 115+ bahasa atau ketik manual..."
                aria-label="Cari bahasa"
                className="w-full h-9 pl-9 pr-8 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Hapus pencarian bahasa"
                  onClick={() => setQuery("")}
                  className="absolute right-2 p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div role="listbox" className="max-h-[320px] overflow-y-auto py-1.5">
            {query.trim().length > 1 && (
              <button
                type="button"
                onClick={() => handleSelect(query.trim())}
                className="w-full px-3.5 py-2 text-left text-sm flex items-center justify-between gap-2 text-[#1D4ED8] hover:bg-blue-50/70 border-b border-slate-100 mb-1"
              >
                <span className="truncate">
                  Gunakan bahasa manual: <strong>{query.trim()}</strong>
                </span>
              </button>
            )}

            {grouped.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-slate-500">
                Tidak ada di daftar. Klik opsi manual di atas untuk menerjemahkan bahasa tersebut.
              </div>
            ) : (
              grouped.map(([region, langs]) => (
                <div key={region} className="mb-1.5 last:mb-0">
                  <div className="px-3.5 py-1 text-xs font-medium text-slate-400">
                    {region}
                  </div>
                  {langs.map((lang) => {
                    const active = value === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => handleSelect(lang.code)}
                        className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                          active
                            ? "bg-blue-50 text-[#1D4ED8]"
                            : "text-slate-800 hover:bg-slate-50"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">
                            {lang.nameId}
                          </div>
                          {lang.code !== "auto" && (
                            <div className="text-xs text-slate-500 truncate">
                              {lang.nativeName} · {lang.nameEn}
                            </div>
                          )}
                        </div>
                        {active && <Check className="w-4 h-4 shrink-0 text-[#1D4ED8]" />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
