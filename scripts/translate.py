"""Incrementally translate public prose. No HTML or executable model code is loaded."""
import argparse
import hashlib
import json
from pathlib import Path
import os
import re
import sys
import unicodedata
from collections import Counter
import time
import urllib.request

PIN = "9837c3b66691cefedef5242d9643be25aaa243ea"
REPO = "olob0/madlad400-3b-mt-ct2-int8_float16"
DIGESTS = {
    "config.json": "90fb54962455a4e0a0bc7235c0f063d7e46d9c1a1ae003af8059809abd6aeece",
    "model.bin": "75aef28fc5daf0fe1b5b87acba2414a1cb1b418d6e48422841e584bb3eac57bc",
    "shared_vocabulary.json": "c327551ce3ca6efc7b437e11a267f79979893332dda8a1d146e2c950815193f8",
    "spiece.model": "ef11ac9a22c7503492f56d48dce53be20e339b63605983e9f27d2cd0e0f3922c",
}
MODEL = Path(".tmp/translator")
ROOT = Path("apps/docs/translations")
FLAGS = re.compile(r"^(![\w-]+) +")
SLOTS = re.compile(r"\[\d+\]")
HAN = re.compile(r"[\u3400-\u9fff]")
CACHE = Path(".tmp/translation-cache")
INPUTS = Path(os.getenv("TD_TRANSLATION_INPUTS", ".tmp"))
LANGS = ["en-us", "zh-cn", "zh-tw", "ja-jp", "ko-kr", "de-de", "fr-fr", "es-es", "pt-br", "ru-ru"]


# Use the same terminology as the language picker, plugin catalog and settings.
# Only apply these substitutions to new OpenCC output, never to reviewed text.
def traditional(converter, text):
    value = converter.convert(text)
    for before, after in (
        ("宣告瞭", "宣告了"), ("展示瞭", "展示了"), ("外掛", "插件"),
        ("應用程序", "應用程式"), ("許可權", "權限"), ("客戶端", "用戶端"),
        ("服務端", "伺服器端"), ("標籤頁", "分頁"), ("只讀", "唯讀"),
        ("會話", "工作階段"), ("後臺", "背景"), ("前臺", "前景"),
        ("網絡", "網路"), ("審批", "核准"), ("批准", "核准"),
        ("自定義", "自訂"), ("列表", "清單"), ("訪問", "存取"),
        ("本地化", "在地化"), ("本地", "本機"), ("釋出", "發布"),
        ("配置檔案", "設定檔"), ("跟蹤", "追蹤"), ("可執行檔案", "可執行檔"),
    ):
        value = value.replace(before, after)
    value = value.replace("“", "「").replace("”", "」").replace("‘", "『").replace("’", "』")
    value = re.sub("(?<!連接)(?<!連線)埠", "連接埠", value)
    value = re.sub("響應(?!式)", "回應", value)
    return re.sub("主機名(?!稱)", "主機名稱", value)


def ensure_model():
    MODEL.mkdir(exist_ok=True, parents=True)
    for name, sha in DIGESTS.items():
        file = MODEL / name
        if not file.exists():
            import shutil
            with urllib.request.urlopen(f"https://huggingface.co/{REPO}/resolve/{PIN}/{name}", timeout=120) as r:
                with file.with_suffix(".partial").open("wb") as f:
                    shutil.copyfileobj(r, f)
            file.with_suffix(".partial").replace(file)
        with file.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != sha:
                raise ValueError("Invalid model file " + name)


def read(file, default=None):
    return json.loads(file.read_text(encoding="utf8")) if file.is_file() else default


def save(file, obj):
    file.parent.mkdir(exist_ok=True, parents=True)
    temp = file.with_suffix(".tmp")
    temp.write_text(json.dumps(obj, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf8", newline="\n")
    temp.replace(file)


# Model output is never treated as markup. Keep identifiers and versions
# exact, and reject invented dates, dropped quantities and damaged slots.
TERMS = read(Path(__file__).with_name("translation-terms.json"))
TECH = re.compile(r"(?<![A-Za-z0-9_])(?:" + "|".join(map(re.escape, TERMS)) + r")(?![A-Za-z0-9_])")
NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
# Protect compact SDK results as a unit, including arrays of nested records.
# Match balanced braces so adjacent records can move independently in prose.
FIELD = r"[a-zA-Z0-9_,:|?\[\]]"
record = r"\{[a-zA-Z_]" + FIELD + r"*\}"
for _ in range(2):
    record = r"\{[a-zA-Z_](?:" + FIELD + "|" + record + r")*\}"
SHAPE = re.compile(record)
# Plain-text chords also occur inside instructions, outside Markdown code.
CHORD = re.compile(
    r"(?<![a-zA-Z0-9_])(?:(?:Ctrl/Cmd|Ctrl|Control|Cmd|Command|Alt|Option|Shift|Meta|Super|Win|Escape|Esc)\+)+"
    r"(?:Left/Right|C/V|F\d{1,2}|Home|End|Tab|Space|Enter|Delete|Del|Backspace|Escape|Esc|Insert|"
    r"PageUp|PageDown|Left|Right|Up|Down|[A-Za-z0-9←→↑↓])(?![a-zA-Z0-9_])"
)
FUNCTION_KEY = re.compile(r"(?<![a-zA-Z0-9_])F(?:[1-9]|1[0-9]|2[0-4])(?![a-zA-Z0-9_])")
ARROW = re.compile(r"[←↑→↓]")
PROTECT = re.compile("|".join(r.pattern for r in (SLOTS, SHAPE, CHORD, FUNCTION_KEY, ARROW, TECH, NUMBER)))
FULLWIDTH = re.compile(r"[！-～]")


def references(src, value):
    if not value:
        return False
    if re.fullmatch(r"[0-9a-f]{7,40}",src) or re.fullmatch(r"(?:[.\w+#-]+, ){6,}[.\w+#-]+",src):
        return src == value
    # A translation can spell out a source-language number word as a digit.
    # Explicit source values must still be present, including their precision.
    raw, result = SLOTS.sub("", src), SLOTS.sub("", value)
    if any(term not in result for term in TECH.findall(raw)):
        return False
    for literal in (SHAPE, CHORD, FUNCTION_KEY):
        if Counter(literal.findall(raw)) != Counter(literal.findall(result)):
            return False
    # A right arrow alone often separates menu items in prose. In directional
    # instructions, keep each key, including repeated presses and paired arrows.
    if re.search(r"[←↑↓]", raw + result) and Counter(ARROW.findall(raw)) != Counter(ARROW.findall(result)):
        return False
    required = Counter(NUMBER.findall(raw))
    seen = Counter(NUMBER.findall(result))
    if required - seen:
        return False
    return not any(len(number) > 2 for number in (seen - required))


def validate(src, value):
    return (isinstance(value, str) and 0 < len(value.strip()) < max(120, len(src) * 5)
            and sorted(SLOTS.findall(src)) == sorted(SLOTS.findall(value))
            and references(src, value)
            and not re.search(r"[\0-\x08\uFFFD]|⁇|<2[a-z]+>|(.{8,80})\1{3}", value))


def clean(src, value):
    result = re.sub(r"[\[［【]\s*(\d+)\s*[\]］】]", r"[\1]", value).strip()
    result = re.sub(r"\b(?:Tunnel[dD]e|Tunneldee|Tunelde|TunnelDe|Tunnel­de)\b", "Tunnelde", result)
    result = FULLWIDTH.sub(lambda m: unicodedata.normalize("NFKC", m[0]) if re.match("[a-zA-Z0-9.-]",unicodedata.normalize("NFKC",m[0])) else m[0], result)
    return result if validate(src, result) else ""


def mask(text):
    literals = {}
    slot = max([int(s[1:-1]) for s in SLOTS.findall(text)] + [0])

    def substitute(match):
        nonlocal slot
        value = match[0]
        if SLOTS.fullmatch(value):
            return value
        slot += 1
        key = f"[{slot}]"
        literals[key] = value
        return key

    return PROTECT.sub(substitute, text), literals


def restore(original, masked, literals, result):
    text = clean(masked, result)
    return clean(original, SLOTS.sub(lambda m: literals.get(m[0],m[0]), text))


class Model:
    def __init__(self, device):
        import ctranslate2
        import sentencepiece
        ensure_model()
        self.sp = sentencepiece.SentencePieceProcessor(model_file=str(MODEL / "spiece.model"))
        self.mt = ctranslate2.Translator(str(MODEL), device=device,
                                         compute_type="int8_float16" if device == "cuda" else "int8",
                                         intra_threads=min(os.cpu_count() or 2, 6))

    def translate(self, texts, lang, beam):
        data = [self.sp.encode(f"<2{lang}> {text}", out_type=str) + ["</s>"] for text in texts]
        rows = self.mt.translate_batch(data, beam_size=beam, max_decoding_length=420,
                                       no_repeat_ngram_size=6, disable_unk=True)
        return [self.sp.decode(row.hypotheses[0]).strip() for row in rows]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--device", default="cpu", choices=["cpu","cuda"])
    parser.add_argument("--beam", type=int, default=1)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--languages", nargs="+", choices=LANGS, default=LANGS)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--restore", action="store_true", help="Merge cached additions without loading the model")
    args = parser.parse_args()
    mt = converter = None
    for locale in args.languages:
        started = time.time()
        lang = locale.split("-")[0]
        src = {"en-us": "mixed", "zh-cn": "zh", "zh-tw": "tw"}.get(locale, "en")
        texts = read(INPUTS / ("translate-" + src + ".json"))
        path = ROOT / (locale + ".json")
        # Cache only additions. Checked-in and reviewed translations win.
        cached = read(CACHE / path.name, {}) if not args.check else {}
        base = read(path, {})
        old = {**cached, **base}
        values = {k:clean(k,old[k]) for k in texts if isinstance(old.get(k), str)}
        values = {k:v for k,v in values.items() if v}
        if args.check:
            values = {k:v for k,v in values.items() if validate(k, old[k])}
        missing = [k for k in texts if k not in values]
        print(locale, len(values), "cached,", len(missing), "new", flush=True)
        if args.restore:
            if old != base and values != base:
                save(path, {**base, **values})
            continue
        if args.check:
            if missing:
                sys.exit("Missing or invalid translations. Run pnpm translate.")
            continue
        if not missing:
            if len(base) != len(values) or base != values:
                save(path, values)
            continue
        if locale == "zh-tw":
            if converter is None:
                from opencc import OpenCC
                converter = OpenCC("s2twp")
            simplified = read(ROOT / "zh-cn.json",{})
            for s in missing:
                candidate = simplified.get(s,s)
                if s in simplified or HAN.search(s):
                    value = traditional(converter, candidate) if HAN.search(candidate) else candidate
                    if validate(s, value):
                        values[s] = value
        retries = []
        for k in missing:
            if re.fullmatch(r"[0-9a-f]{7,40}", k) or re.fullmatch(r"(?:[.\w+#-]+, ){6,}[.\w+#-]+", k) or TECH.fullmatch(k):
                values[k] = k
        remaining = sorted((k for k in missing if k not in values), key=len)
        if remaining and not mt:
            mt = Model(args.device)
        count = len(remaining)
        for index in range(0, count, args.batch):
            batch = remaining[index:index + args.batch]
            source = [FLAGS.sub("", s) for s in batch]
            masked = [mask(text) for text in source]
            outputs = mt.translate([item[0] for item in masked], lang, args.beam)
            for s, original, (hidden,literals), value in zip(batch, source, masked, outputs):
                text = restore(original, hidden, literals, value)
                if text:
                    if locale == "zh-tw":
                        text = traditional(converter, text)
                    values[s] = s[:len(s)-len(original)] + text
                else:
                    retries.append(s)
            if (index // args.batch) % 25 == 0:
                save(path, values)
                print(locale, index + len(batch), "/", count, "retry",len(retries),round(time.time()-started,1),flush=True)
        save(path, values)
        for index in range(0,len(retries),args.batch):
            batch = retries[index:index + args.batch]
            # A difficult inline reference is safer left in place. Translate
            # the surrounding text independently, keeping the original links.
            parts = {s:re.split("(" + PROTECT.pattern + ")", FLAGS.sub("",s)) for s in batch}
            todo = list(dict.fromkeys(p.strip() for row in parts.values() for p in row if (re.search("[a-zA-Z]", p) or HAN.search(p)) and not PROTECT.fullmatch(p)))
            result = dict(zip(todo, mt.translate(todo,lang,2))) if todo else {}
            for s, row in parts.items():
                prefix = FLAGS.match(s)
                value = (prefix[0] if prefix else "") + "".join(
                    p.replace(p.strip(), clean(p.strip(), result[p.strip()]) or p.strip()) if p.strip() in result else p for p in row)
                if locale == "zh-tw":
                    value = traditional(converter, value)
                if validate(s,value):
                    values[s] = value
                else:
                    print("Invalid translation", locale, hashlib.sha256(s.encode()).hexdigest()[:12], flush=True)  # no untrusted text in workflow logs
        save(path, values)
        save(CACHE / path.name, {k:v for k,v in values.items() if k not in base or k in cached})
        print(locale,len(values), "of",len(texts),"finished",round(time.time()-started,1),flush=True)
        if len(values) != len(texts):
            raise RuntimeError("Invalid translations for " + locale)


if __name__ == "__main__":
    main()
