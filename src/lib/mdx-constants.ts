// src/content/docs/guides/linux/index.mdx
export const grubConfig = `
GRUB_TIMEOUT_STYLE=hidden
GRUB_TIMEOUT=0
GRUB_CMDLINE_LINUX_DEFAULT="quiet splash"
`;

// src/content/docs/guides/linux/ssh.mdx
export const linuxSshdConfig = `
# Disable password auth
PasswordAuthentication no

# Allow using SSH public/private keys
PubkeyAuthentication yes

# Prevent root login entirely
PermitRootLogin no

# Custom SSH port (optional)
Port 2222

# Only allow specific users (optional)
AllowUsers {{USERNAME_VAR}} $USERNAME2 $USERNAME3
`;

export const linuxSshConfig = `
# Default settings for all hosts
Host *
    ServerAliveInterval 60
    ServerAliveCountMax 5

# Example host
Host {{HOSTNAME_VAR}}
    HostName {{SERVER_IP_ADDRESS_VAR}}
    User {{USERNAME_VAR}}
    Port 22
    IdentityFile ~/.ssh/id_{{HOSTNAME_VAR}}
`;

// src/content/docs/guides/android/index.mdx
export const androidBashrc = `
export PATH="$PATH:/home/droid/.local/bin

if [ -x "$(command -v zsh)" ]; then
  export SHELL=$(command -v zsh)
  exec $(command -v zsh) -l
fi
`;

// src/content/docs/guides/docker/index.mdx
export const debianAptSourceDocker = `
echo \\
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian \\
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \\
    sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
`;

export const ubuntuAptSourceDocker = `
echo \\
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \\
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \\
    sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
`;

export const daemonJsonDocker = `
{
  "data-root": "{{EXTERNAL_HDD_PATH_VAR}}/docker-data"
}
`;

export const verifyDockerData = `
# Docker Root Dir: {{EXTERNAL_HDD_PATH_VAR}}/docker-data
docker info | grep "Docker Root Dir"
`;

// src/content/docs/guides/docker/apps/ntfy.mdx
export const exampleNtfyHttp = `
curl -X POST "http://localhost:8383/test_topic" \\
  -H "Authorization: Bearer <tk_your_token>" \\
  -H "Title: Test Title" \\
  -H "Tags: rocket,star" \\
  -H "Priority: default" \\
  -d "Message using a token"
`;

export const exampleNtfyCli = `
ntfy publish \
  --host="http://localhost:8383" \\
  --token="<tk_your_token>" \\
  --title="Test Title" \\
  --tags="rocket,star" \\
  --priority="default" \\
  test_topic "Message using a token"
`;

// src/content/docs/guides/docker/apps/opencloud.mdx
export const initOpenCloud = `
docker run --rm -it \\
    -v ./config:/etc/opencloud \\
    -v ./data:/var/lib/opencloud \\
    -e IDM_ADMIN_PASSWORD=admin \\
    opencloudeu/opencloud-rolling:latest init
`;

// src/content/docs/guides/docker/apps/traefik.mdx
export const setupUrl = `https://auth.${"{{BASE_SUB_DOMAIN_VAR}}"}/setup`;

// src/content/docs/guides/linux/storage/external-hdd-setup.mdx
export const identifyDrive = `
# Identify the target drive, i.e., /dev/sde
lsblk
`;

// src/content/docs/guides/linux/miscellaneous/laptop-optimization.mdx
export const logindConf = `
HandleSuspendKey=ignore
HandleLidSwitch=ignore
HandleLidSwitchExternalPower=ignore
HandleLidSwitchDocked=ignore
`;

export const noSleepConfig = `
[Sleep]
AllowSuspend=no
AllowHibernation=no
AllowSuspendThenHibernate=no
AllowHybridSleep=no
`;

// src/content/docs/guides/linux/miscellaneous/configure-network.mdx
export const systemdResolvedConfig = `
[Resolve]
DNS=1.1.1.1 8.8.8.8
FallbackDNS=1.0.0.1 8.8.4.4
Domains=~.
DNSStubListener=no
`;

export const netplanConfig = `
network:
  version: 2
  renderer: networkd
  ethernets:
    enp3s0:
      dhcp4: true
      # Remove if causing issues when rebooting
      optional: true
      dhcp4-overrides:
        route-metric: 100
        use-dns: false
      nameservers:
        addresses: [1.1.1.1, 8.8.8.8]
  # Optional
  wifis:
    wlan0:
      dhcp4: true
      optional: true
      dhcp4-overrides:
        route-metric: 600
        use-dns: false
      nameservers:
        addresses: [1.1.1.1, 8.8.8.8]
      access-points:
        "Your_SSID_Name":
          password: "Your_Password"
`;

export const wifiPowerSaveOnConf = `
[connection]
wifi.powersave = 2
`;

// src/content/docs/guides/linux/miscellaneous/wake-on-lan.mdx
export const wolService = `
[Unit]
Description=Enable Wake On Lan

[Service]
Type=oneshot
ExecStart=/usr/sbin/ethtool -s $INTERFACE_NAME wol g

[Install]
WantedBy=basic.target
`;

// src/content/docs/guides/macos/programs/opencode.mdx
export const opencodeJson = `
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "omniroute": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "omniroute",
      "options": {
        "baseURL": "http://localhost:20128/v1",
        "apiKey": "YOUR_OMNIROUTE_API_KEY"
      },
      "models": {
        "auto": {
          "name": "Auto / Best Available"
        }
      }
    }
  }
}
`;

// src/content/docs/guides/macos/nix-darwin.mdx
export const nixInstaller = `
curl --proto '=https' --tlsv1.2 -sSf -L https://install.determinate.systems/nix | sh -s -- install
`;

export const shellConfigBackups = `
sudo mv /etc/zshrc.backup-before-nix /etc/zshrc
sudo mv /etc/bashrc.backup-before-nix /etc/bashrc
sudo mv /etc/bash.bashrc.backup-before-nix /etc/bash.bashrc
`;

export const nixDaemonServices = `
sudo launchctl unload /Library/LaunchDaemons/org.nixos.nix-daemon.plist
sudo rm /Library/LaunchDaemons/org.nixos.nix-daemon.plist
sudo launchctl unload /Library/LaunchDaemons/org.nixos.darwin-store.plist
sudo rm /Library/LaunchDaemons/org.nixos.darwin-store.plist
`;

export const removeNixGroupUsers = `
sudo dscl . -delete /Groups/nixbld

for u in $(sudo dscl . -list /Users | grep _nixbld); do
    sudo dscl . -delete /Users/$u
done
`;

// src/content/docs/guides/linux/storage/smb.mdx
export const smbConf = `
[shared]
   path = {{SMB_SHARE_PATH_VAR}}
   read only = no
   browsable = yes
   guest ok = no
`;

// src/content/docs/guides/linux/programs/qt-configuration-tool.mdx
export const oneDarkProConf = `
[ColorScheme]
active_colors=#abb2bf, #282c34, #3a3f4b, #21252b, #4b5363, #3c4049, #abb2bf, #ffffff, #abb2bf, #282c34, #282c34, #181a1f, #3e4451, #abb2bf, #61afef, #c678dd, #21252b, #abb2bf, #282c34, #abb2bf, #14161a
disabled_colors=#5c6370, #21252b, #282c34, #1c1f24, #3c4049, #282c34, #5c6370, #ffffff, #5c6370, #21252b, #21252b, #121417, #21252b, #5c6370, #3e4451, #c678dd, #1c1f24, #5c6370, #21252b, #5c6370, #101214
inactive_colors=#abb2bf, #282c34, #3a3f4b, #21252b, #4b5363, #3c4049, #abb2bf, #ffffff, #abb2bf, #282c34, #282c34, #181a1f, #3e4451, #abb2bf, #61afef, #c678dd, #21252b, #abb2bf, #282c34, #abb2bf, #14161a

[Style]
style=Fusion
palette=OneDarkPro
`;

export const macOSDarkConf = `
[ColorScheme]
active_colors=#ffffff, #1e1e1e, #323232, #262626, #454545, #3a3a3a, #ffffff, #ffffff, #ffffff, #1e1e1e, #1e1e1e, #000000, #4a4a4a, #ffffff, #4a4a4a, #af52de, #262626, #ffffff, #1e1e1e, #ffffff, #181818
disabled_colors=#757575, #1c1c1c, #262626, #1c1c1c, #3a3a3a, #1c1c1c, #757575, #ffffff, #757575, #1c1c1c, #1c1c1c, #000000, #323232, #757575, #323232, #af52de, #1c1c1c, #757575, #1c1c1c, #757575, #121212
inactive_colors=#ffffff, #1e1e1e, #323232, #262626, #454545, #3a3a3a, #ffffff, #ffffff, #ffffff, #1e1e1e, #1e1e1e, #000000, #4a4a4a, #ffffff, #4a4a4a, #af52de, #262626, #ffffff, #1e1e1e, #ffffff, #181818

[Style]
style=Fusion
palette=MacOSDark
`;

// src/content/docs/guides/linux/security.mdx
export const unattendedUpgradesConfig = `
# Update below:
APT::Periodic::Enable "1";
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Download-Upgradeable-Packages "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "1";
APT::Periodic::Verbose "2";
`;

export const sudoersConfig = `
# Comment out line below to require password for sudo (recommended)
{USERNAME_VAR} ALL=(ALL) NOPASSWD: ALL
`;

export const fail2banConfig = `
[DEFAULT]
bantime.increment = true
bantime.factor = 1
bantime.maxtime = 5w

[sshd]
enabled = true
port = ssh
filter = sshd
backend = systemd
maxretry = 3
findtime = 600
bantime = 3600
ignoreip = 127.0.0.1/8 ::1 {{SUBNET_VAR}}
`;

export const ufwSysctl = `
net/ipv4/ip_forward=1
net/ipv6/conf/default/forwarding=1
`;

// src/content/docs/guides/docker/archived/nginx-proxy-manager.mdx
export const serverIp = `{{SERVER_IP_ADDRESS_VAR}}`;
export const virtualIp = `{{VIRTUAL_IP_ADDRESS_VAR}}`;
export const npmServerLink = `http://${serverIp}:81`;
export const adguardSetupLink = `http://${serverIp}:3000`;
export const adguardAdminLink = `http://${serverIp}:8080`;

// src/content/docs/guides/linux/programs/tailscale.mdx
export const tailscaleGro = `
sudo tee /usr/local/sbin/tailscale-gro.sh > /dev/null <<'EOF'
#!/bin/sh
set -eu

NETDEV=$(ip -o route get 1.1.1.1 | awk '{
    for (i = 1; i <= NF; i++) {
        if ($i == "dev") {
            print $(i + 1)
            exit
        }
    }
}')

if [ -n "$NETDEV" ]; then
    /usr/sbin/ethtool -K "$NETDEV" rx-udp-gro-forwarding on rx-gro-list off
fi
EOF

sudo chmod 755 /usr/local/sbin/tailscale-gro.sh
`;

export const tailscaleGroService = `
sudo tee /etc/systemd/system/tailscale-gro.service > /dev/null <<'EOF'
[Unit]
Description=Configure Tailscale network performance settings
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/tailscale-gro.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable tailscale-gro.service
sudo systemctl start tailscale-gro.service
`;

export const tailscaleGroVerify = `
sudo systemctl status tailscale-gro.service
ip -o route get 1.1.1.1

NETDEV=$(ip -o route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++) if($i=="dev"){print $(i+1); exit}}')
sudo ethtool -k "$NETDEV" | grep -E 'rx-udp-gro-forwarding|rx-gro-list'
`;

export const enableIpForwarding = `
sudo tee /etc/sysctl.d/99-tailscale.conf > /dev/null <<'EOF'
net.ipv4.ip_forward = 1
net.ipv6.conf.all.forwarding = 1
EOF

sudo sysctl --system
`;

export const verifyIpForwarding = `
sudo sysctl net.ipv4.ip_forward
sudo sysctl net.ipv6.conf.all.forwarding
`;

// src/content/docs/guides/linux/programs/freefilesync.mdx
export const ffsExclude = `
*/.Trash-*/
*/.recycle/
*/.Trash/
*/.Trashes/
*/._*
*/.DS_Store
*/.Spotlight-V100/
*/.fseventsd/
*/.TemporaryItems/
*/.DocumentRevisions-V100/
*/.VolumeIcon.icns
*/.AppleDouble/
*/.LSOverride
*/.localized
*/$RECYCLE.BIN/
*/System Volume Information/
*/RECYCLER/
*/RECYCLED/
*/desktop.ini
*/Thumbs.db
*/ehthumbs.db
*/ehthumbs_vista.db
*/$RECYCLE.BIN/
*/lost+found/
*/.directory
*/.thumbnails/
*/.Trash-*/
`;

// src/content/docs/guides/linux/miscellaneous/macos-style-keybindings.mdx
export const mainKeydConfig = `
[ids]
*

[main]
# Map both Command keys to the macOS-style Command layer
leftmeta = layer(cmd)
rightmeta = layer(cmd)

# Caps Lock acts as Command
capslock = layer(meta)

# Command behaves like Control by default
# This provides the standard copy, paste, save, undo, etc. shortcuts
[cmd:C]

[cmd+shift]
# macOS screenshots
3 = macro(S-print)
4 = print
5 = print

# Select to the beginning or end of the line
left = S-home
right = S-end

[alt]
# Move cursor by word
left = C-left
right = C-right

# Left typographic
] = ‘
[ = “
- = –

[alt+shift]
# Select by word
left = C-S-left
right = C-S-right

# Right typographic
] = ’
[ = ”
- = —
`;

export const appKeydConfig = `
# GNOME Terminal
[org-gnome-terminal]

# Clipboard operations
cmd.c = C-S-c
cmd.v = C-S-v

# Terminal tabs
cmd.t = C-S-t
cmd.w = C-S-w

# Tab navigation
cmd.leftbrace = C-S-tab
cmd.rightbrace = C-tab

# GNOME Files
[org-gnome-nautilus]

# Move selected files to trash
meta.backspace = delete

# Rename file
meta.enter = f2

# Visual Studio Code
[com-microsoft-vscode]

# Move selected files to trash
meta.backspace = delete

# Rename file
meta.enter = f2
`;

// src/content/docs/guides/macos/index.mdx
export const macosTerminalProfile = `
import AppKit
import Foundation

let name = "One Dark Pro Darker"
let output = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("One Dark Pro Darker.terminal")

func color(_ hex: String) -> NSColor {
    let value = UInt32(hex, radix: 16)!
    return NSColor(
        srgbRed: CGFloat((value >> 16) & 0xff) / 255,
        green: CGFloat((value >> 8) & 0xff) / 255,
        blue: CGFloat(value & 0xff) / 255,
        alpha: 1
    )
}

func archivedColor(_ hex: String) -> Data {
    let data = try! NSKeyedArchiver.archivedData(
        withRootObject: color(hex),
        requiringSecureCoding: false
    )
    return data
}

let colors: [String: String] = [
    "BackgroundColor": "23272e",
    "TextColor": "abb2bf",
    "TextBoldColor": "abb2bf",
    "CursorColor": "abb2bf",
    "SelectionColor": "3e4451",
    "ANSIBlackColor": "3f4451",
    "ANSIRedColor": "e05561",
    "ANSIGreenColor": "8cc265",
    "ANSIYellowColor": "d18f52",
    "ANSIBlueColor": "4aa5f0",
    "ANSIMagentaColor": "c162de",
    "ANSICyanColor": "42b3c2",
    "ANSIWhiteColor": "d7dae0",

    "ANSIBrightBlackColor": "4f5666",
    "ANSIBrightRedColor": "ff616e",
    "ANSIBrightGreenColor": "a5e075",
    "ANSIBrightYellowColor": "f0a45d",
    "ANSIBrightBlueColor": "4dc4ff",
    "ANSIBrightMagentaColor": "de73ff",
    "ANSIBrightCyanColor": "4cd1e0",
    "ANSIBrightWhiteColor": "e6e6e6"
]

var profile: [String: Any] = [
    "name": name,
    "type": "Window Settings",
    "ProfileCurrentVersion": 2,
    "Guid": UUID().uuidString,
    "UseBrightBold": true,
    "Font": try! NSKeyedArchiver.archivedData(
        withRootObject: NSFont.monospacedSystemFont(
            ofSize: 13,
            weight: .regular
        ),
        requiringSecureCoding: false
    )
]

for (key, hex) in colors {
    profile[key] = archivedColor(hex)
}

let data = try PropertyListSerialization.data(
    fromPropertyList: profile,
    format: .xml,
    options: 0
)

try data.write(to: output)

print("Created: \(output.path)")
`;

// src/content/docs/guides/linux/storage/rsync.mdx
export const rsyncPasswordlessSudo = `
RSYNC_BIN="$(command -v rsync)"

sudo tee /etc/sudoers.d/rsync-backup >/dev/null <<EOF
{{USERNAME_VAR}} ALL=(root) NOPASSWD: \${RSYNC_BIN}
EOF

sudo chmod 0440 /etc/sudoers.d/rsync-backup
sudo visudo -cf /etc/sudoers.d/rsync-backup
`;
