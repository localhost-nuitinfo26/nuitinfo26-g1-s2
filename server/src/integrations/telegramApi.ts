/** Appels directs à la Bot API Telegram avec fetch (pas de bibliothèque). */

export interface InlineButton {
  text: string;
  callback_data: string;
}

export class TelegramApi {
  lastOkAt: string | null = null;
  lastError: string | null = null;

  constructor(
    private token: string | undefined,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  get configured() {
    return Boolean(this.token);
  }

  async call<T = unknown>(method: string, body: Record<string, unknown>): Promise<T> {
    if (!this.token) throw new Error('TELEGRAM_BOT_TOKEN manquant');
    const res = await this.fetchImpl(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const json = (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as { ok: boolean; result?: T; description?: string };
    if (!json.ok) {
      this.lastError = `${method} : ${json.description ?? 'erreur'}`;
      throw new Error(this.lastError);
    }
    this.lastOkAt = new Date().toISOString();
    return json.result as T;
  }

  sendMessage(chatId: number, text: string, buttons?: InlineButton[][]) {
    return this.call<{ message_id: number }>('sendMessage', {
      chat_id: chatId,
      text,
      ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    });
  }

  sendPhoto(chatId: number, fileId: string, caption: string, buttons?: InlineButton[][]) {
    return this.call<{ message_id: number }>('sendPhoto', {
      chat_id: chatId,
      photo: fileId,
      caption: caption.slice(0, 1000),
      ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    });
  }

  sendVideo(chatId: number, fileId: string, caption: string, buttons?: InlineButton[][]) {
    return this.call<{ message_id: number }>('sendVideo', {
      chat_id: chatId,
      video: fileId,
      caption: caption.slice(0, 1000),
      ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    });
  }

  /** Adresse de téléchargement d'un fichier hébergé par Telegram (valable au moins une heure). Elle contient le jeton : jamais envoyée au navigateur. */
  async fileUrl(fileId: string): Promise<string> {
    const file = await this.call<{ file_path?: string }>('getFile', { file_id: fileId });
    if (!file.file_path) throw new Error('getFile sans file_path');
    return `https://api.telegram.org/file/bot${this.token}/${file.file_path}`;
  }

  /** Lit un fichier Telegram (adresse donnée par fileUrl), éventuellement par morceau (en-tête Range). */
  openFile(url: string, range: string | undefined, signal: AbortSignal) {
    return this.fetchImpl(url, { headers: range ? { range } : {}, signal });
  }

  answerCallback(callbackQueryId: string, text?: string) {
    return this.call('answerCallbackQuery', { callback_query_id: callbackQueryId, ...(text ? { text } : {}) });
  }

  removeButtons(chatId: number, messageId: number) {
    return this.call('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } });
  }

  async downloadFile(fileId: string): Promise<Buffer> {
    const file = await this.call<{ file_path?: string }>('getFile', { file_id: fileId });
    if (!file.file_path) throw new Error('getFile sans file_path');
    const res = await this.fetchImpl(`https://api.telegram.org/file/bot${this.token}/${file.file_path}`, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`Téléchargement Telegram : HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  setWebhook(url: string, secretToken: string | undefined) {
    return this.call('setWebhook', {
      url,
      ...(secretToken ? { secret_token: secretToken } : {}),
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false,
    });
  }
}
