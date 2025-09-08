// electron/preload.ts
import { contextBridge, ipcRenderer } from "electron";
const filedriftAPI = {
    setRole: (role) => ipcRenderer.invoke("role:set", role),
    getPeers: () => ipcRenderer.invoke("peers:get"),
    onPeers: (callback) => {
        // Remove existing listeners to prevent duplicates
        ipcRenderer.removeAllListeners("peers:update");
        ipcRenderer.on("peers:update", (_event, peers) => {
            callback(peers);
        });
    },
    // Receiver actions
    requestSend: (peerId) => ipcRenderer.invoke("receiver:requestSend", { peerId }),
    // Sender actions
    onIncomingRequest: (callback) => {
        ipcRenderer.removeAllListeners("incoming:request");
        ipcRenderer.on("incoming:request", (_event, request) => {
            callback(request);
        });
    },
    acceptRequest: (requestId) => ipcRenderer.invoke("sender:accept", { requestId }),
    // Transfer monitoring
    onTransferProgress: (callback) => {
        ipcRenderer.removeAllListeners("transfer:progress");
        ipcRenderer.on("transfer:progress", (_event, progress) => {
            callback(progress);
        });
    },
    onTransferComplete: (callback) => {
        ipcRenderer.removeAllListeners("transfer:complete");
        ipcRenderer.on("transfer:complete", (_event, complete) => {
            callback(complete);
        });
    },
};
// Expose the API to the renderer process
contextBridge.exposeInMainWorld("filedrift", filedriftAPI);
