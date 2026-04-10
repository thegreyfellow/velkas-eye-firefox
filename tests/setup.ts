import { vi } from 'vitest';

function createStorageArea() {
  const store: Record<string, any> = {};

  return {
    store,
    async get(keys: string | string[]): Promise<Record<string, any>> {
      const keyList = Array.isArray(keys) ? keys : [keys];
      const result: Record<string, any> = {};
      for (const key of keyList) {
        if (key in store) result[key] = store[key];
      }
      return result;
    },
    async set(items: Record<string, any>): Promise<void> {
      Object.assign(store, items);
    },
    async remove(keys: string | string[]): Promise<void> {
      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const key of keyList) {
        delete store[key];
      }
    },
    clear() {
      for (const key of Object.keys(store)) {
        delete store[key];
      }
    },
  };
}

const localArea = createStorageArea();
const sessionArea = createStorageArea();

const browserMock = {
  storage: {
    local: localArea,
    session: sessionArea,
  },
  tabs: {
    query: vi.fn(),
  },
  runtime: {
    sendMessage: vi.fn(),
    onMessage: {
      addListener: vi.fn(),
    },
  },
};

(globalThis as any).browser = browserMock;

beforeEach(() => {
  localArea.clear();
  sessionArea.clear();
  vi.restoreAllMocks();
});
