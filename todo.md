# Todos

## Settings

- [ ] Make save button floating or sticky bottom.
- [ ] Content panel replace global vars, add helper function to expandHome on all path vars. to
      avoid having `~/` or `~` be used as a prefix of a path. Sub out for `$HOME`.
- [ ] Add tabs for package manager in guides. e.g. apt, dnf, homebrew, macports, pacman

---

## Snippets

- [ ] Add localStorage for urlParams to save across visits.

---

## Docs

### Linux

- [ ] Update security page with more content:
  - [ ] AppArmor / SELinux: Could add a section recommending enabling AppArmor profiles.
  - [ ] Automatic log rotation: logrotate for SSH, Fail2Ban logs.
  - [ ] Regular audit tools: Recommend lynis or chkrootkit for periodic audits.
  - [ ] Strong password policy: Could include libpam-pwquality or PAM rules for local accounts.
  - [ ] Kernel / sysctl hardening: Add /etc/sysctl.d/ tweaks (disable IP forwarding, limit ICMP,
        protect against SYN floods, etc.).

### Windows

- [ ] Add Windows Utility setup
- [ ] Add other configs.

---

### Docker

#### Update

- [ ] Pangolin

#### Add

- [ ] archivebox
- [ ] excalidraw
- [ ] filecloud
- [ ] kasm
- [ ] postal
- [ ] rustdesk
