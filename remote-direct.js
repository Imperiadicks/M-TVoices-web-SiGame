(() => {
    const chunkSize = 16 * 1024;
    const bufferedLimit = 1024 * 1024;

    async function encodeDescription(description) {
        const stream = new Blob([description.sdp]).stream().pipeThrough(new CompressionStream("gzip"));
        const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
        return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }

    async function decodeDescription(code, type) {
        const encoded = code.trim().replace(/-/g, "+").replace(/_/g, "/");
        const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        return { type, sdp: await new Response(stream).text() };
    }

    async function gatherDescription(peer, description) {
        await peer.setLocalDescription(description);
        if (peer.iceGatheringState !== "complete") {
            await new Promise(resolve => {
                const complete = () => {
                    clearTimeout(timeout);
                    peer.removeEventListener("icegatheringstatechange", changed);
                    resolve();
                };
                const changed = () => {
                    if (peer.iceGatheringState === "complete") complete();
                };
                const timeout = setTimeout(complete, 5000);
                peer.addEventListener("icegatheringstatechange", changed);
            });
        }
        return encodeDescription(peer.localDescription);
    }

    function wrapChannel(peer, channel, { pack, unpack }) {
        const events = new EventTarget();
        let sending = Promise.resolve();
        let frameSize = 0;
        let received = 0;
        let chunks = [];
        channel.binaryType = "arraybuffer";
        channel.bufferedAmountLowThreshold = bufferedLimit / 2;

        const emit = (event, detail) => events.dispatchEvent(new CustomEvent(event, { detail }));
        channel.addEventListener("open", () => emit("open"));
        channel.addEventListener("close", () => emit("close"));
        channel.addEventListener("error", event => emit("error", event.error));
        channel.addEventListener("message", event => {
            try {
                if (!frameSize) {
                    frameSize = new DataView(event.data).getUint32(0);
                    return;
                }
                chunks.push(new Uint8Array(event.data));
                received += event.data.byteLength;
                if (received < frameSize) return;
                if (received !== frameSize) throw new Error("Invalid direct message length");

                const message = new Uint8Array(received);
                let offset = 0;
                for (const chunk of chunks) {
                    message.set(chunk, offset);
                    offset += chunk.byteLength;
                }
                frameSize = received = 0;
                chunks = [];
                emit("data", unpack(message.buffer));
            } catch (error) {
                emit("error", error);
                peer.close();
            }
        });

        function waitForBuffer() {
            return new Promise(resolve => {
                const ready = () => {
                    channel.removeEventListener("bufferedamountlow", ready);
                    channel.removeEventListener("close", ready);
                    resolve();
                };
                channel.addEventListener("bufferedamountlow", ready);
                channel.addEventListener("close", ready);
            });
        }

        return {
            get open() { return channel.readyState === "open"; },
            _dc: channel,
            on(event, handler) {
                events.addEventListener(event, message => handler(message.detail));
            },
            send(message) {
                sending = sending.then(async () => {
                    if (channel.readyState !== "open") return;
                    const bytes = new Uint8Array(await pack(message));
                    const header = new ArrayBuffer(4);
                    new DataView(header).setUint32(0, bytes.byteLength);
                    channel.send(header);
                    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
                        if (channel.bufferedAmount > bufferedLimit) await waitForBuffer();
                        if (channel.readyState !== "open") return;
                        channel.send(bytes.subarray(offset, offset + chunkSize));
                    }
                }).catch(error => emit("error", error));
            },
            close() { peer.close(); },
        };
    }

    async function createOffer(codec) {
        const peer = new RTCPeerConnection();
        const connection = wrapChannel(peer, peer.createDataChannel("mtvoices"), codec);
        try {
            const code = await gatherDescription(peer, await peer.createOffer());
            return {
                code,
                connection,
                async accept(answer) { await peer.setRemoteDescription(await decodeDescription(answer, "answer")); },
            };
        } catch (error) {
            peer.close();
            throw error;
        }
    }

    async function createAnswer(offer, codec, onConnection) {
        const peer = new RTCPeerConnection();
        peer.addEventListener("datachannel", event => onConnection(wrapChannel(peer, event.channel, codec)), { once: true });
        try {
            await peer.setRemoteDescription(await decodeDescription(offer, "offer"));
            return await gatherDescription(peer, await peer.createAnswer());
        } catch (error) {
            peer.close();
            throw error;
        }
    }

    window.MTVoicesDirect = { createOffer, createAnswer };
})();
