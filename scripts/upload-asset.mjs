// Unggah lampiran Release (nama UTF-8, melewati lapisan encoding PowerShell)
// Pemakaian: node scripts/upload-asset.mjs <releaseTag> <filePath> [assetName]
// token diambil dari gh auth token, atau variabel lingkungan GITHUB_TOKEN
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'

const [tag, file, nameArg] = process.argv.slice(2)
if (!tag || !file) { console.error('Pemakaian: node scripts/upload-asset.mjs <tag> <file> [assetName]'); process.exit(2) }

const repo = process.env.GH_REPO || 'Minglink/Antigravity-jailbreak'
const token = process.env.GITHUB_TOKEN || execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim()
const name = nameArg || basename(file)
const api = (p) => `https://api.github.com/repos/${repo}${p}`
const H = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'agarmor-upload' }

// Ambil id release
const rel = await (await fetch(api(`/releases/tags/${tag}`), { headers: H })).json()
if (!rel.id) { console.error('Release tidak ditemukan: ' + tag); process.exit(1) }

// Hapus dulu yang namanya sama (GitHub tidak menerima nama duplikat)
for (const a of rel.assets || []) {
  if (a.name === name) {
    await fetch(api(`/releases/assets/${a.id}`), { method: 'DELETE', headers: H })
    console.log('Hapus lampiran lama bernama sama: ' + a.name)
  }
}

// Unggah: name pakai encodeURIComponent — ini satu-satunya cara encoding UTF-8 yang benar
const url = `https://uploads.github.com/repos/${repo}/releases/${rel.id}/assets?name=${encodeURIComponent(name)}`
console.log('Nama diminta: ' + name)
console.log('Setelah encoding: ' + encodeURIComponent(name))
const body = readFileSync(file)
const res = await fetch(url, { method: 'POST', headers: { ...H, 'Content-Type': 'application/zip' }, body })
const out = await res.json()
if (!res.ok) { console.error('Unggah gagal ' + res.status + ': ' + JSON.stringify(out)); process.exit(1) }
console.log('Disimpan di GitHub sebagai: ' + out.name)
console.log('Ukuran: ' + Math.round(out.size / 1024) + 'KB')
console.log('Tautan langsung: ' + out.browser_download_url)
