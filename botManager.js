require('./patchPrismarineChat');
const mineflayer = require('mineflayer');
const fs = require('fs');
const path = require('path');

function normalizeMinecraftText(text) {
  if (!text) return '';
  const smallCaps = {
    'ᴀ': 'a', 'ʙ': 'b', 'ᴄ': 'c', 'ᴅ': 'd', 'ᴇ': 'e', 'ꜰ': 'f', 'ɢ': 'g',
    'ʜ': 'h', 'ɪ': 'i', 'ᴊ': 'j', 'ᴋ': 'k', 'ʟ': 'l', 'ᴍ': 'm', 'ɴ': 'n',
    'ᴏ': 'o', 'ᴘ': 'p', 'ǫ': 'q', 'ʀ': 'r', 'ꜱ': 's', 'ᴛ': 't', 'ᴜ': 'u',
    'ᴠ': 'v', 'ᴡ': 'w', 'x': 'x', 'ʏ': 'y', 'ᴢ': 'z'
  };
  return text
    .split('')
    .map(c => smallCaps[c] || c)
    .join('')
    .toLowerCase();
}

class BotManager {
  constructor(configPath, onEvent) {
    this.configPath = configPath;
    this.onEvent = onEvent || (() => {});
    this.bot = null;
    this.config = this.loadConfig();
    this.isManualStop = false;
    this.wasKicked = false;
    this.reconnectTimer = null;
    this.menuRetryInterval = null;
    this.survivalTimer = null;
    this.periodicChatTimer = null;
    this.isAfk = false;
    this.state = 'offline';
    
    // Stage flags
    this.loginSent = false;
    this.registerSent = false;
    this.inLobby = false;
    this.hasClickedGui = false;
    this.inSurvival = false;
    this.postCommandsSent = false;

    this.chatHistory = [];
    this.actionLogs = [];
  }

  loadConfig() {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf8');
        return JSON.parse(raw);
      }
    } catch (err) {
      console.error('Failed to load config.json:', err);
    }
    return {
      host: 'mcnp.network',
      port: 25565,
      username: 'robin65737',
      auth: 'offline',
      version: false,
      password: 'tynorix',
      autoLogin: true,
      loginDelayMs: 2500,
      hotbarSlot: 2,
      useItemAfterSwitch: true,
      useItemDelayMs: 1500,
      guiTargetMode: 'name_or_slot',
      guiTargetItem: 'diamond_pickaxe',
      guiTargetSlot: 11,
      postCommands: [],
      postCommandsDelayMs: 4000,
      autoReconnect: true,
      reconnectDelayMs: 8000,
      periodicChat: true,
      periodicChatMessage: '/msg _nNhdkhdfnbgvnjb yoo',
      periodicChatIntervalMs: 180000
    };
  }

  saveConfig(newConfig) {
    try {
      this.config = { ...this.config, ...newConfig };
      fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf8');
      this.log('system', 'Configuration saved successfully.');
      return { success: true, config: this.config };
    } catch (err) {
      this.log('error', `Failed to save configuration: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  log(type, text) {
    const entry = {
      timestamp: new Date().toLocaleTimeString(),
      type,
      text
    };
    this.actionLogs.push(entry);
    if (this.actionLogs.length > 300) this.actionLogs.shift();
    this.onEvent('log', entry);
    console.log(`[${entry.timestamp}] [${type.toUpperCase()}] ${text}`);
  }

  updateState(newState, details = '') {
    this.state = newState;
    this.onEvent('state', { state: this.state, details });
    this.log('status', `Status: ${newState.toUpperCase()} ${details ? `- ${details}` : ''}`);
  }

  clearTimers() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.menuRetryInterval) {
      clearInterval(this.menuRetryInterval);
      this.menuRetryInterval = null;
    }
    if (this.survivalTimer) {
      clearTimeout(this.survivalTimer);
      this.survivalTimer = null;
    }
    this.isAfk = false;
    this.stopPeriodicChat();
  }

  start() {
    if (this.bot) {
      this.log('warn', 'Bot is already running or connecting.');
      return;
    }

    this.clearTimers();
    this.isManualStop = false;
    this.wasKicked = false;
    this.loginSent = false;
    this.registerSent = false;
    this.inLobby = false;
    this.hasClickedGui = false;
    this.inSurvival = false;
    this.postCommandsSent = false;

    this.updateState('connecting', `Connecting to ${this.config.host}:${this.config.port} as ${this.config.username}`);

    const botOptions = {
      host: this.config.host,
      port: parseInt(this.config.port, 10) || 25565,
      username: this.config.username,
      auth: this.config.auth || 'offline',
      checkTimeoutInterval: 60000,
      hideErrors: false
    };

    if (this.config.version && typeof this.config.version === 'string' && this.config.version.trim() !== '') {
      botOptions.version = this.config.version.trim();
    }

    try {
      this.bot = mineflayer.createBot(botOptions);
      this.bindBotEvents();
    } catch (err) {
      this.log('error', `Bot creation error: ${err.message}`);
      this.updateState('error', err.message);
      this.handleAutoReconnect();
    }
  }

  stop() {
    this.isManualStop = true;
    this.clearTimers();
    if (this.bot) {
      this.log('system', 'Stopping bot by user request...');
      try {
        this.bot.quit();
      } catch (e) {
        // ignore
      }
      this.bot = null;
    }
    this.updateState('stopped', 'Bot manually stopped');
  }

  bindBotEvents() {
    const bot = this.bot;

    bot.on('login', () => {
      this.log('minecraft', `Bot connected to protocol. Preparing authentication...`);
      this.updateState('logging_in', 'Connected to Auth Gateway');

      // Auto login backup timer: If no chat prompt is detected within 2.5 seconds, send login command anyway
      setTimeout(() => {
        if (this.bot && !this.loginSent) {
          this.log('system', 'Auto-login backup timer fired. Executing login command...');
          this.executeLoginCommand();
        }
      }, parseInt(this.config.loginDelayMs, 10) || 2500);
    });

    bot.on('spawn', () => {
      const pos = bot.entity?.position ? bot.entity.position.floored() : 'unknown';
      this.log('minecraft', `Bot world spawn detected at ${pos}`);

      // If we clicked GUI and arrive in Survival
      if (this.hasClickedGui) {
        this.log('system', 'World spawn in Survival detected! Starting Survival routine...');
        this.scheduleSurvivalCommands();
        return;
      }

      // Wait for auth to settle before starting lobby routine if no transfer packet fires
      setTimeout(() => {
        if (this.loginSent && !this.hasClickedGui && this.bot) {
          this.startLobbyRoutine();
        }
      }, 5500);
    });

    // Detect server transfer (e.g. Auth -> Lobby or Lobby -> Survival)
    bot.on('respawn', () => {
      this.log('minecraft', 'Server transfer / respawn packet received.');

      if (this.hasClickedGui) {
        this.log('system', 'Server transfer to Survival detected! Starting Survival routine...');
        this.scheduleSurvivalCommands();
      } else {
        this.log('system', 'Transferred to Lobby. Initializing server selector sequence...');
        setTimeout(() => {
          if (!this.hasClickedGui && this.bot) {
            this.startLobbyRoutine();
          }
        }, 2500);
      }
    });

    bot.on('message', (jsonMsg) => {
      const plainText = jsonMsg.toString().trim();
      if (!plainText) return;

      const chatEntry = {
        timestamp: new Date().toLocaleTimeString(),
        text: plainText
      };
      this.chatHistory.push(chatEntry);
      if (this.chatHistory.length > 300) this.chatHistory.shift();
      this.onEvent('chat', chatEntry);

      const lower = normalizeMinecraftText(plainText);

      // Check for /register prompt or 'not registered' error
      if (lower.includes('/register') || lower.includes('please register') || lower.includes('type /register') || lower.includes('not registered') || lower.includes('need to register')) {
        if (!this.registerSent) {
          this.log('system', 'Server requested /register. Executing...');
          this.executeRegisterCommand(true);
        }
      }
      // Check for /login prompt or 'already registered' message
      else if (lower.includes('/login') || lower.includes('please login') || lower.includes('type /login') || lower.includes('already registered')) {
        if (!this.loginSent || lower.includes('already registered')) {
          this.log('system', 'Server requested /login. Executing...');
          this.executeLoginCommand(true);
        }
      }

      // Check for login / register success (exclude prompts / errors)
      const isAuthPromptOrError =
        lower.includes('not registered') ||
        lower.includes('need to register') ||
        lower.includes('/register') ||
        lower.includes('/login');
      if (!isAuthPromptOrError && (lower.includes('successful') || lower.includes('logged in') || lower.includes('registered') || lower.includes('welcome back'))) {
        this.log('system', 'Auth acknowledged. Moving to Lobby...');
        this.loginSent = true;
        this.inLobby = true;
        setTimeout(() => {
          if (!this.hasClickedGui && this.bot) {
            this.startLobbyRoutine();
          }
        }, 2500);
      }

      // Detect Survival join announcements to start Survival routine
      if (!this.inSurvival && (lower.includes('dailyquests') || lower.includes('vote for us') || (this.hasClickedGui && lower.includes(this.config.username.toLowerCase())))) {
        this.log('system', 'Survival arrival confirmed via chat. Starting Survival routine...');
        this.scheduleSurvivalCommands();
      }

      // Detect AFK state notifications
      if (lower.includes('now afk') || lower.includes('you are now afk')) {
        this.isAfk = true;
        this.log('system', 'Server indicates bot is AFK.');
      } else if (lower.includes('no longer afk') || lower.includes('not afk')) {
        this.isAfk = false;
        this.log('system', 'Server indicates bot is no longer AFK.');
      }
    });

    // Window open event (Chest GUI)
    bot.on('windowOpen', (window) => {
      this.handleWindowOpen(window);
    });

    // Auto-respawn on death
    bot.on('death', () => {
      this.log('warn', 'Player died! Automatically respawning in 1.5 seconds...');
      this.isAfk = false;
      this.stopPeriodicChat();
      this.updateState('in_survival', 'Respawning...');
      setTimeout(() => {
        if (!this.bot) return;
        try {
          this.bot.respawn();
          this.log('system', 'Respawn packet sent.');
        } catch (err) {
          this.log('error', `Respawn failed: ${err.message}`);
        }

        setTimeout(() => {
          if (this.bot && this.inSurvival) {
            this.log('system', 'Resuming periodic chat after respawn...');
            this.startPeriodicChat();
          }
        }, 3500);
      }, 1500);
    });

    bot.on('kicked', (reason) => {
      let kickReason = '';
      try {
        kickReason = typeof reason === 'string' ? reason : JSON.stringify(reason);
      } catch (e) {
        kickReason = 'Unknown kick reason';
      }
      this.wasKicked = true;
      this.clearTimers();
      this.log('error', `Bot was kicked: ${kickReason}`);
      this.log('warn', 'Auto-reconnect disabled after kick. Bot will stay offline.');
      this.updateState('kicked', kickReason);
    });

    bot.on('end', (reason) => {
      this.log('warn', `Connection ended: ${reason || 'Disconnected'}`);
      this.clearTimers();
      this.bot = null;
      if (this.wasKicked) {
        this.log('warn', 'Bot was kicked — NOT rejoining automatically.');
        return;
      }
      if (!this.isManualStop) {
        this.updateState('offline', 'Disconnected');
        this.handleAutoReconnect();
      } else {
        this.updateState('stopped', 'Stopped by user');
      }
    });

    bot.on('error', (err) => {
      this.log('error', `Bot error: ${err.message}`);
      this.updateState('error', err.message);
    });
  }

  executeRegisterCommand(force = false) {
    if (!this.bot || (this.registerSent && !force)) return;
    const pwd = this.config.password || 'tynorix';
    this.log('command', `Sending: /register ${pwd} ${pwd}`);
    this.bot.chat(`/register ${pwd} ${pwd}`);
    this.registerSent = true;
    this.loginSent = true;
  }

  executeLoginCommand(force = false) {
    if (!this.bot || (this.loginSent && !force)) return;
    const pwd = this.config.password || 'tynorix';
    this.log('command', `Sending: /login ${pwd}`);
    this.bot.chat(`/login ${pwd}`);
    this.loginSent = true;
  }

  startLobbyRoutine() {
    if (this.hasClickedGui || this.menuRetryInterval) return;

    this.log('action', 'Starting Lobby Routine: Selecting Server Selector Item...');
    this.updateState('opening_menu', 'Selecting Hotbar Item in Lobby');

    const slotNumber = parseInt(this.config.hotbarSlot, 10) || 2;
    const quickBarIndex = Math.max(0, Math.min(8, slotNumber - 1));

    let attempts = 0;

    const attemptOpenMenu = () => {
      if (!this.bot || this.hasClickedGui || this.inSurvival) {
        if (this.menuRetryInterval) {
          clearInterval(this.menuRetryInterval);
          this.menuRetryInterval = null;
        }
        return;
      }

      attempts++;
      this.log('action', `[Attempt ${attempts}/8] Switching to hotbar slot ${slotNumber} (index ${quickBarIndex}) & activating item...`);

      try {
        // Set hotbar slot (slot 2 = index 1)
        this.bot.setQuickBarSlot(quickBarIndex);

        setTimeout(() => {
          if (!this.bot || this.hasClickedGui) return;
          try {
            this.bot.activateItem(); // Right click held item cleanly
          } catch (e) {
            this.log('warn', `Error activating item: ${e.message}`);
          }
        }, 400);

      } catch (err) {
        this.log('error', `Failed to set hotbar slot: ${err.message}`);
      }

      if (attempts >= 8) {
        this.log('warn', 'Max attempts reached for opening server selector.');
        if (this.menuRetryInterval) {
          clearInterval(this.menuRetryInterval);
          this.menuRetryInterval = null;
        }
      }
    };

    attemptOpenMenu();
    this.menuRetryInterval = setInterval(attemptOpenMenu, 2500);
  }

  handleWindowOpen(window) {
    if (this.menuRetryInterval) {
      clearInterval(this.menuRetryInterval);
      this.menuRetryInterval = null;
    }

    const title = window.title || 'Chest';
    const totalSlots = window.slots.length;
    this.log('minecraft', `Server Selector GUI opened: "${title}" (${totalSlots} slots)`);
    this.updateState('clicking_item', `GUI "${title}" open`);

    // Give the server 800ms to send slot items
    setTimeout(async () => {
      if (!this.bot || this.hasClickedGui) return;

      const targetSlot = parseInt(this.config.guiTargetSlot, 10) !== undefined ? parseInt(this.config.guiTargetSlot, 10) : 11;
      const targetItemName = (this.config.guiTargetItem || 'diamond_pickaxe').toLowerCase();

      let clickIndex = targetSlot;

      // Scan window items to see if target item is located at another slot
      for (let i = 0; i < window.slots.length; i++) {
        const item = window.slots[i];
        if (!item) continue;
        const itemName = (item.name || '').toLowerCase();
        if (itemName.includes(targetItemName)) {
          clickIndex = i;
          this.log('action', `Found target "${item.name}" at slot ${i}!`);
          break;
        }
      }

      this.log('action', `Clicking slot ${clickIndex} (Diamond Pickaxe) to join Survival...`);

      try {
        await this.bot.clickWindow(clickIndex, 0, 0);
        this.hasClickedGui = true;
        this.updateState('transferring', `Clicked slot ${clickIndex}. Joining Survival...`);

        // Schedule survival commands after transfer delay
        const delay = parseInt(this.config.postCommandsDelayMs, 10) || 5000;
        this.survivalTimer = setTimeout(() => {
          if (!this.inSurvival && this.bot) {
            this.scheduleSurvivalCommands();
          }
        }, delay);

      } catch (err) {
        this.log('error', `Failed to click slot ${clickIndex}: ${err.message}`);
        setTimeout(async () => {
          if (!this.hasClickedGui && this.bot && this.bot.currentWindow) {
            this.log('action', `Retrying click on slot ${clickIndex}...`);
            try {
              await this.bot.clickWindow(clickIndex, 0, 0);
              this.hasClickedGui = true;
            } catch (e) {
              this.log('error', `Retry click failed: ${e.message}`);
            }
          }
        }, 1000);
      }
    }, 800);
  }

  scheduleSurvivalCommands() {
    if (this.inSurvival && this.postCommandsSent) return;
    this.inSurvival = true;
    this.postCommandsSent = true;

    if (this.menuRetryInterval) {
      clearInterval(this.menuRetryInterval);
      this.menuRetryInterval = null;
    }

    this.log('system', 'Bot entered Survival server! Preparing actions...');
    this.updateState('in_survival', 'Survival Mode Active');

    // Wait 1.5 seconds for chunks and player entity to settle
    setTimeout(() => {
      if (!this.bot || !this.inSurvival) return;

      // Execute custom post commands if any
      if (Array.isArray(this.config.postCommands) && this.config.postCommands.length > 0) {
        for (const cmd of this.config.postCommands) {
          this.log('command', `Sending post-command: ${cmd}`);
          this.bot.chat(cmd);
        }
      }

      this.startPeriodicChat();
    }, 1500);
  }

  startPeriodicChat() {
    this.stopPeriodicChat();
    if (this.config.periodicChat === false) return;

    const intervalMs = parseInt(this.config.periodicChatIntervalMs, 10) || 180000;
    const message = this.config.periodicChatMessage || '/msg _nNhdkhdfnbgvnjb yoo';
    const minutes = Math.round((intervalMs / 60000) * 10) / 10;
    this.log('system', `Periodic chat active: Sending "${message}" every ${intervalMs / 1000}s (${minutes} min).`);
    this.updateState('in_survival', `Sending "${message}" every ${minutes}m`);

    this.periodicChatTimer = setInterval(() => {
      if (!this.bot || !this.inSurvival) return;
      try {
        this.bot.chat(message);
        this.log('command', `Sent periodic chat: ${message}`);
      } catch (err) {
        this.log('warn', `Failed to send periodic chat: ${err.message}`);
      }
    }, intervalMs);
  }

  stopPeriodicChat() {
    if (this.periodicChatTimer) {
      clearInterval(this.periodicChatTimer);
      this.periodicChatTimer = null;
    }
  }

  sendAfk() {
    if (!this.bot) return { success: false, error: 'Bot is not connected' };
    this.log('command', 'Sending: /afk');
    this.bot.chat('/afk');
    return { success: true, message: 'Sent /afk command' };
  }

  handleAutoReconnect() {
    if (this.isManualStop || this.wasKicked || !this.config.autoReconnect) {
      return;
    }

    const delay = parseInt(this.config.reconnectDelayMs, 10) || 8000;
    this.log('system', `Auto-reconnect scheduled in ${delay / 1000}s...`);

    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (!this.isManualStop) {
        this.log('system', 'Reconnecting now...');
        this.start();
      }
    }, delay);
  }

  sendChat(msg) {
    if (!this.bot) {
      return { success: false, error: 'Bot is not currently connected.' };
    }
    const clean = msg.trim();
    if (!clean) {
      return { success: false, error: 'Message cannot be empty.' };
    }
    this.log('user_chat', `Manual command sent: ${clean}`);
    this.bot.chat(clean);
    return { success: true };
  }

  rerunRoutine() {
    if (!this.bot) {
      this.start();
      return { success: true, message: 'Bot started and executing routine.' };
    }
    this.hasClickedGui = false;
    this.inSurvival = false;
    this.postCommandsSent = false;
    this.log('system', 'Manually re-running Lobby -> Survival routine...');
    this.startLobbyRoutine();
    return { success: true, message: 'Routine restarted.' };
  }

  getStatus() {
    return {
      state: this.state,
      isAfk: this.isAfk,
      isManualStop: this.isManualStop,
      botUsername: this.config.username,
      host: this.config.host,
      port: this.config.port,
      health: this.bot?.health || null,
      food: this.bot?.food || null,
      position: this.bot?.entity?.position ? this.bot.entity.position.floored() : null,
      config: this.config,
      recentLogs: this.actionLogs.slice(-50),
      recentChat: this.chatHistory.slice(-50)
    };
  }
}

module.exports = BotManager;
