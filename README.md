# 🤖 MMT™ Multi Tool Bot v2.0 — Premium Edition

## ✨ Features

| # | Feature | Description |
|---|---------|-------------|
| 1 | 🌐 HTML Extractor | Extract full source code from any website |
| 2 | 🔓 Code Decryptor | Decrypt Base64, eval(), JS Obfuscator, P.A.C.K.E.R, JJencode, AAencode, unescape, etc. |
| 3 | 🔥 Firebase Detector | Detect Firebase config, API keys & services on any website |
| 4 | 📁 File Uploader | Upload files which get forwarded to a storage channel |
| 5 | 🐙 GitHub User Info | Full GitHub profile with stats, top repos, languages |
| 6 | 📦 GitHub Repo Download | Download any public GitHub repo as ZIP |
| 7 | 👤 Telegram User Lookup | Get details of any Telegram user by ID |
| 8 | 📊 Bot Statistics | Track total users and recent activity |
| 9 | 🔒 Force Join System | Auto-lock bot when user leaves channels |
| 10 | ℹ️ Info & Features | Detailed bot information and feature list |

## 🛠️ Setup

### Step 1: Prerequisites
- **Node.js** v18+ installed ([nodejs.org](https://nodejs.org))
- A **Telegram Bot Token** (get from [@BotFather](https://t.me/BotFather))
- A **VPS/Server** (e.g. Oracle Free, DigitalOcean, Railway, Render)

### Step 2: Extract & Install
```bash
unzip mmt-telegram-bot-v2.zip
cd mmt-telegram-bot-v2
npm install
```

### Step 3: Configure
Edit `config.js`:
1. Replace `YOUR_BOT_TOKEN_HERE` with your bot token
2. Add your 4 channel usernames/IDs
3. Add your file storage channel ID
4. Make the bot **Admin** in all channels

### Step 4: Run
```bash
# Start
npm start

# Or with auto-restart on changes
npm run dev
```

### Step 5: Keep Running (PM2)
```bash
npm install -g pm2
pm2 start bot.js --name mmt-bot
pm2 save
pm2 startup
```

## 🔧 Config Guide

| Field | Example | Description |
|-------|---------|-------------|
| BOT_TOKEN | `123456:ABC-xyz` | From @BotFather |
| CHANNELS[].id | `@mychannel` or `-1001234` | Channel username or numeric ID |
| CHANNELS[].name | `My Channel` | Display name in bot |
| CHANNELS[].link | `https://t.me/mychannel` | Join link |
| FILE_CHANNEL_ID | `-1001234567890` | Channel where files are forwarded |

## 🚀 Free Hosting Options

| Platform | Free Tier | Link |
|----------|-----------|------|
| Railway | 500 hrs/month | [railway.app](https://railway.app) |
| Render | Free tier | [render.com](https://render.com) |
| Oracle Cloud | Always free | [oracle.com/cloud/free](https://oracle.com/cloud/free) |
| Replit | Free plan | [replit.com](https://replit.com) |

## 📝 Notes

- Bot automatically checks channel membership on **every action**
- If a user leaves any channel, the bot locks immediately
- All files sent to the bot are forwarded to the storage channel
- User data is stored locally in `data/users.json`
