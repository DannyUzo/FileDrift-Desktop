// electron/preload.ts
import { contextBridge, ipcRenderer } from "electron";

export interface Peer {
  id: string;
  name: string;
  host: string;
  port: number;
  txt: Record<string, any>;
}

export interface IncomingRequest {
  requestId: string;
  fromName: string;
  receiverHost: string;
  receiverPort: number;
}

export interface TransferProgress {
  direction: "in" | "out";
  requestId: string;
  bytesSent?: number;
  bytesReceived?: number;
  totalBytes: number;
}

export interface TransferComplete {
  requestId: string;
  direction: "in" | "out";
  savePath?: string;
}

export interface FileDriftAPI {
  // Role management
  setRole: (role: "send" | "receive") => Promise<{ published: boolean; port?: number }>;
  
  // Peer discovery
  getPeers: () => Promise<Peer[]>;
  onPeers: (callback: (peers: Peer[]) => void) => void;
  
  // Receiver actions
  requestSend: (peerId: string) => Promise<{ requestId: string }>;
  
  // Sender actions
  onIncomingRequest: (callback: (request: IncomingRequest) => void) => void;
  acceptRequest: (requestId: string) => Promise<void>;
  
  // Transfer monitoring
  onTransferProgress: (callback: (progress: TransferProgress) => void) => void;
  onTransferComplete: (callback: (complete: TransferComplete) => void) => void;
}

const filedriftAPI: FileDriftAPI = {
  setRole: (role: "send" | "receive") => ipcRenderer.invoke("role:set", role),
  
  getPeers: () => ipcRenderer.invoke("peers:get"),
  
  onPeers: (callback: (peers: Peer[]) => void) => {
    // Remove existing listeners to prevent duplicates
    ipcRenderer.removeAllListeners("peers:update");
    ipcRenderer.on("peers:update", (_event, peers: Peer[]) => {
      callback(peers);
    });
  },

  // Receiver actions
  requestSend: (peerId: string) => 
    ipcRenderer.invoke("receiver:requestSend", { peerId }),

  // Sender actions
  onIncomingRequest: (callback: (request: IncomingRequest) => void) => {
    ipcRenderer.removeAllListeners("incoming:request");
    ipcRenderer.on("incoming:request", (_event, request: IncomingRequest) => {
      callback(request);
    });
  },
  
  acceptRequest: (requestId: string) => 
    ipcRenderer.invoke("sender:accept", { requestId }),

  // Transfer monitoring
  onTransferProgress: (callback: (progress: TransferProgress) => void) => {
    ipcRenderer.removeAllListeners("transfer:progress");
    ipcRenderer.on("transfer:progress", (_event, progress: TransferProgress) => {
      callback(progress);
    });
  },
  
  onTransferComplete: (callback: (complete: TransferComplete) => void) => {
    ipcRenderer.removeAllListeners("transfer:complete");
    ipcRenderer.on("transfer:complete", (_event, complete: TransferComplete) => {
      callback(complete);
    });
  },
};

// Expose the API to the renderer process
contextBridge.exposeInMainWorld("filedrift", filedriftAPI);

// Type declaration for the global window object
declare global {
  interface Window {
    filedrift: {
      setRole: (role: "send" | "receive") => Promise<{ published: boolean; port?: number }>;
      getPeers: () => Promise<Peer[]>;
      onPeers: (callback: (peers: Peer[]) => void) => void;
      requestSend: (peerId: string) => Promise<{ requestId: string }>;
      onIncomingRequest: (callback: (request: IncomingRequest) => void) => void;
      acceptRequest: (requestId: string) => Promise<void>;
      onTransferProgress: (callback: (progress: TransferProgress) => void) => void;
      onTransferComplete: (callback: (complete: any) => void) => void;
    };
  }
}