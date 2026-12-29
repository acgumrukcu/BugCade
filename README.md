# BugCade

**English** · [Türkçe](README.tr.md)

A web security scanner you play as an arcade game. Real scanners check your own site, every weakness they find becomes
a creature, and the most severe one becomes the boss. Each stage ends with a report on how to fix what you found.

![BugCade gameplay: hunters, hunting for weaknesses, a boss fight](docs/bugcade.gif)

**[Play the demo in your browser](https://acgumrukcu.github.io/BugCade/)**. It uses sample data and scans nothing.
The game itself is in Turkish.

> [!WARNING]
> **Only scan sites you own.** Scanning without permission can be illegal in many countries. BugCade refuses any domain
> whose ownership is not proven with a DNS record. Do not remove that check to use it on someone else's site.
> You are responsible for how you use it.

## The hunters

| Character | Stage | What it scans | Ability |
| --- | --- | --- | --- |
| Cipher Knight (Şifre Şövalyesi) | Encrypted Castle | SSL/TLS configuration | Wide swing |
| Shield Guard (Kalkan Muhafızı) | Kilim Walls | Security headers and cookies | Blocks shots from the front |
| Gate Hunter (Kapı Avcısı) | Forgotten Harbour | Ports open to the internet | Double jump, long spear |
| Courier (Ulak) | Cloud Post Office | E-mail and DNS records | Glides while jump is held |
| Treasure Hunter (Hazine Avcısı) | Lost Treasure Cave | Exposed files | Long-range, frequent scan |
| Antiquarian (Antikacı) | Stopped Clock Tower | Outdated software | Scan freezes creatures and destroys shots |
| Interpreter (Tercüman) | Tower of Babel | API security | Attack sends a sound wave |
| Alchemist (Simyacı) | Poison Laboratory | SQL injection and XSS | Hits both sides at once |

## How it works

```mermaid
flowchart TB
  subgraph browser["Browser"]
    ui["Screens<br/>React, zustand"] --> engine["Game rules<br/>engine.ts, no React or Three.js"]
    engine --> scene["3D voxel scenes<br/>Three.js, React Three Fiber"]
  end
  subgraph local["Your computer, 127.0.0.1 only"]
    api["Local API<br/>Node.js"] --> own{"Do you own<br/>this domain?"}
    own -- "yes" --> scan["8 scanners<br/>TLS, headers, ports, mail, files, versions, API, injection"]
    watch["Scheduled scans"] --> own
    scan --> watch
    watch --> store[(".bugcade/<br/>git-ignored")]
  end
  sample["Sample findings"] --> ui
  ui <-- "findings, NDJSON stream" --> api
  own -. "DNS TXT" .-> dns(["DNS"])
  scan -- "read-only checks" --> site(["Your site"])
  watch --> note["Desktop notification"]
```

- The scanners and the game share one data shape (`src/data/scan.ts`), and each stage is built from the findings it receives.
- The game rules do not depend on rendering. In the tests, a bot plays all eight stages to the end with different numbers of findings.
- The scanners are tested against deliberately misconfigured local servers.

## Scan your own site

Requires [Node.js](https://nodejs.org) 22.18 or later.

```sh
git clone https://github.com/acgumrukcu/BugCade.git
cd BugCade
npm install
npm start        # opens at http://localhost:4173
```

1. Pick a character and enter your domain.
2. The game shows a TXT record that is unique to your installation. Add it in your domain's DNS panel. It also covers subdomains.
3. When the scan finishes, the findings hide in the stage. The most severe one is the boss.

The scan engine listens only on your own computer and does not scan a domain without verified ownership.
The verification key, your domains and your scheduled scan results stay in `.bugcade/`, which is git-ignored. Do not share that folder.

### What it checks

- **TLS:** certificate expiry, name, chain and strength; SSL 3.0, TLS 1.0, 1.1 and 1.3; 3DES, RC4 and null ciphers; forward secrecy; redirect to HTTPS.
- **Headers:** home page only. HSTS, CSP, framing and content type protection, referrer leaks, cookie flags, version disclosure, CORS, mixed content.
- **Ports:** FTP, SSH, Telnet, SMB, SQL databases, remote desktop, Redis, Elasticsearch, Memcached, MongoDB, Docker and commonly forgotten web ports.
- **E-mail and DNS:** SPF, DMARC, DKIM, MTA-STS, CAA and DNSSEC, through DNS queries only.
- **Files:** `.env`, Git repositories, database and archive backups, configuration backups, password files, phpinfo, server status pages, directory listings, developer leftovers.
- **Versions:** JavaScript libraries on the page, PHP, OpenSSL, Windows Server, WordPress, Drupal and Joomla. Versions are matched to CVE numbers through NVD, OSV and the CISA list of vulnerabilities used in real attacks.
- **API:** public OpenAPI documents, GraphQL introspection, endpoints that skip the login their own document requires, personal data in responses, WordPress user list, CORS, error details, TRACE, developer tools.
- **SQL injection and XSS:** reflected XSS, SQL injection by error message and by behaviour, template and header injection, open redirect, error details, password forms.

Every finding carries its OWASP Top 10 2025 category. The report also shows which categories were checked, which hunters
have not looked yet, and which ones cannot be seen from outside.

No stage guesses passwords or changes data. When Redis, Elasticsearch, Memcached or Docker ports are open, a single probe
checks whether they ask for authentication. The file scan requests 32 known addresses, reads only the first few kilobytes
to recognise the file type, and never stores the content. The version check sends npm, NVD and OSV only software names,
versions and advisory numbers, never your site's address.

The injection scan looks for GET parameters in links, forms, scripts, the sitemap and common search addresses. You can also type
an address yourself. It sends harmless test inputs to at most 10 GET parameters, one request at a time. It never submits POST forms,
skips addresses that look like actions (delete, pay, log out), extracts nothing from the database and stops when the site asks
it to slow down. A firewall may report it as an attack. It is left out of scheduled scans unless you turn it on.
The API scan sends read-only requests, and one schema query to GraphQL. It reports field names, never their values.

### Limits

- Behind a CDN you see the CDN's settings and ports, not your own server's.
- On shared hosting the ports belong to the hosting company. Check its rules before a port scan.
- Your provider, antivirus or company network can change the results.
- DKIM records cannot be listed, so only common names are tried. Only commonly forgotten file names are tried.
- A version number points to a CVE, it does not prove that your site is exploitable. Linux distributions often fix holes without changing the number.
- The API and injection scans do not log in, so anything behind a login is not checked.
- Checks that gave no result, or found nothing to test, are never shown as clean. The report says why.
- A clean result does not mean the site has no other kind of weakness.

## Scheduled scans

The **Nöbet kulesi** (watchtower) scans your sites every 6 hours, daily or weekly while `npm start` is running.
The first scan is the baseline. When a new weakness appears you get a desktop notification and the castle comes under a raid
that contains only the new findings. Ownership is checked again before every scan. Notifications work on macOS and Linux;
on Windows the news appears in the game and the terminal.

## Controls

| Key | Action |
| --- | --- |
| ← → or A D | Walk |
| Space, ↑ or W | Jump |
| K or C | Scan: reveals hidden weaknesses nearby |
| J or X | Attack |
| ↓ or S | Drop through a platform |
| Esc or P | Pause |
| M | Mute |

Touch screens show on-screen buttons. Gamepad support exists but has not been tried with a real gamepad.

## Development

```sh
npm run dev      # reloads on change, scan engine included
npm test         # scanner and game tests, needs openssl
npm run build    # single-file build in dist/index.html
npm run demo     # updates the GitHub Pages demo in docs/index.html
```

`server/` holds the scanners and the local API, `src/game/` the game rules and stage maps, `src/scene/` the 3D scenes and
voxel models, and `src/ui/` the screens. Code comments are in Turkish.

## Built with AI

The idea, direction and decisions are mine. The code, the tests and this document were written by Claude (Anthropic).

## License

The code is under the [MIT](LICENSE) license. Dependencies keep their own licenses: GSAP uses its
[standard no-charge license](https://gsap.com/standard-license) and the Jersey 10 font uses SIL OFL 1.1.
