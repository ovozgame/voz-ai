'use strict';
// Klien MCP (Model Context Protocol) kecil tanpa dependency untuk Voz.AI.
// Mendukung server stdio ({command, args, env}) dan HTTP ({url}).
// Konfigurasi: data/mcp.json, bentuknya sama seperti di Claude Desktop: { "mcpServers": { nama: {...} } }.

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PROTOCOL = '2025-06-18';
const CLIENT_INFO = { name: 'voz-ai', version: '1.0.0' };

class StdioClient {
  constructor(cfg) {
    this.cfg = cfg;
    this.nextId = 1;
    this.pending = new Map();
    this.buf = '';
    this.stderr = '';
    this.closed = false;
    this.onClose = null;
  }

  start() {
    const env = { ...process.env, ...(this.cfg.env || {}) };
    this.proc = spawn(this.cfg.command, this.cfg.args || [], { env, cwd: this.cfg.cwd || undefined, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stderr.setEncoding('utf8');
    this.proc.stdout.on('data', (d) => this.onData(d));
    this.proc.stderr.on('data', (d) => { this.stderr = (this.stderr + d).slice(-2000); });
    this.proc.on('error', (e) => this.fail(new Error('Tidak bisa menjalankan perintah: ' + e.message)));
    this.proc.on('exit', (code) => this.fail(new Error(`Server berhenti (kode ${code}). ${this.stderr.trim().split('\n').slice(-2).join(' ')}`.trim())));
    this.proc.stdin.on('error', () => {});
  }

  onData(d) {
    this.buf += d;
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).trim();
      this.buf = this.buf.slice(i + 1);
      if (!line || line[0] !== '{') continue; // beberapa server mencetak log ke stdout
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      this.onMessage(msg);
    }
  }

  onMessage(msg) {
    if (msg.id != null && (msg.result !== undefined || msg.error !== undefined)) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message || 'Error dari server MCP'));
      else p.resolve(msg.result);
    } else if (msg.id != null && msg.method) {
      // Permintaan dari server ke klien: hanya ping dan roots yang dilayani.
      if (msg.method === 'ping') this.write({ jsonrpc: '2.0', id: msg.id, result: {} });
      else if (msg.method === 'roots/list') this.write({ jsonrpc: '2.0', id: msg.id, result: { roots: [] } });
      else this.write({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
    }
  }

  write(obj) {
    if (this.closed || !this.proc || !this.proc.stdin.writable) throw new Error('Server MCP sudah tertutup');
    this.proc.stdin.write(JSON.stringify(obj) + '\n');
  }

  request(method, params, timeoutMs = 60000) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Tidak ada jawaban untuk ${method} setelah ${Math.round(timeoutMs / 1000)} detik`)); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try { this.write({ jsonrpc: '2.0', id, method, params }); }
      catch (e) { clearTimeout(timer); this.pending.delete(id); reject(e); }
    });
  }

  notify(method, params) { try { this.write({ jsonrpc: '2.0', method, params }); } catch { /* sudah tertutup */ } }

  fail(err) {
    if (this.closed) return;
    this.closed = true;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); }
    this.pending.clear();
    if (this.onClose) this.onClose(err);
  }

  stop() {
    this.closed = true;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('Server MCP dihentikan')); }
    this.pending.clear();
    try { this.proc.stdin.end(); } catch { /* abaikan */ }
    const proc = this.proc;
    setTimeout(() => { try { if (proc && proc.exitCode == null) proc.kill(); } catch { /* abaikan */ } }, 1500);
  }
}

class HttpClient {
  constructor(cfg) { this.cfg = cfg; this.nextId = 1; this.session = null; this.closed = false; this.onClose = null; }
  start() {}

  async request(method, params, timeoutMs = 60000) {
    const id = this.nextId++;
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': PROTOCOL, ...(this.cfg.headers || {}) };
    if (this.session) headers['Mcp-Session-Id'] = this.session;
    const r = await fetch(this.cfg.url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: AbortSignal.timeout(timeoutMs) });
    const sid = r.headers.get('mcp-session-id');
    if (sid) this.session = sid;
    if (!r.ok) throw new Error(`HTTP ${r.status} dari server MCP`);
    const text = await r.text();
    const candidates = (r.headers.get('content-type') || '').includes('text/event-stream')
      ? text.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim())
      : [text];
    for (const c of candidates) {
      let msg;
      try { msg = JSON.parse(c); } catch { continue; }
      if (msg.id !== id) continue;
      if (msg.error) throw new Error(msg.error.message || 'Error dari server MCP');
      return msg.result;
    }
    throw new Error('Jawaban server MCP tidak dikenali');
  }

  notify(method, params) {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': PROTOCOL, ...(this.cfg.headers || {}) };
    if (this.session) headers['Mcp-Session-Id'] = this.session;
    fetch(this.cfg.url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', method, params }), signal: AbortSignal.timeout(15000) }).catch(() => {});
  }

  stop() { this.closed = true; }
}

const safeName = (s) => String(s).replace(/[^A-Za-z0-9_]/g, '_');

class McpHub {
  constructor(configFile) {
    this.configFile = configFile;
    this.servers = new Map(); // nama -> { cfg, state, error, tools, client }
    this.approved = new Set(); // tool yang pengguna pilih "selalu izinkan" (sampai Voz.AI dimatikan)
  }

  readConfig() {
    try {
      const j = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
      return j && typeof j.mcpServers === 'object' && j.mcpServers ? j : { mcpServers: {} };
    } catch { return { mcpServers: {} }; }
  }

  writeConfig(cfg) {
    fs.mkdirSync(path.dirname(this.configFile), { recursive: true });
    fs.writeFileSync(this.configFile, JSON.stringify(cfg, null, 2));
  }

  // Samakan proses yang jalan dengan isi konfigurasi: sambungkan yang aktif, hentikan yang mati/dihapus.
  async sync() {
    const cfg = this.readConfig().mcpServers;
    for (const [name, s] of this.servers) {
      const want = cfg[name];
      if (!want || want.enabled === false || JSON.stringify(want) !== JSON.stringify(s.cfg)) {
        if (s.client) s.client.stop();
        this.servers.delete(name);
      }
    }
    const jobs = [];
    for (const [name, c] of Object.entries(cfg)) {
      if (c.enabled === false || this.servers.has(name)) continue;
      jobs.push(this.connect(name, c));
    }
    await Promise.all(jobs);
  }

  async connect(name, cfg) {
    const s = { cfg, state: 'menyambung', error: null, tools: [], client: null };
    this.servers.set(name, s);
    try {
      if (!cfg.url && !cfg.command) throw new Error('Isi "command" atau "url" dulu.');
      const client = cfg.url ? new HttpClient(cfg) : new StdioClient(cfg);
      s.client = client;
      client.onClose = (err) => { if (this.servers.get(name) === s) { s.state = 'gagal'; s.error = err.message; s.tools = []; } };
      client.start();
      // uvx/npx bisa lama saat pertama kali (mengunduh paket), jadi beri waktu 90 detik.
      const init = await client.request('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: CLIENT_INFO }, 90000);
      s.info = init && init.serverInfo;
      client.notify('notifications/initialized');
      const tools = [];
      let cursor;
      for (let page = 0; page < 10; page++) {
        const r = await client.request('tools/list', cursor ? { cursor } : {}, 30000);
        tools.push(...((r && r.tools) || []));
        cursor = r && r.nextCursor;
        if (!cursor) break;
      }
      s.tools = tools;
      s.state = 'tersambung';
    } catch (e) {
      s.state = 'gagal';
      s.error = e.message || String(e);
      if (s.client) s.client.stop();
    }
  }

  async reconnect(name) {
    const s = this.servers.get(name);
    if (s && s.client) s.client.stop();
    this.servers.delete(name);
    await this.sync();
  }

  status() {
    const cfg = this.readConfig().mcpServers;
    return Object.entries(cfg).map(([name, c]) => {
      const s = this.servers.get(name);
      return {
        name,
        enabled: c.enabled !== false,
        target: c.url || [c.command, ...(c.args || [])].join(' '),
        state: c.enabled === false ? 'mati' : (s ? s.state : 'menyambung'),
        error: s ? s.error : null,
        tools: s ? s.tools.map((t) => ({ name: t.name, description: String(t.description || '').slice(0, 160) })) : [],
      };
    });
  }

  // Daftar tool dalam format yang dimengerti Ollama. Nama: <server>__<tool>.
  toolsForModel(limit = 24) {
    this.index = new Map();
    const out = [];
    let skipped = 0;
    for (const [name, s] of this.servers) {
      if (s.state !== 'tersambung') continue;
      for (const t of s.tools) {
        if (out.length >= limit) { skipped++; continue; }
        const full = `${safeName(name)}__${safeName(t.name)}`;
        this.index.set(full, { server: name, tool: t.name });
        const schema = t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} };
        out.push({ type: 'function', function: { name: full, description: String(t.description || t.name).slice(0, 400), parameters: schema } });
      }
    }
    return { tools: out, skipped };
  }

  describe(full) { return (this.index && this.index.get(full)) || null; }

  isApproved(full) {
    const d = this.describe(full);
    if (!d) return false;
    const auto = (this.readConfig().mcpServers[d.server] || {}).autoApprove;
    return this.approved.has(full) || (Array.isArray(auto) && auto.includes(d.tool));
  }

  async call(full, args) {
    const d = this.describe(full);
    if (!d) throw new Error('Tool tidak dikenal: ' + full);
    const s = this.servers.get(d.server);
    if (!s || s.state !== 'tersambung') throw new Error(`Server MCP "${d.server}" tidak tersambung`);
    const r = await s.client.request('tools/call', { name: d.tool, arguments: args && typeof args === 'object' ? args : {} }, 180000);
    const parts = [];
    for (const c of (r && r.content) || []) {
      if (c.type === 'text') parts.push(c.text);
      else if (c.type === 'image') parts.push('[gambar]');
      else if (c.type === 'resource' && c.resource && c.resource.text) parts.push(c.resource.text);
      else parts.push(`[${c.type}]`);
    }
    if (!parts.length && r && r.structuredContent) parts.push(JSON.stringify(r.structuredContent));
    return { isError: !!(r && r.isError), text: parts.join('\n').trim() || '(tool selesai tanpa keluaran)' };
  }

  stopAll() {
    for (const s of this.servers.values()) if (s.client) s.client.stop();
    this.servers.clear();
  }
}

module.exports = { McpHub };
