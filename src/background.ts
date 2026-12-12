const extApi = globalThis.browser ?? globalThis.chrome;

extApi?.action.onClicked.addListener(() => {
  const url = extApi.runtime.getURL('index.html');
  extApi.tabs.create({ url });
});

export {};
