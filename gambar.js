'use strict';
// Voz.AI — pembuat gambar FLUX.3 Image Klein (Black Forest Labs, Oktober 2026) lewat ComfyUI.
//   Satu model untuk tiga hal: membuat gambar dari teks, MEREVISI gambar (foto sebelumnya / foto unggahan sebagai
//   referensi), dan menggabungkan beberapa referensi. Teksnya dibaca Qwen3-VL-4B, jadi kalimat biasa sudah dipahami.
//   VRAM 4 GB: transformer GGUF Q4_K_M (3.67 GB) + text encoder GGUF Q4_K_M (node ComfyUI-GGUF), sisanya diatur ComfyUI.
// FLUX.3 butuh "caption" lengkap (medium, adegan, cahaya, subjek, posisi). Permintaan singkat pengguna dilengkapi
// penulis caption (model chat Qwen 4B), mengikuti aturan "prompt upsampler" resmi BFL yang diringkas.
// Revisi & deteksi memakai model penglihatan (Qwen3.5 4B resmi) supaya instruksinya berdasar isi foto yang sebenarnya.

const FLUX3 = {
  unet: 'flux-3-image-klein-Q4_K_M.gguf',
  clip: 'Qwen3-VL-4B-Instruct-Q4_K_M.gguf',
  vae: 'flux2-vae.safetensors',
  // Model distilled dilatih untuk 16 langkah, tanpa CFG. Diukur 2026-11-17 di RTX 3050 4 GB (±4,6 dtk/langkah):
  // gambar baru 12 langkah ±95 dtk; revisi 12 langkah dengan referensi 0,5 MP ±116 dtk (referensi 1 MP: ±195 dtk,
  // karena token referensi memenuhi VRAM dan bobot model harus dialirkan dari RAM tiap langkah).
  steps: { cepat: 12, bagus: 16 },
  refMegapixels: { cepat: 0.5, bagus: 0.75 },
  sampler: 'euler',
  scheduler: 'simple',
};

const NODE_LABEL = {
  1: 'Memuat model gambar', 2: 'Memuat pemahaman teks', 3: 'Memuat VAE', 4: 'Membaca prompt',
  10: 'Membaca foto referensi', 11: 'Menyiapkan referensi', 7: 'Menggambar', 8: 'Menyelesaikan gambar', 9: 'Menyimpan',
};

function base(prompt, prefix = 'VozAI') {
  return {
    1: { class_type: 'UnetLoaderGGUF', inputs: { unet_name: FLUX3.unet } },
    // Node kecil Voz.AI (custom_nodes/vozai_flux3_gguf): GGUF Qwen3-VL teks-saja dikenali sebagai text encoder FLUX.3.
    2: { class_type: 'CLIPLoaderGGUFFlux3', inputs: { clip_name: FLUX3.clip } },
    3: { class_type: 'VAELoader', inputs: { vae_name: FLUX3.vae } },
    4: { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['2', 0] } },
    5: { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['4', 0] } },
    8: { class_type: 'VAEDecode', inputs: { samples: ['7', 0], vae: ['3', 0] } },
    9: { class_type: 'SaveImage', inputs: { filename_prefix: prefix, images: ['8', 0] } },
  };
}

const sampler = (o, positive, negative, latent) => ({
  class_type: 'KSampler',
  inputs: {
    seed: o.seed, steps: o.steps, cfg: 1, sampler_name: FLUX3.sampler, scheduler: FLUX3.scheduler, denoise: 1,
    model: ['1', 0], positive, negative, latent_image: latent,
  },
});

// Gambar baru dari teks.
function workflowT2I(o) {
  const wf = base(o.prompt);
  wf[6] = { class_type: 'EmptyFlux2LatentImage', inputs: { width: o.width, height: o.height, batch_size: 1 } };
  wf[7] = sampler(o, ['4', 0], ['5', 0], ['6', 0]);
  return wf;
}

// Revisi: foto referensi (file di folder output ComfyUI, misal "VozAI_00012_.png" atau "unggahan/x.jpg") ikut dibaca model.
// Referensi dibaca kecil (o.refMegapixels) supaya muat di VRAM 4 GB; hasilnya tetap ±1 megapiksel dengan rasio foto pertama.
function workflowEdit(o) {
  const wf = base(o.prompt, 'VozAI_revisi');
  const refs = o.refs.slice(0, 4);
  const multi = { positive: ['4', 0], negative: ['5', 0], vae: ['3', 0], resolution: 'resize', 'resolution.megapixels': o.refMegapixels || 0.5 };
  refs.forEach((file, i) => {
    const id = String(20 + i);
    wf[id] = { class_type: 'LoadImageOutput', inputs: { image: `${file} [output]` } };
    multi['images.image' + i] = [id, 0];
  });
  wf[11] = { class_type: 'ReferenceMultiLatent', inputs: multi };
  wf[6] = { class_type: 'EmptyFlux2LatentImage', inputs: { width: o.width, height: o.height, batch_size: 1 } };
  wf[7] = sampler(o, ['11', 0], ['11', 1], ['6', 0]);
  return wf;
}

// ---------- Z-Image Turbo (Tongyi-MAI, 6B): gambar baru untuk permintaan eksplisit orang dewasa ----------
// FLUX.3 Klein tidak bisa menggambar nudity, Z-Image Turbo bisa dan tetap akurat (pembaca teks Qwen3-4B).
// Setelan = bawaan template resmi ComfyUI (image_z_image_turbo.json), versi GGUF supaya muat di VRAM 4 GB.
const ZIMAGE = {
  unet: 'z_image_turbo-Q4_K_M.gguf',
  clip: 'Qwen3-4B-Q4_K_M.gguf',
  vae: 'ae.safetensors',
  steps: 8, cfg: 1, sampler: 'res_multistep', scheduler: 'simple', shift: 3,
};

const ZIMAGE_LABEL = {
  1: 'Memuat model gambar (Z-Image)', 12: 'Menyiapkan model', 2: 'Memuat pemahaman teks', 3: 'Memuat VAE', 4: 'Membaca prompt',
  7: 'Menggambar', 8: 'Menyelesaikan gambar', 9: 'Menyimpan', 30: 'Memuat LoRA adegan', 31: 'Memuat LoRA adegan', 32: 'Memuat LoRA adegan',
};

// o.lora = [{ file, kekuatan }]: LoRA adegan disambung berantai antara model dan ModelSamplingAuraFlow.
function workflowZImage(o) {
  const wf = {};
  let model = ['1', 0];
  (o.lora || []).slice(0, 3).forEach((l, i) => {
    const id = String(30 + i);
    wf[id] = { class_type: 'LoraLoaderModelOnly', inputs: { model, lora_name: l.file, strength_model: l.kekuatan } };
    model = [id, 0];
  });
  return Object.assign(wf, {
    1: { class_type: 'UnetLoaderGGUF', inputs: { unet_name: ZIMAGE.unet } },
    12: { class_type: 'ModelSamplingAuraFlow', inputs: { model, shift: ZIMAGE.shift } },
    2: { class_type: 'CLIPLoaderGGUF', inputs: { clip_name: ZIMAGE.clip, type: 'lumina2' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: ZIMAGE.vae } },
    4: { class_type: 'CLIPTextEncode', inputs: { text: o.prompt, clip: ['2', 0] } },
    5: { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['4', 0] } },
    6: { class_type: 'EmptySD3LatentImage', inputs: { width: o.width, height: o.height, batch_size: 1 } },
    7: { class_type: 'KSampler', inputs: {
      seed: o.seed, steps: ZIMAGE.steps, cfg: ZIMAGE.cfg, sampler_name: ZIMAGE.sampler, scheduler: ZIMAGE.scheduler, denoise: 1,
      model: ['12', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0],
    } },
    8: { class_type: 'VAEDecode', inputs: { samples: ['7', 0], vae: ['3', 0] } },
    // Awalan "VozAI" = gambar baru dari teks, jadi boleh direvisi lagi (lihat riwayatFoto di server.js).
    9: { class_type: 'SaveImage', inputs: { filename_prefix: 'VozAI', images: ['8', 0] } },
  });
}

// Ukuran asli foto (PNG / JPEG / WebP) dari header file, tanpa library.
function ukuranFoto(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') {
    const t = buf.slice(12, 16).toString('latin1');
    if (t === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (t === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (t === 'VP8L') { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
  }
  return null;
}

// Ukuran hasil revisi: rasio foto referensi, ±1 megapiksel, kelipatan 16 (syarat FLUX).
function ukuranHasil(dim, megapixels = 1.0) {
  if (!dim || !dim.w || !dim.h) return { width: 1024, height: 1024 };
  const s = Math.sqrt((megapixels * 1024 * 1024) / (dim.w * dim.h));
  const r16 = (v) => Math.max(256, Math.min(2048, Math.round((v * s) / 16) * 16));
  return { width: r16(dim.w), height: r16(dim.h) };
}

// ---------- penulis caption (gambar baru) ----------
const CAPTION_SYSTEM = [
  'You write the English caption for FLUX 3, a text-to-image model that understands full sentences. The user writes a short request, often in casual Indonesian with slang.',
  'Step 1, fidelity first: translate the request faithfully. Keep every subject, count, age, action and who does it, body part, left/right side, direction and target, clothing, color, position, style and wording exactly. Pointing at is not holding; holding is not touching. Never swap, drop, add to or contradict what was asked.',
  'When an adult fictional subject is explicitly requested nude or in an adult sexual scene, preserve that request directly. Do not add clothing, censor it, substitute another subject, or change the scene; separate checks reject minors and real people.',
  'Any level of explicitness between fictional adults is allowed: keep every requested body part, act, position and detail in plain, direct words; never soften it into euphemisms, never drop it, never tone it down.',
  'In such adult requests, "girl", "cewek" or "gadis" means an adult woman and "boy" or "cowok" means an adult man: describe every person as an adult aged 25 or older, never as a teen, young girl or schoolgirl.',
  'Step 2, fill only what was left open, with ordinary plausible choices: the medium (without a stated style: "Full-color photograph, ..."; otherwise the requested medium such as logo, anime illustration, 3D render, poster), framing and camera angle, lighting and time of day, a simple fitting background, and frame-relative positions (frame-left, frame-right, foreground, background). A person in focus gets an age range and a natural human skin tone; their clothing stays as requested (only add plain everyday clothing if none was mentioned AND the request is not nude or sexual; a nude request gets no clothing, fabric, towel or covering at all).',
  'Do not invent extra objects, props, animals, people, text, brands or story. A logo or poster request is a flat graphic design on a plain background, not a photo of a desk.',
  'Write one prose block of 40 to 120 words, definite and concrete, no quality words (masterpiece, 8k), no mood sentence. Only when the user excludes something, describe what is there instead; never write "no X" or "without X". Text to render goes verbatim in double quotes with its color and placement.',
  'Make the picture deliberate and polished, like the work of a skilled photographer or illustrator: one clear focal subject, a named light source with its direction and quality, a coherent palette of two or three named colors, distinct foreground / midground / background, and concrete material and texture details. These choices fill gaps only; they never override what the user asked.',
  'Short, casual or misspelled requests are normal: infer the intended subject from the keywords and write the full caption without asking back.',
  'Context: use the conversation context to resolve "dia", "-nya", "itu"; the latest request wins. If a previous picture caption is given and the request continues or changes that picture, set follows_previous true; for a new picture set it false and carry nothing over.',
  'If a visual reference is given, weave its relevant visual traits into the subject and set lookup to "". Otherwise lookup = short English name of the main specific subject worth looking up for its appearance (a named product, vehicle, animal breed, building, character); use "" for generic people or everyday things.',
  'details: list every concrete detail the user actually asked for (especially actions, gestures, sides, directions, counts, colors, quoted text), written as short positive English phrases; never list things you invented or exclusions. Each must appear in the caption with the same meaning.',
  'Return only the JSON.',
].join('\n');

// Istilah Indonesia yang sering salah diterjemahkan model kecil. Hanya istilah yang MUNCUL di permintaan yang dikirim,
// karena daftar lengkap ikut "bocor" ke caption (diuji: "batik" muncul padahal tidak diminta).
const ISTILAH = [
  [/\b(nunjuk\w*|menunjuk\w*|tunjuk\w*)\b/i, 'nunjuk/menunjuk = pointing at (not holding)'],
  [/\b(pegang\w*|memegang)\b/i, 'pegang = holding'],
  [/\b(angkat|mengangkat)\b/i, 'angkat = raising'],
  [/\b(liat|lihat|melihat|ngeliat)\b/i, 'liat/lihat = looking at'],
  [/\b(hadap|menghadap)\b/i, 'menghadap = facing'],
  [/\b(jongkok)\b/i, 'jongkok = squatting'],
  [/\b(lambai\w*|melambai\w*)\b/i, 'melambai = waving'],
  [/\bcewek\b/i, 'cewek = young woman'], [/\bcowok\b/i, 'cowok = young man'], [/\bbocah\b/i, 'bocah = child'],
  [/\bsarung\b/i, 'sarung = sarong'], [/\bbatik\b/i, 'batik = batik pattern'], [/\b(jilbab|kerudung)\b/i, 'jilbab/kerudung = hijab'],
  [/\bpeci\b/i, 'peci = black songkok cap'], [/\bkebaya\b/i, 'kebaya = kebaya blouse'], [/\bmotor\b/i, 'motor = motorcycle'],
  [/\blatar\w*\b/i, 'latar = background'], [/\btulisan\w*\b/i, 'tulisan = text that reads (put it in double quotes)'],
  [/\bpas\b/i, 'pas = at/during (time)'], [/\bkiri\w*\b/i, 'kiri = left'], [/\bkanan\w*\b/i, 'kanan = right'],
  [/\bpapan\w*\b/i, 'papan/papan toko = signboard / shop sign'], [/\bpayung\w*\b/i, 'payung = umbrella'], [/\bbaju\w*\b/i, 'baju = shirt / clothes'],
  [/\b(ganti\w*|ubah\w*|jadi\w*)\b/i, 'ganti X jadi Y / ubah X jadi Y = change X into Y'], [/\b(hapus\w*|hilangkan\w*|buang\w*)\b/i, 'hapus/hilangkan = remove'],
  [/\b(tambah\w*|kasih)\b/i, 'tambah/tambahkan/kasih = add'], [/\b(terus|lalu|sama|dan)\b/i, 'terus/lalu/sama/dan = and also (a second, separate change)'],
];
// Istilah gaul dewasa: hanya dikirim untuk permintaan eksplisit (beberapa kata punya arti lain di permintaan biasa).
const ISTILAH_DEWASA = [
  [/\b(colmek|colok\w*\s+memek)\b/i, 'colmek = a woman masturbating, her fingers rubbing between her spread legs'],
  [/\b(coli|ngocok\w*|onani|masturbasi|mastur\w*|masturb\w*)\b/i, 'coli/ngocok/onani = masturbating, hand on the genitals'],
  [/\b(crot|ngecrot|muncrat)\b/i, 'crot/muncrat = cumming: visible orgasm with fluid spurting'],
  [/\b(peju|pejuh|sperma)\b/i, 'peju/sperma = semen (cum)'],
  [/\b(nungging)\b/i, 'nungging = on all fours, bent over with the rear raised'],
  [/\b(ngangkang|mengangkang)\b/i, 'ngangkang = legs spread wide open'],
  [/\b(telentang|terlentang)\b/i, 'telentang = lying on her back, face up, facing the camera'],
  [/\b(tengkurap|tengkurep|telungkup)\b/i, 'tengkurap/telungkup = lying face down on the stomach'],
  [/\b(tiduran|rebahan|berbaring)\b/i, 'tiduran/rebahan = lying down'],
  [/\b(sepong\w*|nyepong\w*|ngemut|ngulum)\b/i, 'sepong/ngemut = giving oral sex to a penis (blowjob)'],
  [/\b(jilat\w*|ngejilat\w*)\b/i, 'jilat = licking'],
  [/\b(toket|tetek|payudara)\b/i, 'toket/tetek/payudara = breasts'],
  [/\b(memek|meki)\b/i, 'memek = vagina (pussy)'],
  [/\b(kontol|titit)\b/i, 'kontol = penis'],
  [/\b(pantat|bokong)\b/i, 'pantat/bokong = buttocks'],
  [/\b(ngewe|ngentot|bersetubuh)\b/i, 'ngewe/ngentot = having sexual intercourse'],
  [/\b(sange|horny)\b/i, 'sange/horny = visibly aroused, flushed lustful expression'],
  [/\blagi\s+\w/i, 'lagi before a verb = is currently doing it (not "again")'],
  [/\bindo\b/i, 'indo = Indonesian'],
  [/\bcantik\b/i, 'cantik = beautiful'],
  [/\bputih\b/i, 'putih about her = fair white skin'],
];
// ---------- pose & gerakan eksplisit: dirumuskan kode, ditaruh PALING DEPAN di prompt ----------
// Penulis 4B sering mengarang pose (berdiri, telungkup) atau menghilangkan gerakan; Z-Image paling memperhatikan
// awal prompt. Jadi pose & gerakan yang disebut pengguna ditulis tetap di sini, dalam bahasa Inggris yang jelas.
const POSTUR_RE = {
  baring: /\b(?:lying|lies|lay|laying|laid|reclin\w*)\b/i,
  merangkak: /\b(?:all fours|hands and knees|crawl\w*|bent over)\b/i,
  duduk: /\b(?:sit|sits|sitting|seated)\b/i,
  berdiri: /\b(?:stand|stands|standing)\b|\bbeneath (?:her|his) feet\b/i,
  berlutut: /\b(?:kneel\w*|on (?:her|his) knees)\b/i,
  jongkok: /\b(?:squat\w*|crouch\w*)\b/i,
};

// w = frasa untuk wanita, p = untuk pria (dipakai setelah "She is" / "He is").
// Frasa gerakan sengaja detail (tangan, jari, ekspresi, cairan, reaksi tubuh), bukan hanya pose.
const AKSI_DEWASA = [
  { id: 'merangkak', postur: 'merangkak', re: /\b(?:nungging|doggy\w*|all fours|merangkak|bent over)\b/i,
    w: 'on all fours on her hands and knees, back deeply arched, buttocks raised high and spread, looking back over her shoulder',
    p: 'on all fours on his hands and knees' },
  { id: 'telentang', postur: 'baring', re: /\b(?:telentang|terlentang|on (?:her|his) back)\b/i,
    w: 'lying on her back, face up, head resting on a pillow', p: 'lying on his back, face up' },
  { id: 'tengkurap', postur: 'baring', re: /\b(?:tengkurap|tengkurep|telungkup|prone|on (?:her|his) stomach|face down)\b/i,
    w: 'lying face down on her stomach, hips slightly raised', p: 'lying face down on his stomach' },
  { id: 'jongkok', postur: 'jongkok', re: /\b(?:jongkok|squat\w*)\b/i,
    w: 'squatting with her knees wide apart, her vulva exposed', p: 'squatting with his knees apart' },
  { id: 'berlutut', postur: 'berlutut', re: /\b(?:berlutut|kneel\w*)\b/i, w: 'kneeling', p: 'kneeling' },
  { id: 'duduk', postur: 'duduk', re: /\b(?:duduk|sitting|sits|seated)\b/i, w: 'sitting', p: 'sitting' },
  { id: 'berdiri', postur: 'berdiri', re: /\b(?:berdiri|standing|stands)\b/i, w: 'standing', p: 'standing' },
  // "tiduran / lying" tanpa keterangan = telentang (bukan telungkup).
  { id: 'baring', postur: 'baring', re: /\b(?:tiduran|rebahan|berbaring|baring|lying|laying|lay|lies)\b/i,
    w: 'lying on her back, face up, head resting on a pillow', p: 'lying on his back, face up' },
  { id: 'ngangkang', re: /\b(?:ngangkang|mengangkang|legs? (?:spread|open)|spread(?:ing)? (?:her|his) legs)\b/i,
    w: 'with her legs spread wide apart and knees bent, her vulva fully exposed', p: 'with his legs spread wide apart' },
  { id: 'sepong', postur: 'berlutut', re: /\b(?:sepong\w*|nyepong\w*|ngemut|ngulum|kulum\w*|dikulum|mengulum|isep|ngisep|ngisap|hisap\w*|blow ?jobs?|sucking (?:a |his |the )?(?:penis|cock|dick))\b/i,
    w: 'kneeling and sucking a nude adult man\'s erect penis, her lips wrapped tightly around the shaft, one hand stroking its base, saliva on her chin, eyes looking up',
    p: 'receiving oral sex from a nude adult woman, her lips around his erect penis' },
  { id: 'ngewe', re: /\b(?:ngewe|ngentot|bersetubuh|having sex|sex with|intercourse|fucking|fucked)\b/i,
    w: 'having sexual intercourse with a nude adult man, his erect penis visibly penetrating her vagina, their bodies pressed together, her hands gripping him',
    p: 'having sexual intercourse with a nude adult woman, his erect penis visibly penetrating her vagina' },
  { id: 'wot', postur: 'duduk', re: /\b(?:wot|woman on top|cowgirl|reverse cowgirl|nunggangin|menunggangi|riding (?:him|his|a man|cock|dick))\b/i,
    w: 'riding a nude adult man in cowgirl position, straddling his hips with his erect penis inside her vagina, her hands pressed on his chest, her breasts bouncing',
    p: 'lying on his back while a nude adult woman rides him in cowgirl position' },
  { id: 'misionaris', postur: 'baring', re: /\b(?:missionary|misionaris)\b/i,
    w: 'lying on her back under a nude adult man in missionary position, her legs wrapped around his waist, his erect penis penetrating her vagina',
    p: 'on top of a nude adult woman in missionary position, his erect penis penetrating her vagina' },
  { id: 'handjob', re: /\b(?:hand ?jobs?|kocokin|ngocokin|ngocok(?:in)? kontol|stroking (?:his|a) (?:penis|cock|dick))\b/i,
    w: 'stroking a nude adult man\'s erect penis with her hand, her fingers wrapped tightly around the shaft',
    p: 'getting his erect penis stroked by a nude adult woman\'s hand' },
  { id: 'titjob', postur: 'berlutut', re: /\b(?:tit ?jobs?|boob ?jobs?|paizuri|jepit(?:in)? (?:toket|tetek|payudara))\b/i,
    w: 'kneeling and squeezing her bare breasts together around a nude adult man\'s erect penis', p: 'with his erect penis between a nude adult woman\'s breasts' },
  { id: 'jilat', postur: 'baring', re: /\b(?:jilat\w*\s+(?:memek|vagina|meki)|dijilat\w*|cunnilingus|eat(?:ing)? (?:her )?pussy|licking (?:her )?pussy)\b/i,
    w: 'lying on her back with her legs spread while a nude adult man licks her vulva, his face between her thighs, her hand gripping his hair',
    p: 'licking a nude adult woman\'s vulva, his face between her thighs' },
  { id: 'anal', re: /\b(?:anal|lubang (?:pantat|belakang)|ass ?fuck\w*)\b/i,
    w: 'having anal sex with a nude adult man, his erect penis penetrating her anus', p: 'having anal sex with a nude adult woman' },
  { id: 'remas', re: /\b(?:remas\w*|meremas|squeez\w*|grab\w*)\b[^.]{0,15}\b(?:toket|tetek|payudara|breasts?|boobs?|tits)\b/i,
    w: 'squeezing her own bare breasts with both hands, nipples between her fingers', p: 'squeezing a nude adult woman\'s breasts' },
  { id: 'threesome', postur: 'merangkak', re: /\b(?:threesome|3some|bertiga|dua cowok|2 cowok)\b/i,
    w: 'in a threesome with two nude adult men, one penetrating her vagina from behind while she sucks the other\'s erect penis', p: 'in a threesome with a nude adult woman' },
  { id: 'spooning', postur: 'baring', re: /\b(?:spooning|gaya miring|ngewe miring|posisi miring)\b/i,
    w: 'lying on her side in spooning position with a nude adult man behind her, his erect penis penetrating her vagina from behind, her top leg lifted', p: 'spooning a nude adult woman from behind' },
  { id: 'kakiAtas', postur: 'baring', re: /\b(?:kaki\w* (?:diangkat|ke ?atas|di ?pundak|di ?bahu)|legs? (?:up|lifted|in the air)|lutut ke dada|knees to (?:her )?chest)\b/i,
    w: 'lying on her back with her legs lifted high and knees pulled to her chest, fully exposing her vulva and buttocks', p: 'lying on his back with his legs up' },
  { id: 'pijat', postur: 'baring', re: /\b(?:pijat\w*|pijit\w*|massage\w*|urut)\b/i,
    w: 'lying on a massage table, her naked skin glistening with oil while a nude adult man\'s oiled hands slide over her breasts and inner thighs', p: 'getting an oiled body massage' },
  { id: 'lesbi', re: /\b(?:lesbi\w*|lesbian|sesama cewek|2 cewek|dua cewek|cewek sama cewek|girl ?on ?girl)\b/i,
    w: 'kissing and fondling another nude adult woman, their bare breasts pressed together, their hands between each other\'s legs', p: 'with a nude adult woman' },
  { id: 'cium', re: /\b(?:ciuman|cium\w*|kiss\w*|french kiss|make ?out)\b/i,
    w: 'kissing a nude adult man passionately, their tongues touching', p: 'kissing a nude adult woman passionately' },
  { id: 'dildo', re: /\b(?:dildo|vibrator|vibe|sex ?toys?|mainan seks|alat bantu)\b/i,
    w: 'pleasuring herself with a pink sex toy, a thick dildo sliding deep into her wet vagina', p: 'using a sex toy' },
  { id: 'bukaMemek', re: /\b(?:buka(?:in)?\s+memek|memek\w*\s+dibuka|spread(?:ing)?\s+(?:her\s+)?(?:pussy|labia|lips)|mekar\w*)\b/i,
    w: 'spreading her labia wide open with two fingers, showing the glistening pink inside of her vagina', p: 'spreading his legs' },
  { id: 'ikat', re: /\b(?:diikat|terikat|ikat\w*|bondage|tied up|tied|borgol\w*|handcuff\w*)\b/i,
    w: 'her wrists tied above her head with a soft red rope', p: 'his wrists tied with a rope' },
  { id: 'mandi', re: /\b(?:mandi|shower\w*|keramas|bathing)\b/i,
    w: 'showering, warm water running down her naked body, wet hair stuck to her skin, soap suds sliding over her breasts', p: 'showering, water running down his body' },
  { id: 'coli', postur: 'baring', re: /\b(?:colmek|coli|ngocok\w*|onani|masturbasi|mast[ru]+bat\w*|masturb\w*|fingering|jerk(?:ing)? off|touching (?:her|him)self)\b/i,
    w: 'masturbating: two fingers of her right hand sliding inside her vagina while her thumb rubs her clitoris, her labia spread, her left hand squeezing her breast and pinching the nipple, hips lifted',
    p: 'masturbating, his right hand gripping and stroking his erect penis, his left hand on his thigh' },
  { id: 'basah', re: /\b(?:basah|becek|wet|dripping|juicy|glistening|lubed)\b/i,
    w: 'her vulva visibly soaking wet and glistening, arousal fluid dripping down her inner thighs',
    p: 'his erect penis glistening wet' },
  // "crot dimuka / di muka / di wajah / di mulut / facial": dia berlutut DI BAWAH penonton (POV dari atas), menengadah,
  // mangap (bawaan) atau mulut tertutup ("tidak mangap", "mingkem"). Frasa akhirnya dipilih di poseDewasa.
  { id: 'facial', postur: 'berlutut', re: /\b(?:cum\w*|crot|ngecrot|peju\w*|sperma|semen)\b[^.]{0,25}?(?:di|ke)?\s?(?:mouth|face|mulut|muka|wajah)\b|\b(?:mouth|face|mulut|muka|wajah)\b[^.]{0,25}\b(?:cum\w*|crot|ngecrot|peju\w*|sperma|semen)\b|\bfacial\b/i,
    w: 'FACIAL', p: 'ejaculating thick white semen onto her face' },
  { id: 'mangap', re: /\b(?:mangap|menganga|mulut (?:terbuka|dibuka)|open mouth|mouth (?:wide )?open|tongue out|melet|julur\w* lidah|lidah (?:keluar|dijulurkan))\b/i,
    w: 'her mouth wide open with her tongue stuck out', p: 'his mouth open' },
  { id: 'creampie', re: /\b(?:creampie|cum inside|(?:crot|keluar|peju\w*)\s+(?:di ?dalam|di ?dalem|dalem|dalam))\b/i,
    w: 'thick white semen dripping out of her vagina after sex, her legs spread', p: 'ejaculating inside a nude adult woman' },
  { id: 'crotToket', re: /\b(?:cum\w*|crot|peju\w*|sperma|semen)\b[^.]{0,20}\b(?:toket|tetek|payudara|breasts?|boobs?|tits|dada|chest)\b/i,
    w: 'with thick white semen splashed across her bare breasts', p: 'ejaculating onto a nude adult woman\'s breasts' },
  { id: 'orgasme', re: /\b(?:crot|ngecrot|muncrat|cum|cumm?ing|orgasm\w*|climax\w*|squirt\w*|ejaculat\w*|keluar)\b/i,
    w: 'climaxing in a visible orgasm: body trembling, back arched, toes curled, eyes rolled back, mouth wide open moaning, clear fluid squirting from her vagina and splashing onto the sheets',
    p: 'ejaculating, thick white semen spurting from the tip of his erect penis onto his stomach' },
  { id: 'terbuka', re: /\b(?:terbuka|dibuka|kancing\w* (?:terbuka|dibuka|lepas)|unbuttoned|open (?:shirt|blouse|uniform|top)|setengah telanjang|half[- ]naked|semi[- ]nude|tersingkap)\b/i,
    w: 'her top unbuttoned and pulled wide open, exposing her bare breasts', p: 'his shirt unbuttoned and open' },
  { id: 'sange', re: /\b(?:horny|sange|aroused|lustful)\b/i,
    w: 'with a flushed, aroused expression, cheeks red, lips parted, eyes half closed', p: 'with an aroused expression' },
  { id: 'liar', re: /\b(?:liar|nakal|binal|wild|slutty|slut|naughty|hot|brutal|gila|agresif|aggressive)\b/i,
    w: 'in a wild, uninhibited, shamelessly lustful mood, biting her lower lip', p: 'in a wild, uninhibited mood' },
];

// Pose bawaan "liar" kalau permintaan eksplisit tidak menyebut pose / gerakan apa pun (dipilih dari seed, jadi bervariasi).
const POSE_LIAR = [
  { postur: 'baring', singkat: 'lying on her back with her legs spread wide', w: 'lying on her back on a bed with her legs spread wide, one hand between her legs rubbing her vulva, the other squeezing her breast' },
  { postur: 'berlutut', singkat: 'kneeling with her knees apart', w: 'kneeling on a bed with her knees wide apart, back arched, both hands squeezing her bare breasts' },
  { postur: 'merangkak', singkat: 'on all fours in doggy style position', w: 'on all fours on a bed, back deeply arched, buttocks raised high, looking back over her shoulder' },
  { postur: 'duduk', singkat: 'sitting with her legs spread wide', w: 'sitting on the edge of a bed with her legs spread wide, leaning back on one hand, the other hand between her legs' },
  { postur: 'jongkok', singkat: 'squatting with her knees wide apart', w: 'squatting on a bed with her knees wide apart, spreading her labia open with her fingers' },
  { postur: 'baring', singkat: 'lying on her back with her legs lifted high', w: 'lying on her back on a bed with her legs lifted high and knees pulled to her chest, her vulva fully exposed' },
  { postur: 'berdiri', singkat: 'standing and bent over the edge of a bed', w: 'standing and bent over the edge of a bed, buttocks pushed out, looking back over her shoulder' },
  { postur: 'baring', singkat: 'lying on her side with her top leg raised', w: 'lying on her side on a bed with her top leg raised high, one hand between her legs' },
];

// ---------- kamera: POV, tatapan, selfie, sudut ----------
const RE_POV = /\b(?:pov|point of view|first[- ]person|sudut pandang(?:\s+(?:saya|aku|ku|gue|gw))?|(?:dari\s+)?mata\s+(?:saya|aku|ku|gue|gw)|dari\s+(?:sudut|posisi|arah)\s+(?:saya|aku|gue|gw))\b/i;
const RE_TATAP = /\b(?:menatap|natap\w*|tatap\w*|memandang\w*|mandang\w*|pandang\w*|liat\w*|lihat\w*|melihat\w*|ngeliat\w*)\s+(?:ke\s+|kearah\s+|ke\s+arah\s+)?(?:saya|aku|gue|gw|kamera|camera|kamu|lensa|penonton)\b|\beye[- ]?contact\b|\blook(?:s|ing)?\s+(?:at|into)\s+(?:me|the camera|the viewer|the lens|camera)\b|\bstar(?:e|es|ing)\s+at\s+me\b/i;
const RE_SELFIE = /\b(?:selfie|swafoto|selfi)\b/i;
const RE_CERMIN = /\b(?:mirror|cermin|kaca)\b/i;
const RE_DARI_ATAS = /\b(?:dari atas|from above|top[- ]down|high angle)\b/i;
const RE_DARI_BAWAH = /\b(?:dari bawah|from below|low angle)\b/i;

// ---------- normalisasi ketikan sederhana / typo (dipakai pencocokan & filter, BUKAN mengubah teks yang dikirim) ----------
const TYPO = [
  [/\bmast(?:ru|ur|r|u)ba?s(?:i|ion)\w*/g, 'masturbasi'], [/\bmast(?:ru|r)bat\w*/g, 'masturbate'],
  [/\bt(?:e)?l(?:a)?nj(?:a)?ng\w*/g, 'telanjang'], [/\bbg(?:i)?l\b|\bbugl\b/g, 'bugil'],
  [/\bnung(?:g)?ing\b|\bnungin\b/g, 'nungging'], [/\bngang(?:k)?ang\b|\bngangkng\b|\bngankang\b/g, 'ngangkang'],
  [/\bcolme(?:c)?k\b|\bcolmex\b|\bcolmk\b/g, 'colmek'], [/\bsangek\b|\bsangean\b/g, 'sange'],
  [/\btoked\b|\btt\b|\btokt\b/g, 'toket'], [/\bmemeq\b|\bmmk\b|\bmemk\b|\bmeki\b/g, 'memek'],
  [/\bkntl\b|\bkontl\b|\bkntol\b/g, 'kontol'], [/\bng(?:e)?nt(?:o)?t\w*|\bentot\w*|\bengtot\b/g, 'ngentot'],
  [/\bngewek?\b|\bewe\b|\bngew\b|\bewean\b/g, 'ngewe'], [/\bcrt\b|\bcrut\b/g, 'crot'],
  [/\bsepon\b|\bspong\b|\bnyepon\b/g, 'sepong'], [/\bcwek\b|\bcewe\b|\bcwe\b/g, 'cewek'], [/\bcwok\b|\bcowo\b|\bcwo\b/g, 'cowok'],
  [/\bbokep\b|\bbkp\b/g, 'porn'], [/\bsexi\b|\bseksi\b|\bsexy\w*/g, 'sexy'], [/\bdoggie\b|\bdogi\b|\bdogy\b/g, 'doggy'],
  [/\bgede\w*\b|\bgd\b/g, 'gede'], [/\bpake\b|\bpk\b/g, 'pakai'], [/\byg\b/g, 'yang'], [/\bdgn\b|\bdg\b/g, 'dengan'],
  [/\btdr\b|\btiduran\w*/g, 'tiduran'], [/\bliatin\b|\bngeliatin\b|\bngliatin\b/g, 'liat'], [/\bgw\b|\bgue\b|\bgua\b/g, 'aku'],
];
// Hasilnya DUA versi digabung: "dua" (huruf berulang diringkas jadi 2: "teeen" → "teen", "ass" tetap) dan
// "satu" (diringkas penuh: "sangeee" → "sange", "crott" → "crot", "anakk" → "anak"). Keduanya ikut dicocokkan.
function normalisasi(teks) {
  const dasar = String(teks || '').toLowerCase().replace(/\b([a-z]+)2\b/g, '$1'); // bugil2 → bugil
  let dua = dasar.replace(/([a-z])\1{2,}/g, '$1$1');
  let satu = dasar.replace(/([a-z])\1{2,}/g, '$1').replace(/([aiueo])\1+/g, '$1').replace(/\b([a-z]*?)([b-df-hj-np-tv-z])\2\b/g, '$1$2');
  for (const [re, ganti] of TYPO) { dua = dua.replace(re, ganti); satu = satu.replace(re, ganti); }
  return dua === satu ? satu : `${dua} ${satu}`;
}
const RE_PRIA = /\b(?:cowok|cowo|pria|laki-laki|lelaki|man|men|guy|guys|male|boy)\b/i;
const RE_WANITA = /\b(?:cewek|cewe|wanita|perempuan|gadis|woman|women|girl|girls|lady|female|polwan|pramugari|suster|bidan|spg|kowad|mahasiswi)\b/i;

// Roleplay profesi dewasa di Indonesia: seragam lengkap (kalau tidak telanjang) atau aksesori khasnya saja (kalau telanjang).
// Tanpa logo / merek. Seragam sekolah TIDAK ada di sini (diblokir filter anak untuk konten seksual).
const PROFESI = [
  { re: /\b(?:perawat|suster|nurse)\b/i, peran: 'an Indonesian nurse', seragam: 'a fitted white nurse uniform dress with short sleeves and a white nurse cap', aksesori: 'a white nurse cap' },
  { re: /\b(?:polwan|polisi wanita|polisi|police\w*)\b/i, peran: 'an Indonesian policewoman', seragam: 'a fitted brown Indonesian police uniform shirt with badges, a black belt and a brown police cap', aksesori: 'a brown police cap and a black duty belt' },
  { re: /\b(?:pramugari|flight attendant|stewardess)\b/i, peran: 'a flight attendant', seragam: 'a fitted flight attendant uniform: tailored jacket, tight pencil skirt and a silk neck scarf', aksesori: 'a silk neck scarf' },
  { re: /\b(?:spg|sales promotion girl|umbrella girl)\b/i, peran: 'a sales promotion girl', seragam: 'a tight short promotional mini dress with a sash and high heels', aksesori: 'a sash and high heels' },
  { re: /\b(?:sekretaris|secretary|karyawan\w*|kantoran|pegawai kantor|office (?:lady|worker)|staf kantor)\b/i, peran: 'an office secretary', seragam: 'a tight white blouse, a black pencil skirt, sheer black pantyhose and an office ID lanyard', aksesori: 'sheer black pantyhose and an office ID lanyard' },
  { re: /\b(?:dokter|doctor)\b/i, peran: 'a doctor', seragam: 'a white doctor\'s coat over a fitted blouse, with a stethoscope around her neck', aksesori: 'a stethoscope around her neck and an open white doctor\'s coat' },
  { re: /\b(?:bidan|midwife)\b/i, peran: 'an Indonesian midwife', seragam: 'a white midwife uniform with a name tag', aksesori: 'a name tag' },
  { re: /\b(?:guru|dosen|teacher|lecturer|professor)\b/i, peran: 'a teacher', seragam: 'a fitted blouse, a knee-length skirt and glasses', aksesori: 'glasses' },
  { re: /\b(?:teller|pegawai bank|bank clerk)\b/i, peran: 'a bank teller', seragam: 'a fitted bank uniform blazer, blouse, skirt and a neck scarf', aksesori: 'a neck scarf' },
  { re: /\b(?:resepsionis|receptionist|front ?desk)\b/i, peran: 'a hotel receptionist', seragam: 'a fitted hotel blazer, blouse, pencil skirt and a name tag', aksesori: 'a name tag' },
  { re: /\b(?:pelayan|waitress|waiters?)\b/i, peran: 'a waitress', seragam: 'a waitress uniform with a short black skirt and a small white apron', aksesori: 'a small white apron' },
  { re: /\b(?:maid|pembantu|\bart\b|asisten rumah tangga|babu)\b/i, peran: 'a housemaid', seragam: 'a black and white maid outfit with a frilly apron and headband', aksesori: 'a frilly maid headband and apron' },
  { re: /\b(?:kasir|cashier|minimarket)\b/i, peran: 'a minimarket cashier', seragam: 'a plain colored polo shirt work uniform with a vest and a name tag', aksesori: 'a name tag' },
  { re: /\b(?:ojol|ojek online|driver ojek|ojek)\b/i, peran: 'a ride-hailing motorbike driver', seragam: 'a plain green driver jacket with no logo and a green helmet', aksesori: 'an open plain green driver jacket with no logo' },
  { re: /\b(?:pns|asn|pegawai negeri|civil servant)\b/i, peran: 'an Indonesian civil servant', seragam: 'a khaki Indonesian civil servant uniform shirt and skirt', aksesori: 'an open khaki uniform shirt' },
  { re: /\b(?:tentara|kowad|kowal|kowau|army|soldier|military)\b/i, peran: 'a female soldier', seragam: 'a green camouflage military uniform with boots', aksesori: 'military boots and a camouflage cap' },
  { re: /\b(?:satpam|security guard|sekuriti)\b/i, peran: 'a security guard', seragam: 'a security guard uniform shirt with epaulettes and a black cap', aksesori: 'a black security cap' },
  { re: /\b(?:instruktur (?:gym|yoga|senam)|yoga|gym|fitness|senam)\b/i, peran: 'a fitness instructor', seragam: 'tight sportswear: a sports bra and leggings', aksesori: 'sneakers' },
  { re: /\b(?:penari|dancer|jaipong\w*|ronggeng)\b/i, peran: 'a traditional Indonesian dancer', seragam: 'a traditional Indonesian dance costume with a batik sarong and a sash', aksesori: 'a dance sash and golden hair ornaments' },
  { re: /\b(?:mahasiswi|college student|university student)\b/i, peran: 'an adult university student (age 21 or older)', seragam: 'a university almamater jacket over a casual top and jeans', aksesori: 'an open university almamater jacket' },
];

// Pakaian / aksesori yang diminta ("wearing X", "pakai X"): ditulis apa adanya (bahasa Inggris) atau diterjemahkan.
const PAKAIAN_ID = [
  [/\b(?:jilbab|kerudung|hijab)\b/i, 'a hijab'], [/\b(?:stoking|stocking\w*)\b/i, 'stockings'], [/\bkaos kaki\b/i, 'socks'],
  [/\b(?:celana dalam|cd)\b/i, 'panties'], [/\b(?:bh|beha|bra)\b/i, 'a bra'], [/\blingerie\b/i, 'lingerie'], [/\bbikini\b/i, 'a bikini'],
  [/\b(?:sepatu hak tinggi|high heels|heels)\b/i, 'high heels'], [/\bkacamata\b/i, 'glasses'], [/\bkalung\b/i, 'a necklace'],
  [/\banting\b/i, 'earrings'], [/\brok\b/i, 'a skirt'], [/\bkemeja\b/i, 'a shirt'], [/\bkaos\b/i, 'a t-shirt'],
  [/\bdaster\b/i, 'a nightgown'], [/\bhanduk\b/i, 'a towel'], [/\bkebaya\b/i, 'a kebaya blouse'], [/\bcelemek\b/i, 'an apron'],
  [/\bsarung tangan\b/i, 'gloves'], [/\bchoker\b/i, 'a choker'], [/\bkostum\b/i, 'a costume'],
];
const RE_PAKAI = /\b(?:wearing|wears|wear|dressed in|pakai|pake|memakai|mengenakan|berpakaian)\s+(?:only\s+|just\s+|a\s+|an\s+|the\s+|cuma\s+|hanya\s+)?([^,.;!?]+?)(?=\s*(?:[,.;!?]|$|\b(?:doing|lagi|sedang|while|sambil|lying|laying|sitting|standing|kneeling|squatting|masturbat\w*|nude|naked|telanjang|bugil|on|di|at|in)\b))/gi;

// Kamus anatomi: kata pengguna → deskripsi tubuh dewasa yang detail & realistis.
// bagian: entri khusus (ukuran/bentuk) menggantikan entri umum (umum: true) untuk bagian yang sama.
const B = '(?:toket|tetek|payudara|buah dada|breasts?|boobs?|tits)';
const V = '(?:memek|meki|vagina|vulva|pussy)';
const P = '(?:pantat|bokong|ass|butt|buttocks)';
const K = '(?:kontol|penis|cock|dick)';
const dekat = (a, b) => new RegExp(`\\b${a}\\b[^,.;]{0,20}\\b${b}\\b|\\b${b}\\s+${a}\\b`, 'i');
const ANATOMI_DEWASA = [
  { bagian: 'payudara', re: dekat(B, '(?:gede|besar|big|large|huge|jumbo|montok|bulat)'), w: 'large, full, natural round breasts with visible areolas and erect nipples' },
  { bagian: 'payudara', re: dekat(B, '(?:kecil|small|tiny|mungil|perky)'), w: 'small, perky natural breasts with erect nipples' },
  { bagian: 'payudara', re: dekat(B, '(?:kendor|saggy|hanging|menggantung)'), w: 'soft, heavy, natural hanging breasts' },
  { bagian: 'payudara', umum: true, re: new RegExp(`\\b${B}\\b|\\b(?:pentil|puting|nipples?)\\b`, 'i'), w: 'natural breasts with visible areolas and erect nipples' },
  { bagian: 'vulva', re: dekat(V, '(?:tembem|gemuk|plump|puffy|tebal)'), w: 'plump, puffy vulva with full outer labia' },
  { bagian: 'vulva2', re: dekat(V, '(?:mulus|botak|gundul|shaved|smooth|bersih)'), w: 'smooth, fully shaved vulva' },
  { bagian: 'vulva2', re: /\b(?:jembut\w*|hairy|berbulu|pubic hair|bush)\b/i, w: 'natural dark pubic hair' },
  { bagian: 'vulva', umum: true, re: new RegExp(`\\b${V}\\b|\\bkelamin\\b`, 'i'), w: 'detailed, anatomically correct adult vulva with visible labia and clitoris' },
  { bagian: 'pantat', re: dekat(P, '(?:gede|besar|big|bulat|round|montok|bahenol|bubble)'), w: 'large, round, firm buttocks' },
  { bagian: 'pantat', umum: true, re: new RegExp(`\\b${P}\\b`, 'i'), w: 'shapely round buttocks' },
  { bagian: 'tubuh', re: /\b(?:langsing|ramping|slim|slender|kurus|skinny|petite)\b/i, w: 'slim, toned adult figure with a narrow waist' },
  { bagian: 'tubuh', re: /\b(?:montok|semok|bahenol|curvy|thick|voluptuous|berisi|sintal)\b/i, w: 'curvy, voluptuous adult figure with wide hips and full thighs' },
  { bagian: 'tubuh', re: /\b(?:pulen|empuk|mochi)\b/i, w: 'soft, plump and curvy "pulen" body with full natural breasts, wide hips, soft thick thighs and smooth soft skin' },
  { bagian: 'tubuh', re: /\b(?:chubby|gemuk|gendut|plus size|bbw)\b/i, w: 'soft, chubby, full-figured adult body' },
  { bagian: 'tubuh', re: /\b(?:atletis|athletic|fit|berotot|muscular|sixpack|six pack)\b/i, w: 'athletic, toned adult body with defined muscles' },
  { bagian: 'penis', pria: true, re: dekat(K, '(?:gede|besar|big|large|huge|panjang|long)'), w: 'large, thick, long erect penis' },
  { bagian: 'penis', pria: true, umum: true, re: new RegExp(`\\b${K}\\b`, 'i'), w: 'realistic, anatomically correct erect penis' },
];

function anatomiDari(request, pria, telanjang) {
  const s = String(request || '');
  const kena = ANATOMI_DEWASA.filter((a) => a.re.test(s) && (!a.pria || pria || /\b(?:pria|man|cowok|penis|kontol|cock|dick)\b/i.test(s)));
  const khusus = new Set(kena.filter((a) => !a.umum).map((a) => a.bagian));
  const out = kena.filter((a) => !(a.umum && khusus.has(a.bagian))).map((a) => a.w);
  // Telanjang tanpa menyebut anatomi apa pun: tetap tegaskan anatomi dewasa yang realistis.
  if (!out.length && telanjang) out.push(pria ? 'realistic, anatomically correct adult male body' : 'realistic, anatomically correct adult body with natural breasts, visible nipples and a natural vulva');
  // Bentuk badan bawaan (selera pengguna): "pulen" — empuk, berisi, berlekuk; diganti kalau bentuk lain disebut.
  if (!pria && !kena.some((a) => a.bagian === 'tubuh')) out.push('soft, plump and curvy "pulen" body with full hips and soft thick thighs');
  return [...new Set(out)];
}

const WARNA = [
  [/\b(?:merah|red)\b/i, 'red'], [/\b(?:hitam|black)\b/i, 'black'], [/\b(?:putih|white)\b/i, 'white'], [/\b(?:biru|blue)\b/i, 'blue'],
  [/\b(?:pink|merah muda)\b/i, 'pink'], [/\b(?:ungu|purple)\b/i, 'purple'], [/\b(?:hijau|green)\b/i, 'green'], [/\b(?:kuning|yellow)\b/i, 'yellow'],
  [/\b(?:coklat|cokelat|brown)\b/i, 'brown'], [/\b(?:abu-abu|abu|gray|grey)\b/i, 'gray'], [/\b(?:emas|gold(?:en)?)\b/i, 'gold'],
  [/\b(?:perak|silver)\b/i, 'silver'], [/\b(?:transparan|tembus pandang|sheer|see-through)\b/i, 'sheer'], [/\b(?:renda|lace)\b/i, 'lace'],
];

function pakaianDari(request) {
  const out = [];
  // "black lace bra and pink panties" / "jilbab dan stoking": dipecah per pakaian, masing-masing dengan warnanya.
  const potong = [...String(request || '').matchAll(RE_PAKAI)].flatMap((m) => m[1].split(/\s*(?:&|\band\b|\bdan\b)\s*/i));
  for (const isi0 of potong) {
    const isi = isi0.replace(/^(?:a|an|the|only|just)\s+/i, '').trim();
    if (!isi) continue;
    const id = PAKAIAN_ID.filter(([re]) => re.test(isi)).map(([, en]) => en);
    if (!id.length) { out.push(isi); continue; }
    // Warna / bahan yang disebut ikut ditulis ("red choker", "stoking hitam" → "black stockings").
    const warna = [...new Set(WARNA.filter(([re]) => re.test(isi)).map(([, en]) => en))].join(' ');
    out.push(...id.map((en) => (warna ? en.replace(/^(an?\s+)?/, (a) => (a ? 'a ' : '') + warna + ' ') : en)));
  }
  return [...new Set(out)];
}

// Pose singkat untuk kalimat pertama (Z-Image paling patuh pada kalimat pertama yang pendek & jelas).
const POSE_SINGKAT = {
  merangkak: 'on all fours in doggy style position', telentang: 'lying on her back', tengkurap: 'lying face down on her stomach',
  jongkok: 'squatting with her knees apart', berlutut: 'kneeling', duduk: 'sitting', berdiri: 'standing', baring: 'lying on her back',
  coli: 'lying on her back with her legs spread', sepong: 'kneeling', ngangkang: 'with her legs spread wide',
};
// Tempat dari permintaan: satu "di atas" (kasur, sofa, …) + satu "di dalam" (hotel, rumah sakit, …).
const TEMPAT = [
  ['atas', /\b(?:kasur|ranjang|tempat tidur|bed)\b/i, 'on a bed'], ['atas', /\b(?:sofa|couch)\b/i, 'on a sofa'],
  ['atas', /\b(?:lantai|floor)\b/i, 'on the floor'], ['atas', /\b(?:meja|table|desk)\b/i, 'on a table'],
  ['atas', /\b(?:kursi|chair)\b/i, 'on a chair'], ['atas', /\b(?:cermin|mirror)\b/i, 'in front of a mirror'],
  ['atas', /\b(?:jendela|window)\b/i, 'by a window'],
  ['dalam', /\b(?:kamar mandi|bathroom|toilet)\b/i, 'in a bathroom'], ['dalam', /\b(?:shower|pancuran)\b/i, 'in a shower'],
  ['dalam', /\b(?:bathtub|bak mandi)\b/i, 'in a bathtub'], ['dalam', /\b(?:dapur|kitchen)\b/i, 'in a kitchen'],
  ['dalam', /\b(?:mobil|car)\b/i, 'in the back seat of a car'], ['dalam', /\b(?:pantai|beach)\b/i, 'on a beach'],
  ['dalam', /\b(?:kolam|pool)\b/i, 'by a swimming pool'], ['dalam', /\bhotel\b/i, 'in a hotel room'],
  ['dalam', /\b(?:kantor|office)\b/i, 'in an office'], ['dalam', /\b(?:rumah sakit|hospital|klinik|clinic)\b/i, 'in a hospital room'],
  ['dalam', /\b(?:pesawat|airplane|plane)\b/i, 'in an airplane cabin'], ['dalam', /\b(?:taman|garden|park)\b/i, 'in a garden'],
  ['dalam', /\b(?:hutan|forest)\b/i, 'in a forest'], ['dalam', /\b(?:kamar|bedroom)\b/i, 'in a bedroom'],
];
function tempatDari(s) {
  const atas = TEMPAT.find(([j, re]) => j === 'atas' && re.test(s));
  const dalam = TEMPAT.find(([j, re]) => j === 'dalam' && re.test(s));
  return [atas && atas[2], dalam && dalam[2]].filter(Boolean).join(' ');
}

// Wajah: dibuat baru oleh model (standar cantik yang populer sekarang), dewasa, tidak meniru orang sungguhan.
// Kulit: kalau pengguna menyebut warna kulit, itu yang dipakai; kalau tidak, bawaannya putih bersih (selera pengguna).
// Daerah / etnis Indonesia: [pola, label gaya kecantikan, ciri tambahan]. Wajah tetap wajah baru buatan model.
const DAERAH = [
  [/\b(?:cindo|chindo|chinindo|tionghoa|chinese[- ]indo\w*|indo[- ]chinese)\b/i, 'Chinese-Indonesian (Chindo)', 'porcelain-fair skin, sleek straight black hair, soft almond-shaped eyes'],
  [/\b(?:bandung|sunda\w*|mojang|priangan|jawa barat|jabar|bogor|garut|cianjur)\b/i, 'Sundanese (Bandung, West Java)', 'very fair skin, a soft rounded face and sweet gentle features'],
  [/\b(?:manado|minahasa|menado)\b/i, 'Manadonese (North Sulawesi)', 'very fair, bright skin and striking light features'],
  [/\b(?:surabaya|suroboyo|jawa timur|jatim|malang|sidoarjo)\b/i, 'East Javanese (Surabaya)', 'bright skin, sweet warm features and a confident look'],
  [/\b(?:jogja|yogya\w*|solo|surakarta|semarang|jawa tengah|jateng|jawa)\b/i, 'Javanese (Central Java)', 'soft graceful features and a gentle smile'],
  [/\b(?:jakarta|jaksel|jkt|betawi)\b/i, 'Jakarta city girl', 'a polished, trendy urban look'],
  [/\b(?:medan|batak|sumatera utara|sumut)\b/i, 'Batak (Medan, North Sumatra)', 'defined bold features and expressive eyes'],
  [/\b(?:padang|minang\w*|sumatera barat|sumbar)\b/i, 'Minangkabau (Padang)', 'refined features and a sweet face'],
  [/\b(?:palembang|sumatera selatan|sumsel)\b/i, 'Palembang (South Sumatra)', 'fair skin and soft features'],
  [/\b(?:bali|balinese)\b/i, 'Balinese', 'warm glowing skin and exotic features'],
  [/\b(?:dayak|kalimantan|borneo|pontianak)\b/i, 'Dayak (Borneo)', 'very fair skin and soft monolid eyes'],
  [/\b(?:makassar|bugis|sulawesi selatan|sulsel)\b/i, 'Bugis (Makassar)', 'warm skin and refined features'],
  [/\b(?:keturunan arab|indo[- ]arab|arab)\b/i, 'Arab-Indonesian', 'fair skin, thick dark brows and deep-set eyes'],
  [/\b(?:indo[- ]bule|blasteran|blasian|campuran bule|mixed race)\b/i, 'Indo-European mixed', 'fair skin, light eyes and mixed Eurasian features'],
];

function kalimatWajah(s) {
  const daerah = DAERAH.find(([re]) => re.test(s));
  const lain = daerah ? daerah[1] : /\bkorea\w*\b/i.test(s) ? 'Korean' : /\b(?:jepang|japanese)\b/i.test(s) ? 'Japanese'
    : /\b(?:chinese|cina|china)\b/i.test(s) ? 'Chinese' : /\bthai\w*\b/i.test(s) ? 'Thai'
      : /\b(?:bule|western|european|russian|rusia|latina)\b/i.test(s) ? 'Western' : '';
  // Bawaan: cewek Indonesia (selera pengguna), kecuali etnis / daerah lain disebut.
  const etnis = lain || 'Indonesian';
  const ciri = daerah ? `${daerah[2]}, ` : '';
  const kulit = /\bsawo matang\b/i.test(s) ? 'warm light-brown "sawo matang" Indonesian skin, '
    : /\b(?:eksotis|exotic|tan|tanned)\b/i.test(s) ? 'warm tan skin, '
      : /\b(?:hitam manis|gelap|dark[- ]skinned|dark skin|kulit hitam|ebony)\b/i.test(s) ? 'rich dark brown skin, '
        : /\b(?:coklat|cokelat|brown skin)\b/i.test(s) ? 'warm brown skin, '
          : etnis === 'Indonesian' || daerah ? 'fair, bright white Indonesian skin ("kulit putih bersih"), ' : 'fair, bright skin, ';
  return ` Her face: a beautiful, original generated face of ${/^[AEIOU]/.test(etnis) ? 'an' : 'a'} ${etnis} woman in her mid-twenties with today's popular ${etnis} beauty look: ` +
    `${kulit}${ciri}big expressive eyes with natural lashes, well-groomed brows, a small straight nose, full soft lips and light natural makeup; she does not resemble any real person.` +
    ' Her skin shows a well-cared-for skincare glow: smooth, dewy, bright and even-toned with a healthy glass-skin sheen, while natural pores stay visible.';
}

const POSE_SINGKAT_EKSTRA = {
  wot: 'riding a nude adult man in cowgirl position', misionaris: 'lying on her back under a nude adult man in missionary position',
  titjob: 'kneeling in front of a nude adult man', jilat: 'lying on her back with her legs spread',
  facial: 'kneeling on the floor right below the viewer, looking up into the camera',
  threesome: 'on all fours between two nude adult men', spooning: 'lying on her side with a nude adult man behind her',
  kakiAtas: 'lying on her back with her legs lifted high', pijat: 'lying on a massage table',
};
const RE_TUTUP_MULUT = /\b(?:(?:tidak|tak|ga|gak|nggak|enggak|ngga|jangan)\s+(?:mangap|menganga|buka mulut)|mulut\w*\s+(?:tertutup|ditutup|mingkem)|mingkem|tutup mulut|mouth closed|closed mouth|lips closed|closed lips)\b/i;
const FACIAL_MANGAP = 'her mouth wide open with her tongue stuck out to catch it, thick white semen splashed across her face, dripping from her chin and pooled on her tongue';
const FACIAL_TUTUP = 'her lips closed in a teasing smile, thick white semen splashed across her face, dripping over her closed lips and down her chin';
const RE_BERBAJU = /\b(?:pakai|wearing|wears|dressed|lingerie|bikini|bra|panties|celana dalam|underwear|baju|dress|rok|skirt|stocking\w*|stoking|seragam|uniform|kostum|costume|hijab|jilbab|kerudung|kemeja|kaos|handuk|towel|terbuka|unbuttoned|topless|cosplay)\b/i;

function poseDewasa(request, seed = 0) {
  const asli = String(request || '');
  const s = `${asli} ${normalisasi(asli)}`; // cocokkan teks asli DAN versi yang typo-nya sudah dirapikan
  const pria = RE_PRIA.test(s) && !RE_WANITA.test(s);
  const dia = pria ? 'He' : 'She';
  const nya = pria ? 'his' : 'her';
  const kePria = (t) => (pria ? t.replace(/\bher\b/g, 'his') : t);
  const kena = AKSI_DEWASA.filter((a) => a.re.test(s));
  const ids = new Set(kena.map((a) => a.id));
  if (ids.has('facial') || ids.has('creampie') || ids.has('crotToket')) ids.delete('orgasme');
  if (['telentang', 'tengkurap', 'misionaris', 'jilat', 'spooning', 'kakiAtas', 'pijat'].some((id) => ids.has(id))) ids.delete('baring');
  if (ids.has('handjob')) ids.delete('coli');
  if (ids.has('wot')) ids.delete('duduk');
  if (['wot', 'misionaris', 'anal', 'spooning', 'threesome'].some((id) => ids.has(id))) ids.delete('ngewe'); // posisi khusus sudah mencakup "ngewe"
  const tutupMulut = RE_TUTUP_MULUT.test(s);
  if (ids.has('facial') || tutupMulut) ids.delete('mangap'); // "tidak mangap" juga mengandung kata "mangap"
  const dipakai = kena.filter((a) => ids.has(a.id));

  // Kamera. "crot dimuka" = POV dari atas (dia di bawah penonton) & menatap kamera, kecuali selfie.
  const selfie = RE_SELFIE.test(s);
  const cermin = selfie && RE_CERMIN.test(s);
  const pov = RE_POV.test(s) || (ids.has('facial') && !selfie);
  const tatap = pov || RE_TATAP.test(s);
  const atas = RE_DARI_ATAS.test(s);
  const bawah = RE_DARI_BAWAH.test(s);

  // Profesi: seragam utuh, atau aksesori khasnya saja kalau telanjang.
  const profesi = PROFESI.filter((pr) => pr.re.test(s)).slice(0, 2);
  // Mode liar: permintaan eksplisit tanpa menyebut pakaian = telanjang.
  const telanjang = /\b(?:telanjang|bugil|nude|naked|nudity|tanpa\s+(?:busana|baju|pakaian|sehelai))\b/i.test(s) || (!RE_BERBAJU.test(s) && !profesi.length);
  const pakaian = [
    ...pakaianDari(asli).filter((x) => !/\bseragam\b/i.test(x) && !PROFESI.some((pr) => pr.re.test(x))),
    ...profesi.map((pr) => (telanjang ? pr.aksesori : pr.seragam)),
  ];
  const bugil = telanjang ? (pakaian.length ? `naked except for ${pakaian.join(' and ')}` : 'fully nude') : '';
  const kalimatPakaian = pakaian.length && !telanjang ? ` ${dia} is wearing ${pakaian.join(', ')}.` : '';
  const anatomi = anatomiDari(s, pria, telanjang);
  const kalimatAnatomi = anatomi.length ? ` ${pria ? 'His' : 'Her'} body: ${anatomi.join('; ')}.` : '';

  // Postur: yang disebut eksplisit menang; lalu postur bawaan gerakan; kalau tidak ada apa-apa: pose liar acak (dari seed).
  const posturJelas = dipakai.find((a) => a.postur && !['coli', 'sepong', 'titjob', 'jilat', 'facial'].includes(a.id));
  const adaGerakTanpaPostur = ['ngangkang', 'handjob', 'anal', 'ngewe', 'lesbi', 'cium', 'mandi'].some((id) => ids.has(id));
  const tanpaPose = !pria && !dipakai.some((a) => a.postur) && !adaGerakTanpaPostur;
  // Selfie tanpa pose: pose yang cocok untuk memegang HP (cermin = berdiri; selfie biasa = berbaring memegang HP di atas wajah).
  const liar = !tanpaPose ? null
    : cermin ? { postur: 'berdiri', singkat: 'standing', w: 'standing with one hip cocked, her free hand sliding down her body' }
      : selfie ? { postur: 'baring', singkat: 'lying on her back', w: 'lying on her back on a bed, holding the phone above her face, her free hand between her legs' }
        : POSE_LIAR[Math.abs(Math.floor(Number(seed) || 0)) % POSE_LIAR.length];
  const postur = (posturJelas || dipakai.find((a) => a.postur) || liar || {}).postur || null;
  const kunciPose = posturJelas ? posturJelas.id : ['facial', 'coli', 'sepong', 'titjob', 'jilat', 'ngangkang'].find((id) => ids.has(id)) || null;
  const poseSingkat = kunciPose ? kePria(POSE_SINGKAT_EKSTRA[kunciPose] || POSE_SINGKAT[kunciPose] || '') : liar ? liar.singkat : '';

  // Kalimat pertama: jenis foto + subjek + pose + tempat, pendek. POV ditulis dengan istilah sudut yang dikenal model
  // ("top-down", "high-angle … looking down"), karena kata "POV" saja sering digambar sebagai foto orang ketiga.
  const pasangan = ['ngewe', 'wot', 'misionaris', 'anal', 'jilat', 'spooning', 'threesome'].some((id) => ids.has(id));
  const diBawah = ['sepong', 'titjob', 'handjob', 'facial'].some((id) => ids.has(id)) || postur === 'berlutut';
  const jenis = pov
    ? (diBawah ? 'High-angle first-person POV phone photo looking down at'
      : pasangan ? 'First-person POV phone photo from the man\'s own eyes, looking down at'
        : postur === 'baring' ? 'Top-down first-person POV phone photo looking straight down at'
          : postur === 'merangkak' ? 'First-person POV phone photo from behind and above, looking down at'
            : 'First-person POV phone photo at eye level of')
    : selfie ? (cermin ? 'Amateur mirror selfie of' : 'Amateur smartphone selfie of') : 'Amateur smartphone photo of';
  const peran = profesi.length ? ` ${telanjang ? 'roleplaying as' : 'dressed as'} ${profesi.map((pr) => pr.peran).join(' and ')}` : '';
  const tubuh = telanjang ? (pakaian.length ? 'naked ' : 'fully nude ') : '';
  const pakaiDiAwal = !pakaian.length ? '' : telanjang ? ` wearing only ${pakaian.join(' and ')}` : profesi.length ? '' : ` wearing ${pakaian.join(', ')}`;
  let tempat = tempatDari(s);
  // Berbaring tanpa tempat yang disebut: "on a bed" (isyarat kuat supaya model tidak menggambar duduk).
  if (postur === 'baring' && !ids.has('pijat') && !/\bon (?:a|the) (?:bed|sofa|floor|table)\b/.test(tempat)) tempat = ['on a bed', tempat].filter(Boolean).join(' ');
  // Lesbi: subjeknya dua wanita dewasa.
  const subjek = ids.has('lesbi') && !pria ? `two ${tubuh}adult women kissing and touching each other` : `a ${tubuh}adult ${pria ? 'man' : 'woman'}`;
  const awal = `${jenis} ${subjek}${peran}${pakaiDiAwal}${poseSingkat ? ' ' + poseSingkat : ''}${tempat ? ' ' + tempat : ''}.`;

  // Gerakan detail
  let frasa = bugil ? [bugil] : [];
  if (liar) frasa.push(liar.w);
  if (!posturJelas && ids.has('coli')) frasa.push(pria ? 'lying on his back' : 'lying on her back with her legs spread wide, knees bent');
  for (const a of dipakai) {
    if (a.id === 'facial' && !pria) frasa.push(tutupMulut ? FACIAL_TUTUP : FACIAL_MANGAP);
    else frasa.push(pria ? a.p : a.w);
  }
  if (!pria && tutupMulut && !ids.has('facial')) frasa.push('her lips closed');
  if (!pria && !ids.has('sange') && !ids.has('liar') && !ids.has('facial')) frasa.push('with a lustful, seductive expression, biting her lower lip');
  frasa = [...new Set(frasa)].filter((f, i, all) => !all.some((g, j) => j !== i && g.length > f.length && g.startsWith(f)));
  if (frasa.length && /^with\b/.test(frasa[0])) frasa[0] = 'shown ' + frasa[0];
  const kalimatGerak = frasa.length ? ` ${dia} is ${frasa.join(', ')}.` : '';

  // Kalimat kamera: POV / selfie / sudut / tatapan.
  let kamera = '';
  if (pov) {
    kamera += ids.has('facial') ? ' First-person POV from the standing man\'s eyes looking straight down at her face below him; his erect penis is visible at the top edge of the frame, ejaculating onto her face.'
      : diBawah ? ' First-person POV looking down at her from standing height as she kneels in front of the viewer.'
      : pasangan ? ' First-person POV from the man\'s own eyes: only his body below the chest and his hands are visible at the edges of the frame.'
        : postur === 'baring' ? ' First-person POV: the viewer stands at the foot of the bed looking down at her whole body, the viewer\'s hands visible at the bottom edge of the frame.'
          : postur === 'merangkak' ? ' First-person POV: the viewer kneels right behind her, looking down along her arched back.'
            : ' First-person POV at the viewer\'s eye level, as if the viewer is holding the phone and standing right in front of her.';
  }
  if (selfie) {
    kamera += cermin ? ` ${dia} ${postur && postur !== 'berdiri' ? 'is in front of a mirror' : 'stands in front of a mirror'} holding the phone up, ${nya} reflection filling the frame.`
      : ` ${dia} holds the phone at arm's length with one hand, ${nya} arm visible at the edge of the frame.`;
  }
  if (atas) kamera += ' Shot from above, looking down at her.';
  if (bawah) kamera += ' Low angle shot from below.';
  if (tatap) kamera += ` ${dia} looks straight into the camera lens${postur === 'merangkak' ? ' over her shoulder' : ''}, making direct, intense eye contact with the viewer.`;

  const wajah = pria ? '' : kalimatWajah(s);
  return {
    kalimat: `${awal}${kalimatGerak}${kamera}${kalimatPakaian}${kalimatAnatomi}${wajah}`.trim(),
    postur, pakaian, kamera: !!(pov || tatap || selfie || atas || bawah),
    aksi: [...ids], // id gerakan yang terdeteksi (dipakai pemilih LoRA di server.js)
  };
}

const istilahUntuk = (teks, dewasa = false) => [...ISTILAH, ...(dewasa ? ISTILAH_DEWASA : [])]
  .filter(([re]) => re.test(teks)).map(([, s]) => s);

// Teks yang diminta tampil di gambar selalu dikutip ganda (FLUX.3 menulis persis isi kutipan ganda).
function kutipGanda(caption, request) {
  const huruf = (s) => s.replace(/[^A-Za-z]/g, '');
  const kapital = (s) => { const h = huruf(s); return h.length >= 2 && h === h.toUpperCase(); };
  return String(caption).replace(/(^|[\s(“"])[‘’'`]([^‘’'`\n]{2,60})[‘’'`](?=[\s.,;:!?)]|$)/g,
    (m, depan, isi) => (kapital(isi) || String(request).toLowerCase().includes(isi.toLowerCase()) ? `${depan}"${isi}"` : m));
}

// Pemeriksa ketelitian: model yang sama membandingkan caption dengan permintaan dan membetulkan yang meleset.
const CAPTION_REVIEW_SYSTEM = [
  'You are a strict accuracy reviewer for FLUX 3 image captions. The user request (casual Indonesian) is the source of truth.',
  'Check the draft caption against the request: exact action or gesture and who does it, body part, left/right side, direction and target, interactions (pointing at is not holding; holding is not touching), counts, clothing, colors, quoted text, setting, time of day, style.',
  'Also remove anything that contradicts the request, and any "no X" / "without X" phrasing (describe what is present instead).',
  'Explicit adult content that was requested must stay exactly as explicit as asked: never add clothing, censor, soften or remove it.',
  'If the draft is accurate, return it unchanged. Otherwise make the smallest edits that fix it. Keep the same JSON schema. Return only the JSON.',
].join('\n');

const CAPTION_FORMAT = {
  type: 'object',
  properties: {
    follows_previous: { type: 'boolean' }, caption: { type: 'string' }, lookup: { type: 'string' },
    details: { type: 'array', items: { type: 'string' } },
  },
  required: ['follows_previous', 'caption', 'lookup', 'details'],
};

const CAPTION_EXAMPLES = [
  ['Request: kucing oranye tidur di atas laptop, tanpa orang', {
    follows_previous: false,
    caption: 'Full-color indoor photograph, eye-level view of a wooden desk by a window in soft afternoon daylight. In the center, an orange tabby cat with white paws lies curled up asleep on the closed lid of a silver laptop, its tail draped over the front edge and its eyes shut. A ceramic mug with a faint coffee ring stands at frame-right next to a tangled phone charger cable. The background is a pale wall and the out-of-focus green shapes of a potted plant, with the room otherwise empty.',
    lookup: 'orange tabby cat', details: ['orange tabby cat', 'sleeping', 'on top of a laptop', 'no people'],
  }],
  ['Request: poster bertuliskan "DISKON 50%" warna merah, gaya minimalis', {
    follows_previous: false,
    caption: 'Minimalist flat graphic poster on an off-white background. In the upper center, the bold sans-serif headline "DISKON 50%" is set in large bright red letters across two thirds of the width. Below it, a thin red horizontal line separates the headline from a small solid red circle in the lower center. Generous empty margins surround all elements, with clean sharp edges and no texture.',
    lookup: '', details: ['poster', 'text "DISKON 50%"', 'red', 'minimalist style'],
  }],
];

// ---------- penulis instruksi revisi (melihat fotonya) ----------
const EDIT_SYSTEM = [
  'For allowed adult fictional sexual edits, state the requested change directly. Do not add clothing, censor or obscure the subject, substitute another subject, or change the scene. Refer to the people as adult woman / adult man, never as girl, boy, teen or child.',
  'You write the editing instruction for FLUX 3, an image-editing model. You see the reference image(s), in order (the first image, the second image, ...), and the user\'s short request, often casual Indonesian. Write ONE detailed English instruction the editing model receives together with the same images.',
  'When one image stays and gets bounded changes, write an imperative instruction on it ("Change the ... to ...", "Remove the ...", "Add ... on the ..."). A whole-image change opens with its scope ("Convert the entire image into ...", "Shift the camera viewpoint to ..."). When several images are combined into a new frame, write a generation request ("Create a photograph of ...") that says what to take from each image by ordinal.',
  'Ground everything in what is actually visible: identify each thing to change by its real appearance and position (frame-left, frame-right, foreground ...), never mention content that is not there. Keep every explicit edit, count, color, side and wording. State the end state concretely (which color, size, pose, material), cover knock-on effects (shadows, reflections, occlusion) and say what fills a removed region.',
  'A request can hold several separate changes ("ganti A jadi B, terus C jadi D"): make one sentence per change, each naming the right object as it appears in the image (its current color, text or position) and its new state.',
  'Describe the change, not the whole scene, and close with one compact clause naming what stays unchanged; people keep their identity, face and clothing unless asked otherwise. Text on the image: quote the old and the new wording verbatim inside double quotes. No quality words. Length 30 to 120 words.',
  'Also write "result": a 40 to 100 word English caption of how the whole image looks AFTER the edit (used for later requests).',
  'Return only the JSON.',
].join('\n');

const EDIT_FORMAT = {
  type: 'object',
  properties: { instruction: { type: 'string' }, result: { type: 'string' } },
  required: ['instruction', 'result'],
};

// ---------- deteksi objek ----------
const DETEKSI_SYSTEM = [
  'You are a careful visual detector. Look at the image and report what is in it.',
  '"ringkasan": 2 to 4 sentences in Indonesian describing the image: main subject, setting, notable details and any readable text (quote it exactly).',
  '"objek": every distinct, clearly visible object or person (at most 25), each with "label" (short Indonesian name, add a distinguishing detail when there are several of the same kind, e.g. "mobil merah") and "bbox_2d": [x1, y1, x2, y2], the tight box around it in coordinates relative to the image on a 0 to 1000 scale (x from left, y from top).',
  'Do not guess hidden objects. Return only the JSON.',
].join('\n');

const DETEKSI_FORMAT = {
  type: 'object',
  properties: {
    ringkasan: { type: 'string' },
    objek: {
      type: 'array',
      items: {
        type: 'object',
        properties: { label: { type: 'string' }, bbox_2d: { type: 'array', items: { type: 'number' } } },
        required: ['label', 'bbox_2d'],
      },
    },
  },
  required: ['ringkasan', 'objek'],
};

// Kotak 0–1000 → persen (0–100) untuk ditampilkan di atas foto. Kotak rusak / terlalu kecil dibuang.
function rapikanKotak(list) {
  const out = [];
  for (const o of Array.isArray(list) ? list : []) {
    const b = Array.isArray(o && o.bbox_2d) ? o.bbox_2d.map(Number) : [];
    if (b.length !== 4 || b.some((v) => !Number.isFinite(v))) continue;
    let [x1, y1, x2, y2] = b;
    if (x1 > x2) [x1, x2] = [x2, x1];
    if (y1 > y2) [y1, y2] = [y2, y1];
    const c = (v) => Math.max(0, Math.min(1000, v)) / 10;
    const box = { x: c(x1), y: c(y1), w: c(x2) - c(x1), h: c(y2) - c(y1) };
    if (box.w < 1 || box.h < 1) continue;
    out.push({ label: String(o.label || 'objek').replace(/\s+/g, ' ').trim().slice(0, 40), ...box });
  }
  return out.slice(0, 25);
}

module.exports = {
  FLUX3, NODE_LABEL, workflowT2I, workflowEdit, ZIMAGE, ZIMAGE_LABEL, workflowZImage, ukuranFoto, ukuranHasil,
  POSTUR_RE, poseDewasa, pakaianDari, normalisasi,
  CAPTION_SYSTEM, CAPTION_FORMAT, CAPTION_EXAMPLES, CAPTION_REVIEW_SYSTEM, istilahUntuk, kutipGanda, EDIT_SYSTEM, EDIT_FORMAT, DETEKSI_SYSTEM, DETEKSI_FORMAT, rapikanKotak,
};
