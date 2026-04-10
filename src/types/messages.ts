export interface InitTabMessage {
  type: 'INIT_TAB';
  tabId: number;
  url: string;
}

export interface SendMessageMessage {
  type: 'SEND_MESSAGE';
  tabId: number;
  text: string;
}

export interface ClearSessionMessage {
  type: 'CLEAR_SESSION';
  tabId: number;
}

export type RequestMessage =
  | InitTabMessage
  | SendMessageMessage
  | ClearSessionMessage;

export interface InitTabResponse {
  status: 'new' | 'restored';
  summary?: string;
  history: ChatMessage[];
  error?: string;
}

export interface SendMessageResponse {
  reply: string;
  error?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface FetchedContent {
  contentType: 'youtube' | 'article' | 'documentation' | 'unknown';
  text: string;
  url: string;
}

export interface Settings {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  baseUrl: 'https://api.z.ai/api/coding/paas/v4',
  model: 'glm-4.5-air',
};
