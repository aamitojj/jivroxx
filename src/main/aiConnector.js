'use strict';
const config = require('./config');

const PROVIDERS = {
  grok: { name: 'Grok', base: 'https://api.x.ai/v1', model: 'grok-2' },
  claude: { name: 'Claude', base: 'https://api.anthropic.com/v1', model: 'claude-3-5-sonnet-20241022' },
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
};

class AIConnector {
  constructor() {
    const cfg = config.get();
    this.provider = cfg.ai?.provider || 'grok';
    this.history = [];
  }

  setProvider(p) {
    if (PROVIDERS[p]) {
      this.provider = p;
      config.setAiProvider(p);
    }
    return this.provider;
  }

  getProvider() { return this.provider; }

  listProviders() {
    const keys = config.get().ai?.keys || {};
    return Object.entries(PROVIDERS).map(([id, p]) => ({
      id,
      name: p.name,
      hasKey: !!(keys[id] && keys[id].length > 8),
    }));
  }

  setKey(provider, key) {
    config.setAiKey(provider, key);
    return true;
  }

  getKey(provider) {
    return config.get().ai?.keys?.[provider] || '';
  }

  async ask(prompt, { system, maxTokens = 512 } = {}) {
    const p = PROVIDERS[this.provider];
    if (!p) return { ok: false, error: 'Unknown provider' };
    const key = this.getKey(this.provider);
    if (!key) return { ok: false, error: `No key saved for ${p.name}. Set it in Settings.` };

    try {
      let res, data;
      if (this.provider === 'claude') {
        res = await fetch(`${p.base}/messages`, {
          method: 'POST',
          headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          body: JSON.stringify({
            model: p.model,
            max_tokens: maxTokens,
            system: system || 'You are a trading assistant. Be concise and precise.',
            messages: [{ role: 'user', content: prompt }],
          }),
        });
        data = await res.json();
        if (!res.ok) return { ok: false, error: data.error?.message || res.statusText };
        const text = data.content?.[0]?.text || '';
        this.history.push({ t: Date.now(), prompt, reply: text, provider: this.provider });
        return { ok: true, text };
      }

      res = await fetch(`${p.base}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: p.model,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: system || 'You are a trading assistant. Be concise and precise.' },
            { role: 'user', content: prompt },
          ],
        }),
      });
      data = await res.json();
      if (!res.ok) return { ok: false, error: data.error?.message || res.statusText };
      const text = data.choices?.[0]?.message?.content || '';
      this.history.push({ t: Date.now(), prompt, reply: text, provider: this.provider });
      return { ok: true, text };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  async analyzeSymbol(sym, ltp, changePct) {
    const prompt = `Analyze ${sym} for a short-term trade. Current price ₹${ltp}, change ${changePct}%. Give bias (BUY/SELL/NEUTRAL), key levels, and one risk. Keep under 80 words.`;
    return this.ask(prompt);
  }

  async suggestScalp(sym, ltp) {
    const prompt = `For a quick scalp on ${sym} at ₹${ltp}, suggest a profit target (in rupees per share) and stop. Reply with two numbers only: profit stop.`;
    return this.ask(prompt);
  }

  getHistory() { return this.history.slice(-20); }
}

module.exports = { AIConnector, PROVIDERS };
