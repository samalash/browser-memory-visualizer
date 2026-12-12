interface WebExtensionApi {
  action: {
    onClicked: {
      addListener: (listener: () => void) => void;
    };
  };
  runtime: {
    getURL: (path: string) => string;
  };
  tabs: {
    create: (createProperties: { url: string }) => Promise<unknown> | void;
  };
}

declare global {
  var browser: WebExtensionApi | undefined;
  var chrome: WebExtensionApi | undefined;
}

export {};
