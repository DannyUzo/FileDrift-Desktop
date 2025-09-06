import { useEffect, useState } from "react";
import "./App.css";

interface Peer {
  id: string;
  name: string;
  host: string;
  port: number;
  txt: Record<string, any>;
}

interface IncomingRequest {
  requestId: string;
  fromName: string;
  receiverHost: string;
  receiverPort: number;
}

interface TransferProgress {
  direction: "in" | "out";
  requestId: string;
  bytesSent?: number;
  bytesReceived?: number;
  totalBytes: number;
  fileName?: string;
}

interface ReceivedFile {
  id: string;
  name: string;
  size: number;
  receivedAt: string;
  savePath: string;
  fromName: string;
}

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

export default function App() {
  const [role, setRole] = useState<"send" | "receive" | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<IncomingRequest[]>([]);
  const [transfers, setTransfers] = useState<TransferProgress[]>([]);
  const [receivedFiles, setReceivedFiles] = useState<ReceivedFile[]>([]);
  const [isSettingRole, setIsSettingRole] = useState(false);

  useEffect(() => {
    if (!window.filedrift) {
      console.error("FileDrift API not available");
      console.log(window.filedrift);
      return;
    }

    // Set up event listeners
    window.filedrift.onPeers((peerList: Peer[]) => {
      console.log("Peers updated:", peerList);
      setPeers(peerList);
    });

    window.filedrift.onIncomingRequest((request: IncomingRequest) => {
      console.log("Incoming request:", request);
      setIncomingRequests((prev) => [...prev, request]);
    });

    window.filedrift.onTransferProgress((progress: TransferProgress) => {
      console.log("Transfer progress:", progress);
      setTransfers((prev) => {
        const existing = prev.findIndex(t => 
          t.requestId === progress.requestId && t.direction === progress.direction
        );
        if (existing >= 0) {
          const updated = [...prev];
          updated[existing] = progress;
          return updated;
        }
        return [...prev, progress];
      });
    });

    window.filedrift.onTransferComplete((complete: any) => {
      console.log("Transfer complete:", complete);
      setTransfers((prev) => 
        prev.filter(t => !(t.requestId === complete.requestId && t.direction === complete.direction))
      );
      
      if (complete.direction === "in" && complete.savePath) {
        // Add to received files list
        const newFile: ReceivedFile = {
          id: complete.requestId,
          name: complete.fileName || "Unknown File",
          size: complete.totalBytes || 0,
          receivedAt: new Date().toLocaleString(),
          savePath: complete.savePath,
          fromName: complete.fromName || "Unknown Sender"
        };
        setReceivedFiles((prev) => [newFile, ...prev]);
        
        alert(`File received and saved to: ${complete.savePath}`);
      } else if (complete.direction === "out") {
        alert(`File sent successfully!`);
      }
    });

    // Load initial peers
    window.filedrift.getPeers().then((peerList: Peer[]) => {
      setPeers(peerList);
    }).catch((error) => {
      console.error("Failed to get initial peers:", error);
    });
  }, []);

  const handleChooseRole = async (selectedRole: "send" | "receive") => {
    if (!window.filedrift) return;
    
    setIsSettingRole(true);
    try {
      const result = await window.filedrift.setRole(selectedRole);
      setRole(selectedRole);
      console.log("Role set successfully:", result);
    } catch (error) {
      console.error("Failed to set role:", error);
      alert("Failed to set role: " + (error as Error).message);
    } finally {
      setIsSettingRole(false);
    }
  };

  const handleRequestFile = async (peerId: string) => {
    if (!window.filedrift) return;
    
    try {
      const result = await window.filedrift.requestSend(peerId);
      alert(`File request sent! Request ID: ${result.requestId}`);
    } catch (error) {
      console.error("Failed to request file:", error);
      alert("Failed to request file: " + (error as Error).message);
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    if (!window.filedrift) return;
    
    try {
      await window.filedrift.acceptRequest(requestId);
      setIncomingRequests((prev) => 
        prev.filter(req => req.requestId !== requestId)
      );
    } catch (error) {
      console.error("Failed to accept request:", error);
      alert("Failed to accept request: " + (error as Error).message);
    }
  };

  const handleDeclineRequest = (requestId: string) => {
    setIncomingRequests((prev) => 
      prev.filter(req => req.requestId !== requestId)
    );
  };

  const handleOpenFile = (filePath: string) => {
    // This would typically open the file using system defaults
    if (navigator.platform.indexOf('Win') > -1) {
      // Windows
      window.open(`file:///${filePath}`, '_blank');
    } else {
      // macOS/Linux
      window.open(`file://${filePath}`, '_blank');
    }
  };

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const calculateProgress = (progress: TransferProgress): number => {
    const transferred = progress.bytesReceived || progress.bytesSent || 0;
    return progress.totalBytes > 0 ? Math.round((transferred / progress.totalBytes) * 100) : 0;
  };

  const getFileIcon = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    
    if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'].includes(ext)) {
      return (
        <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      );
    }
    
    if (['mp4', 'avi', 'mov', 'wmv', 'flv', 'webm'].includes(ext)) {
      return (
        <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
        </svg>
      );
    }
    
    if (['mp3', 'wav', 'flac', 'aac', 'ogg'].includes(ext)) {
      return (
        <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
        </svg>
      );
    }
    
    if (['pdf'].includes(ext)) {
      return (
        <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      );
    }
    
    if (['doc', 'docx', 'txt', 'rtf'].includes(ext)) {
      return (
        <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      );
    }
    
    // Default file icon
    return (
      <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
      </svg>
    );
  };

  if (!window.filedrift) {
    return (
      <div className="app-container">
        <div className="error-card">
          <div className="error-icon">
            <svg width="32" height="32" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.866-.833-2.598 0L3.268 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h1>FileDrift</h1>
          <p>FileDrift API is not available. Please make sure the app is running correctly.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <div className="main-content">
        {/* Header */}
        <div className="header">
          <div className="header-icon">
            <svg width="40" height="40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
            </svg>
          </div>
          <h1 className="header-title">
            FileDrift
          </h1>
          <p className="header-subtitle">
            Secure, lightning-fast file sharing over your local network
          </p>
        </div>

        {!role ? (
          <div className="role-selection">
            <div className="card">
              <h2>Choose Your Mode</h2>
              <p>Select your primary mode. You can switch between sending and receiving at any time.</p>
              
              <div className="role-buttons">
                <button
                  className={`role-button role-button-send ${isSettingRole ? 'disabled' : ''}`}
                  onClick={() => handleChooseRole("send")}
                  disabled={isSettingRole}
                >
                  <div className="role-button-icon">
                    <svg width="32" height="32" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16l-4-4m0 0l4-4m-4 4h18" />
                    </svg>
                  </div>
                  <h3>{isSettingRole ? "Setting up..." : "Primary Sender"}</h3>
                  <p>Focus on sharing your files with others</p>
                </button>

                <button
                  className={`role-button role-button-receive ${isSettingRole ? 'disabled' : ''}`}
                  onClick={() => handleChooseRole("receive")}
                  disabled={isSettingRole}
                >
                  <div className="role-button-icon">
                    <svg width="32" height="32" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                    </svg>
                  </div>
                  <h3>{isSettingRole ? "Setting up..." : "Primary Receiver"}</h3>
                  <p>Focus on getting files from others</p>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="content-section">
            {/* Status Card */}
            <div className="card">
              <div className="card-header">
                <div className="card-header-left">
                  <div className={`status-icon ${role === 'send' ? 'status-icon-send' : 'status-icon-receive'}`}>
                    <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      {role === 'send' ? (
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16l-4-4m0 0l4-4m-4 4h18" />
                      ) : (
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                      )}
                    </svg>
                  </div>
                  <div>
                    <h2>{role === 'send' ? 'Primary Sender' : 'Primary Receiver'}</h2>
                    <div className="status-indicator">
                      <div className="status-dot status-dot-active"></div>
                      <span>{role === 'send' ? 'Ready to share' : 'Scanning for devices'}</span>
                    </div>
                  </div>
                </div>
                <button className="switch-mode-btn" onClick={() => setRole(null)}>
                  Switch Mode
                </button>
              </div>
              
              <div className="info-box">
                {role === 'send' ? (
                  <p>🌟 Your device is now <strong>discoverable</strong> on the network. Other devices can find you and request files. You can also request files from other senders.</p>
                ) : (
                  <p>🔍 Scanning for available devices on your network. Click on any sender to request a file transfer. You can also accept incoming requests to send your own files.</p>
                )}
              </div>
            </div>

            {/* Available Peers - Show for both modes */}
            {peers.length > 0 && (
              <div className="card">
                <div className="section-header">
                  <div className="section-icon section-icon-peers">
                    <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                  <h3>Available Devices</h3>
                  <div className="badge">{peers.length}</div>
                </div>
                
                <div className="peers-list">
                  {peers.map((peer) => (
                    <div key={peer.id} className="peer-item">
                      <div className="peer-info">
                        <div className="avatar avatar-peer">
                          {peer.name[0]?.toUpperCase() || "?"}
                        </div>
                        <div>
                          <p className="peer-name">{peer.name}</p>
                          <p className="peer-details">{peer.host}:{peer.port}</p>
                        </div>
                      </div>
                      <button
                        className="btn btn-request"
                        onClick={() => handleRequestFile(peer.id)}
                      >
                        <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        Request File
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Incoming Requests - Show for both modes */}
            {incomingRequests.length > 0 && (
              <div className="card">
                <div className="section-header">
                  <div className="section-icon section-icon-requests">
                    <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-5 5-5-5h5v-9a1 1 0 112 0v9z" />
                    </svg>
                  </div>
                  <h3>Incoming Requests</h3>
                  <div className="badge">{incomingRequests.length}</div>
                </div>
                
                <div className="requests-list">
                  {incomingRequests.map((request) => (
                    <div key={request.requestId} className="request-item">
                      <div className="request-info">
                        <div className="avatar">
                          {request.fromName[0]?.toUpperCase() || "?"}
                        </div>
                        <div>
                          <p className="request-name">{request.fromName}</p>
                          <p className="request-details">
                            wants to receive a file • {request.receiverHost}:{request.receiverPort}
                          </p>
                        </div>
                      </div>
                      <div className="request-actions">
                        <button
                          className="btn btn-accept"
                          onClick={() => handleAcceptRequest(request.requestId)}
                        >
                          Accept
                        </button>
                        <button
                          className="btn btn-decline"
                          onClick={() => handleDeclineRequest(request.requestId)}
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Received Files - Show for both modes */}
            {receivedFiles.length > 0 && (
              <div className="card">
                <div className="section-header">
                  <div className="section-icon section-icon-files">
                    <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <h3>Received Files</h3>
                  <div className="badge">{receivedFiles.length}</div>
                </div>
                
                <div className="files-list">
                  {receivedFiles.map((file) => (
                    <div key={file.id} className="file-item">
                      <div className="file-info">
                        <div className="file-icon">
                          {getFileIcon(file.name)}
                        </div>
                        <div>
                          <p className="file-name">{file.name}</p>
                          <div className="file-meta">
                            {formatBytes(file.size)} • {file.receivedAt}
                          </div>
                        </div>
                      </div>
                      <button
                        className="btn btn-open"
                        onClick={() => handleOpenFile(file.savePath)}
                        title="Open file location"
                      >
                        <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Empty states */}
            {peers.length === 0 && incomingRequests.length === 0 && receivedFiles.length === 0 && (
              <div className="card">
                <div className="empty-state">
                  <div className="empty-icon">
                    <svg width="48" height="48" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </div>
                  <h4>No activity yet</h4>
                  <p>Make sure other devices are running FileDrift on the same network</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Active Transfers */}
        {transfers.length > 0 && (
          <div className="card">
            <div className="section-header">
              <div className="section-icon section-icon-transfers">
                <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <h3>Active Transfers</h3>
              <div className="badge">{transfers.length}</div>
            </div>
            
            <div className="transfers-list">
              {transfers.map((transfer) => {
                const progress = calculateProgress(transfer);
                const transferred = transfer.bytesReceived || transfer.bytesSent || 0;
                const isReceiving = transfer.direction === "in";
                
                return (
                  <div key={`${transfer.requestId}-${transfer.direction}`} className="transfer-item">
                    <div className="transfer-header">
                      <div className="transfer-info">
                        <div className={`transfer-icon ${isReceiving ? 'transfer-icon-receive' : 'transfer-icon-send'}`}>
                          {isReceiving ? (
                            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
                            </svg>
                          ) : (
                            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                            </svg>
                          )}
                        </div>
                        <div>
                          <span className="transfer-title">
                            {isReceiving ? "Receiving" : "Sending"} {transfer.fileName || "File"}
                          </span>
                          <p className="transfer-id">Transfer ID: {transfer.requestId.slice(0, 8)}...</p>
                        </div>
                      </div>
                      <div className="transfer-stats">
                        <div className="progress-percent">{progress}%</div>
                        <div className="transfer-size">
                          {formatBytes(transferred)} / {formatBytes(transfer.totalBytes)}
                        </div>
                      </div>
                    </div>
                    
                    <div className="progress-container">
                      <div className="progress-bar">
                        <div 
                          className={`progress-fill ${isReceiving ? 'progress-fill-receive' : 'progress-fill-send'}`}
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Floating Status Indicator */}
        {role && (
          <div className="floating-status">
            <div className="floating-status-content">
              <div className={`status-dot ${role === 'send' ? 'status-dot-send' : 'status-dot-receive'}`}></div>
              <span>
                {role === 'send' ? 'Primary Sender Active' : 'Primary Receiver Active'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}