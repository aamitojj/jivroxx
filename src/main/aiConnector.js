'use strict';

/**
 * AI Connector — multi-provider (Grok, Claude, OpenAI, local).
 * Usable during trade for chart analysis, volume insight, trade suggestions, risk checks.
 * Keys are read from environment or a local config file (never hard-coded).
 */
const PROVIDERS = {
  grok: {
    name: 'Grok',
    base: 'https://api.x.ai/v1',
    model: 'grok-2',
    envKey: 'XAI_API_KEY',
  },
  claude: {
    name: 'Claude',
    base: 'https://api.anthropic.com/v1',
    model: 'claude-3-5-sonnet-20241022',
    envKey: 'ANTHROPIC_API_KEY',
  },
  openai: {
    name: 'OpenAI',
    base: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    envKey: 'OPENAI_API_KEY',
  },
};

class AIConnector {
  constructor() {
    this.provider = 'grok';
    this.history = [];
  }

  setProvider(p) {
    if (PROVIDERS[p]) this.provider = p;
    return this.provider;
  }

  getProvider() { return this.provider; }

  listProviders() {
    return Object.entries(PROVIDERS).map(([id, p]) => ({
      id,
      name: p.name,
      hasKey: !!process.env[p.envKey],
    }));
  }

  /** Core call. Returns { ok, text, error } */
  async ask(prompt, { system, maxTokens = 512 } = {}) {
    const p = PROVIDERS[this.provider];
    if (!p) return { ok: false, error: 'Unknown provider' };
    const key = process.env[p.envKey];
    if (!key) return { ok: false, error: `No API key for ${p.name} (set ${p.envKey})` };

    try {
      let res, data;
      if (this.provider === 'claude') {
        res = await fetch(`${p.base}/messages`, {
          method: 'POST',
          headers: {
            'x-api-key': key,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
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

      // OpenAI-compatible (Grok, OpenAI)
      res = await fetch(`${p.base}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'content-type': 'application/json',
        },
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

  /** Trading-specific helpers */
  async analyzeSymbol(sym, ltp, changePct) {
    const prompt = `Analyze ${sym} for a short-term trade. Current price ₹${ltp}, change ${changePct}%. Give bias (BUY/SELL/NEUTRAL), key levels, and one risk. Keep under 80 words.`;
    return this.ask(prompt);
  }

  async suggestScalp(sym, ltp) {
    const prompt = `For a quick scalp on ${sym} at ₹${ltp}, suggest a profit target (in rupees per share) and stop. Reply with two numbers only: profit stop.`;
    return this.ask(prompt);
  }

  async explainVolume(sym, volumeNote) {
    const prompt = `Explain volume action on ${sym}: ${volumeNote}. One sentence.`;
    return this.ask(prompt);
  }

  getHistory() { return this.history.slice(-20); }
}

module.exports = { AIConnector, PROVIDERS };
