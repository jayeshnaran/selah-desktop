const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("streamDeck", {
  look: () => ipcRenderer.invoke("stream-deck:look"),
  press: (id) => ipcRenderer.invoke("stream-deck:press", id),
  copy: (text) => ipcRenderer.invoke("stream-deck:copy", text),
});
