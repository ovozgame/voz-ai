'use strict';
// KURIKULUM BLENDER & PYTHON — ditulis guru (Claude) setelah uji babak 3.
// Kesalahan yang diperbaiki pelajaran ini: "bola" dibuat sebagai kubus, math.random() (tidak ada di Python),
// node shader karangan ("ShaderNodeGradient"), satu material dipakai semua objek padahal diminta gradasi.

const R = String.raw;

module.exports = [
  {
    platform: 'blender', bahasa: 'python',
    judul: 'Banyak BOLA disusun melingkar, ukuran acak, warna gradasi (satu material per objek; bola dari bmesh, tanpa bpy.ops)',
    kata: /\b(bola|sphere|melingkar|lingkaran|circle|circular|gradasi|gradient|spiral|orbit|cincin|ring)\b/i,
    kode: R`import math
import random

import bmesh
import bpy

KONFIG = {
    "jumlah": 15,
    "radius_lingkaran": 6.0,          # meter, jarak tiap bola dari pusat
    "radius_bola_min": 0.3,
    "radius_bola_max": 0.9,
    "warna_awal": (1.0, 0.0, 0.0),    # merah
    "warna_akhir": (0.0, 0.0, 1.0),   # biru
}


def buat_material(nama, rgb):
    """Satu material sederhana: warna diisi langsung ke Base Color (tidak perlu node tambahan)."""
    mat = bpy.data.materials.new(nama)
    mat.use_nodes = True
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        raise RuntimeError("Node Principled BSDF tidak ditemukan")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    return mat


def buat_bola(nama, radius, lokasi):
    """Bola UV sungguhan dari bmesh (bukan kubus), tidak bergantung konteks."""
    mesh = bpy.data.meshes.new(nama)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=radius)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(nama, mesh)
    obj.location = lokasi
    bpy.context.collection.objects.link(obj)  # wajib supaya muncul di scene
    return obj


def campur(a, b, t):
    """Warna di antara a dan b: t = 0 menghasilkan a, t = 1 menghasilkan b."""
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def main():
    jumlah = KONFIG["jumlah"]
    for i in range(jumlah):
        sudut = 2 * math.pi * i / jumlah               # posisi melingkar: sudut dibagi rata
        lokasi = (KONFIG["radius_lingkaran"] * math.cos(sudut),
                  KONFIG["radius_lingkaran"] * math.sin(sudut),
                  0.0)
        radius = random.uniform(KONFIG["radius_bola_min"], KONFIG["radius_bola_max"])  # acak dari modul random
        nama = f"Bola_{i + 1:02d}"
        obj = buat_bola(nama, radius, lokasi)

        # Gradasi: tiap bola punya material sendiri, warnanya bergeser dari warna awal ke warna akhir
        t = i / (jumlah - 1) if jumlah > 1 else 0.0
        obj.data.materials.append(buat_material(nama + "_Mat", campur(KONFIG["warna_awal"], KONFIG["warna_akhir"], t)))
    print("Selesai membuat", jumlah, "bola")


if __name__ == "__main__":
    main()`,
  },
  {
    platform: 'blender', bahasa: 'python',
    judul: 'Banyak objek dalam kisi (grid) atau acak, tiap objek berwarna sendiri, dikumpulkan di satu collection supaya mudah dihapus',
    kata: /\b(kisi|grid|baris|kolom|deret|berjajar|susun\w*|tumpuk\w*|acak|random|sebar\w*|scatter|collection|koleksi|banyak|kubus|cube)\b/i,
    kode: R`import random

import bpy

KONFIG = {
    "baris": 4,
    "kolom": 5,
    "jarak": 2.5,          # meter antar objek
    "ukuran": 1.0,         # sisi kubus
    "nama_koleksi": "KubusGrid",
}


def koleksi_baru(nama):
    """Collection khusus hasil script: dijalankan ulang tidak menumpuk objek lama."""
    lama = bpy.data.collections.get(nama)
    if lama is not None:
        for obj in list(lama.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        return lama
    kol = bpy.data.collections.new(nama)
    bpy.context.scene.collection.children.link(kol)
    return kol


def buat_kubus(nama, ukuran, lokasi, koleksi):
    s = ukuran / 2
    verts = [(-s, -s, -s), (s, -s, -s), (s, s, -s), (-s, s, -s),
             (-s, -s, s), (s, -s, s), (s, s, s), (-s, s, s)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mesh = bpy.data.meshes.new(nama)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(nama, mesh)
    obj.location = lokasi
    koleksi.objects.link(obj)  # di-link ke collection supaya muncul di scene
    return obj


def warna_acak(nama):
    mat = bpy.data.materials.new(nama)
    mat.use_nodes = True
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = (random.random(), random.random(), random.random(), 1.0)
    return mat


def main():
    koleksi = koleksi_baru(KONFIG["nama_koleksi"])
    nomor = 0
    for b in range(KONFIG["baris"]):
        for k in range(KONFIG["kolom"]):
            nomor += 1
            nama = f"Kubus_{nomor:03d}"
            lokasi = (k * KONFIG["jarak"], b * KONFIG["jarak"], KONFIG["ukuran"] / 2)
            obj = buat_kubus(nama, KONFIG["ukuran"], lokasi, koleksi)
            obj.data.materials.append(warna_acak(nama + "_Mat"))
    print("Selesai membuat", nomor, "kubus di collection", koleksi.name)


if __name__ == "__main__":
    main()`,
  },
  {
    platform: 'python', bahasa: 'python',
    judul: 'Membaca CSV, menjumlahkan per kelompok, menulis CSV baru; baris rusak dilewati, tidak membuat program berhenti',
    kata: /\b(csv|excel|spreadsheet|penjualan|omzet|total\s+per|rekap|laporan|jumlahkan|agregat|group\s*by|kolom|tabel|data\s+penjualan)\b/i,
    kode: R`"""Menghitung total omzet per produk dari file CSV penjualan, lalu menyimpannya ke CSV baru.

Kolom yang dibutuhkan: produk, jumlah, harga (kolom lain diabaikan).
"""
from __future__ import annotations

import argparse
import csv
import sys
from collections import defaultdict
from pathlib import Path

KOLOM_WAJIB = ("produk", "jumlah", "harga")


def hitung_omzet(berkas: Path) -> tuple[dict[str, float], int]:
    """Mengembalikan (omzet per produk, jumlah baris yang dilewati karena rusak)."""
    omzet: dict[str, float] = defaultdict(float)
    dilewati = 0
    with berkas.open(newline="", encoding="utf-8-sig") as f:
        pembaca = csv.DictReader(f)
        kolom = [k.strip().lower() for k in (pembaca.fieldnames or [])]
        kurang = [k for k in KOLOM_WAJIB if k not in kolom]
        if kurang:
            raise ValueError("Kolom tidak ditemukan: " + ", ".join(kurang))
        for baris in pembaca:
            data = {str(k).strip().lower(): (v or "").strip() for k, v in baris.items()}
            try:
                omzet[data["produk"]] += float(data["jumlah"]) * float(data["harga"])
            except ValueError:
                dilewati += 1  # angka kosong atau bukan angka: lewati barisnya saja
    return dict(omzet), dilewati


def simpan(omzet: dict[str, float], keluaran: Path) -> None:
    with keluaran.open("w", newline="", encoding="utf-8") as f:
        penulis = csv.writer(f)
        penulis.writerow(["produk", "total_omzet"])
        for produk, total in sorted(omzet.items(), key=lambda pasangan: pasangan[1], reverse=True):
            penulis.writerow([produk, f"{total:.2f}"])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("masukan", type=Path, help="file CSV penjualan")
    parser.add_argument("--keluaran", type=Path, default=Path("omzet_per_produk.csv"))
    args = parser.parse_args(argv)

    if not args.masukan.is_file():
        print(f"File tidak ditemukan: {args.masukan}", file=sys.stderr)
        return 2
    try:
        omzet, dilewati = hitung_omzet(args.masukan)
    except (ValueError, OSError) as galat:
        print(f"Gagal membaca {args.masukan}: {galat}", file=sys.stderr)
        return 1

    simpan(omzet, args.keluaran)
    print(f"{len(omzet)} produk dicatat di {args.keluaran}; {dilewati} baris rusak dilewati.")
    return 0


if __name__ == "__main__":
    sys.exit(main())`,
  },
];
