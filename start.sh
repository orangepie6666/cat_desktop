#!/bin/bash
cd "$(dirname "$0")"

echo "🐱 猫猫桌面宠物 v2"
echo "=================="

if ! command -v node &> /dev/null; then
  echo "未检测到 Node.js，正在安装..."
  if ! command -v brew &> /dev/null; then
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    eval "$(/opt/homebrew/bin/brew shellenv)" 2>/dev/null || true
  fi
  brew install node
fi

echo "✅ Node.js $(node -v)"

if [ ! -d "node_modules" ]; then
  echo "📦 安装依赖（首次约需 1-2 分钟）..."
  npm install
fi

echo ""
echo "🚀 启动中..."
echo "  · 鼠标移到猫猫上 → 显示交互按钮"
echo "  · 右键猫猫 → 打开控制面板"
echo ""

npm start
