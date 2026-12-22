// Turns a Bambu Studio project (.3mf) into just the model:
//  - one part becomes an STL (painted supports and seams are left behind)
//  - several parts or plates, or painted colours, stay a 3MF without the print
//    settings, because an STL would merge the parts and lose the colours.
const Model = (() => {
  const text = new TextDecoder();

  // Print settings, and results that only make sense with them.
  const DROP = /^Metadata\/(project_settings\.config|slice_info\.config|filament_sequence\.json|custom_gcode_per_layer\.xml|layer_config_ranges\.xml|layer_heights_profile\.txt|(process|filament|machine)_settings_\d+\.config|plate_\d+\.(json|gcode|gcode\.md5))$/i;
  const PARTS = 'Metadata/model_settings.config';
  // What a part is and which plate it is on, as opposed to how to print it.
  const KEEP = /^(name|extruder|matrix|source_.*|text_info|part_type|plater_id|plater_name|object_id|instance_id|identify_id)$/;

  // ---- ZIP ---------------------------------------------------------------
  function readZip(buf) {
    const v = new DataView(buf);
    let end = buf.byteLength - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('not a 3MF file');
    const count = v.getUint16(end + 10, true);
    let p = v.getUint32(end + 16, true);
    if (count === 0xffff || p === 0xffffffff) throw new Error('this 3MF is too large to convert');
    const entries = [];
    for (let i = 0; i < count; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('damaged 3MF file');
      const nameLen = v.getUint16(p + 28, true);
      const local = v.getUint32(p + 42, true);
      const size = v.getUint32(p + 20, true);
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      entries.push({
        name: text.decode(new Uint8Array(buf, p + 46, nameLen)),
        method: v.getUint16(p + 10, true),
        crc: v.getUint32(p + 16, true),
        full: v.getUint32(p + 24, true),
        data: new Uint8Array(buf, start, size),
      });
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return entries;
  }

  async function readText(entry) {
    if (!entry) return '';
    if (entry.method === 0) return text.decode(entry.data);
    if (entry.method !== 8) throw new Error('unsupported compression in the 3MF');
    return new Response(new Blob([entry.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }

  function crc32(bytes) {
    let c = ~0;
    for (const b of bytes) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return ~c >>> 0;
  }

  // Entries are copied as they are, still compressed.
  function writeZip(entries) {
    const out = [], central = [];
    let at = 0;
    for (const e of entries) {
      const name = new TextEncoder().encode(e.name);
      const head = (sig, extra) => {
        const h = new DataView(new ArrayBuffer(extra ? 46 : 30));
        h.setUint32(0, sig, true);
        const o = extra ? 6 : 4;
        if (extra) h.setUint16(4, 20, true);
        h.setUint16(o, 20, true);
        h.setUint16(o + 2, 0x800, true); // names are UTF-8
        h.setUint16(o + 4, e.method, true);
        h.setUint16(o + 8, 0x21, true); // 1980-01-01, the earliest date ZIP allows
        h.setUint32(o + 10, e.crc, true);
        h.setUint32(o + 14, e.data.length, true);
        h.setUint32(o + 18, e.full, true);
        h.setUint16(o + 22, name.length, true);
        if (extra) h.setUint32(42, at, true);
        return new Uint8Array(h.buffer);
      };
      central.push(head(0x02014b50, true), name);
      const local = head(0x04034b50, false);
      out.push(local, name, e.data);
      at += local.length + name.length + e.data.length;
    }
    const size = central.reduce((n, c) => n + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, size, true);
    end.setUint32(16, at, true);
    return new Blob([...out, ...central, new Uint8Array(end.buffer)], { type: 'model/3mf' });
  }

  // ---- 3MF model ---------------------------------------------------------
  function attrs(tag) {
    const a = {};
    for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[m[1].replace(/^.*:/, '')] = m[2] ?? m[3];
    return a;
  }

  const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  const matrix = (s) => {
    const m = s ? s.trim().split(/\s+/).map(Number) : IDENTITY;
    if (m.length !== 12 || m.some(Number.isNaN)) throw new Error('unreadable position in the 3MF');
    return m;
  };
  // 3MF uses row vectors: point * a * b
  function multiply(a, b) {
    const r = [];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j] + (i === 3 ? b[9 + j] : 0));
      }
    }
    return r;
  }

  function parse(xml) {
    const objects = new Map();
    for (const m of xml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const mesh = m[2].match(/<mesh\b[^>]*>([\s\S]*)<\/mesh>/)?.[1];
      const parts = [...m[2].matchAll(/<component\b([^>]*?)\/?>/g)].map((c) => attrs(c[1]));
      objects.set(attrs(m[1]).id, { mesh, parts });
    }
    const items = [...(xml.match(/<build\b[\s\S]*?<\/build>/)?.[0] ?? '').matchAll(/<item\b([^>]*?)\/?>/g)].map((i) => attrs(i[1]));
    return { objects, items, unit: attrs(xml.match(/<model\b[^>]*>/)?.[0] ?? '').unit ?? 'millimeter' };
  }

  // The only mesh in the project with its position, or null if there are more.
  async function singleMesh(entries, rootXml) {
    const files = new Map();
    const load = async (path) => {
      if (!files.has(path)) files.set(path, parse(await readText(entries.find((e) => '/' + e.name === path))));
      return files.get(path);
    };
    const root = parse(rootXml);
    files.set('/3D/3dmodel.model', root);
    const items = root.items.filter((i) => i.printable !== '0');
    if (items.length !== 1 || root.items.length !== 1 || root.unit !== 'millimeter') return null;
    let path = items[0].path ?? '/3D/3dmodel.model';
    let id = items[0].objectid;
    let at = matrix(items[0].transform);
    for (let depth = 0; depth < 10; depth++) {
      const file = await load(path);
      const object = file.objects.get(id);
      if (!object || file.unit !== 'millimeter') return null;
      if (object.mesh !== undefined) {
        // Painted colours live on the triangles.
        return object.parts.length || /<triangle\b[^>]*\b(paint_color|slic3rpe:mmu_segmentation|p1|pid)=/.test(object.mesh) ? null : { mesh: object.mesh, at };
      }
      if (object.parts.length !== 1) return null;
      const part = object.parts[0];
      at = multiply(matrix(part.transform), at);
      path = part.path ?? path;
      id = part.objectid;
    }
    return null;
  }

  function toStl({ mesh, at: m }) {
    const pts = [];
    for (const t of mesh.matchAll(/<vertex\b([^>]*)>/g)) {
      const a = attrs(t[1]), x = +a.x, y = +a.y, z = +a.z;
      pts.push(x * m[0] + y * m[3] + z * m[6] + m[9], x * m[1] + y * m[4] + z * m[7] + m[10], x * m[2] + y * m[5] + z * m[8] + m[11]);
    }
    const tris = [];
    for (const t of mesh.matchAll(/<triangle\b([^>]*)>/g)) { const a = attrs(t[1]); tris.push(+a.v1, +a.v2, +a.v3); }
    if (!tris.length || pts.some(Number.isNaN) || tris.some((i) => !(i * 3 + 2 < pts.length))) throw new Error('unreadable mesh in the 3MF');
    const mirrored = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]) < 0;
    const count = tris.length / 3;
    const v = new DataView(new ArrayBuffer(84 + count * 50));
    v.setUint32(80, count, true);
    for (let i = 0, o = 84; i < count; i++, o += 50) {
      const [a, b, c] = [tris[i * 3], tris[i * 3 + (mirrored ? 2 : 1)], tris[i * 3 + (mirrored ? 1 : 2)]].map((n) => pts.slice(n * 3, n * 3 + 3));
      const u = b.map((n, k) => n - a[k]), w = c.map((n, k) => n - a[k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const len = Math.hypot(...n) || 1;
      [...n.map((k) => k / len), ...a, ...b, ...c].forEach((f, k) => v.setFloat32(o + k * 4, f, true));
    }
    return new Blob([v.buffer], { type: 'model/stl' });
  }

  function withoutSettings(entries, parts) {
    const kept = entries.filter((e) => !DROP.test(e.name) && e.name !== PARTS);
    if (parts) {
      const data = new TextEncoder().encode(parts.replace(/<metadata\s+key="([^"]*)"[^>]*\/>/g,
        (tag, key) => (KEEP.test(key) ? tag : '')));
      kept.push({ name: PARTS, method: 0, crc: crc32(data), full: data.length, data });
    }
    return writeZip(kept);
  }

  // buf: the .3mf as an ArrayBuffer. Returns { blob, ext, title, plates }.
  async function clean(buf) {
    const entries = readZip(buf);
    const rootXml = await readText(entries.find((e) => e.name === '3D/3dmodel.model'));
    if (!rootXml) throw new Error('there is no model in this 3MF');
    const title = plain(rootXml.match(/<metadata name="Title">([^<]*)</)?.[1] ?? '');
    const parts = await readText(entries.find((e) => e.name === PARTS));
    const special = /subtype="(?!normal_part")/.test(parts); // modifiers, support blockers
    const one = special ? null : await singleMesh(entries, rootXml);
    const plates = parts.split('<plate>').length - 1;
    return one ? { blob: toStl(one), ext: 'stl', title, plates } : { blob: withoutSettings(entries, parts), ext: '3mf', title, plates };
  }

  // Plain text from XML-escaped text (Bambu Studio escapes titles twice).
  function plain(s) {
    const names = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
    const once = (t) => t.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, n) => names[n]);
    return once(once(s)).trim();
  }

  return { clean, readZip, readText };
})();
if (typeof module === 'object') module.exports = Model;
