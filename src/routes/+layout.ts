// The whole app is client-rendered: the map, GPS and route state all need the browser.
// Server endpoints under /api still run on the server (that's where API keys live).
export const ssr = false;
