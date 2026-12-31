import CryptoKit
import Foundation
import OSLog

class MessageManager: NSObject {
    private let logger = Logger(subsystem: "com.paynl.ecr", category: "MessageManager")
    private let jsonEncoder: JSONEncoder

    private var pincode: String?
    private var connectedTerminal: PosTerminal?
    private var connectionCompletion: (RCTPromiseResolveBlock, RCTPromiseRejectBlock)?
    private var inputStream: InputStream?
    private var outputStream: OutputStream?
    private let maxBufferSize = 4096
    private let port: UInt32 = 8888

    override init() {
        jsonEncoder = JSONEncoder()
        jsonEncoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]

        super.init()
    }

    func getStatus() -> PosTerminal? {
        connectedTerminal
    }

    func setPincode(_ code: String) {
        pincode = code
    }

    func connect(
        terminal: PosTerminal,
        resolve: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        logger.info("Connecting to \(terminal.sourceIp)")
        var readStream: Unmanaged<CFReadStream>?
        var writeStream: Unmanaged<CFWriteStream>?

        CFStreamCreatePairWithSocketToHost(
            kCFAllocatorDefault,
            terminal.sourceIp as CFString,
            port,
            &readStream,
            &writeStream
        )

        guard let input = readStream?.takeRetainedValue(),
              let output = writeStream?.takeRetainedValue()
        else {
            logger.error("Failed to create streams")
            rejecter("Failed to create streams", "", NSError())
            return
        }

        inputStream = input as InputStream
        outputStream = output as OutputStream

        inputStream?.delegate = self
        outputStream?.delegate = self

        inputStream?.schedule(in: .main, forMode: .default)
        outputStream?.schedule(in: .main, forMode: .default)

        inputStream?.open()
        outputStream?.open()
        connectedTerminal = terminal
        connectionCompletion = (resolve, rejecter)
    }

    // Disconnect from server
    func disconnect() {
        let sourceIp = connectedTerminal?.sourceIp ?? "unknown"
        logger.info("Disconnecting from \(sourceIp)")
        inputStream?.close()
        outputStream?.close()
        inputStream?.remove(from: .main, forMode: .default)
        outputStream?.remove(from: .main, forMode: .default)
        inputStream = nil
        outputStream = nil
        pincode = nil
        connectedTerminal = nil
    }

    // Send message to server
    func send(message: PosMessage) {
        do {
            var message = message
            if let pincode {
                let jsonEncoded = try jsonEncoder.encode(message)
                let key = SymmetricKey(data: pincode.data(using: .utf8)!)
                let hash = HMAC<SHA256>.authenticationCode(for: escapeForHash(jsonEncoded), using: key)

                message.hash = Data(hash).map { String(format: "%02hhx", $0) }.joined()
            }

            var data = try jsonEncoder.encode(message)
            message.hash = nil
            let loggableData = try jsonEncoder.encode(message)

            // append new line (LF) for message submission
            data.append(0x0A)

            logger.info("Sending message: \(String(data: loggableData, encoding: .utf8) ?? "empty")")
            data.withUnsafeBytes { buffer in
                guard let pointer = buffer.baseAddress?.assumingMemoryBound(to: UInt8.self) else {
                    self.logger.error("Pointer is empty...")
                    return
                }
                outputStream?.write(pointer, maxLength: data.count)
            }
        } catch {
            logger.error("Failed to encode message: \(error)")
        }
    }

    // The terminal escapes these characters before it computes the hash
    private func escapeForHash(_ json: Data) -> Data {
        var text = String(decoding: json, as: UTF8.self)
        for (character, escaped) in [
            "<": "\\u003c",
            ">": "\\u003e",
            "&": "\\u0026",
            "=": "\\u003d",
            "'": "\\u0027",
            "\u{2028}": "\\u2028",
            "\u{2029}": "\\u2029",
        ] {
            text = text.replacingOccurrences(of: character, with: escaped)
        }
        return Data(text.utf8)
    }

    private func receive() {
        var buffer = [UInt8](repeating: 0, count: maxBufferSize)
        let bytesRead = inputStream?.read(&buffer, maxLength: maxBufferSize) ?? 0

        if bytesRead > 0 {
            let data = Data(bytes: buffer, count: bytesRead)
            if let message = String(data: data, encoding: .utf8) {
                logger.info("Received: \(message)")
            }

            do {
                let reply = try JSONSerialization.jsonObject(with: data) as? [String: Any]
                EcrEventEmitter.emit(onReply: reply)
            } catch {
                logger.error("Failed to decode message: \(error)")
            }
        }
    }
}

extension MessageManager: StreamDelegate {
    func stream(_ aStream: Stream, handle eventCode: Stream.Event) {
        switch eventCode {
        case .openCompleted:
            if aStream == outputStream {
                connectionCompletion?.0(nil)
                connectionCompletion = nil
                logger.info("Connection opened")
            }
        case .hasBytesAvailable:
            if aStream == inputStream {
                receive()
            }
        case .errorOccurred:
            connectionCompletion?.1("Error occurred", "Error: \(aStream.streamError?.localizedDescription ?? "Unknown")", aStream.streamError)
            connectionCompletion = nil
            disconnect()
            logger.info("Error: \(aStream.streamError?.localizedDescription ?? "Unknown")")
        case .endEncountered:
            logger.error("Connection ended")
            disconnect()
        default:
            break
        }
    }
}
