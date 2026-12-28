// The browser's data files say window.HC = ...; on the server the same name points at Node's own global object.
globalThis.window ||= globalThis;
