"use strict";
const electron = require("electron");
const filedriftAPI = {
  setRole: (role) => electron.ipcRenderer.invoke("role:set", role),
  getPeers: () => electron.ipcRenderer.invoke("peers:get"),
  onPeers: (callback) => {
    electron.ipcRenderer.removeAllListeners("peers:update");
    electron.ipcRenderer.on("peers:update", (_event, peers) => {
      callback(peers);
    });
  },
  // Receiver actions
  requestSend: (peerId) => electron.ipcRenderer.invoke("receiver:requestSend", { peerId }),
  // Sender actions
  onIncomingRequest: (callback) => {
    electron.ipcRenderer.removeAllListeners("incoming:request");
    electron.ipcRenderer.on("incoming:request", (_event, request) => {
      callback(request);
    });
  },
  acceptRequest: (requestId) => electron.ipcRenderer.invoke("sender:accept", { requestId }),
  // Transfer monitoring
  onTransferProgress: (callback) => {
    electron.ipcRenderer.removeAllListeners("transfer:progress");
    electron.ipcRenderer.on("transfer:progress", (_event, progress) => {
      callback(progress);
    });
  },
  onTransferComplete: (callback) => {
    electron.ipcRenderer.removeAllListeners("transfer:complete");
    electron.ipcRenderer.on("transfer:complete", (_event, complete) => {
      callback(complete);
    });
  }
};
electron.contextBridge.exposeInMainWorld("filedrift", filedriftAPI);
