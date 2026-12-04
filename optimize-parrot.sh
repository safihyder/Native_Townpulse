#!/bin/bash
# ============================================================
# Parrot OS Optimization Script for TownPulse Development
# Phases 1, 2, 5, 7 — requires sudo
# ============================================================
set -e

echo "🔧 Phase 1: Kernel Memory Tuning..."
sudo tee /etc/sysctl.d/99-dev-optimize.conf > /dev/null << 'SYSCTL'
# TownPulse Dev Optimization — Parrot OS 5.7GB RAM
vm.swappiness = 80
vm.dirty_ratio = 5
vm.dirty_background_ratio = 3
vm.vfs_cache_pressure = 200
fs.inotify.max_user_watches = 131072
fs.inotify.max_user_instances = 512
SYSCTL
sudo sysctl -p /etc/sysctl.d/99-dev-optimize.conf
echo "✅ Phase 1 complete"

echo ""
echo "🛡️ Phase 2: Installing earlyoom..."
sudo apt-get update -qq
sudo apt-get install -y earlyoom
# Configure earlyoom: kill at 5% free RAM, 5% free swap
sudo mkdir -p /etc/default
sudo tee /etc/default/earlyoom > /dev/null << 'EARLYOOM'
EARLYOOM_ARGS="-r 3600 -m 5 -s 5 --avoid '(^|/)(init|Xorg|sshd|systemd)$' --prefer '(^|/)(java|gradle|node|metro)$'"
EARLYOOM
sudo systemctl enable earlyoom
sudo systemctl restart earlyoom
echo "✅ Phase 2 complete — earlyoom active"

echo ""
echo "💾 Phase 5: Setting up zram compressed swap..."
# Load zram module
sudo modprobe zram num_devices=1 2>/dev/null || true
# Set up 2GB zram device (compresses to effectively 3-4GB)
if [ -e /sys/block/zram0 ]; then
    # Reset if already configured
    sudo swapoff /dev/zram0 2>/dev/null || true
    echo 1 | sudo tee /sys/block/zram0/reset > /dev/null 2>/dev/null || true
    echo lz4 | sudo tee /sys/block/zram0/comp_algorithm > /dev/null 2>/dev/null || echo "lz4 not available, using default"
    echo 2G | sudo tee /sys/block/zram0/disksize > /dev/null
    sudo mkswap /dev/zram0
    # Higher priority than file swap (-1) so zram is used first
    sudo swapon -p 10 /dev/zram0
    echo "✅ Phase 5 complete — 2GB zram active (priority 10, used before file swap)"
else
    echo "⚠️ zram module not available — skipping (file swap still active)"
fi

# Make zram persistent across reboots
sudo tee /etc/modules-load.d/zram.conf > /dev/null << 'ZMOD'
zram
ZMOD
sudo tee /etc/udev/rules.d/99-zram.rules > /dev/null << 'ZRULE'
KERNEL=="zram0", ATTR{disksize}="2G", ATTR{comp_algorithm}="lz4", RUN="/sbin/mkswap /dev/zram0", RUN="/sbin/swapon -p 10 /dev/zram0"
ZRULE

echo ""
echo "🧹 Phase 7: Checking services to disable..."
# Only disable if they exist and are active
for svc in cups cups-browsed bluetooth avahi-daemon ModemManager; do
    if systemctl is-active --quiet "$svc" 2>/dev/null; then
        sudo systemctl stop "$svc"
        sudo systemctl disable "$svc"
        echo "  Disabled: $svc"
    else
        echo "  Already inactive: $svc"
    fi
done
echo "✅ Phase 7 complete"

echo ""
echo "=========================================="
echo "🎉 All optimizations applied!"
echo "=========================================="
echo ""
free -h
echo ""
swapon --show
echo ""
echo "earlyoom status:"
systemctl is-active earlyoom
echo ""
echo "Now run your build:"
echo "  cd ~/Desktop/b/backend/app/tpapp"
echo "  npm run android"

