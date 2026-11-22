"""Pemeriksa statis untuk script Python buatan Voz.AI (dipanggil kode.js lewat stdin).

Kode TIDAK dijalankan: hanya dibaca dengan ast. Keluaran: daftar pesan (JSON) di stdout.
Yang diperiksa: kesalahan sintaks, nama yang dipakai tapi tidak pernah didefinisikan, "for x in x",
jumlah argumen saat memanggil fungsi buatan sendiri, dan logging yang belum dikonfigurasi.
"""
import ast
import builtins
import importlib
import json
import sys

# Modul bawaan yang aman diimpor untuk mengecek apakah sebuah atribut memang ada (math.random itu TIDAK ada).
MODUL_BAWAAN = {
    "math", "random", "os", "sys", "json", "csv", "re", "time", "datetime", "pathlib", "shutil", "itertools",
    "collections", "functools", "string", "statistics", "argparse", "logging", "uuid", "glob", "tempfile",
    "textwrap", "decimal", "fractions", "operator", "copy", "enum", "dataclasses", "typing", "calendar",
}


def periksa(kode: str) -> list[str]:
    try:
        pohon = ast.parse(kode)
    except SyntaxError as galat:
        return [f"Kesalahan sintaks Python di baris {galat.lineno}: {galat.msg}."]

    temuan: list[str] = []
    terikat = set(dir(builtins)) | {"__name__", "__file__", "__doc__", "__builtins__"}
    dipakai: list[ast.Name] = []

    for n in ast.walk(pohon):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            terikat.add(n.name)
        elif isinstance(n, ast.arg):
            terikat.add(n.arg)
        elif isinstance(n, ast.Import):
            for alias in n.names:
                terikat.add((alias.asname or alias.name).split(".")[0])
        elif isinstance(n, ast.ImportFrom):
            for alias in n.names:
                terikat.add(alias.asname or alias.name)
        elif isinstance(n, ast.Name):
            if isinstance(n.ctx, (ast.Store, ast.Del)):
                terikat.add(n.id)
            else:
                dipakai.append(n)
        elif isinstance(n, ast.ExceptHandler) and n.name:
            terikat.add(n.name)
        elif isinstance(n, (ast.Global, ast.Nonlocal)):
            terikat.update(n.names)
        elif isinstance(n, (ast.MatchAs, ast.MatchStar)) and n.name:
            terikat.add(n.name)

    # 1) Nama yang dipakai tapi tidak pernah didefinisikan / diimpor di mana pun.
    hilang: dict[str, int] = {}
    for n in dipakai:
        if n.id not in terikat:
            hilang.setdefault(n.id, n.lineno)
    for nama, baris in sorted(hilang.items(), key=lambda x: x[1]):
        temuan.append(f'Nama "{nama}" dipakai di baris {baris} tapi tidak pernah didefinisikan atau diimpor.')

    # 2) Variabel loop yang menimpa daftarnya sendiri.
    for n in ast.walk(pohon):
        if (isinstance(n, (ast.For, ast.AsyncFor)) and isinstance(n.target, ast.Name)
                and isinstance(n.iter, ast.Name) and n.target.id == n.iter.id):
            temuan.append(
                f'Baris {n.lineno}: "for {n.target.id} in {n.iter.id}" menimpa daftarnya sendiri, '
                f'jadi setelah loop "{n.iter.id}" bukan daftar lagi. Beri nama lain untuk variabel loop.')

    # 3) Jumlah argumen saat memanggil fungsi tingkat atas buatan sendiri.
    fungsi = {n.name: n for n in pohon.body if isinstance(n, ast.FunctionDef)}
    for n in ast.walk(pohon):
        if not (isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in fungsi):
            continue
        d = fungsi[n.func.id].args
        if d.vararg or d.kwarg or any(isinstance(a, ast.Starred) for a in n.args) or any(k.arg is None for k in n.keywords):
            continue
        nama_pos = [a.arg for a in d.posonlyargs + d.args]
        wajib = len(nama_pos) - len(d.defaults)
        diberi = len(n.args)
        kunci = {k.arg for k in n.keywords}
        if diberi > len(nama_pos):
            temuan.append(f'Baris {n.lineno}: {n.func.id}() dipanggil dengan {diberi} argumen, padahal hanya menerima {len(nama_pos)}.')
        else:
            kurang = [a for a in nama_pos[diberi:wajib] if a not in kunci]
            wajib_kw = [a.arg for a, bawaan in zip(d.kwonlyargs, d.kw_defaults) if bawaan is None and a.arg not in kunci]
            if kurang or wajib_kw:
                temuan.append(f'Baris {n.lineno}: {n.func.id}() dipanggil tanpa argumen wajib: {", ".join(kurang + wajib_kw)}.')

    # 4b) Atribut modul bawaan yang tidak ada: "math.random()" (yang benar random.random()), "os.exists", dan sejenisnya.
    alias: dict[str, str] = {}
    for n in ast.walk(pohon):
        if isinstance(n, ast.Import):
            for a in n.names:
                if a.name in MODUL_BAWAAN:
                    alias[a.asname or a.name] = a.name
    ditimpa = {n.id for n in ast.walk(pohon) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)}
    sudah: set[str] = set()
    for n in ast.walk(pohon):
        if (isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id in alias
                and n.value.id not in ditimpa):
            kunci = f"{n.value.id}.{n.attr}"
            if kunci in sudah:
                continue
            try:
                modul = importlib.import_module(alias[n.value.id])
            except Exception:
                continue
            if not hasattr(modul, n.attr):
                sudah.add(kunci)
                saran = ' Angka acak ada di modul random: random.random(), random.uniform(a, b).' if kunci == "math.random" else ""
                temuan.append(f'Baris {n.lineno}: "{kunci}" tidak ada di modul {alias[n.value.id]}.{saran}')

    # 4c) Metode Path yang tidak menerima argumen posisi: p.exists(x), p.is_file(x), p.is_dir(x), p.iterdir(x).
    for n in ast.walk(pohon):
        if (isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
                and n.func.attr in ("exists", "is_file", "is_dir", "iterdir") and n.args):
            penerima = n.func.value
            # os.path.exists(x) sah: penerimanya modul os.path, bukan objek Path.
            if isinstance(penerima, ast.Attribute) and penerima.attr == "path":
                continue
            if isinstance(penerima, ast.Name) and penerima.id in ("path", "osp"):
                continue
            temuan.append(f'Baris {n.lineno}: .{n.func.attr}() pada objek Path tidak menerima argumen. '
                          f'Untuk mengecek file lain tulis (folder / nama).{n.func.attr}().')

    # 4) logging dipakai tapi tidak pernah dikonfigurasi: pesan INFO tidak tampil.
    pakai_log = any(
        isinstance(n, ast.Attribute) and n.attr in ("info", "debug")
        and isinstance(n.value, ast.Name) and n.value.id in ("log", "logger", "logging")
        for n in ast.walk(pohon))
    if pakai_log and "basicConfig" not in kode and "addHandler" not in kode and "dictConfig" not in kode:
        temuan.append("logging dipakai tanpa logging.basicConfig(...): pesan INFO tidak akan tampil. "
                      "Panggil logging.basicConfig(level=logging.INFO) di main().")

    return temuan[:8]


if __name__ == "__main__":
    sys.stdout.write(json.dumps(periksa(sys.stdin.read()), ensure_ascii=False))
