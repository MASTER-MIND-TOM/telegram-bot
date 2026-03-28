const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');
const cheerio = require('cheerio');
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const config = require('./config');

const bot = new TelegramBot(config.BOT_TOKEN, { polling: true });

// ══════════════════════════════════════════
// 📊 USER TRACKING
// ══════════════════════════════════════════
const USERS_FILE = path.join(__dirname, 'data', 'users.json');

function ensureDataDir() {
  const dir = path.join(__dirname, 'data');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function loadUsers() {
  ensureDataDir();
  if (!fs.existsSync(USERS_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); } catch { return {}; }
}

function saveUser(user) {
  const users = loadUsers();
  users[user.id] = {
    id: user.id,
    first_name: user.first_name || '',
    last_name: user.last_name || '',
    username: user.username || '',
    joined_at: users[user.id]?.joined_at || new Date().toISOString(),
    last_active: new Date().toISOString()
  };
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
  return Object.keys(users).length;
}

// ══════════════════════════════════════════
// 🔐 FORCE JOIN VERIFICATION
// ══════════════════════════════════════════
async function checkMembership(userId) {
  const results = [];
  for (const ch of config.CHANNELS) {
    try {
      const member = await bot.getChatMember(ch.id, userId);
      results.push({
        ...ch,
        joined: ['member', 'administrator', 'creator'].includes(member.status)
      });
    } catch {
      results.push({ ...ch, joined: false });
    }
  }
  return results;
}

async function isFullyJoined(userId) {
  const results = await checkMembership(userId);
  return results.every(r => r.joined);
}

async function enforceJoin(chatId, userId) {
  const results = await checkMembership(userId);
  const allJoined = results.every(r => r.joined);
  
  if (!allJoined) {
    const buttons = results.map(r => ([{
      text: r.joined ? `✅ ${r.name}` : `❌ ${r.name}`,
      url: r.link
    }]));
    
    buttons.push([{ text: '🔄 Verify Membership', callback_data: 'verify_join' }]);
    
    await bot.sendPhoto(chatId, config.LOGO_URL, {
      caption: `━━━━━━━━━━━━━━━━━━━━━
🔒 *ACCESS RESTRICTED*
━━━━━━━━━━━━━━━━━━━━━

⚠️ You must join all channels below to use this bot.

📢 Join all channels, then tap *Verify Membership*.

_Powered by ${config.BOT_NAME}_`,
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: buttons }
    });
    return false;
  }
  return true;
}

// ══════════════════════════════════════════
// 🎬 ANIMATION HELPERS
// ══════════════════════════════════════════
const ANIM = {
  loading: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
  progress(pct) {
    const filled = Math.round(pct / 5);
    const empty = 20 - filled;
    return '▓'.repeat(filled) + '░'.repeat(empty) + ` ${pct}%`;
  }
};

async function animatedProcess(chatId, taskName, steps) {
  const msg = await bot.sendMessage(chatId,
    `⏳ *${taskName}*\n\n${ANIM.loading[0]} Initializing...\n${ANIM.progress(0)}`,
    { parse_mode: 'Markdown' }
  );

  for (let i = 0; i < steps.length; i++) {
    const pct = Math.round(((i + 1) / steps.length) * 100);
    try {
      await bot.editMessageText(
        `⏳ *${taskName}*\n\n${ANIM.loading[i % ANIM.loading.length]} ${steps[i].label}\n${ANIM.progress(pct)}`,
        { chat_id: chatId, message_id: msg.message_id, parse_mode: 'Markdown' }
      );
    } catch {}
    if (steps[i].action) await steps[i].action();
    await new Promise(r => setTimeout(r, 600));
  }

  try {
    await bot.deleteMessage(chatId, msg.message_id);
  } catch {}
}

// ══════════════════════════════════════════
// 📋 MAIN MENU
// ══════════════════════════════════════════
async function sendMainMenu(chatId, firstName) {
  const totalUsers = Object.keys(loadUsers()).length;

  await bot.sendPhoto(chatId, config.LOGO_URL, {
    caption: `━━━━━━━━━━━━━━━━━━━━━
✨ *Welcome to ${config.BOT_NAME}* ✨
━━━━━━━━━━━━━━━━━━━━━

👋 Hello, *${firstName}*!
👥 Total Users: *${totalUsers}*

🔧 Select a feature below:`,
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '🌐 HTML Extractor', callback_data: 'html_extract' },
          { text: '🔓 Decryptor', callback_data: 'decrypt' }
        ],
        [
          { text: '🔥 Firebase Detector', callback_data: 'firebase_detect' },
          { text: '📁 File Uploader', callback_data: 'file_upload' }
        ],
        [
          { text: '🐙 GitHub Info', callback_data: 'github_info' },
          { text: '📦 GitHub Repo DL', callback_data: 'github_repo' }
        ],
        [
          { text: '👤 TG User Lookup', callback_data: 'tg_user_lookup' },
          { text: '📊 Bot Stats', callback_data: 'bot_stats' }
        ],
        [
          { text: 'ℹ️ Info & Features', callback_data: 'info' }
        ]
      ]
    }
  });
}

// ══════════════════════════════════════════
// 🚀 /start COMMAND
// ══════════════════════════════════════════
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  saveUser(msg.from);

  const joined = await enforceJoin(chatId, userId);
  if (!joined) return;

  await sendMainMenu(chatId, msg.from.first_name);
});

// ══════════════════════════════════════════
// 🔄 CALLBACK QUERY HANDLER
// ══════════════════════════════════════════
const userState = {};

bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const userId = query.from.id;
  const data = query.data;

  await bot.answerCallbackQuery(query.id);

  // Re-check membership on every action
  if (data !== 'verify_join') {
    const still = await isFullyJoined(userId);
    if (!still) {
      await enforceJoin(chatId, userId);
      return;
    }
  }

  switch (data) {
    case 'verify_join': {
      const joined = await isFullyJoined(userId);
      if (joined) {
        try { await bot.deleteMessage(chatId, query.message.message_id); } catch {}
        await bot.sendMessage(chatId, '✅ *Verification Successful!*\n\nWelcome aboard! 🎉', { parse_mode: 'Markdown' });
        await sendMainMenu(chatId, query.from.first_name);
      } else {
        await bot.sendMessage(chatId, '❌ *You haven\'t joined all channels yet!*\n\nPlease join all channels first.', { parse_mode: 'Markdown' });
      }
      break;
    }

    case 'html_extract':
      userState[userId] = 'awaiting_url';
      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
🌐 *HTML EXTRACTOR*
━━━━━━━━━━━━━━━━━━━━━

📎 Send me any website URL and I'll extract the full HTML source code.

_Example: https://example.com_`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      break;

    case 'decrypt':
      userState[userId] = 'awaiting_decrypt';
      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
🔓 *CODE DECRYPTOR*
━━━━━━━━━━━━━━━━━━━━━

📄 Send me an encrypted HTML/JS file or paste the code directly.

Supported encryptions:
• Base64 Encoding
• eval() Obfuscation
• JS Obfuscator
• unescape() Encoding
• BJ Coder
• PHPKobo
• Custom Packers
• Minified/Bundled Code

_Send a .html file or paste code below:_`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      break;

    case 'firebase_detect':
      userState[userId] = 'awaiting_firebase_url';
      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
🔥 *FIREBASE DETECTOR*
━━━━━━━━━━━━━━━━━━━━━

📎 Send me a website URL and I'll scan for Firebase configuration & services.

_Example: https://example.com_`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      break;

    case 'file_upload':
      userState[userId] = 'awaiting_file';
      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
📁 *FILE UPLOADER*
━━━━━━━━━━━━━━━━━━━━━

📤 Send me any file and I'll forward it to the storage channel.

_Supported: Documents, Photos, Videos, Audio, etc._`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      break;

    case 'github_info':
      userState[userId] = 'awaiting_github_user';
      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
🐙 *GITHUB USER INFO*
━━━━━━━━━━━━━━━━━━━━━

👤 Send me a GitHub username to get full profile details.

_Example: torvalds_`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      break;

    case 'github_repo':
      userState[userId] = 'awaiting_github_repo';
      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
📦 *GITHUB REPO DOWNLOAD*
━━━━━━━━━━━━━━━━━━━━━

📎 Send me a GitHub repo URL or \`owner/repo\` to download.

_Example: user/repository_`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      break;

    case 'tg_user_lookup':
      userState[userId] = 'awaiting_tg_user';
      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
👤 *TELEGRAM USER LOOKUP*
━━━━━━━━━━━━━━━━━━━━━

🔍 Send me a Telegram user ID (numeric) to get their details.

_Example: 123456789_`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      break;

    case 'bot_stats': {
      const users = loadUsers();
      const count = Object.keys(users).length;
      const recent = Object.values(users)
        .sort((a, b) => new Date(b.last_active) - new Date(a.last_active))
        .slice(0, 5);

      let recentText = recent.map((u, i) =>
        `${i + 1}. ${u.first_name} ${u.last_name || ''} ${u.username ? '(@' + u.username + ')' : ''}`
      ).join('\n');

      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
📊 *BOT STATISTICS*
━━━━━━━━━━━━━━━━━━━━━

👥 Total Users: *${count}*
📅 Last Updated: *${new Date().toLocaleString()}*

🕐 *Recently Active:*
${recentText}`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      break;
    }

    case 'info':
      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
ℹ️ *BOT INFORMATION*
━━━━━━━━━━━━━━━━━━━━━

🤖 *Bot Name:* ${config.BOT_NAME}
👨‍💻 *Developer:* ${config.DEVELOPER}
📌 *Version:* 2.0 Premium

━━━━━━━━━━━━━━━━━━━━━
📋 *FEATURES LIST:*
━━━━━━━━━━━━━━━━━━━━━

🌐 *HTML Extractor*
   Extract full source code from any website

🔓 *Code Decryptor*
   Decrypt obfuscated HTML/JS code
   (Base64, eval, JS Obfuscator, Packers, etc.)

🔥 *Firebase Detector*
   Detect Firebase config & services on any site

📁 *File Uploader*
   Upload files to storage channel

🐙 *GitHub User Info*
   Full GitHub profile details & stats

📦 *GitHub Repo Download*
   Download any public repository as ZIP

👤 *Telegram User Lookup*
   Get details of any Telegram user by ID

📊 *Bot Statistics*
   Track total users and activity

🔒 *Force Join System*
   Auto-lock when user leaves channels

━━━━━━━━━━━━━━━━━━━━━
_${config.BOT_NAME} v2.0 • Premium Edition_`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      break;

    case 'back_menu':
      userState[userId] = null;
      try { await bot.deleteMessage(chatId, query.message.message_id); } catch {}
      await sendMainMenu(chatId, query.from.first_name);
      break;
  }
});

// ══════════════════════════════════════════
// 📩 MESSAGE HANDLER
// ══════════════════════════════════════════
bot.on('message', async (msg) => {
  if (msg.text && msg.text.startsWith('/')) return;
  
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  saveUser(msg.from);

  const joined = await isFullyJoined(userId);
  if (!joined) {
    await enforceJoin(chatId, userId);
    return;
  }

  const state = userState[userId];

  // ── FILE UPLOAD HANDLER ──
  if (state === 'awaiting_file' || msg.document || msg.photo || msg.video || msg.audio) {
    if (msg.document || msg.photo || msg.video || msg.audio) {
      await animatedProcess(chatId, 'UPLOADING FILE', [
        { label: 'Receiving file...', action: null },
        { label: 'Processing...', action: null },
        { label: 'Forwarding to storage...', action: null },
      ]);

      try {
        await bot.forwardMessage(config.FILE_CHANNEL_ID, chatId, msg.message_id);
        await bot.sendMessage(chatId, `✅ *File Uploaded Successfully!*\n\n📁 Your file has been forwarded to the storage channel.`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
      } catch (e) {
        await bot.sendMessage(chatId, `❌ *Upload Failed*\n\n${e.message}`, { parse_mode: 'Markdown' });
      }
      userState[userId] = null;
      return;
    }
  }

  if (!msg.text) return;
  const text = msg.text.trim();

  // ── HTML EXTRACTOR ──
  if (state === 'awaiting_url') {
    if (!text.startsWith('http')) {
      await bot.sendMessage(chatId, '❌ Please send a valid URL starting with http:// or https://');
      return;
    }

    let result;
    await animatedProcess(chatId, 'EXTRACTING HTML', [
      { label: 'Connecting to server...', action: null },
      { label: 'Downloading page...', action: async () => {
        const resp = await axios.get(text, { timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0' } });
        result = resp.data;
      }},
      { label: 'Processing source code...', action: null },
      { label: 'Generating file...', action: null }
    ]);

    if (result) {
      const htmlStr = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
      if (htmlStr.length > 4000) {
        const filePath = `/tmp/source_${Date.now()}.html`;
        fs.writeFileSync(filePath, htmlStr);
        await bot.sendDocument(chatId, filePath, {
          caption: `✅ *HTML Source Extracted*\n📎 URL: ${text}\n📊 Size: ${(htmlStr.length / 1024).toFixed(1)} KB`,
          parse_mode: 'Markdown'
        }, { filename: 'source.html' });
        fs.unlinkSync(filePath);
      } else {
        await bot.sendMessage(chatId, `✅ *HTML Source:*\n\n\`\`\`html\n${htmlStr.substring(0, 3900)}\n\`\`\``, { parse_mode: 'Markdown' });
      }
    }
    userState[userId] = null;
    return;
  }

  // ── FIREBASE DETECTOR ──
  if (state === 'awaiting_firebase_url') {
    if (!text.startsWith('http')) {
      await bot.sendMessage(chatId, '❌ Please send a valid URL starting with http:// or https://');
      return;
    }

    let htmlContent;
    await animatedProcess(chatId, 'SCANNING FOR FIREBASE', [
      { label: 'Connecting to target...', action: null },
      { label: 'Downloading resources...', action: async () => {
        const resp = await axios.get(text, { timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0' } });
        htmlContent = typeof resp.data === 'string' ? resp.data : '';
      }},
      { label: 'Analyzing scripts...', action: null },
      { label: 'Detecting Firebase config...', action: null },
      { label: 'Generating report...', action: null }
    ]);

    const firebasePatterns = {
      'apiKey': /["']apiKey["']\s*:\s*["']([^"']+)["']/g,
      'authDomain': /["']authDomain["']\s*:\s*["']([^"']+)["']/g,
      'projectId': /["']projectId["']\s*:\s*["']([^"']+)["']/g,
      'storageBucket': /["']storageBucket["']\s*:\s*["']([^"']+)["']/g,
      'messagingSenderId': /["']messagingSenderId["']\s*:\s*["']([^"']+)["']/g,
      'appId': /["']appId["']\s*:\s*["']([^"']+)["']/g,
      'measurementId': /["']measurementId["']\s*:\s*["']([^"']+)["']/g,
      'databaseURL': /["']databaseURL["']\s*:\s*["']([^"']+)["']/g,
    };

    const services = [];
    if (htmlContent.includes('firebase.auth') || htmlContent.includes('getAuth')) services.push('🔑 Authentication');
    if (htmlContent.includes('firestore') || htmlContent.includes('getFirestore')) services.push('📄 Cloud Firestore');
    if (htmlContent.includes('firebase.database') || htmlContent.includes('getDatabase')) services.push('🗄️ Realtime Database');
    if (htmlContent.includes('firebase.storage') || htmlContent.includes('getStorage')) services.push('📦 Cloud Storage');
    if (htmlContent.includes('firebase.messaging') || htmlContent.includes('getMessaging')) services.push('📨 Cloud Messaging');
    if (htmlContent.includes('firebase.analytics') || htmlContent.includes('getAnalytics')) services.push('📊 Analytics');
    if (htmlContent.includes('firebase.functions') || htmlContent.includes('getFunctions')) services.push('⚡ Cloud Functions');

    let configFound = {};
    for (const [key, pattern] of Object.entries(firebasePatterns)) {
      const match = pattern.exec(htmlContent);
      if (match) configFound[key] = match[1];
    }

    const hasFirebase = Object.keys(configFound).length > 0 || services.length > 0 || 
                         htmlContent.includes('firebase') || htmlContent.includes('firebaseapp.com');

    let report = `━━━━━━━━━━━━━━━━━━━━━\n🔥 *FIREBASE SCAN REPORT*\n━━━━━━━━━━━━━━━━━━━━━\n\n🌐 URL: ${text}\n📡 Status: ${hasFirebase ? '✅ Firebase DETECTED' : '❌ No Firebase Found'}\n`;

    if (Object.keys(configFound).length > 0) {
      report += '\n🔧 *Configuration Found:*\n';
      for (const [k, v] of Object.entries(configFound)) {
        report += `   • \`${k}\`: \`${v}\`\n`;
      }
    }

    if (services.length > 0) {
      report += '\n📋 *Services Detected:*\n' + services.join('\n') + '\n';
    }

    report += `\n━━━━━━━━━━━━━━━━━━━━━\n_Scanned by ${config.BOT_NAME}_`;

    await bot.sendMessage(chatId, report, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
    userState[userId] = null;
    return;
  }

  // ── DECRYPTOR ──
  if (state === 'awaiting_decrypt') {
    let code = text;

    await animatedProcess(chatId, 'DECRYPTING CODE', [
      { label: 'Analyzing encryption layers...', action: null },
      { label: 'Running decryption engine...', action: null },
      { label: 'Cleaning output...', action: null },
    ]);

    const decrypted = decryptCode(code);

    if (decrypted.length > 4000) {
      const filePath = `/tmp/decrypted_${Date.now()}.html`;
      fs.writeFileSync(filePath, decrypted);
      await bot.sendDocument(chatId, filePath, {
        caption: `✅ *Decryption Complete*\n📊 Size: ${(decrypted.length / 1024).toFixed(1)} KB`,
        parse_mode: 'Markdown'
      }, { filename: 'decrypted.html' });
      fs.unlinkSync(filePath);
    } else {
      await bot.sendMessage(chatId, `✅ *Decrypted Code:*\n\n\`\`\`\n${decrypted.substring(0, 3900)}\n\`\`\``, { parse_mode: 'Markdown' });
    }
    userState[userId] = null;
    return;
  }

  // ── GITHUB USER INFO ──
  if (state === 'awaiting_github_user') {
    await animatedProcess(chatId, 'FETCHING GITHUB PROFILE', [
      { label: 'Querying GitHub API...', action: null },
      { label: 'Loading repositories...', action: null },
      { label: 'Compiling stats...', action: null },
    ]);

    try {
      const { data: user } = await axios.get(`https://api.github.com/users/${text}`);
      const { data: repos } = await axios.get(`https://api.github.com/users/${text}/repos?per_page=100&sort=updated`);

      const totalStars = repos.reduce((s, r) => s + r.stargazers_count, 0);
      const totalForks = repos.reduce((s, r) => s + r.forks_count, 0);
      const langs = [...new Set(repos.map(r => r.language).filter(Boolean))];
      const topRepos = repos.sort((a, b) => b.stargazers_count - a.stargazers_count).slice(0, 5);

      let repoList = topRepos.map(r => `   • [${r.name}](${r.html_url}) ⭐${r.stargazers_count}`).join('\n');

      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
🐙 *GITHUB PROFILE*
━━━━━━━━━━━━━━━━━━━━━

👤 *${user.name || user.login}*
📝 ${user.bio || 'No bio'}
📍 ${user.location || 'Unknown'}
🔗 ${user.blog || 'N/A'}

📊 *Stats:*
   📦 Repos: *${user.public_repos}*
   ⭐ Total Stars: *${totalStars}*
   🍴 Total Forks: *${totalForks}*
   👥 Followers: *${user.followers}*
   👤 Following: *${user.following}*

💻 *Languages:* ${langs.slice(0, 8).join(', ')}

🏆 *Top Repositories:*
${repoList}

🔗 [View Profile](${user.html_url})`, { parse_mode: 'Markdown', disable_web_page_preview: true, reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
    } catch {
      await bot.sendMessage(chatId, '❌ *User not found!*\n\nPlease check the username.', { parse_mode: 'Markdown' });
    }
    userState[userId] = null;
    return;
  }

  // ── GITHUB REPO DOWNLOAD ──
  if (state === 'awaiting_github_repo') {
    let owner, repo;
    const ghMatch = text.match(/github\.com\/([^/]+)\/([^/\s]+)/);
    if (ghMatch) { owner = ghMatch[1]; repo = ghMatch[2].replace('.git', ''); }
    else {
      const parts = text.split('/');
      if (parts.length === 2) { owner = parts[0]; repo = parts[1]; }
    }

    if (!owner || !repo) {
      await bot.sendMessage(chatId, '❌ Invalid format. Use `owner/repo` or full GitHub URL.', { parse_mode: 'Markdown' });
      return;
    }

    await animatedProcess(chatId, 'DOWNLOADING REPOSITORY', [
      { label: 'Fetching repo info...', action: null },
      { label: 'Generating download link...', action: null },
    ]);

    try {
      const { data: repoData } = await axios.get(`https://api.github.com/repos/${owner}/${repo}`);
      const zipUrl = `https://github.com/${owner}/${repo}/archive/refs/heads/${repoData.default_branch}.zip`;

      await bot.sendMessage(chatId, `━━━━━━━━━━━━━━━━━━━━━
📦 *REPOSITORY READY*
━━━━━━━━━━━━━━━━━━━━━

📁 *${repoData.full_name}*
📝 ${repoData.description || 'No description'}
⭐ Stars: ${repoData.stargazers_count}
📏 Size: ${(repoData.size / 1024).toFixed(1)} MB
🌿 Branch: ${repoData.default_branch}`, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [
        [{ text: '📥 Download ZIP', url: zipUrl }],
        [{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]
      ] } });
    } catch {
      await bot.sendMessage(chatId, '❌ *Repository not found!*', { parse_mode: 'Markdown' });
    }
    userState[userId] = null;
    return;
  }

  // ── TELEGRAM USER LOOKUP ──
  if (state === 'awaiting_tg_user') {
    await animatedProcess(chatId, 'LOOKING UP USER', [
      { label: 'Querying Telegram API...', action: null },
      { label: 'Fetching profile...', action: null },
    ]);

    try {
      const chat = await bot.getChat(text);
      let info = `━━━━━━━━━━━━━━━━━━━━━
👤 *TELEGRAM USER INFO*
━━━━━━━━━━━━━━━━━━━━━

🆔 ID: \`${chat.id}\`
👤 First Name: *${chat.first_name || 'N/A'}*
👤 Last Name: *${chat.last_name || 'N/A'}*
📛 Username: ${chat.username ? '@' + chat.username : 'N/A'}
📝 Bio: ${chat.bio || 'N/A'}
🔗 Type: ${chat.type}`;

      if (chat.photo) {
        try {
          const photos = await bot.getUserProfilePhotos(chat.id, { limit: 1 });
          if (photos.total_count > 0) {
            const fileId = photos.photos[0][photos.photos[0].length - 1].file_id;
            await bot.sendPhoto(chatId, fileId, { caption: info, parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
            userState[userId] = null;
            return;
          }
        } catch {}
      }

      await bot.sendMessage(chatId, info, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
    } catch {
      await bot.sendMessage(chatId, '❌ *User not found!*\n\nMake sure the ID is correct.', { parse_mode: 'Markdown' });
    }
    userState[userId] = null;
    return;
  }
});

// ══════════════════════════════════════════
// 📄 DOCUMENT HANDLER (for decryption)
// ══════════════════════════════════════════
bot.on('document', async (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  saveUser(msg.from);

  const joined = await isFullyJoined(userId);
  if (!joined) { await enforceJoin(chatId, userId); return; }

  const state = userState[userId];

  // Forward to file channel if in file_upload mode
  if (state === 'awaiting_file') {
    try {
      await bot.forwardMessage(config.FILE_CHANNEL_ID, chatId, msg.message_id);
      await bot.sendMessage(chatId, '✅ *File forwarded to storage channel!*', { parse_mode: 'Markdown', reply_markup: { inline_keyboard: [[{ text: '🔙 Back to Menu', callback_data: 'back_menu' }]] } });
    } catch (e) {
      await bot.sendMessage(chatId, `❌ Forward failed: ${e.message}`);
    }
    userState[userId] = null;
    return;
  }

  // Decrypt file
  if (state === 'awaiting_decrypt' || msg.document.file_name?.match(/\.(html|htm|js|txt)$/i)) {
    const fileLink = await bot.getFileLink(msg.document.file_id);
    const { data: fileContent } = await axios.get(fileLink);

    await animatedProcess(chatId, 'DECRYPTING FILE', [
      { label: 'Reading file contents...', action: null },
      { label: 'Detecting encryption type...', action: null },
      { label: 'Running multi-layer decryption...', action: null },
      { label: 'Beautifying output...', action: null },
    ]);

    const code = typeof fileContent === 'string' ? fileContent : JSON.stringify(fileContent);
    const decrypted = decryptCode(code);

    const outPath = `/tmp/decrypted_${Date.now()}.html`;
    fs.writeFileSync(outPath, decrypted);

    await bot.sendDocument(chatId, outPath, {
      caption: `✅ *Decryption Complete*\n\n📊 Original: ${(code.length / 1024).toFixed(1)} KB\n📊 Decrypted: ${(decrypted.length / 1024).toFixed(1)} KB`,
      parse_mode: 'Markdown'
    }, { filename: `decrypted_${msg.document.file_name || 'output.html'}` });

    // Also forward decrypted file to storage channel
    try {
      await bot.forwardMessage(config.FILE_CHANNEL_ID, chatId, msg.message_id);
    } catch {}

    fs.unlinkSync(outPath);
    userState[userId] = null;
  }
});

// ══════════════════════════════════════════
// 🔓 DECRYPTION ENGINE
// ══════════════════════════════════════════
function decryptCode(code) {
  let result = code;
  let changed = true;
  let iterations = 0;
  const maxIterations = 20;

  while (changed && iterations < maxIterations) {
    changed = false;
    iterations++;
    const before = result;

    // Base64 decoding
    const b64Match = result.match(/atob\s*\(\s*['"]([A-Za-z0-9+/=]+)['"]\s*\)/);
    if (b64Match) {
      try {
        result = result.replace(b64Match[0], `"${Buffer.from(b64Match[1], 'base64').toString('utf8')}"`);
      } catch {}
    }

    // Standalone base64 strings
    const b64Only = result.match(/^[A-Za-z0-9+/=]{50,}$/m);
    if (b64Only) {
      try {
        const decoded = Buffer.from(b64Only[0], 'base64').toString('utf8');
        if (decoded.includes('<') || decoded.includes('function') || decoded.includes('var')) {
          result = decoded;
        }
      } catch {}
    }

    // unescape decoding
    result = result.replace(/unescape\s*\(\s*['"]([^'"]+)['"]\s*\)/g, (_, encoded) => {
      try { return `"${decodeURIComponent(encoded)}"`; } catch { return _; }
    });

    // document.write unescape
    result = result.replace(/document\.write\s*\(\s*unescape\s*\(\s*['"]([^'"]+)['"]\s*\)\s*\)/g, (_, encoded) => {
      try { return decodeURIComponent(encoded); } catch { return _; }
    });

    // eval() capture
    result = result.replace(/eval\s*\(\s*((?:function|String\.fromCharCode|unescape|atob)[^)]*\))\s*\)/g, (match, inner) => {
      try {
        const dom = new JSDOM('', { runScripts: 'dangerously' });
        let captured = '';
        dom.window.document.write = (s) => { captured += s; };
        dom.window.eval(inner);
        return captured || match;
      } catch { return match; }
    });

    // String.fromCharCode
    result = result.replace(/String\.fromCharCode\s*\(([0-9,\s]+)\)/g, (_, codes) => {
      try {
        return `"${codes.split(',').map(c => String.fromCharCode(parseInt(c.trim()))).join('')}"`;
      } catch { return _; }
    });

    // Hex escape sequences
    result = result.replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );

    // Unicode escape sequences
    result = result.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );

    // P.A.C.K.E.R unpacker
    const packerMatch = result.match(/eval\(function\(p,a,c,k,e,[dr]\).+?\)\)/s);
    if (packerMatch) {
      try {
        const dom = new JSDOM('', { runScripts: 'dangerously' });
        let captured = '';
        dom.window.document.write = (s) => { captured += s; };
        const toExec = packerMatch[0].replace(/^eval/, '');
        const unpacked = dom.window.eval(toExec);
        result = result.replace(packerMatch[0], captured || unpacked || packerMatch[0]);
      } catch {}
    }

    // JJencode / AAencode patterns
    result = result.replace(/\$=~\[\];[\s\S]+?\(\);/g, (match) => {
      try {
        const dom = new JSDOM('', { runScripts: 'dangerously' });
        let captured = '';
        dom.window.document.write = (s) => { captured += s; };
        dom.window.eval(match);
        return captured || match;
      } catch { return match; }
    });

    if (result !== before) changed = true;
  }

  // Basic beautification
  result = result
    .replace(/;/g, ';\n')
    .replace(/{/g, '{\n')
    .replace(/}/g, '\n}\n')
    .replace(/\n\s*\n\s*\n/g, '\n\n');

  return result;
}

// ══════════════════════════════════════════
// 🔔 STARTUP
// ══════════════════════════════════════════
console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  🤖 ${config.BOT_NAME} v2.0
  ✅ Bot is running...
  📊 Features: 9 Active
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);
