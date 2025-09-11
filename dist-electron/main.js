// electron/main.ts (TypeScript)
import { app, BrowserWindow, ipcMain, dialog } from "electron";
import path from "path";
import net from "net";
import os from "os";
import fs from "fs";
import bonjour from "bonjour";
import crypto from "crypto";
import { fileURLToPath } from 'url';
import { dirname } from 'path';
// import pkg from 'electron-updater';
// const { autoUpdater } = pkg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
let mainWindow = null;
const DEVICE_ID = getOrCreateDeviceId();
const DEVICE_NAME = os.hostname();
const SERVICE_TYPE = "filedrift";
const peers = new Map(); // discovered senders
let bon = bonjour();
let controlServer = null; // for sender role
let bonService = null;
const pendingRequests = new Map(); // requestId -> { receiverHost, receiverPort, from }
// On app ready
// autoUpdater.checkForUpdatesAndNotify();
// autoUpdater.on("update-available", () => {
//   dialog.showMessageBox({
//     type: "info",
//     title: "Update Available",
//     message: "A new version of FileDrift is downloading..."
//   });
// });
// autoUpdater.on("update-downloaded", () => {
//   dialog.showMessageBox({
//     type: "info",
//     title: "Update Ready",
//     message: "Install now?",
//     buttons: ["Restart", "Later"]
//   }).then(result => {
//     if (result.response === 0) autoUpdater.quitAndInstall();
//   });
// });
function getOrCreateDeviceId() {
    const deviceIdPath = path.join(app.getPath("userData"), "device-id");
    try {
        if (!fs.existsSync(deviceIdPath)) {
            const newId = crypto.randomUUID();
            fs.writeFileSync(deviceIdPath, newId, "utf8");
            return newId;
        }
        return fs.readFileSync(deviceIdPath, "utf8").trim();
    }
    catch (error) {
        console.error("Failed to read/write device ID:", error);
        return crypto.randomUUID();
    }
}
function getLocalIPv4() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        const addresses = interfaces[name];
        if (!addresses)
            continue;
        for (const addr of addresses) {
            if (addr.family === "IPv4" && !addr.internal && addr.address !== "127.0.0.1") {
                return addr.address;
            }
        }
    }
    return "127.0.0.1";
}
const createWindow = () => {
    mainWindow = new BrowserWindow({
        width: 1000,
        height: 800,
        webPreferences: {
            preload: path.join(__dirname, "preload.mjs"), // Note: should be .js in production
            nodeIntegration: false,
            contextIsolation: true,
        },
    });
    if (process.env.NODE_ENV === "development") {
        mainWindow.loadURL("http://localhost:5173");
    }
    else {
        mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
    }
    mainWindow.on("closed", () => {
        mainWindow = null;
    });
};
// --- Bonjour browsing: always run so receivers see senders
function startBrowsing() {
    console.log("Starting Bonjour browsing for service type:", SERVICE_TYPE);
    const browser = bon.find({ type: SERVICE_TYPE });
    browser.on("up", (service) => {
        console.log("Service discovered:", service.name, service.host);
        const txt = service.txt || {};
        if (txt.role !== "sender") {
            console.log("Ignoring non-sender service:", service.name);
            return;
        }
        const id = txt.deviceId || `${service.name}-${service.host}`;
        const host = (service.addresses || []).find((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a) && !a.startsWith("127.")) || service.host;
        const peer = { id, name: service.name, host, port: service.port, txt };
        peers.set(id, peer);
        console.log("Added peer:", peer);
        mainWindow?.webContents.send("peers:update", Array.from(peers.values()));
    });
    browser.on("down", (service) => {
        console.log("Service went down:", service.name);
        // Remove matching peer by deviceId or name/host combination
        for (const [key, peer] of peers) {
            if (peer.name === service.name && peer.host === service.host) {
                peers.delete(key);
                console.log("Removed peer:", peer);
                break;
            }
        }
        mainWindow?.webContents.send("peers:update", Array.from(peers.values()));
    });
}
// --- Control server for sender role (answer incoming requests)
function startControlServerForSender() {
    if (controlServer) {
        const address = controlServer.address();
        if (address && typeof address === "object") {
            return Promise.resolve(address.port);
        }
    }
    return new Promise((resolve, reject) => {
        controlServer = net.createServer((socket) => {
            console.log("Control server: new connection from", socket.remoteAddress);
            let buffer = Buffer.alloc(0);
            const timeout = setTimeout(() => {
                console.log("Control socket timeout");
                socket.destroy();
            }, 5000); // 5 second timeout
            socket.on("data", (chunk) => {
                buffer = Buffer.concat([buffer, chunk]);
                // Try to parse complete JSON message
                try {
                    const message = JSON.parse(buffer.toString());
                    clearTimeout(timeout);
                    if (message.type === "REQUEST_SEND") {
                        const reqId = message.requestId;
                        pendingRequests.set(reqId, {
                            receiverHost: message.receiverHost,
                            receiverPort: message.receiverPort,
                            fromName: message.fromName,
                        });
                        console.log("Received file request:", reqId, "from", message.fromName);
                        // Notify renderer about incoming request
                        mainWindow?.webContents.send("incoming:request", {
                            requestId: reqId,
                            fromName: message.fromName,
                            receiverHost: message.receiverHost,
                            receiverPort: message.receiverPort,
                        });
                        socket.end();
                    }
                }
                catch (error) {
                    // JSON not complete yet, wait for more data
                    if (buffer.length > 1024) { // Prevent memory attacks
                        console.error("Control message too large, closing connection");
                        clearTimeout(timeout);
                        socket.destroy();
                    }
                }
            });
            socket.on("error", (error) => {
                console.error("Control socket error:", error);
                clearTimeout(timeout);
            });
            socket.on("close", () => {
                clearTimeout(timeout);
            });
        });
        controlServer.on("error", (error) => {
            console.error("Control server error:", error);
            reject(error);
        });
        controlServer.listen(0, "0.0.0.0", () => {
            const address = controlServer.address();
            if (address && typeof address === "object") {
                const port = address.port;
                console.log("Control server listening on port:", port);
                resolve(port);
            }
            else {
                reject(new Error("Failed to get control server port"));
            }
        });
    });
}
function publishBonjourService(port) {
    // Stop previous service
    try {
        if (bonService) {
            bonService.stop();
            bonService = null;
        }
    }
    catch (error) {
        console.error("Error stopping previous Bonjour service:", error);
    }
    console.log("Publishing Bonjour service on port:", port);
    bonService = bon.publish({
        name: DEVICE_NAME,
        type: SERVICE_TYPE,
        port,
        txt: {
            deviceId: DEVICE_ID,
            role: "sender",
            name: DEVICE_NAME
        },
    });
    bonService.on("error", (error) => {
        console.error("Bonjour service error:", error);
    });
}
// --- Sender accepts a request -> pick file & stream
ipcMain.handle("sender:accept", async (_event, { requestId }) => {
    const pending = pendingRequests.get(requestId);
    if (!pending) {
        throw new Error("Request not found");
    }
    // Ask user to pick file
    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ["openFile"],
        title: "Select file to send",
        buttonLabel: "Send This File"
    });
    if (result.canceled || result.filePaths.length === 0) {
        throw new Error("No file selected");
    }
    const filePath = result.filePaths[0];
    const stat = fs.statSync(filePath);
    const fileName = path.basename(filePath);
    const totalBytes = stat.size;
    console.log("Sending file:", fileName, "Size:", totalBytes, "bytes");
    const { receiverHost, receiverPort } = pending;
    return new Promise((resolve, reject) => {
        const socket = net.connect(receiverPort, receiverHost, () => {
            console.log("Connected to receiver:", receiverHost, receiverPort);
            // Send header with metadata
            const header = JSON.stringify({ fileName, totalBytes }) + "\n\n";
            socket.write(header);
            const readStream = fs.createReadStream(filePath);
            let sentBytes = 0;
            readStream.on("data", (chunk) => {
                sentBytes += chunk.length;
                mainWindow?.webContents.send("transfer:progress", {
                    direction: "out",
                    requestId,
                    bytesSent: sentBytes,
                    totalBytes
                });
            });
            readStream.on("error", (error) => {
                console.error("Read stream error:", error);
                socket.destroy();
                reject(error);
            });
            readStream.on("end", () => {
                console.log("File read complete");
            });
            readStream.pipe(socket, { end: true });
        });
        socket.on("close", () => {
            console.log("Transfer socket closed");
            pendingRequests.delete(requestId);
            mainWindow?.webContents.send("transfer:complete", {
                requestId,
                direction: "out"
            });
            resolve();
        });
        socket.on("error", (error) => {
            console.error("Transfer socket error:", error);
            reject(error);
        });
    });
});
// --- Receiver initiates handshake: create data server + send REQUEST_SEND to sender
ipcMain.handle("receiver:requestSend", async (_event, { peerId }) => {
    const peer = peers.get(peerId);
    if (!peer) {
        throw new Error("Peer not found");
    }
    console.log("Requesting file from peer:", peer.name);
    const dataServer = net.createServer();
    const requestId = crypto.randomUUID();
    return new Promise((resolve, reject) => {
        dataServer.on("connection", (socket) => {
            console.log("Receiver: incoming file connection");
            let headerBuffer = Buffer.alloc(0);
            let headerParsed = false;
            let writeStream = null;
            let receivedBytes = 0;
            let totalBytes = 0;
            let fileName = "received.bin";
            let tempFilePath = "";
            let finalFilePath = "";
            socket.on("data", (chunk) => {
                if (!headerParsed) {
                    headerBuffer = Buffer.concat([headerBuffer, chunk]);
                    const headerEndIndex = headerBuffer.indexOf("\n\n");
                    if (headerEndIndex !== -1) {
                        const headerPart = headerBuffer.slice(0, headerEndIndex).toString();
                        try {
                            const metadata = JSON.parse(headerPart);
                            fileName = sanitizeFilename(metadata.fileName || fileName);
                            totalBytes = metadata.totalBytes || 0;
                            console.log("Receiving file:", fileName, "Size:", totalBytes, "bytes");
                        }
                        catch (error) {
                            console.error("Invalid header JSON:", error);
                        }
                        const downloadsPath = app.getPath("downloads");
                        tempFilePath = path.join(downloadsPath, fileName + ".part");
                        finalFilePath = path.join(downloadsPath, fileName);
                        writeStream = fs.createWriteStream(tempFilePath);
                        // Process remaining data after header
                        const remainingData = headerBuffer.slice(headerEndIndex + 2);
                        if (remainingData.length > 0) {
                            writeStream.write(remainingData);
                            receivedBytes += remainingData.length;
                            mainWindow?.webContents.send("transfer:progress", {
                                direction: "in",
                                requestId,
                                bytesReceived: receivedBytes,
                                totalBytes
                            });
                        }
                        headerParsed = true;
                    }
                }
                else {
                    if (writeStream) {
                        writeStream.write(chunk);
                        receivedBytes += chunk.length;
                        mainWindow?.webContents.send("transfer:progress", {
                            direction: "in",
                            requestId,
                            bytesReceived: receivedBytes,
                            totalBytes
                        });
                    }
                }
            });
            socket.on("end", () => {
                console.log("File transfer completed");
                if (writeStream) {
                    writeStream.end();
                    try {
                        // Move from temp to final location
                        fs.renameSync(tempFilePath, finalFilePath);
                        mainWindow?.webContents.send("transfer:complete", {
                            requestId,
                            direction: "in",
                            fileName: fileName,
                            totalBytes: totalBytes,
                            savePath: finalFilePath
                        });
                    }
                    catch (error) {
                        console.error("Failed to move file to final location:", error);
                    }
                }
                dataServer.close();
            });
            socket.on("error", (error) => {
                console.error("Data socket error:", error);
                if (writeStream) {
                    writeStream.destroy();
                }
                dataServer.close();
            });
        });
        dataServer.listen(0, "0.0.0.0", () => {
            const address = dataServer.address();
            if (!address || typeof address !== "object") {
                reject(new Error("Failed to get data server address"));
                return;
            }
            const port = address.port;
            const host = getLocalIPv4();
            console.log("Data server listening on:", host, port);
            // Send handshake to sender's control port
            const controlSocket = net.connect(peer.port, peer.host, () => {
                const payload = JSON.stringify({
                    type: "REQUEST_SEND",
                    requestId,
                    receiverHost: host,
                    receiverPort: port,
                    fromName: DEVICE_NAME,
                });
                controlSocket.write(payload);
                controlSocket.end();
                console.log("Handshake sent to sender");
                resolve({ requestId });
            });
            controlSocket.on("error", (error) => {
                console.error("Control socket error:", error);
                dataServer.close();
                reject(error);
            });
        });
        dataServer.on("error", (error) => {
            console.error("Data server error:", error);
            reject(error);
        });
    });
});
// Helper function to sanitize filenames
function sanitizeFilename(name) {
    return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").slice(0, 200);
}
// IPC handlers
ipcMain.handle("peers:get", () => Array.from(peers.values()));
ipcMain.handle("role:set", async (_event, role) => {
    console.log("Setting role to:", role);
    if (role === "send") {
        try {
            const port = await startControlServerForSender();
            publishBonjourService(port);
            return { published: true, port };
        }
        catch (error) {
            console.error("Failed to start sender role:", error);
            throw error;
        }
    }
    else {
        // Stop advertising when switching to receiver
        try {
            if (bonService) {
                bonService.stop();
                bonService = null;
            }
        }
        catch (error) {
            console.error("Error stopping Bonjour service:", error);
        }
        try {
            if (controlServer) {
                controlServer.close();
                controlServer = null;
            }
        }
        catch (error) {
            console.error("Error stopping control server:", error);
        }
        return { published: false };
    }
});
// App lifecycle
app.whenReady().then(() => {
    createWindow();
    startBrowsing(); // Always browse for available senders
});
app.on("window-all-closed", () => {
    // Cleanup
    try {
        if (bonService)
            bonService.stop();
    }
    catch (error) {
        console.error("Error stopping Bonjour service:", error);
    }
    try {
        if (controlServer)
            controlServer.close();
    }
    catch (error) {
        console.error("Error stopping control server:", error);
    }
    try {
        bon.destroy();
    }
    catch (error) {
        console.error("Error destroying Bonjour:", error);
    }
    if (process.platform !== "darwin") {
        app.quit();
    }
});
app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});
