export interface BrowserTab {
  id?: number;
  windowId?: number;
  url?: string;
  title?: string;
  active?: boolean;
  discarded?: boolean;
}

interface WebExtensionApi {
  action: {
    onClicked: {
      addListener: (listener: () => void) => void;
    };
  };
  runtime: {
    getURL: (path: string) => string;
  };
  permissions?: {
    contains: (permissions: { permissions: string[] }) => Promise<boolean>;
    request: (permissions: { permissions: string[] }) => Promise<boolean>;
  };
  tabs: {
    create: (createProperties: { url: string }) => Promise<unknown> | void;
    query?: (queryInfo: Record<string, unknown>) => Promise<BrowserTab[]>;
    update?: (tabId: number, updateProperties: { active?: boolean }) => Promise<unknown>;
    discard?: (tabIds: number | number[]) => Promise<unknown>;
    remove?: (tabIds: number | number[]) => Promise<void>;
  };
  windows?: {
    update: (windowId: number, updateInfo: { focused?: boolean }) => Promise<unknown>;
  };
}

declare global {
  var browser: WebExtensionApi | undefined;
  var chrome: WebExtensionApi | undefined;
}

export {};
