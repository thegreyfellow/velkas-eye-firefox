interface BrowserStorageArea {
  get(keys: string | string[]): Promise<Record<string, any>>;
  set(items: Record<string, any>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

interface BrowserTabsTab {
  id?: number;
  url?: string;
}

interface BrowserTabs {
  query(queryInfo: { active: boolean; currentWindow: boolean }): Promise<BrowserTabsTab[]>;
}

interface BrowserStorage {
  local: BrowserStorageArea;
  session: BrowserStorageArea;
}

interface BrowserRuntime {
  sendMessage(message: any): Promise<any>;
  onMessage: {
    addListener(callback: (message: any, sender: any, sendResponse: (response?: any) => void) => boolean | void): void;
  };
}

declare var browser: {
  storage: BrowserStorage;
  tabs: BrowserTabs;
  runtime: BrowserRuntime;
};
