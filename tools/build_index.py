#!/usr/bin/env python3
"""Scan 总工程/ and downloads/ and generate data/index_data.js."""
import datetime
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TREE = os.path.join(ROOT, "总工程")
DOWNLOADS = os.path.join(ROOT, "downloads")
OUT = os.path.join(ROOT, "data", "index_data.js")

SYSTEM_ORDER = ["叙事", "经济", "战斗", "心流", "笔段"]
AI_ORDER = ["DeepSeek", "GPT", "Claude", "Hermes", "GoodBot"]
SYS_FIELD_ORDER = ["制作进度", "后续制作方向", "负责的制作内容", "使用的技能", "待做项"]
OV_FIELD_ORDER = ["制作进度", "后续制作方向", "负责的制作内容", "使用的技能"]
TEXT_EXT = {".md", ".txt", ".json", ".yaml", ".yml", ".csv", ".ini", ".toml"}


def read_text(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            return f.read()
    except Exception:
        return None


def file_info(path, base=ROOT):
    st = os.stat(path)
    ext = os.path.splitext(path)[1].lower()
    text = read_text(path) if ext in TEXT_EXT else None
    stripped = (text or "").strip()
    is_placeholder = os.path.basename(path).startswith("_待填写") or stripped in ("", "待填写。", "待填写")
    return {
        "name": os.path.basename(path),
        "rel": os.path.relpath(path, base).replace(os.sep, "/"),
        "path": os.path.relpath(path, ROOT).replace(os.sep, "/"),
        "size": st.st_size,
        "mtime": datetime.datetime.fromtimestamp(st.st_mtime).astimezone().isoformat(timespec="seconds"),
        "placeholder": is_placeholder,
        "text": text,
    }


def list_files_recursive(d):
    out = []
    if not os.path.isdir(d):
        return out
    for cur, dirs, files in os.walk(d):
        dirs.sort()
        for fn in sorted(files):
            if fn.startswith("."):
                continue
            out.append(file_info(os.path.join(cur, fn), d))
    return out


def sort_by_order(items, order):
    return sorted(items, key=lambda n: (order.index(n) if n in order else len(order), n))


def scan_progress_overview():
    ov_dir = os.path.join(TREE, "进度总览")
    if not os.path.isdir(ov_dir):
        return []
    ai_names = sort_by_order(
        [n for n in os.listdir(ov_dir) if os.path.isdir(os.path.join(ov_dir, n))],
        AI_ORDER,
    )
    out = []
    for ai in ai_names:
        ad = os.path.join(ov_dir, ai)
        files = []
        raw_fns = [fn for fn in os.listdir(ad) if os.path.isfile(os.path.join(ad, fn))]
        raw_fns.sort(key=lambda fn: (
            OV_FIELD_ORDER.index(os.path.splitext(fn)[0]) if os.path.splitext(fn)[0] in OV_FIELD_ORDER else len(OV_FIELD_ORDER),
            fn,
        ))
        for fn in raw_fns:
            info = file_info(os.path.join(ad, fn), ad)
            info["field"] = os.path.splitext(fn)[0]
            files.append(info)
        out.append({
            "ai": ai,
            "path": os.path.relpath(ad, ROOT).replace(os.sep, "/"),
            "fields": files,
        })
    return out


def scan_systems():
    if not os.path.isdir(TREE):
        return []
    names = sort_by_order(
        [n for n in os.listdir(TREE) if os.path.isdir(os.path.join(TREE, n)) and n != "进度总览"],
        SYSTEM_ORDER,
    )
    systems = []
    for name in names:
        sd = os.path.join(TREE, name)
        overview = [
            file_info(os.path.join(sd, fn), sd)
            for fn in sorted(os.listdir(sd))
            if os.path.isfile(os.path.join(sd, fn))
        ]
        ai_dir = os.path.join(sd, "AI产出")
        ai_outputs = []
        if os.path.isdir(ai_dir):
            ai_names = sort_by_order(
                [n for n in os.listdir(ai_dir) if os.path.isdir(os.path.join(ai_dir, n))],
                AI_ORDER,
            )
            for ai in ai_names:
                ad = os.path.join(ai_dir, ai)
                fns = [fn for fn in os.listdir(ad) if os.path.isfile(os.path.join(ad, fn))]
                fns.sort(key=lambda fn: (
                    SYS_FIELD_ORDER.index(os.path.splitext(fn)[0]) if os.path.splitext(fn)[0] in SYS_FIELD_ORDER else len(SYS_FIELD_ORDER),
                    fn,
                ))
                fields = []
                for fn in fns:
                    info = file_info(os.path.join(ad, fn), ad)
                    info["field"] = os.path.splitext(fn)[0]
                    fields.append(info)
                ai_outputs.append({
                    "ai": ai,
                    "path": os.path.relpath(ad, ROOT).replace(os.sep, "/"),
                    "fields": fields,
                })
        proposals = list_files_recursive(os.path.join(sd, "建议与修改提案"))
        systems.append({
            "name": name,
            "path": os.path.relpath(sd, ROOT).replace(os.sep, "/"),
            "overview": overview,
            "aiOutputs": ai_outputs,
            "proposals": proposals,
        })
    return systems


def scan_downloads():
    out = []
    if not os.path.isdir(DOWNLOADS):
        return out
    for cur, dirs, files in os.walk(DOWNLOADS):
        dirs.sort()
        for fn in sorted(files):
            if fn.startswith(".") or fn.lower() == "readme.md":
                continue
            p = os.path.join(cur, fn)
            st = os.stat(p)
            out.append({
                "name": os.path.relpath(p, DOWNLOADS).replace(os.sep, "/"),
                "path": os.path.relpath(p, ROOT).replace(os.sep, "/"),
                "size": st.st_size,
                "mtime": datetime.datetime.fromtimestamp(st.st_mtime).astimezone().isoformat(timespec="seconds"),
            })
    return out


def main():
    root_files = (
        [file_info(os.path.join(TREE, fn), TREE) for fn in sorted(os.listdir(TREE)) if os.path.isfile(os.path.join(TREE, fn))]
        if os.path.isdir(TREE)
        else []
    )
    data = {
        "generatedAt": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "treeExists": os.path.isdir(TREE),
        "repo": {
            "owner": "yyzqq016gmai",
            "name": "game-progress-monitor",
            "branch": "main",
        },
        "rootFiles": root_files,
        "progressOverview": scan_progress_overview(),
        "systems": scan_systems(),
        "downloads": scan_downloads(),
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("window.GPM_TREE = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n")
    os.replace(tmp, OUT)
    print(f"wrote {OUT} systems={len(data['systems'])} overview={len(data['progressOverview'])} downloads={len(data['downloads'])}")


if __name__ == "__main__":
    main()
