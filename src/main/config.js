'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const CONFIG_PATH = () => path.join(app.getPath('userData'), 'jivroxx-config.json');

const DEFAULTS = {
  ai: {
    provider: 'grok',
    keys: {
      grok: '',
      claude: '',
      openai: '',
    },
  },
  trading: {
    mode: 'paper',
    maxOrderValue: 100000,
    maxQty: 1000,
    maxDailyLoss: 10000,
  },
};

function load() {
  try {
    const raw = fs.readFileSync(CONFIG_PATH(), 'utf8');
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

function save(cfg) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH()), { recursive: true });
    fs.writeFileSync(CONFIG_PATH(), JSON.stringify(cfg, null, 2));
    return true;
  } catch {
    return false;
  }
}

function get() {
  return load();
}

function setAiKey(provider, key) {
  const cfg = load();
  if (!cfg.ai.keys) cfg.ai.keys = {};
  cfg.ai.keys[provider] = key;
  save(cfg);
  return cfg;
}

function setAiProvider(provider) {
  const cfg = load();
  cfg.ai.provider = provider;
  save(cfg);
  return cfg;
}

module.exports = { get, save, setAiKey, setAiProvider, DEFAULTS };
