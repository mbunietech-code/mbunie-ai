#!/usr/bin/env bash
# Move the Ollama models into Mbunie AI and make the Ollama service use them.
#
#   sudo bash scripts/move-models.sh
#
# What it does:
#   1. stops the Ollama service
#   2. COPIES the models from /usr/share/ollama/.ollama/models to mbunie-ai/models
#      (the old copy is kept until you have checked everything works)
#   3. makes the service run as your user (pro) with OLLAMA_MODELS pointing at the new folder,
#      because the 'ollama' system user cannot read /home/pro
#   4. starts Ollama again and lists the models
#
# Undo: sudo rm /etc/systemd/system/ollama.service.d/mbunie-models.conf
#       sudo systemctl daemon-reload && sudo systemctl restart ollama
set -euo pipefail

OWNER=pro
SRC=/usr/share/ollama/.ollama/models
DEST="/home/pro/Documents/Mbunie Ai/mbunie-ai/models"
DROPIN=/etc/systemd/system/ollama.service.d/mbunie-models.conf

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this with sudo:  sudo bash $0"
  exit 1
fi
if [ ! -d "$SRC" ]; then
  echo "No models found at $SRC"
  exit 1
fi

echo "Stopping Ollama..."
systemctl stop ollama

echo "Copying $(du -sh "$SRC" | cut -f1) of models to $DEST ..."
mkdir -p "$DEST"
cp -a "$SRC/." "$DEST/"
chown -R "$OWNER:$OWNER" "$DEST"

echo "Pointing the Ollama service at the new folder..."
mkdir -p "$(dirname "$DROPIN")"
cat > "$DROPIN" <<EOF
[Service]
User=$OWNER
Group=$OWNER
Environment="OLLAMA_MODELS=$DEST"
EOF
systemctl daemon-reload
systemctl start ollama

echo "Waiting for Ollama..."
for _ in $(seq 1 20); do
  curl -sf http://127.0.0.1:11434/api/tags >/dev/null && break
  sleep 1
done

echo
# sudo's PATH often lacks /usr/local/bin, so call ollama by its full path.
OLLAMA_BIN="$(command -v ollama || echo /usr/local/bin/ollama)"
sudo -u "$OWNER" "$OLLAMA_BIN" list
echo
echo "Done. Models now live in: $DEST"
echo "If the list above shows all your models, free the old space with:"
echo "  sudo rm -rf $SRC"
